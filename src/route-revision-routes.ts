/**
 * Edição da Rota e histórico de revisões (spec rotas-nota-e-importacao, ticket 01).
 *
 *  PUT /routes/:id/stops       Admin troca a lista de PDVs de uma Rota de hoje ou futura (incluir, retirar, reordenar); gera uma revisão
 *                              (`origin: "planner"` marca a revisão como vinda do Planejador de Rotas; sem `origin`, é edição manual)
 *  GET /routes/:id/revisions   Admin (Empresa toda) e Supervisor (Rotas da Região dele) leem o histórico de revisões
 *  GET /routes/:id/deletion-impact   Admin vê o que muda ao apagar a Rota (ticket 10)
 *  DELETE /routes/:id          Admin apaga a Rota de hoje ou futura, com motivo e confirmação; esconde com trilha, nunca remove linha
 *
 * Promotor e Diretoria recebem 403 e não veem histórico. Rota de outra Empresa (ou, para o Supervisor, de outra Região) é "não encontrada".
 * Dia fechado é travado para todos. A Empresa vem sempre da sessão.
 */
import { Hono } from "hono";
import type { Context } from "hono";
import { activePdvOrder, editStatements, isRouteDayEditable, loadRevisionHistory, MAX_ROUTE_STOPS, type EditableStop, type RouteRevisionSource } from "./route-revisions";
import { supervisorRegion } from "./review-queue";
import { selectIn } from "./import-plan";
import { deletionReasonOk, deletionStatements, DELETION_REASON_MAX, DELETION_REASON_MIN, loadDeletionImpact } from "./route-deletion";
import { routeBuildRefusal } from "./route-builder-policy";

export type RouteRevisionEnv = { Bindings: object; Variables: { companyDb?: D1Database } };
export type RouteRevisionActor = { id: string; company_id: string; role: string };

export interface RouteRevisionDeps<E extends RouteRevisionEnv> {
  requireUser: (c: Context<E>) => Promise<RouteRevisionActor | null>;
  operationDatabase: (c: Context<E>) => D1Database;
  roleIsAdmin: (role: never) => boolean;
}

type RouteRow = { id: string; promoter_id: string; promoter_name: string; route_date: string; region_id: string | null; time_zone: string | null; deleted_at: string | null };

const PRIVATE = { "cache-control": "private, no-store" } as const;

async function loadRoute(db: D1Database, companyId: string, routeId: string): Promise<RouteRow | null> {
  return db.prepare(`SELECT r.id,r.promoter_id,u.username AS promoter_name,r.route_date,r.deleted_at,u.region_id,region.time_zone
    FROM routes r JOIN users u ON u.id=r.promoter_id AND u.company_id=r.company_id
    LEFT JOIN regions region ON region.id=u.region_id AND region.company_id=u.company_id
    WHERE r.id=?1 AND r.company_id=?2`).bind(routeId, companyId).first<RouteRow>();
}

