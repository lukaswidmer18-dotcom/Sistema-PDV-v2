/**
 * Linhas da exportação de "PDVs em atraso" e do Desempenho (spec pendencias-e-paineis, ticket 08): os mesmos cálculos das
 * telas. Os dois relatórios da Diretoria saem só de caminhos agregados, que não selecionam Promotor nem PDV.
 */
import { applyColumns, columnViewLabel, readColumnView, type Column } from "./column-view";
import { OVERDUE_COLUMNS } from "./overdue-columns";
import { PROMOTER_PERFORMANCE_COLUMNS, REGION_PERFORMANCE_COLUMNS, SCORE_PDV_COLUMNS, SCORE_REGION_COLUMNS } from "./performance-columns";
import { EXPORT_MAX_ROWS, type ExportPayload, type ExportRow } from "./export-domain";
import type { ExportResult, ExportScope } from "./export-visits";
import { resolveOverdueFilters } from "./frequency-routes";
import { countByClass, evaluateActivePdvs, loadFrequencySettings, rankOverdue } from "./frequency-service";
import { loadPerformance, performancePeriodProblem, type PerformanceScope } from "./performance-service";
import { PDV_CLASSES } from "./visit-frequency";

type Provider = (db: D1Database, scope: ExportScope, query: URLSearchParams) => Promise<ExportResult>;
type Columns = NonNullable<ExportPayload["columns"]>;

const columns = (...pairs: Array<[key: string, label: string]>): Columns => pairs.map(([key, label]) => ({ key, label }));
const shown = (day: string) => day.split("-").reverse().join("/");
const oneDecimal = (value: number) => Math.round(value * 10) / 10;
/** O filtro por coluna e a ordem da tela, aplicados às linhas antes de virarem arquivo. */
function columnCut<Row>(query: URLSearchParams, list: readonly Column<Row>[], rows: readonly Row[]): { rows: readonly Row[]; filters: ExportPayload["filters"] } {
  const view = readColumnView((name) => query.get(name) ?? undefined, list);
  const label = columnViewLabel(view, list);
  return { rows: applyColumns(rows, list, view), filters: label ? [["Colunas", label]] : [] };
}

/** Como a tela: sem Nota e sem Cobertura são escritos por extenso, nunca como zero. */
const scoreCell = (score: number | null | undefined) => (score === null || score === undefined ? "Sem nota" : oneDecimal(score));
const coverageCell = (coverage: number | null) => coverage ?? "Sem dado";

async function regionName(db: D1Database, companyId: string, regionId: string): Promise<string> {
  const row = await db.prepare("SELECT name FROM regions WHERE id=?1 AND company_id=?2").bind(regionId, companyId).first<{ name: string }>();
  return row?.name ?? "Não encontrada";
}

const scopeLabel = async (db: D1Database, scope: ExportScope) =>
  scope.regionId ? `Região ${await regionName(db, scope.companyId, scope.regionId)}` : "Empresa inteira";

const overdue: Provider = async (db, scope, query) => {
  const now = new Date();
  const resolved = await resolveOverdueFilters(db, scope.companyId, scope.regionId, (name) => query.get(name) ?? undefined, now);
  if (!resolved.ok) return resolved;
  const { filters, situation } = resolved;
  const { settings } = await loadFrequencySettings(db, scope.companyId);
  const pdvs = await evaluateActivePdvs(db, scope.companyId, settings, filters, { now });
  const cut = columnCut(query, OVERDUE_COLUMNS, rankOverdue(situation === "all" ? pdvs : pdvs.filter((pdv) => pdv.status === "overdue")));
  const ranked = cut.rows;
  if (ranked.length > EXPORT_MAX_ROWS) return { ok: false, status: 413, error: `A exportação passa de ${EXPORT_MAX_ROWS.toLocaleString("pt-BR")} linhas. Reduza os filtros.` };
  const promoter = filters.promoterId
    ? await db.prepare("SELECT username FROM users WHERE id=?1 AND company_id=?2").bind(filters.promoterId, scope.companyId).first<{ username: string }>()
    : null;
  return {
    ok: true,
    columns: columns(["pdv", "PDV"], ["clifor", "Clifor"], ["region", "Região"], ["pdvClass", "Classe"], ["lastVisit", "Última Visita completa"], ["daysSince", "Dias desde"], ["limit", "Intervalo (dias)"], ["overdueDays", "Atraso (dias)"]),
    rows: ranked.map((pdv): ExportRow => ({
      pdv: pdv.name,
      clifor: pdv.clifor,
      region: pdv.regionName ?? "",
      pdvClass: pdv.pdvClass,
      lastVisit: pdv.lastCompletedDate && !pdv.neverVisited ? shown(pdv.lastCompletedDate) : `Nunca visitado (contado desde ${shown(pdv.anchorDate)})`,
      daysSince: pdv.daysSince,
      limit: pdv.limit,
      overdueDays: pdv.overdueDays,
    })),
    filters: [
      ["Situação", situation === "all" ? "Todos os PDVs ativos" : "Em atraso"],
      ["Região", filters.regionId ? await regionName(db, scope.companyId, filters.regionId) : "Todas"],
      ["Classe", filters.pdvClass ?? "Todas"],
      ["Promotor", promoter?.username ?? "Todos"],
      ["Escopo", await scopeLabel(db, scope)],
      ...cut.filters,
    ],
  };
};

