import { aggregatePerformanceQueries, performanceQueries } from "./performance-queries";
import { figuresFromSums, loadRegionScoreSums, loadScoreSummary } from "./execution-score-queries";
import { isRealCalendarDate, localDateInTimeZone } from "./visit-domain";
import { buildRanking } from "./ranking";
import { groupedRegionIds, routeDayParams, summarizeAggregatePerformance, summarizePerformance, type DailyRow, type PlannedRow, type RegionPlannedRow, type RegionVisitRow, type VisitRow } from "./performance-domain";

/**
 * `company` e `region` leem por Promotor (Admin e Supervisor). `aggregate` é o caminho da Diretoria: as consultas dele
 * não selecionam Promotor, então o servidor nem carrega linha individual para depois esconder.
 */
export type PerformanceScope = { companyId: string; from: string; to: string } & ({ kind: "company" | "aggregate" } | { kind: "region"; regionId: string });

/** Mensagem quando o período do Desempenho não vale (datas reais, até 31 dias); null quando vale. */
export function performancePeriodProblem(from: string, to: string): string | null {
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;
  return !isRealCalendarDate(from) || !isRealCalendarDate(to) || !Number.isInteger(days) || days < 0 || days > 30 ? "Escolha um período válido de até 31 dias" : null;
}

export async function routeDayCutoffsFor(db: D1Database, companyId: string, now: Date, regionId?: string) {
  const regions = await db.prepare("SELECT id,time_zone FROM regions WHERE company_id=?1").bind(companyId).all<{ id: string; time_zone: string }>();
  const wanted = regionId ? regions.results.filter((region) => region.id === regionId) : regions.results;
  return JSON.stringify(routeDayParams(wanted, now));
}

/** Promotores distintos com Rota nas Regiões agrupadas: quem passou por duas delas conta uma vez só. */
export async function countGroupedPromoters(db: D1Database, companyId: string, from: string, to: string, cutoffs: string, regionIds: readonly string[]): Promise<number> {
  if (!regionIds.length) return 0;
  const row = await db.prepare(aggregatePerformanceQueries().groupedPromoters)
    .bind(companyId, from, to, cutoffs, JSON.stringify(regionIds)).first<{ promoters: number }>();
  return Number(row?.promoters ?? 0);
}

export async function loadPerformance(db: D1Database, scope: PerformanceScope, now: Date = new Date()) {
  const { companyId, from, to } = scope;
  const period = { from, to };
  if (scope.kind === "aggregate") {
    const queries = aggregatePerformanceQueries();
    const cutoffs = await routeDayCutoffsFor(db, companyId, now);
    const base = [companyId, from, to];
    const [planned, visits, daily, promoters] = await Promise.all([
      db.prepare(queries.planned).bind(...base, cutoffs).all<RegionPlannedRow>(),
      db.prepare(queries.visits).bind(...base).all<RegionVisitRow>(),
      db.prepare(queries.daily).bind(...base).all<DailyRow>(),
      db.prepare(queries.promoters).bind(...base).first<{ promoters: number }>(),
    ]);
    const grouped = await countGroupedPromoters(db, companyId, from, to, cutoffs, groupedRegionIds(planned.results, visits.results));
    const summary = summarizeAggregatePerformance(planned.results, visits.results, daily.results, Number(promoters?.promoters ?? 0), period, undefined, grouped);
    // Nota média só por Região e da Empresa: Região pequena fica no "Outras Regiões", como o resto dos números (ticket 12, item 19; ticket 20).
    const sums = await loadRegionScoreSums(db, companyId, from, to);
    const visibleIds = new Set(summary.regions.map((region) => region.id));
    return {
      from, to, promoters: [] as never[], ranking: { ranked: 0, unranked: 0 }, ...summary,
      totals: { ...summary.totals, ...figuresFromSums([sums.total]) },
      regions: summary.regions.map((region) => ({ ...region, ...figuresFromSums(sums.regions.filter((row) => row.id === region.id)) })),
      otherRegions: summary.otherRegions ? { ...summary.otherRegions, ...figuresFromSums(sums.regions.filter((row) => !visibleIds.has(row.id))) } : null,
    };
  }
  const regionId = scope.kind === "region" ? scope.regionId : undefined;
  const queries = performanceQueries(Boolean(regionId));
  const cutoffs = await routeDayCutoffsFor(db, companyId, now, regionId);
  const visitParams = regionId ? [companyId, from, to, regionId] : [companyId, from, to];
  const plannedParams = regionId ? [companyId, from, to, cutoffs, regionId] : [companyId, from, to, cutoffs];
  const [planned, visits, daily] = await Promise.all([
    db.prepare(queries.planned).bind(...plannedParams).all<PlannedRow>(),
    db.prepare(queries.visits).bind(...visitParams).all<VisitRow>(),
    db.prepare(queries.daily).bind(...visitParams).all<DailyRow>(),
  ]);
  const summary = summarizePerformance(planned.results, visits.results, daily.results, period);
  const scores = await loadScoreSummary(db, companyId, from, to, regionId);
  const scoreByPromoter = new Map(scores.promoters.map((row) => [row.id, row]));
  const promoters = summary.promoters.map((row) => ({ ...row, score: scoreByPromoter.get(row.id)?.score ?? null, scoredVisits: scoreByPromoter.get(row.id)?.scoredVisits ?? 0 }));
  // Ranking (ticket 12, itens 14 e 15): Nota média 50 + Cobertura 50. No Supervisor ele cobre só os Promotores da Região dele.
  const ranking = buildRanking(promoters.map((row) => ({ id: row.id, name: row.name, planned: row.planned, covered: row.covered, score: row.score })));
  const positionById = new Map(ranking.entries.map((entry) => [entry.id, entry]));
  const reasonById = new Map(ranking.unranked.map((entry) => [entry.id, entry.reason]));
  const ranked = promoters.map((row) => ({ ...row, position: positionById.get(row.id)?.position ?? null, rankScore: positionById.get(row.id)?.rankScore ?? null, noPositionReason: reasonById.get(row.id) ?? null }))
    .sort((a, b) => (a.position ?? Number.MAX_SAFE_INTEGER) - (b.position ?? Number.MAX_SAFE_INTEGER) || a.name.localeCompare(b.name, "pt-BR"));
  return {
    from, to, totals: { ...summary.totals, ...scores.total }, daily: summary.daily,
    promoters: ranked, ranking: { ranked: ranking.entries.length, unranked: ranking.unranked.length },
    scoreByPdv: scores.pdvs, scoreByRegion: scores.regions,
  };
}

/**
 * "Hoje" do Resumo: a data local do fuso da Região com mais usuários ativos (empate: ordem do nome), em vez de UTC.
 * Uma Empresa com Regiões em fusos diferentes tem um "hoje" por Região; o Resumo mostra o da Região principal.
 * Sem Região válida, cai para UTC.
 */
export async function companyLocalDate(db: D1Database, companyId: string, now: Date = new Date()): Promise<string> {
  const row = await db.prepare(`SELECT r.time_zone FROM regions r LEFT JOIN users u ON u.region_id=r.id AND u.company_id=r.company_id AND u.active=1
    WHERE r.company_id=?1 AND r.active=1 GROUP BY r.id,r.time_zone ORDER BY COUNT(u.id) DESC,r.name LIMIT 1`).bind(companyId).first<{ time_zone: string }>();
  return (row ? localDateInTimeZone(now, row.time_zone) : null) ?? now.toISOString().slice(0, 10);
}
