/**
 * Análise de uma Rota pelo Planejador (ticket 32; spec agentes-planejador-de-rotas, ficha 02; src/route-planner-analysis.ts).
 *
 *  GET /route-planner/routes/:routeId/analysis   só o Admin: km perna a perna, custo pelo transporte do Promotor da Rota (ficha 08), paradas sem coordenada
 *  GET /route-planner/summary?from=&to=&regionId=&promoterId=   só o Admin: resumo do período (ficha 03; src/route-planner-summary-service.ts)
 *  GET /route-planner/sweep?date=   só o Admin: o que precisa de atenção em cada Rota do dia (ficha 03; src/route-planner-sweep-service.ts)
 *  POST /route-planner/routes/:routeId/suggest-order   só o Admin: ordem de paradas mais curta, só sugestão (ficha 04; src/route-planner-order.ts)
 *
 * Só lê: nunca grava. Aplicar a ordem sugerida é `PUT /routes/:id/stops` com `origin: "planner"` (src/route-revision-routes.ts). A Empresa vem da sessão; Rota de outra Empresa, inexistente ou apagada responde o mesmo 404.
 * A leitura e a escolha da Revisão ficam em src/route-planner-analysis-service.ts. Tudo vem rotulado com a origem da distância ("estimativa").
 * Sem horas, sem salário e sem custo por Visita (ADR 0007).
 */
import { Hono } from "hono";
import type { Context } from "hono";
import { StraightLineProvider, type DistanceProvider } from "./route-planner-analysis";
import { loadOrderSuggestion, loadRouteAnalysis } from "./route-planner-analysis-service";
import { validateSummaryPeriod } from "./route-planner-summary";
import { loadPlannerSummary, SummaryTooLargeError, type SummaryFilters } from "./route-planner-summary-service";
import { loadDaySweep } from "./route-planner-sweep-service";
import { isRealCalendarDate } from "./visit-domain";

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
    const analysis = await loadRouteAnalysis(deps.operationDatabase(c), actor.company_id, c.req.param("routeId"), provider, clock());
    if (!analysis) return c.json({ error: "Rota não encontrada" }, 404, PRIVATE_HEADERS);
    const { stops: _stops, ...body } = analysis;
    return c.json(body, 200, PRIVATE_HEADERS);
  });

  routes.post("/route-planner/routes/:routeId/suggest-order", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401, PRIVATE_HEADERS);
    if (actor.role !== "admin") return c.json({ error: "Somente o Admin usa o Planejador de Rotas" }, 403, PRIVATE_HEADERS);
    const order = await loadOrderSuggestion(deps.operationDatabase(c), actor.company_id, c.req.param("routeId"), provider, clock());
    if (!order) return c.json({ error: "Rota não encontrada" }, 404, PRIVATE_HEADERS);
    return c.json(order, 200, PRIVATE_HEADERS);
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

  routes.get("/route-planner/sweep", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401, PRIVATE_HEADERS);
    if (actor.role !== "admin") return c.json({ error: "Somente o Admin usa o Planejador de Rotas" }, 403, PRIVATE_HEADERS);
    const date = c.req.query("date") ?? "";
    if (!isRealCalendarDate(date)) return c.json({ error: "Informe uma data real no formato aaaa-mm-dd" }, 400, PRIVATE_HEADERS);
    try {
      return c.json(await loadDaySweep(deps.operationDatabase(c), actor.company_id, date, provider, clock()), 200, PRIVATE_HEADERS);
    } catch (error) {
      if (error instanceof SummaryTooLargeError) return c.json({ error: error.message }, 422, PRIVATE_HEADERS);
      throw error;
    }
  });

  return routes;
}
