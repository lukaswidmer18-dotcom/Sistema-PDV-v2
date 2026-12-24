/**
 * Análise de uma Rota pelo Planejador (ticket 32; spec agentes-planejador-de-rotas, ficha 02; src/route-planner-analysis.ts).
 *
 *  GET /route-planner/routes/:routeId/analysis   só o Admin: km perna a perna, combustível, paradas sem coordenada
 *
 * Só lê: nunca grava. A Empresa vem da sessão; Rota de outra Empresa, inexistente ou apagada responde o mesmo 404.
 * Revisão: Rota de dia fechado (no fuso da Região do Promotor) usa a última Revisão entregue ao Aparelho, a mesma da Cobertura;
 * sem entrega, ou de dia aberto, usa a vigente (a última). Tudo vem rotulado com a origem da distância ("estimativa").
 * Sem horas, sem salário e sem custo por Visita (ADR 0007).
 */
import { Hono } from "hono";
import type { Context } from "hono";
import { estimateRouteKm, fuelCost, StraightLineProvider, type AnalysisStop, type DistanceProvider } from "./route-planner-analysis";
import { loadRouteCostSettings } from "./route-cost-settings";
import { isRouteDayEditable } from "./route-revisions";

export type RoutePlannerEnv = { Bindings: object; Variables: { companyDb?: D1Database } };
export type RoutePlannerActor = { id: string; company_id: string; role: string };

export interface RoutePlannerDeps<E extends RoutePlannerEnv> {
  requireUser: (c: Context<E>) => Promise<RoutePlannerActor | null>;
  operationDatabase: (c: Context<E>) => D1Database;
  /** Provedor de distância. Padrão: a estimativa própria (linha reta × 1,3). */
  distanceProvider?: DistanceProvider;
  now?: () => Date;
}

const PRIVATE_HEADERS = { "cache-control": "private, no-store", "x-content-type-options": "nosniff" } as const;
const FUEL_NOTICE = "combustível não calculado: cadastre preço e consumo";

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

export function createRoutePlannerRoutes<E extends RoutePlannerEnv>(deps: RoutePlannerDeps<E>): Hono<E> {
  const routes = new Hono<E>();
  const provider = deps.distanceProvider ?? new StraightLineProvider();
  const clock = deps.now ?? (() => new Date());

  routes.get("/route-planner/routes/:routeId/analysis", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401, PRIVATE_HEADERS);
    if (actor.role !== "admin") return c.json({ error: "Somente o Admin usa o Planejador de Rotas" }, 403, PRIVATE_HEADERS);
    const db = deps.operationDatabase(c);
    const now = clock();
    const route = await loadRoute(db, actor.company_id, c.req.param("routeId"));
    if (!route) return c.json({ error: "Rota não encontrada" }, 404, PRIVATE_HEADERS);
    const chosen = await chooseRevision(db, actor.company_id, route, now);
    if (!chosen) return c.json({ error: "Rota não encontrada" }, 404, PRIVATE_HEADERS);

    const stops = await loadStops(db, actor.company_id, chosen.revision.id);
    const estimate = estimateRouteKm(stops, provider);
    const { settings } = await loadRouteCostSettings(db, actor.company_id);
    const fuel = estimate.totalMeters !== null && settings ? fuelCost(estimate.totalMeters, settings) : null;

    return c.json({
      route: { id: route.id, routeDate: route.route_date, promoterId: route.promoter_id, promoterName: route.promoter_name },
      revision: { number: chosen.revision.revision_number, basis: chosen.basis },
      source: estimate.source,
      calculatedAt: now.toISOString(),
      totalKm: estimate.totalMeters === null ? null : oneDecimal(estimate.totalMeters),
      legs: estimate.legs.map((leg) => ({
        fromPdvId: leg.fromPdvId, toPdvId: leg.toPdvId, fromName: leg.fromName, toName: leg.toName, km: oneDecimal(leg.meters),
      })),
      partial: estimate.partial,
      missing: estimate.missing,
      reason: estimate.reason,
      fuel,
      fuelNotice: estimate.totalMeters !== null && !settings ? FUEL_NOTICE : null,
    }, 200, PRIVATE_HEADERS);
  });

  return routes;
}
