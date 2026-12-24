/**
 * Análise e ordem sugerida de uma Rota do Planejador (fichas 02 e 04): só leitura, usada pela API e pelas ferramentas da conversa.
 * Revisão: Rota de dia fechado (no fuso da Região do Promotor) usa a última Revisão entregue ao Aparelho, a mesma da Cobertura;
 * sem entrega, ou de dia aberto, usa a vigente (a última). Rota de outra Empresa, inexistente ou apagada devolve nulo.
 */
import { estimateRouteKm, type AnalysisStop, type DistanceProvider } from "./route-planner-analysis";
import { outOfWayStops, shorterOrder } from "./route-planner-order";
import { loadRouteCostSettings } from "./route-cost-settings";
import { loadPromoterTransport, transportLabel } from "./promoter-transport";
import { routeCost } from "./route-planner-cost";
import { isRouteDayEditable } from "./route-revisions";

type RouteRow = { id: string; route_date: string; promoter_id: string; promoter_name: string | null; time_zone: string | null };
type RevisionRow = { id: string; revision_number: number };
type StopRow = { pdv_id: string; name: string; latitude: number | null; longitude: number | null };

export type RevisionBasis = "entregue" | "vigente";

const oneDecimal = (meters: number) => Math.round(meters / 100) / 10;

async function loadRoute(db: D1Database, companyId: string, routeId: string): Promise<RouteRow | null> {
  return db.prepare(`SELECT r.id,r.route_date,r.promoter_id,u.username AS promoter_name,rg.time_zone
    FROM routes r LEFT JOIN users u ON u.id=r.promoter_id AND u.company_id=r.company_id
    LEFT JOIN regions rg ON rg.id=u.region_id AND rg.company_id=r.company_id
    WHERE r.id=?1 AND r.company_id=?2 AND r.deleted_at IS NULL`).bind(routeId, companyId).first<RouteRow>();
}

/** Rota fechada com entrega: a última entregue. Todo o resto: a última Revisão. */
async function chooseRevision(db: D1Database, companyId: string, route: RouteRow, now: Date): Promise<{ revision: RevisionRow; basis: RevisionBasis } | null> {
  const closed = route.time_zone !== null && !isRouteDayEditable(route.route_date, route.time_zone, now);
  if (closed) {
    const delivered = await db.prepare(`SELECT rv.id,rv.revision_number FROM route_revision_deliveries d JOIN route_revisions rv ON rv.id=d.revision_id
      WHERE d.route_id=?1 AND d.company_id=?2 ORDER BY rv.revision_number DESC LIMIT 1`).bind(route.id, companyId).first<RevisionRow>();
    if (delivered) return { revision: delivered, basis: "entregue" };
  }
  const current = await db.prepare("SELECT id,revision_number FROM route_revisions WHERE route_id=?1 AND company_id=?2 ORDER BY revision_number DESC LIMIT 1")
    .bind(route.id, companyId).first<RevisionRow>();
  return current ? { revision: current, basis: "vigente" } : null;
}

async function loadStops(db: D1Database, companyId: string, revisionId: string): Promise<AnalysisStop[]> {
  const rows = await db.prepare(`SELECT p.id AS pdv_id,p.name,p.latitude,p.longitude
    FROM route_revisions rv JOIN json_each(rv.stops_json) je JOIN pdvs p ON p.id=je.value AND p.company_id=?2
    WHERE rv.id=?1 AND rv.company_id=?2 ORDER BY je.key`).bind(revisionId, companyId).all<StopRow>();
  return rows.results.map((row) => ({ pdvId: row.pdv_id, name: row.name, latitude: row.latitude, longitude: row.longitude }));
}

/** Aplicar usa a edição de Rota: só de hoje em diante, no dia local da Região do Promotor, e só com Região ativa. */
function applyBlock(route: RouteRow, now: Date): string | null {
  if (!route.time_zone) return "O Promotor da Rota não tem Região ativa";
  if (!isRouteDayEditable(route.route_date, route.time_zone, now)) return "Dia fechado: só dá para aplicar a ordem em Rota de hoje em diante";
  return null;
}