/** Contagens por Classe, sem PDV nem Promotor: o que a Diretoria vê na tela. */
const overdueClasses: Provider = async (db, scope) => {
  const { settings } = await loadFrequencySettings(db, scope.companyId);
  const counts = countByClass(await evaluateActivePdvs(db, scope.companyId, settings, {}, { now: new Date() }));
  const row = (label: string, active: number, late: number): ExportRow => ({ pdvClass: label, active, overdue: late, overduePercent: active ? oneDecimal((late / active) * 100) : null });
  const total = PDV_CLASSES.reduce((sum, key) => ({ active: sum.active + counts[key].active, overdue: sum.overdue + counts[key].overdue }), { active: 0, overdue: 0 });
  return {
    ok: true,
    columns: columns(["pdvClass", "Classe"], ["active", "PDVs ativos"], ["overdue", "Em atraso"], ["overduePercent", "Parte em atraso"]),
    rows: [...PDV_CLASSES.map((key) => row(key, counts[key].active, counts[key].overdue)), row("Total", total.active, total.overdue)],
    filters: [["Escopo", "Empresa inteira"]],
  };
};

/** Aviso de que os pesos da Nota mudaram no período: as Notas de antes e depois não foram calculadas do mesmo jeito. */
async function weightChangeNotice(db: D1Database, companyId: string, from: string, to: string): Promise<Array<[string, string]>> {
  const changed = await db.prepare("SELECT 1 AS found FROM score_configs WHERE company_id=?1 AND date(created_at) BETWEEN ?2 AND ?3 LIMIT 1")
    .bind(companyId, from, to).first<{ found: number }>();
  return changed ? [["Pesos da Nota", "Mudaram dentro do período: cada Visita mantém a Nota com os pesos da época"]] : [];
}

type Summary = Awaited<ReturnType<typeof loadPerformance>>;
type Table = { columns: Columns; rows: ExportRow[]; filters: ExportPayload["filters"] };

const performanceReport = (kind: "scoped" | "aggregate", table: (summary: Summary, query: URLSearchParams) => Table): Provider => async (db, scope, query) => {
  const from = query.get("from") ?? "";
  const to = query.get("to") ?? "";
  const problem = performancePeriodProblem(from, to);
  if (problem) return { ok: false, status: 400, error: problem };
  const base = { companyId: scope.companyId, from, to };
  const performanceScope: PerformanceScope = kind === "aggregate" ? { ...base, kind: "aggregate" }
    : scope.regionId ? { ...base, kind: "region", regionId: scope.regionId } : { ...base, kind: "company" };
  const summary = await loadPerformance(db, performanceScope);
  const { filters, ...content } = table(summary, query);
  return {
    ok: true,
    ...content,
    filters: [["Período", `${shown(from)} a ${shown(to)}`], ...(await weightChangeNotice(db, scope.companyId, from, to)), ["Escopo", await scopeLabel(db, scope)], ...filters],
  };
};

