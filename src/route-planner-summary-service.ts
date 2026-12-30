/**
 * Resumo do período do Planejador: leitura em lote (poucas consultas, nunca uma por Rota) e montagem da resposta
 * (spec agentes-planejador-de-rotas, ficha 03). Só lê. Tudo filtrado por Empresa (?1), parametrizado.
 *
 * "Fechada" é a mesma regra da Cobertura: `route_date < corte` da Região do Promotor (3h locais do dia seguinte; `routeDayCutoffs`).
 * Hoje em diante é "planejada" e nunca entra em Visita nem em nada que seja Cobertura. Rota fechada com entrega usa a Revisão
 * entregue; as demais, a última. Dia sem Rota (última Revisão `day_off`) e Rota apagada não contam.
 */
import { loadFrequencySettings } from "./frequency-service";
import { loadRouteCostSettings, type RouteCostSettings } from "./route-cost-settings";
import { loadTransportByPromoter, type PromoterTransport } from "./promoter-transport";
import { routeCost, totalCosts, withoutCostNotice, type CostedRoute } from "./route-planner-cost";
import { routeDayCutoffs } from "./performance-domain";
import { estimateRouteKm, type AnalysisStop, type DistanceProvider } from "./route-planner-analysis";
import {
  classCAboveFrequency, completeness, kmByClass, kmPerCompletedVisit,
  type ClassKm, type ClassLeg, type CompletedVisit,
} from "./route-planner-summary";
import { addDays, normalizePdvClass, type PdvClass } from "./visit-frequency";

/** Teto de linhas lidas por consulta: acima disso a resposta recusa em vez de somar um pedaço e fingir que é o todo. */
export const MAX_SUMMARY_ROWS = 50_000;
const MAX_LISTED_PDVS = 50;
export const RETURN_BASIS = "Retorno pela Classe, sem venda no sistema";

export type SummaryFilters = { regionId: string | null; promoterId: string | null };
export class SummaryTooLargeError extends Error {
  constructor() { super("Período grande demais para esta Empresa: reduza o período ou filtre por Região ou Promotor"); }
}

export type StopRow = {
  route_id: string; route_date: string; promoter_id: string; closed: number; pdv_id: string | null; name: string | null; pdv_class: string | null; latitude: number | null; longitude: number | null;
};

const oneDecimal = (meters: number) => Math.round(meters / 100) / 10;

/** Rotas do período com a Revisão escolhida e as paradas dela, numa consulta só. Rota sem parada vem numa linha com PDV nulo. */
export async function loadRouteStops(db: D1Database, companyId: string, from: string, to: string, cutoffs: string, filters: SummaryFilters): Promise<StopRow[]> {
  const params: unknown[] = [companyId, from, to, cutoffs];
  const add = (value: unknown) => { params.push(value); return `?${params.length}`; };
  const scope = [
    filters.regionId ? `AND u.region_id=${add(filters.regionId)}` : "",
    filters.promoterId ? `AND r.promoter_id=${add(filters.promoterId)}` : "",
  ].join(" ");
  const rows = await db.prepare(`WITH base AS (
      SELECT r.id AS route_id,r.route_date AS route_date,r.promoter_id AS promoter_id,
        CASE WHEN cutoff.value IS NOT NULL AND r.route_date<cutoff.value THEN 1 ELSE 0 END AS closed,
        (SELECT x.id FROM route_revisions x WHERE x.route_id=r.id ORDER BY x.revision_number DESC LIMIT 1) AS latest_id
      FROM routes r JOIN users u ON u.id=r.promoter_id AND u.company_id=r.company_id
      LEFT JOIN json_each(?4) cutoff ON cutoff.key=u.region_id
      WHERE r.company_id=?1 AND r.route_date BETWEEN ?2 AND ?3 AND r.deleted_at IS NULL ${scope}
    ), chosen AS (
      SELECT b.route_id,b.route_date,b.promoter_id,b.closed,
        CASE WHEN b.closed=1 THEN COALESCE((SELECT d.revision_id FROM route_revision_deliveries d JOIN route_revisions x ON x.id=d.revision_id
          WHERE d.route_id=b.route_id AND d.company_id=?1 ORDER BY x.revision_number DESC LIMIT 1),b.latest_id) ELSE b.latest_id END AS revision_id
      FROM base b WHERE b.latest_id IS NOT NULL AND (SELECT x.source FROM route_revisions x WHERE x.id=b.latest_id)<>'day_off'
    )
    SELECT c.route_id,c.route_date,c.promoter_id,c.closed,p.id AS pdv_id,p.name,p.pdv_class,p.latitude,p.longitude
    FROM chosen c JOIN route_revisions rv ON rv.id=c.revision_id
    LEFT JOIN json_each(rv.stops_json) je LEFT JOIN pdvs p ON p.id=je.value AND p.company_id=?1
    ORDER BY c.route_date,c.route_id,je.key LIMIT ${MAX_SUMMARY_ROWS + 1}`).bind(...params).all<StopRow>();
  if (rows.results.length > MAX_SUMMARY_ROWS) throw new SummaryTooLargeError();
  return rows.results;
}