export function createRouteRevisionRoutes<E extends RouteRevisionEnv>(deps: RouteRevisionDeps<E>): Hono<E> {
  const routes = new Hono<E>();
  const isAdmin = (role: string) => (deps.roleIsAdmin as (role: string) => boolean)(role);

  /** Quem altera Rota: Admin da casa, ou Admin terceiro quando o Admin da casa liberou (src/route-builder-policy.ts). */
  async function buildDenied(c: Context<E>, actor: RouteRevisionActor): Promise<Response | null> {
    const refusal = await routeBuildRefusal(deps.operationDatabase(c), actor);
    return refusal ? c.json(refusal, 403) : null;
  }

  routes.put("/routes/:id/stops", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    const denied = await buildDenied(c, actor);
    if (denied) return denied;
    const db = deps.operationDatabase(c);
    const route = await loadRoute(db, actor.company_id, c.req.param("id"));
    if (!route) return c.json({ error: "Rota não encontrada" }, 404);
    if (route.deleted_at) return c.json({ error: "Esta Rota foi apagada. Crie a Rota de novo para esse Promotor e essa data", code: "route_deleted" }, 409);
    let body: { pdvIds?: unknown; origin?: unknown };
    try { body = await c.req.json(); } catch { return c.json({ error: "Corpo da requisição inválido" }, 400); }
    if (body.origin !== undefined && body.origin !== "planner") return c.json({ error: "Origem da edição inválida" }, 400);
    const revisionSource: RouteRevisionSource = body.origin === "planner" ? "planner" : "manual_edit";
    const desired = Array.isArray(body.pdvIds) ? body.pdvIds.filter((id): id is string => typeof id === "string" && id.length > 0 && id.length <= 80) : null;
    if (!desired || desired.length !== (body.pdvIds as unknown[]).length) return c.json({ error: "Informe a lista de PDVs da Rota" }, 400);
    if (!desired.length) return c.json({ error: "A Rota precisa de pelo menos um PDV" }, 422);
    if (desired.length > MAX_ROUTE_STOPS) return c.json({ error: `A Rota aceita no máximo ${MAX_ROUTE_STOPS} PDVs` }, 422);
    if (new Set(desired).size !== desired.length) return c.json({ error: "A Rota não pode repetir PDVs" }, 422);
    if (!route.region_id || !route.time_zone) return c.json({ error: "O Promotor da Rota não tem Região ativa" }, 409);
    if (!isRouteDayEditable(route.route_date, route.time_zone, new Date())) {
      return c.json({ error: "Dia fechado: a Rota só pode ser editada de hoje em diante, no dia local da Região do Promotor", code: "route_day_closed" }, 409);
    }

    const stopRows = await db.prepare("SELECT id,pdv_id,order_index,removed_at FROM route_stops WHERE route_id=?1").bind(route.id).all<EditableStop>();
    const current = stopRows.results;
    const currentOrder = activePdvOrder(current);
    const incoming = desired.filter((id) => !currentOrder.includes(id));
    // O D1 aceita 100 parâmetros por consulta: as listas vão em pedaços.
    const pdvRows = await selectIn<{ id: string; name: string; active: number; region_id: string | null }>(db, (marks) => `SELECT id,name,active,region_id FROM pdvs WHERE company_id=? AND id IN (${marks})`, [actor.company_id], desired);
    const pdvById = new Map(pdvRows.map((pdv) => [pdv.id, pdv]));
    for (const id of desired) {
      const pdv = pdvById.get(id);
      if (!pdv) return c.json({ error: "Há PDV inexistente ou de outra Empresa" }, 422);
      if (!pdv.active) return c.json({ error: `O PDV "${pdv.name}" está inativo e não pode estar na Rota` }, 422);
      if (pdv.region_id !== route.region_id) return c.json({ error: `O PDV "${pdv.name}" não pertence à Região do Promotor` }, 422);
    }
    if (currentOrder.length === desired.length && currentOrder.every((id, index) => id === desired[index])) {
      return c.json({ ok: true, changed: false, warnings: [] }, 200, PRIVATE);
    }

    // Aviso, não bloqueio: o mesmo PDV pode estar na Rota de outro Promotor no mesmo dia, e cada entrada conta no Promotor dela.
    const elsewhere = await selectIn<{ pdv_id: string; promoter_name: string }>(db, (marks) => `SELECT rs.pdv_id AS pdv_id,u.username AS promoter_name FROM route_stops rs JOIN routes r ON r.id=rs.route_id JOIN users u ON u.id=r.promoter_id
      WHERE r.company_id=? AND r.route_date=? AND r.promoter_id<>? AND rs.removed_at IS NULL AND rs.pdv_id IN (${marks})`, [actor.company_id, route.route_date, route.promoter_id], incoming);
    const warnings = elsewhere.map((row) => `O PDV "${pdvById.get(row.pdv_id)?.name ?? ""}" também está na Rota de ${row.promoter_name} neste dia.`);

    try {
      await db.batch(editStatements(db, route.id, actor.id, current, desired, revisionSource));
    } catch {
      return c.json({ error: "Não foi possível salvar a Rota. Tente de novo" }, 409);
    }
    return c.json({ ok: true, changed: true, warnings }, 200, PRIVATE);
  });

  /** Admin e Rota de hoje em diante: a mesma porta das duas chamadas de apagar. Devolve a Rota ou a resposta de recusa. */
  async function loadDeletableRoute(c: Context<E>, actor: RouteRevisionActor) {
    const db = deps.operationDatabase(c);
    const route = await loadRoute(db, actor.company_id, c.req.param("id") ?? "");
    if (!route || route.deleted_at) return { refusal: c.json({ error: "Rota não encontrada" }, 404) };
    if (!route.time_zone) return { refusal: c.json({ error: "O Promotor da Rota não tem Região ativa" }, 409) };
    if (!isRouteDayEditable(route.route_date, route.time_zone, new Date())) {
      return { refusal: c.json({ error: "Dia fechado: a Rota só pode ser apagada de hoje em diante, no dia local da Região do Promotor", code: "route_day_closed" }, 409) };
    }
    return { route, db };
  }

  routes.get("/routes/:id/deletion-impact", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    const denied = await buildDenied(c, actor);
    if (denied) return denied;
    const loaded = await loadDeletableRoute(c, actor);
    if (!loaded.route) return loaded.refusal;
    const impact = await loadDeletionImpact(loaded.db, actor.company_id, loaded.route.id);
    return c.json({ route: { id: loaded.route.id, promoterName: loaded.route.promoter_name, routeDate: loaded.route.route_date }, ...impact }, 200, PRIVATE);
  });

  routes.delete("/routes/:id", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    const denied = await buildDenied(c, actor);
    if (denied) return denied;
    const loaded = await loadDeletableRoute(c, actor);
    if (!loaded.route) return loaded.refusal;
    let body: { reason?: unknown; confirm?: unknown };
    try { body = await c.req.json(); } catch { return c.json({ error: "Corpo da requisição inválido" }, 400); }
    const reason = typeof body.reason === "string" ? body.reason.trim() : "";
    // Sem confirmação e sem motivo nada muda: o Admin precisa ter visto o que muda (GET /routes/:id/deletion-impact).
    if (body.confirm !== true) return c.json({ error: "Confirme a exclusão depois de ver o que muda", code: "confirmation_required" }, 422);
    if (!deletionReasonOk(reason)) return c.json({ error: `Informe o motivo, de ${DELETION_REASON_MIN} a ${DELETION_REASON_MAX} caracteres`, code: "reason_required" }, 422);
    try {
      await loaded.db.batch(deletionStatements(loaded.db, loaded.route.id, actor.id, reason));
    } catch {
      return c.json({ error: "Não foi possível apagar a Rota. Tente de novo" }, 409);
    }
    return c.json({ ok: true }, 200, PRIVATE);
  });

  routes.get("/routes/:id/revisions", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    const admin = isAdmin(actor.role);
    if (!admin && actor.role !== "supervisor") return c.json({ error: "Sem permissão" }, 403);
    const db = deps.operationDatabase(c);
    const route = await loadRoute(db, actor.company_id, c.req.param("id"));
    if (!route) return c.json({ error: "Rota não encontrada" }, 404);
    if (!admin) {
      const region = await supervisorRegion(db, actor.id, actor.company_id);
      if (!region) return c.json({ error: "Supervisor sem Região ativa" }, 403);
      if (route.region_id !== region) return c.json({ error: "Rota não encontrada" }, 404);
    }
    const revisions = await loadRevisionHistory(db, actor.company_id, route.id);
    return c.json({ route: { id: route.id, promoterName: route.promoter_name, routeDate: route.route_date }, revisions }, 200, PRIVATE);
  });

  return routes;
}
