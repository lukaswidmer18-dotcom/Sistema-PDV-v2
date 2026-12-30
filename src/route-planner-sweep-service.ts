/**
 * Varredura das Rotas de um dia (spec agentes-planejador-de-rotas, ficha 03): o que precisa de atenção em cada uma.
 * Só lê, em poucas consultas (nunca uma por Rota). Ordem alfabética, sem km total por Promotor e sem ordenar por número (ADR 0007).
 */
import { loadTransportByPromoter } from "./promoter-transport";
import { routeDayCutoffs } from "./performance-domain";
import type { DistanceProvider } from "./route-planner-analysis";
import { marksCover, type DayOffMarkRange } from "./route-day-off-domain";
import { outOfWayStops, shorterOrder } from "./route-planner-order";
import { groupRoutes, loadRouteStops, type RouteGroup } from "./route-planner-summary-service";

const oneDecimal = (meters: number) => Math.round(meters / 100) / 10;
const byName = (a: string, b: string) => a.localeCompare(b, "pt-BR");

type PromoterRow = { id: string; name: string; active: number; region_id: string | null };

function attentionOf(group: RouteGroup, provider: DistanceProvider) {
  const order = shorterOrder(group.stops, provider);
  return {
    stops: group.stops.length,
    missingCoordinates: order.missing.map((stop) => stop.name),
    outOfWay: outOfWayStops(group.stops, provider).map((stop) => ({ name: stop.name, detourKm: oneDecimal(stop.detourMeters) })),
    savableKm: order.suggested ? oneDecimal(order.savedMeters) : null,
  };
}

export async function loadDaySweep(db: D1Database, companyId: string, date: string, provider: DistanceProvider, now: Date) {
  const [regions, promoters, transports, marks] = await Promise.all([
    db.prepare("SELECT id,time_zone FROM regions WHERE company_id=?1").bind(companyId).all<{ id: string; time_zone: string }>(),
    db.prepare("SELECT id,username AS name,active,region_id FROM users WHERE company_id=?1 AND role IN ('promotor','promotor_terceiro')").bind(companyId).all<PromoterRow>(),
    loadTransportByPromoter(db, companyId),
    db.prepare("SELECT scope,promoter_id,region_id,start_date,end_date,removed_from FROM route_day_offs WHERE company_id=?1 AND start_date<=?2 AND end_date>=?2")
      .bind(companyId, date).all<DayOffMarkRange>(),
  ]);
  const cutoffs = JSON.stringify(routeDayCutoffs(regions.results, now));
  const groups = groupRoutes(await loadRouteStops(db, companyId, date, date, cutoffs, { regionId: null, promoterId: null }));
  const names = new Map(promoters.results.map((promoter) => [promoter.id, promoter.name]));
  const routed = new Set(groups.map((group) => group.promoterId));
  const idle = promoters.results.filter((promoter) => promoter.active === 1 && !routed.has(promoter.id))
    .map((promoter) => ({ name: promoter.name, dayOff: marksCover(marks.results, promoter, date) }));
  const namesOf = (dayOff: boolean) => idle.filter((promoter) => promoter.dayOff === dayOff).map((promoter) => promoter.name).sort(byName);

  return {
    date,
    source: provider.source,
    calculatedAt: now.toISOString(),
    routes: groups.map((group) => ({
      promoterId: group.promoterId,
      name: names.get(group.promoterId) ?? "Promotor",
      routeId: group.routeId,
      ...attentionOf(group, provider),
      missingTransport: !transports.has(group.promoterId),
    })).sort((a, b) => byName(a.name, b.name)),
    withoutRoute: namesOf(false),
    dayOff: namesOf(true),
  };
}