async function loadRevisionedRoute(db: D1Database, companyId: string, routeId: string, now: Date) {
  const route = await loadRoute(db, companyId, routeId);
  if (!route) return null;
  const chosen = await chooseRevision(db, companyId, route, now);
  if (!chosen) return null;
  return {
    route,
    head: {
      route: { id: route.id, routeDate: route.route_date, promoterId: route.promoter_id, promoterName: route.promoter_name },
      revision: { number: chosen.revision.revision_number, basis: chosen.basis },
    },
    stops: await loadStops(db, companyId, chosen.revision.id),
  };
}

export async function loadRouteAnalysis(db: D1Database, companyId: string, routeId: string, provider: DistanceProvider, now: Date) {
  const loaded = await loadRevisionedRoute(db, companyId, routeId, now);
  if (!loaded) return null;
  const { route, head, stops } = loaded;
  const estimate = estimateRouteKm(stops, provider);
  const [{ settings }, { transport }] = await Promise.all([
    loadRouteCostSettings(db, companyId), loadPromoterTransport(db, companyId, route.promoter_id),
  ]);
  const cost = routeCost({ totalMeters: estimate.totalMeters, stopCount: stops.length, transport, companyDefault: settings });
  const basis = cost?.kind === "fuel" ? cost.basis : transport ? "promotor" as const : null;

  return {
    ...head,
    source: estimate.source,
    calculatedAt: now.toISOString(),
    totalKm: estimate.totalMeters === null ? null : oneDecimal(estimate.totalMeters),
    legs: estimate.legs.map((leg) => ({
      fromPdvId: leg.fromPdvId, toPdvId: leg.toPdvId, fromName: leg.fromName, toName: leg.toName, km: oneDecimal(leg.meters),
    })),
    stops: stops.map((stop) => ({ pdvId: stop.pdvId, name: stop.name })),
    partial: estimate.partial,
    missing: estimate.missing,
    reason: estimate.reason,
    outOfWay: outOfWayStops(stops, provider).map((item) => ({
      pdvId: item.pdvId, name: item.name, detourKm: oneDecimal(item.detourMeters), shareOfRoute: Math.round(item.shareOfRoute * 100) / 100,
    })),
    transport: { mode: transport?.mode ?? null, label: transport ? transportLabel(transport.mode) : null, basis },
    fuel: cost?.kind === "fuel" ? cost.fuel : null,
    fare: cost?.kind === "fare" ? { fareCents: cost.fareCents, legs: cost.legs, costCents: cost.costCents } : null,
    costNotice: cost?.kind === "none" ? cost.notice : null,
  };
}

/** Ordem de paradas mais curta, só sugestão. Aplicar é a edição de Rota que já existe. */
export async function loadOrderSuggestion(db: D1Database, companyId: string, routeId: string, provider: DistanceProvider, now: Date) {
  const loaded = await loadRevisionedRoute(db, companyId, routeId, now);
  if (!loaded) return null;
  const { route, head, stops } = loaded;
  const names = new Map(stops.map((stop) => [stop.pdvId, stop.name]));
  const named = (ids: readonly string[]) => ids.map((pdvId) => ({ pdvId, name: names.get(pdvId) ?? "" }));
  const result = shorterOrder(stops, provider);
  const blocked = applyBlock(route, now);

  return {
    ...head,
    source: result.source,
    calculatedAt: now.toISOString(),
    suggested: result.suggested,
    reason: result.reason,
    current: { order: named(result.currentOrder), km: result.currentMeters === null ? null : oneDecimal(result.currentMeters) },
    proposed: { order: named(result.suggestedOrder), km: result.suggestedMeters === null ? null : oneDecimal(result.suggestedMeters) },
    savedKm: oneDecimal(result.savedMeters),
    partial: result.partial,
    missing: result.missing,
    canApply: result.suggested && blocked === null,
    applyBlockedReason: blocked,
  };
}
