/**
 * Análise de uma Rota pelo Planejador (ticket 32; spec agentes-planejador-de-rotas, ficha 02; src/route-planner-analysis.ts).
 *
 *  GET /route-planner/routes/:routeId/analysis   só o Admin: km perna a perna, custo pelo transporte do Promotor da Rota (ficha 08), paradas sem coordenada
 *  GET /route-planner/summary?from=&to=&regionId=&promoterId=   só o Admin: resumo do período (ficha 03; src/route-planner-summary-service.ts)
 *  POST /route-planner/routes/:routeId/suggest-order   só o Admin: ordem de paradas mais curta, só sugestão (ficha 04; src/route-planner-order.ts)
 *
 * Só lê: nunca grava. Aplicar a ordem sugerida é `PUT /routes/:id/stops` com `origin: "planner"` (src/route-revision-routes.ts). A Empresa vem da sessão; Rota de outra Empresa, inexistente ou apagada responde o mesmo 404.
 * Revisão: Rota de dia fechado (no fuso da Região do Promotor) usa a última Revisão entregue ao Aparelho, a mesma da Cobertura;
 * sem entrega, ou de dia aberto, usa a vigente (a última). Tudo vem rotulado com a origem da distância ("estimativa").
 * Sem horas, sem salário e sem custo por Visita (ADR 0007).
 */
import { Hono } from "hono";
import type { Context } from "hono";
import { estimateRouteKm, StraightLineProvider, type AnalysisStop, type DistanceProvider } from "./route-planner-analysis";
import { outOfWayStops, shorterOrder } from "./route-planner-order";
import { loadRouteCostSettings } from "./route-cost-settings";
import { loadPromoterTransport, transportLabel } from "./promoter-transport";
import { routeCost } from "./route-planner-cost";
import { isRouteDayEditable } from "./route-revisions";
import { validateSummaryPeriod } from "./route-planner-summary";
import { loadPlannerSummary, SummaryTooLargeError, type SummaryFilters } from "./route-planner-summary-service";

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

const MAX_ID_LENGTH = 80;

/** Id de filtro opcional: ausente ou vazio vira null; texto longo demais é recusado. */
function optionalId(value: string | undefined): string | null | "invalid" {
  const text = value?.trim() ?? "";
  if (text === "") return null;
  return text.length > MAX_ID_LENGTH ? "invalid" : text;
}

async function filterExists(db: D1Database, companyId: string, filters: SummaryFilters): Promise<string | null> {
  if (filters.regionId) {
    const region = await db.prepare("SELECT 1 AS ok FROM regions WHERE id=?1 AND company_id=?2").bind(filters.regionId, companyId).first();
    if (!region) return "Região não encontrada";
  }
  if (filters.promoterId) {
    const promoter = await db.prepare("SELECT 1 AS ok FROM users WHERE id=?1 AND company_id=?2 AND role IN ('promotor','promotor_terceiro')").bind(filters.promoterId, companyId).first();
    if (!promoter) return "Promotor não encontrado";
  }
  return null;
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
    const [{ settings }, { transport }] = await Promise.all([
      loadRouteCostSettings(db, actor.company_id), loadPromoterTransport(db, actor.company_id, route.promoter_id),
    ]);
    const cost = routeCost({ totalMeters: estimate.totalMeters, stopCount: stops.length, transport, companyDefault: settings });
    const basis = cost?.kind === "fuel" ? cost.basis : transport ? "promotor" : null;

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
      outOfWay: outOfWayStops(stops, provider).map((item) => ({
        pdvId: item.pdvId, name: item.name, detourKm: oneDecimal(item.detourMeters), shareOfRoute: Math.round(item.shareOfRoute * 100) / 100,
      })),
      transport: { mode: transport?.mode ?? null, label: transport ? transportLabel(transport.mode) : null, basis },
      fuel: cost?.kind === "fuel" ? cost.fuel : null,
      fare: cost?.kind === "fare" ? { fareCents: cost.fareCents, legs: cost.legs, costCents: cost.costCents } : null,
      costNotice: cost?.kind === "none" ? cost.notice : null,
    }, 200, PRIVATE_HEADERS);
  });

  routes.post("/route-planner/routes/:routeId/suggest-order", async (c) => {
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
    const names = new Map(stops.map((stop) => [stop.pdvId, stop.name]));
    const named = (ids: readonly string[]) => ids.map((pdvId) => ({ pdvId, name: names.get(pdvId) ?? "" }));
    const result = shorterOrder(stops, provider);
    const blocked = applyBlock(route, now);

    return c.json({
      route: { id: route.id, routeDate: route.route_date, promoterId: route.promoter_id, promoterName: route.promoter_name },
      revision: { number: chosen.revision.revision_number, basis: chosen.basis },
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
    }, 200, PRIVATE_HEADERS);
  });

  routes.get("/route-planner/summary", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401, PRIVATE_HEADERS);
    if (actor.role !== "admin") return c.json({ error: "Somente o Admin usa o Planejador de Rotas" }, 403, PRIVATE_HEADERS);
    const period = validateSummaryPeriod(c.req.query("from"), c.req.query("to"));
    if (!period.ok) return c.json({ error: period.error }, 400, PRIVATE_HEADERS);
    const regionId = optionalId(c.req.query("regionId"));
    const promoterId = optionalId(c.req.query("promoterId"));
    if (regionId === "invalid" || promoterId === "invalid") return c.json({ error: "Filtro inválido" }, 400, PRIVATE_HEADERS);
    const filters: SummaryFilters = { regionId, promoterId };
    const db = deps.operationDatabase(c);
    const missing = await filterExists(db, actor.company_id, filters);
    if (missing) return c.json({ error: missing }, 404, PRIVATE_HEADERS);
    try {
      return c.json(await loadPlannerSummary(db, actor.company_id, { from: period.from, to: period.to }, filters, provider, clock()), 200, PRIVATE_HEADERS);
    } catch (error) {
      if (error instanceof SummaryTooLargeError) return c.json({ error: error.message }, 422, PRIVATE_HEADERS);
      throw error;
    }
  });

  return routes;
}
