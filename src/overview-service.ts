/**
 * Leitura do Resumo (ticket 05). Usa só as somas por Região do Desempenho: nenhuma consulta daqui devolve Promotor, Visita ou PDV.
 * Admin vê a Empresa, o Supervisor a Região dele e a Diretoria a Empresa com as Regiões pequenas agrupadas.
 */
import { figuresFromSums, loadRegionScoreSums } from "./execution-score-queries";
import { evaluateActivePdvs, loadFrequencySettings, type FrequencyPdv } from "./frequency-service";
import { monthPeriods, type DegustationCounts, type DirectorateOverview, type OverdueFigures, type Overview, type OverviewRegionFigures } from "./overview-domain";
import { coveragePercent, groupedRegionIds, summarizeAggregatePerformance, type Period, type RegionPlannedRow, type RegionVisitRow } from "./performance-domain";
import { aggregatePerformanceQueries } from "./performance-queries";
import { companyLocalDate, countGroupedPromoters, routeDayCutoffsFor } from "./performance-service";

export type OverviewScope = {
  readonly companyId: string;
  /** Com valor, só essa Região (Supervisor). */
  readonly regionId: string | null;
  /** Região com menos Promotores com Rota que isto entra em "Outras Regiões"; 0 mostra todas. */
  readonly minPromoters: number;
};

async function loadRange(db: D1Database, scope: OverviewScope, range: Period, cutoffs: string) {
  const queries = aggregatePerformanceQueries();
  const base = [scope.companyId, range.from, range.to];
  const [planned, visits, sums] = await Promise.all([
    db.prepare(queries.planned).bind(...base, cutoffs).all<RegionPlannedRow>(),
    db.prepare(queries.visits).bind(...base).all<RegionVisitRow>(),
    loadRegionScoreSums(db, scope.companyId, range.from, range.to),
  ]);
  const inScope = <T extends { region_id: string }>(rows: T[]) => (scope.regionId ? rows.filter((row) => row.region_id === scope.regionId) : rows);
  const scores = scope.regionId ? sums.regions.filter((row) => row.id === scope.regionId) : sums.regions;
  return { planned: inScope(planned.results), visits: inScope(visits.results), scores, total: figuresFromSums(scope.regionId ? scores : [sums.total]) };
}

type Range = Awaited<ReturnType<typeof loadRange>>;

/** Sem Promotor: só a Cobertura, as Visitas e a Nota do recorte. */
function totalsOf(range: Range, figures: { planned: number; covered: number; coverage: number | null; completed: number }, score = range.total) {
  return { planned: figures.planned, covered: figures.covered, coverage: figures.coverage, completed: figures.completed, ...score };
}

function overdueOf(pdvs: readonly FrequencyPdv[]): OverdueFigures {
  const count = pdvs.filter((pdv) => pdv.status === "overdue").length;
  return { count, active: pdvs.length, percent: coveragePercent(count, pdvs.length) };
}

/** A Região com PDV ativo conta mesmo sem Rota no período: aparece na tabela ou entra em "Outras Regiões". */
function withPdvRegions(planned: RegionPlannedRow[], pdvs: readonly FrequencyPdv[]): RegionPlannedRow[] {
  const known = new Set(planned.map((row) => row.region_id));
  const missing = new Map<string, string>();
  for (const pdv of pdvs) if (pdv.regionId && pdv.regionName && !known.has(pdv.regionId)) missing.set(pdv.regionId, pdv.regionName);
  return [...planned, ...[...missing].map(([region_id, region_name]) => ({ region_id, region_name, planned: 0, covered: 0, route_promoters: 0 }))];
}

async function weightsChanged(db: D1Database, scope: OverviewScope, from: string, to: string): Promise<boolean> {
  const region = scope.regionId ? " AND COALESCE(j.region_id,u.region_id)=?4" : "";
  const row = await db.prepare(`SELECT COUNT(DISTINCT s.config_version) AS n FROM visit_scores s
    JOIN visits v ON v.id=s.visit_id AND v.company_id=s.company_id
    JOIN users u ON u.id=v.promoter_id AND u.company_id=v.company_id
    LEFT JOIN journeys j ON j.id=v.journey_id AND j.company_id=v.company_id
    WHERE s.company_id=?1 AND v.status='COMPLETED' AND v.annulled_at IS NULL AND s.score IS NOT NULL
      AND COALESCE(v.local_date,substr(v.started_at,1,10)) BETWEEN ?2 AND ?3${region}`)
    .bind(scope.companyId, from, to, ...(scope.regionId ? [scope.regionId] : [])).first<{ n: number }>();
  return Number(row?.n ?? 0) > 1;
}