type PromoterRow = {
  name: string; position: number | null; rankScore: number | null; noPositionReason: string | null; score: number | null;
  coverage: number | null; covered: number; planned: number; completed: number; boxes: number; incomplete: number;
};
type ScoreRow = { name: string; clifor?: string | null; score: number | null; scoredVisits: number };
type RegionRow = { name: string; score?: number | null; coverage: number | null; covered: number; planned: number; completed: number; boxes: number; incomplete: number };

const promoterTable = (summary: Summary, query: URLSearchParams): Table => {
  const cut = columnCut(query, PROMOTER_PERFORMANCE_COLUMNS, summary.promoters as unknown as PromoterRow[]);
  return {
    columns: columns(["position", "Posição"], ["name", "Promotor"], ["rankScore", "Ranking"], ["score", "Nota média"], ["coverage", "Cobertura"], ["covered", "Paradas cobertas"], ["planned", "Paradas encerradas"], ["completed", "Visitas"], ["boxes", "Caixas"], ["incomplete", "Incompletas"], ["reason", "Motivo sem posição"]),
    rows: cut.rows.map((row) => ({
      position: row.position ?? "Sem posição",
      name: row.name,
      rankScore: row.rankScore === null ? null : oneDecimal(row.rankScore),
      score: scoreCell(row.score),
      coverage: coverageCell(row.coverage),
      covered: row.covered,
      planned: row.planned,
      completed: row.completed,
      boxes: row.boxes,
      incomplete: row.incomplete,
      reason: row.position ? "" : row.noPositionReason,
    })),
    filters: cut.filters,
  };
};

const scoreColumns = (...first: Array<[string, string]>) => columns(...first, ["score", "Nota média"], ["scoredVisits", "Visitas com nota"]);

const pdvScoreTable = (summary: Summary, query: URLSearchParams): Table => {
  const cut = columnCut(query, SCORE_PDV_COLUMNS, ("scoreByPdv" in summary ? summary.scoreByPdv : []) as ScoreRow[]);
  return {
    columns: scoreColumns(["pdv", "PDV"], ["clifor", "Clifor"]),
    rows: cut.rows.map((row) => ({ pdv: row.name, clifor: row.clifor ?? "", score: scoreCell(row.score), scoredVisits: row.scoredVisits })),
    filters: cut.filters,
  };
};

const regionScoreTable = (summary: Summary, query: URLSearchParams): Table => {
  const cut = columnCut(query, SCORE_REGION_COLUMNS, ("scoreByRegion" in summary ? summary.scoreByRegion : []) as ScoreRow[]);
  return {
    columns: scoreColumns(["region", "Região"]),
    rows: cut.rows.map((row) => ({ region: row.name, score: scoreCell(row.score), scoredVisits: row.scoredVisits })),
    filters: cut.filters,
  };
};

/** Tabela "Desempenho por Região" da Diretoria, com o total da Empresa no fim. Região pequena segue agrupada. */
const regionTable = (summary: Summary, query: URLSearchParams): Table => {
  const aggregate = summary as unknown as { regions: RegionRow[]; otherRegions: (RegionRow & { regionCount: number }) | null; totals: RegionRow };
  const others = aggregate.otherRegions ? [{ ...aggregate.otherRegions, name: `Outras Regiões (${aggregate.otherRegions.regionCount})` }] : [];
  // O total da Empresa fica fora do filtro: é o total, não uma Região.
  const cut = columnCut(query, REGION_PERFORMANCE_COLUMNS, [...aggregate.regions, ...others]);
  return {
    columns: columns(["region", "Região"], ["score", "Nota média"], ["coverage", "Cobertura"], ["completed", "Visitas"], ["boxes", "Caixas"], ["incomplete", "Incompletas"]),
    rows: [...cut.rows, { ...aggregate.totals, name: "Total da Empresa" }].map((row) => ({
      region: row.name, score: scoreCell(row.score), coverage: coverageCell(row.coverage), completed: row.completed, boxes: row.boxes, incomplete: row.incomplete,
    })),
    filters: cut.filters,
  };
};

export const PANEL_EXPORTERS = {
  overdue,
  performance: performanceReport("scoped", promoterTable),
  score_pdvs: performanceReport("scoped", pdvScoreTable),
  score_regions: performanceReport("scoped", regionScoreTable),
  performance_regions: performanceReport("aggregate", regionTable),
  overdue_classes: overdueClasses,
} satisfies Record<string, Provider>;