export type RouteGroup = { routeId: string; routeDate: string; promoterId: string; closed: boolean; stops: AnalysisStop[]; classes: Map<string, PdvClass> };

export function groupRoutes(rows: readonly StopRow[]): RouteGroup[] {
  const groups = new Map<string, RouteGroup>();
  for (const row of rows) {
    const group = groups.get(row.route_id) ?? { routeId: row.route_id, routeDate: row.route_date, promoterId: row.promoter_id, closed: row.closed === 1, stops: [], classes: new Map<string, PdvClass>() };
    if (row.pdv_id) {
      group.stops.push({ pdvId: row.pdv_id, name: row.name ?? "PDV", latitude: row.latitude, longitude: row.longitude });
      group.classes.set(row.pdv_id, normalizePdvClass(row.pdv_class));
    }
    groups.set(row.route_id, group);
  }
  return [...groups.values()];
}

type Bucket = { routes: number; meters: number | null; partial: boolean; missingStops: number; unmeasuredClasses: PdvClass[]; legs: ClassLeg[]; costed: CostedRoute[] };
const emptyBucket = (): Bucket => ({ routes: 0, meters: null, partial: false, missingStops: 0, unmeasuredClasses: [], legs: [], costed: [] });

/** O que cada Rota precisa para ter custo: a distância, o transporte do Promotor dela e o padrão da Empresa (ficha 08). */
type CostContext = { provider: DistanceProvider; transports: ReadonlyMap<string, PromoterTransport>; companyDefault: RouteCostSettings | null };

/** Classes das paradas às quais se andou (todas menos a primeira) sem que o trecho até elas pudesse ser medido. */
function unmeasuredDestinations(group: RouteGroup, legs: ReadonlyArray<{ toPdvId: string }>): PdvClass[] {
  const measured = new Set(legs.map((leg) => leg.toPdvId));
  return group.stops.slice(1).filter((stop) => !measured.has(stop.pdvId)).map((stop) => group.classes.get(stop.pdvId) ?? "C");
}

function addRoute(bucket: Bucket, group: RouteGroup, context: CostContext): Bucket {
  const estimate = estimateRouteKm(group.stops, context.provider);
  const legs = estimate.legs.map((leg): ClassLeg => ({ toPdvClass: group.classes.get(leg.toPdvId) ?? "C", meters: leg.meters }));
  const cost = routeCost({
    totalMeters: estimate.totalMeters, stopCount: group.stops.length,
    transport: context.transports.get(group.promoterId) ?? null, companyDefault: context.companyDefault,
  });
  return {
    routes: bucket.routes + 1,
    meters: estimate.totalMeters === null ? bucket.meters : (bucket.meters ?? 0) + estimate.totalMeters,
    partial: bucket.partial || estimate.partial,
    missingStops: bucket.missingStops + estimate.missing.length,
    unmeasuredClasses: [...bucket.unmeasuredClasses, ...unmeasuredDestinations(group, estimate.legs)],
    legs: [...bucket.legs, ...legs],
    costed: [...bucket.costed, { promoterId: group.promoterId, cost }],
  };
}

function visitScope(filters: SummaryFilters, params: unknown[]): string {
  const add = (value: unknown) => { params.push(value); return `?${params.length}`; };
  return [
    filters.regionId ? `AND COALESCE(j.region_id,u.region_id)=${add(filters.regionId)}` : "",
    filters.promoterId ? `AND v.promoter_id=${add(filters.promoterId)}` : "",
  ].join(" ");
}

const VISIT_DAY = "COALESCE(v.local_date,substr(v.started_at,1,10))";
const VISIT_JOINS = `FROM visits v JOIN users u ON u.id=v.promoter_id AND u.company_id=v.company_id
  JOIN pdvs p ON p.id=v.pdv_id AND p.company_id=v.company_id LEFT JOIN journeys j ON j.id=v.journey_id AND j.company_id=v.company_id`;
const COMPLETED = "v.status='COMPLETED' AND v.annulled_at IS NULL";

