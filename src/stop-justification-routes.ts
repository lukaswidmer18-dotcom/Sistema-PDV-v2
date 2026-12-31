/**
 * Rotas da Justificativa de PDV não visitado (tickets 05 item 10, 09 item 8, 29 item 11; src/stop-justification.ts, migration 0052).
 *
 *  POST /justifications               Promotor: `{ pdvId, routeDate, text, clientId? }` de parada de hoje ou dos 2 dias anteriores sem Visita completa;
 *                                     `clientId` (UUID do aparelho) torna o reenvio idempotente; a fila offline chega aqui pelo lote (`stop-justification`)
 *  GET  /justifications/mine          Promotor: as próprias, dos últimos dias
 *  GET  /justifications               Admin (Empresa) e Supervisor (só a Região dele): lista, `?state=PENDING|APPROVED|REJECTED`
 *  POST /justifications/:id/decision  Admin ou Supervisor da Região: `{ decision: "APPROVED"|"REJECTED", note? }`, uma vez só
 *
 * A Empresa, o Promotor e quem decide vêm da sessão, nunca do corpo.
 */
import { Hono } from "hono";
import type { Context } from "hono";
import { readJsonObject } from "./json-body";
import { HISTORY_SCAN_MAX, hasColumnView, readColumnView, viewPage } from "./column-view";
import { JUSTIFICATION_COLUMNS } from "./justification-columns";
import { LIST_PAGE_DEFAULT_SIZE, parseListPage } from "./list-page";
import { createJustification, decideJustification, listJustifications, listOwnJustifications } from "./stop-justification";
import { JUSTIFICATION_STATES, shiftIsoDate, type JustificationState } from "./stop-justification-rules";
import { localDateInTimeZone } from "./visit-domain";

export type JustificationEnv = { Bindings: object; Variables: { companyDb?: D1Database } };
export type JustificationActor = { id: string; company_id: string; role: string };

export interface JustificationRouteDeps<E extends JustificationEnv> {
  requireUser: (c: Context<E>) => Promise<JustificationActor | null>;
  operationDatabase: (c: Context<E>) => D1Database;
  roleIsAdmin: (role: never) => boolean;
  roleIsPromoter: (role: never) => boolean;
  /** Quando o fato aconteceu: o instante do registro da fila (lote do Worker) ou, em pedido direto, a chegada. O prazo de 2 dias vale por ele. */
  factInstant: (c: Context<E>) => { at: Date };
}

const PRIVATE = { "cache-control": "private, no-store" } as const;
/** Quantos dias para trás o app mostra as próprias Justificativas (cobre a janela de 2 dias mais a semana do Histórico). */
const OWN_WINDOW_DAYS = 10;

export function createJustificationRoutes<E extends JustificationEnv>(deps: JustificationRouteDeps<E>): Hono<E> {
  const routes = new Hono<E>();
  const isAdmin = (role: string) => (deps.roleIsAdmin as (role: string) => boolean)(role);
  const isPromoter = (role: string) => (deps.roleIsPromoter as (role: string) => boolean)(role);

  /** Admin vê a Empresa toda (`undefined`); Supervisor, só a Região dele; os outros perfis não decidem nem leem. */
  async function reviewScope(c: Context<E>, actor: JustificationActor): Promise<{ regionId?: string } | Response> {
    if (isAdmin(actor.role)) return {};
    if (actor.role !== "supervisor") return c.json({ error: "Sem permissão para as Justificativas" }, 403);
    const region = await deps.operationDatabase(c).prepare("SELECT region_id FROM users WHERE id=?1 AND company_id=?2 AND active=1")
      .bind(actor.id, actor.company_id).first<{ region_id: string | null }>();
    if (!region?.region_id) return c.json({ error: "Supervisor sem Região atribuída" }, 403);
    return { regionId: region.region_id };
  }

  routes.post("/justifications", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    if (!isPromoter(actor.role)) return c.json({ error: "Somente Promotores enviam Justificativa" }, 403);
    const body = await readJsonObject<{ pdvId?: unknown; routeDate?: unknown; text?: unknown; clientId?: unknown }>(c.req);
    if (!body) return c.json({ error: "Corpo da requisição inválido" }, 400);
    const result = await createJustification(deps.operationDatabase(c), actor, { pdvId: body.pdvId, routeDate: body.routeDate, text: body.text, clientId: body.clientId }, deps.factInstant(c).at);
    if (!result.ok) return c.json({ error: result.error, code: result.code }, result.status);
    if (result.duplicate) return c.json({ justification: result.justification, duplicate: true }, 200, PRIVATE);
    return c.json({ justification: result.justification }, 201, PRIVATE);
  });

  routes.get("/justifications/mine", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    if (!isPromoter(actor.role)) return c.json({ error: "Somente Promotores veem as próprias Justificativas" }, 403);
    const db = deps.operationDatabase(c);
    const region = await db.prepare("SELECT r.time_zone FROM users u JOIN regions r ON r.id=u.region_id AND r.company_id=u.company_id WHERE u.id=?1 AND u.company_id=?2")
      .bind(actor.id, actor.company_id).first<{ time_zone: string }>();
    const today = (region ? localDateInTimeZone(new Date(), region.time_zone) : null) ?? new Date().toISOString().slice(0, 10);
    return c.json({ justifications: await listOwnJustifications(db, actor, shiftIsoDate(today, -OWN_WINDOW_DAYS)) }, 200, PRIVATE);
  });

  routes.get("/justifications", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    const scope = await reviewScope(c, actor);
    if (scope instanceof Response) return scope;
    const stateParam = c.req.query("state");
    if (stateParam && !(JUSTIFICATION_STATES as readonly string[]).includes(stateParam)) return c.json({ error: "Situação inválida" }, 400);
    const paging = parseListPage((name) => c.req.query(name));
    if (!paging.ok) return c.json({ error: paging.error }, 400);
    const view = readColumnView((name) => c.req.query(name), JUSTIFICATION_COLUMNS);
    const filter = { regionId: scope.regionId, state: stateParam as JustificationState | undefined };
    if (!paging.request && !hasColumnView(view)) {
      return c.json({ justifications: await listJustifications(deps.operationDatabase(c), actor.company_id, filter) }, 200, PRIVATE);
    }
    const { page, pageSize } = paging.request ?? { page: 1, pageSize: LIST_PAGE_DEFAULT_SIZE };
    const all = await listJustifications(deps.operationDatabase(c), actor.company_id, { ...filter, limit: HISTORY_SCAN_MAX + 1 });
    const { rows: justifications, ...meta } = viewPage(all.slice(0, HISTORY_SCAN_MAX), JUSTIFICATION_COLUMNS, view, page, pageSize, all.length > HISTORY_SCAN_MAX);
    return c.json({ justifications, ...meta }, 200, PRIVATE);
  });

  routes.post("/justifications/:id/decision", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    const scope = await reviewScope(c, actor);
    if (scope instanceof Response) return scope;
    const body = await readJsonObject<{ decision?: unknown; note?: unknown }>(c.req);
    if (!body) return c.json({ error: "Corpo da requisição inválido" }, 400);
    const result = await decideJustification(deps.operationDatabase(c), actor, { id: c.req.param("id"), decision: body.decision, note: body.note, regionId: scope.regionId });
    if (!result.ok) return c.json({ error: result.error }, result.status);
    return c.json({ justification: result.justification }, 200, PRIVATE);
  });

  return routes;
}