export async function loadOverview(db: D1Database, scope: OverviewScope, now: Date = new Date()): Promise<Overview> {
  const { period, previous } = monthPeriods(await companyLocalDate(db, scope.companyId, now));
  const cutoffs = await routeDayCutoffsFor(db, scope.companyId, now);
  const { settings } = await loadFrequencySettings(db, scope.companyId);
  const [current, before, pdvs, changed] = await Promise.all([
    loadRange(db, scope, period, cutoffs),
    loadRange(db, scope, previous, cutoffs),
    evaluateActivePdvs(db, scope.companyId, settings, scope.regionId ? { regionId: scope.regionId } : {}, { now }),
    weightsChanged(db, scope, previous.from, period.to),
  ]);
  const summarize = (range: Range, planned = range.planned, grouped?: number) =>
    summarizeAggregatePerformance(planned, range.visits, [], 0, period, scope.minPromoters, grouped);
  const planned = withPdvRegions(current.planned, pdvs);
  const grouped = await countGroupedPromoters(db, scope.companyId, period.from, period.to, cutoffs, groupedRegionIds(planned, current.visits, scope.minPromoters));
  const summary = summarize(current, planned, grouped);
  const visible = new Set(summary.regions.map((region) => region.id));
  const regionFigures = (figures: Parameters<typeof totalsOf>[1], belongs: (regionId: string | null) => boolean): OverviewRegionFigures => {
    const own = overdueOf(pdvs.filter((pdv) => belongs(pdv.regionId)));
    return { ...totalsOf(current, figures, figuresFromSums(current.scores.filter((row) => belongs(row.id)))), overdue: own.count, activePdvs: own.active };
  };
  return {
    period,
    previous,
    totals: totalsOf(current, summary.totals),
    previousTotals: totalsOf(before, summarize(before).totals),
    overdue: overdueOf(pdvs),
    weightsChanged: changed,
    regions: summary.regions.map((region) => ({ id: region.id, name: region.name, ...regionFigures(region, (id) => id === region.id) })),
    otherRegions: summary.otherRegions
      ? { regionCount: summary.otherRegions.regionCount, ...regionFigures(summary.otherRegions, (id) => !id || !visible.has(id)) }
      : null,
  };
}

type DegustationRow = DegustationCounts & { region_id: string | null; region_name: string | null };

const OTHERS = "Outras Regiões";
const NO_REGION = "Sem Região";
const NO_REQUESTS: DegustationCounts = { pending: 0, approved: 0, rejected: 0, overdue: 0 };
const addCounts = (a: DegustationCounts, b: DegustationCounts): DegustationCounts => ({
  pending: a.pending + Number(b.pending), approved: a.approved + Number(b.approved), rejected: a.rejected + Number(b.rejected), overdue: a.overdue + Number(b.overdue),
});

/**
 * Degustações por situação: pendentes e vencidas de qualquer data; aprovadas e recusadas de eventos do mês em diante.
 * A Região é a do PDV com o mesmo Clifor. Só contagens.
 */
async function loadDegustation(db: D1Database, companyId: string, since: string, today: string, visible: ReadonlySet<string>): Promise<DirectorateOverview["degustation"]> {
  const rows = await db.prepare(`SELECT p.region_id,g.name AS region_name,
      SUM(d.status='PENDING') AS pending,
      SUM(d.status='APPROVED' AND d.event_date>=?2) AS approved,
      SUM(d.status='REJECTED' AND d.event_date>=?2) AS rejected,
      SUM(d.status='PENDING' AND d.event_date<?3) AS overdue
    FROM degustation_requests d
    LEFT JOIN pdvs p ON p.company_id=d.company_id AND p.clifor=d.clifor
    LEFT JOIN regions g ON g.id=p.region_id AND g.company_id=d.company_id
    WHERE d.company_id=?1 GROUP BY p.region_id,g.name ORDER BY g.name`).bind(companyId, since, today).all<DegustationRow>();
  const nameOf = (row: DegustationRow) => (!row.region_id || !row.region_name ? NO_REGION : visible.has(row.region_id) ? row.region_name : OTHERS);
  const byName = new Map<string, DegustationCounts>();
  for (const row of rows.results) byName.set(nameOf(row), addCounts(byName.get(nameOf(row)) ?? NO_REQUESTS, row));
  const rank = (name: string) => (name === NO_REGION ? 2 : name === OTHERS ? 1 : 0);
  const regions = [...byName]
    .map(([name, counts]) => ({ name, ...counts }))
    .filter((row) => row.pending + row.approved + row.rejected > 0)
    .sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name, "pt-BR"));
  return { total: regions.reduce(addCounts, NO_REQUESTS), regions };
}

export async function loadDirectorateOverview(db: D1Database, companyId: string, minPromoters: number, now: Date = new Date()): Promise<DirectorateOverview> {
  const overview = await loadOverview(db, { companyId, regionId: null, minPromoters }, now);
  const { from, to } = overview.period;
  const [review, annulled, degustation] = await Promise.all([
    db.prepare(`SELECT COUNT(DISTINCT f.visit_id) AS n FROM visit_review_flags f JOIN visits v ON v.id=f.visit_id AND v.company_id=f.company_id
      WHERE f.company_id=?1 AND f.active=1`).bind(companyId).first<{ n: number }>(),
    db.prepare(`SELECT COUNT(*) AS n FROM visits v WHERE v.company_id=?1 AND v.annulled_at IS NOT NULL
      AND COALESCE(v.local_date,substr(v.started_at,1,10)) BETWEEN ?2 AND ?3`).bind(companyId, from, to).first<{ n: number }>(),
    loadDegustation(db, companyId, from, to, new Set(overview.regions.map((region) => region.id))),
  ]);
  return { ...overview, review: Number(review?.n ?? 0), annulled: Number(annulled?.n ?? 0), degustation };
}