/** Visitas completas dos dias já fechados, por Classe do PDV. */
async function loadCompletedVisitClasses(db: D1Database, companyId: string, from: string, to: string, cutoffs: string, filters: SummaryFilters): Promise<PdvClass[]> {
  const params: unknown[] = [companyId, from, to, cutoffs];
  const scope = visitScope(filters, params);
  const rows = await db.prepare(`SELECT p.pdv_class AS pdv_class,COUNT(*) AS n ${VISIT_JOINS}
    JOIN json_each(?4) cutoff ON cutoff.key=COALESCE(j.region_id,u.region_id)
    WHERE v.company_id=?1 AND ${COMPLETED} AND ${VISIT_DAY} BETWEEN ?2 AND ?3 AND ${VISIT_DAY}<cutoff.value ${scope}
    GROUP BY p.pdv_class`).bind(...params).all<{ pdv_class: string | null; n: number }>();
  return rows.results.flatMap((row) => Array.from({ length: row.n }, () => normalizePdvClass(row.pdv_class)));
}

type ClassCRow = { pdv_id: string; name: string; day: string; in_scope: number };

/** Histórico das Visitas completas a PDV de Classe C, a partir de `Frequência` dias antes do período (a Visita anterior pode ser de antes). */
async function loadClassCVisits(db: D1Database, companyId: string, from: string, to: string, limitDays: number, filters: SummaryFilters): Promise<CompletedVisit[]> {
  const params: unknown[] = [companyId, addDays(from, -limitDays), to];
  const inScope = visitScope(filters, params).trim().replace(/^AND /, "") || "1=1";
  const rows = await db.prepare(`SELECT v.pdv_id AS pdv_id,p.name AS name,${VISIT_DAY} AS day,CASE WHEN ${inScope} THEN 1 ELSE 0 END AS in_scope ${VISIT_JOINS}
    WHERE v.company_id=?1 AND ${COMPLETED} AND p.pdv_class='C' AND ${VISIT_DAY} BETWEEN ?2 AND ?3
    ORDER BY v.pdv_id,${VISIT_DAY} LIMIT ${MAX_SUMMARY_ROWS + 1}`).bind(...params).all<ClassCRow>();
  if (rows.results.length > MAX_SUMMARY_ROWS) throw new SummaryTooLargeError();
  return rows.results.map((row) => ({ pdvId: row.pdv_id, name: row.name, date: row.day, inScope: row.in_scope === 1 }));
}

async function loadPromoterTransportCounts(db: D1Database, companyId: string, regionId: string | null): Promise<{ active: number; registered: number }> {
  const row = await db.prepare(`SELECT COUNT(*) AS active,COALESCE(SUM(CASE WHEN t.user_id IS NOT NULL THEN 1 ELSE 0 END),0) AS registered
    FROM users u LEFT JOIN promoter_transport t ON t.user_id=u.id AND t.company_id=u.company_id
    WHERE u.company_id=?1 AND u.active=1 AND u.role IN ('promotor','promotor_terceiro') AND (?2 IS NULL OR u.region_id=?2)`)
    .bind(companyId, regionId).first<{ active: number; registered: number }>();
  return { active: row?.active ?? 0, registered: row?.registered ?? 0 };
}

async function loadPdvCoordinateCounts(db: D1Database, companyId: string, regionId: string | null): Promise<{ active: number; located: number }> {
  const row = await db.prepare(`SELECT COUNT(*) AS active,COALESCE(SUM(CASE WHEN latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180 THEN 1 ELSE 0 END),0) AS located
    FROM pdvs WHERE company_id=?1 AND active=1 AND (?2 IS NULL OR region_id=?2)`).bind(companyId, regionId).first<{ active: number; located: number }>();
  return { active: row?.active ?? 0, located: row?.located ?? 0 };
}

function formatCosts(bucket: Bucket) {
  const costs = totalCosts(bucket.costed);
  return {
    routes: bucket.routes,
    km: bucket.meters === null ? null : oneDecimal(bucket.meters),
    fuel: costs.fuel,
    fare: costs.fare,
    withoutCost: costs.withoutCost,
    partial: bucket.partial,
    missingStops: bucket.missingStops,
  };
}

/**
 * Km por Classe. Desconhecido é nulo, nunca zero: quando nenhuma Rota teve km calculável, ou quando a Classe não somou nada e algum
 * trecho até ela ficou sem medir. Zero só quando de fato não se andou até a Classe.
 */
function formatByClass(byClass: ClassKm, bucket: Bucket) {
  const nothingMeasured = bucket.routes > 0 && bucket.meters === null;
  return Object.fromEntries(Object.entries(byClass).map(([pdvClass, value]) => {
    const unknown = nothingMeasured || (value.meters === 0 && bucket.unmeasuredClasses.includes(pdvClass as PdvClass));
    return [pdvClass, { km: unknown ? null : oneDecimal(value.meters), completedVisits: value.completedVisits }];
  }));
}

/** Rotas de um Promotor no período, uma a uma e em ordem de data, com a mesma Revisão e o mesmo custo do resumo. */
export async function loadPromoterRoutes(
  db: D1Database, companyId: string, promoterId: string, period: { from: string; to: string }, provider: DistanceProvider, now: Date,
) {
  const regions = await db.prepare("SELECT id,time_zone FROM regions WHERE company_id=?1").bind(companyId).all<{ id: string; time_zone: string }>();
  const cutoffs = JSON.stringify(routeDayCutoffs(regions.results, now));
  const [{ settings }, transports, rows] = await Promise.all([
    loadRouteCostSettings(db, companyId), loadTransportByPromoter(db, companyId),
    loadRouteStops(db, companyId, period.from, period.to, cutoffs, { regionId: null, promoterId }),
  ]);
  return groupRoutes(rows).map((group) => {
    const estimate = estimateRouteKm(group.stops, provider);
    const cost = routeCost({ totalMeters: estimate.totalMeters, stopCount: group.stops.length, transport: transports.get(group.promoterId) ?? null, companyDefault: settings });
    return {
      routeDate: group.routeDate,
      closed: group.closed,
      stops: group.stops.length,
      km: estimate.totalMeters === null ? null : oneDecimal(estimate.totalMeters),
      missingStops: estimate.missing.length,
      fuel: cost?.kind === "fuel" ? cost.fuel : null,
      fare: cost?.kind === "fare" ? { legs: cost.legs, costCents: cost.costCents } : null,
      costNotice: cost?.kind === "none" ? cost.notice : null,
    };
  });
}

export async function loadPlannerSummary(
  db: D1Database, companyId: string, period: { from: string; to: string }, filters: SummaryFilters, provider: DistanceProvider, now: Date,
) {
  const regions = await db.prepare("SELECT id,time_zone FROM regions WHERE company_id=?1").bind(companyId).all<{ id: string; time_zone: string }>();
  const cutoffs = JSON.stringify(routeDayCutoffs(regions.results, now));
  const [{ settings }, frequency, transports] = await Promise.all([
    loadRouteCostSettings(db, companyId), loadFrequencySettings(db, companyId), loadTransportByPromoter(db, companyId),
  ]);
  const limitDays = frequency.settings.C;
  const [stopRows, visitClasses, classCVisits, pdvCounts, promoterCounts] = await Promise.all([
    loadRouteStops(db, companyId, period.from, period.to, cutoffs, filters),
    loadCompletedVisitClasses(db, companyId, period.from, period.to, cutoffs, filters),
    loadClassCVisits(db, companyId, period.from, period.to, limitDays, filters),
    loadPdvCoordinateCounts(db, companyId, filters.regionId),
    loadPromoterTransportCounts(db, companyId, filters.regionId),
  ]);

  const groups = groupRoutes(stopRows);
  const context: CostContext = { provider, transports, companyDefault: settings };
  const closed = groups.filter((group) => group.closed).reduce((bucket, group) => addRoute(bucket, group, context), emptyBucket());
  const planned = groups.filter((group) => !group.closed).reduce((bucket, group) => addRoute(bucket, group, context), emptyBucket());
  const flagged = classCAboveFrequency(classCVisits, limitDays, period);
  const completedVisits = visitClasses.length;

  return {
    period,
    filters,
    source: provider.source,
    calculatedAt: now.toISOString(),
    closed: {
      ...formatCosts(closed),
      completedVisits,
      kmPerCompletedVisit: kmPerCompletedVisit(closed.meters, completedVisits),
      byClass: formatByClass(kmByClass(closed.legs, visitClasses), closed),
    },
    planned: formatCosts(planned),
    costNotice: withoutCostNotice(totalCosts([...closed.costed, ...planned.costed]).withoutCost),
    classCAboveFrequency: {
      limitDays,
      totalPdvs: flagged.length,
      totalOccurrences: flagged.reduce((sum, item) => sum + item.count, 0),
      items: flagged.slice(0, MAX_LISTED_PDVS),
    },
    completeness: completeness({
      activePdvs: pdvCounts.active, pdvsWithCoordinates: pdvCounts.located,
      activePromoters: promoterCounts.active, promotersWithTransport: promoterCounts.registered,
    }),
    returnBasis: RETURN_BASIS,
  };
}
