/**
 * Rotas do Admin para o vínculo do Aparelho (tickets 15 e 24; migration 0031).
 *
 *  GET  /devices                         Promotores ativos da Empresa com Aparelho vinculado, pedido pendente e prazo de envio do antigo
 *  GET  /devices/users/:userId/history   histórico (vínculos, pedidos, liberações, desvínculos) com quem fez e quando
 *  POST /devices/requests/:id/grant      Liberação: o Aparelho do pedido passa a ser o vínculo; o antigo só envia pendências por 7 dias
 *  POST /devices/requests/:id/dismiss    recusa o pedido sem liberar
 *  POST /devices/users/:userId/unbind    desvincula (perda, roubo, desligamento); body opcional `{ keepPendingSync: boolean }`, padrão true
 *
 * Só Admin (da casa ou terceiro) da própria Empresa. A Empresa vem da sessão, nunca do corpo.
 * Recebe a autenticação por injeção, como as rotas de fotos, para ficar fora do caminho de index.ts.
 */
import { Hono } from "hono";
import type { Context } from "hono";
import { DEVICE_BOUND_ROLES } from "./device-binding";
import { restrictOtherSessions } from "./device-service";
import { dismissRequest, findBoundUser, findPendingRequest, grantRelease, isHashActiveForOtherUser, latestSyncDeadline, listDeviceEvents, listPromoterDevices, unbindDevice, type Actor } from "./device-storage";
import { readJsonObject } from "./json-body";

export type DeviceEnv = { Bindings: { DB: D1Database }; Variables: { companyDb?: D1Database } };
export type DeviceActor = { id: string; company_id: string; role: string; username: string; support_master_id?: string };

export interface DeviceRouteDeps<E extends DeviceEnv> {
  requireUser: (c: Context<E>) => Promise<DeviceActor | null>;
  operationDatabase: (c: Context<E>) => D1Database;
  roleIsAdmin: (role: never) => boolean;
}

const PRIVATE = { "cache-control": "private, no-store" } as const;

export function createDeviceRoutes<E extends DeviceEnv>(deps: DeviceRouteDeps<E>): Hono<E> {
  const routes = new Hono<E>();
  const isAdmin = (role: string) => (deps.roleIsAdmin as (role: string) => boolean)(role);
  const actorOf = (actor: DeviceActor): Actor => (actor.support_master_id ? { id: null, label: "Suporte Primor" } : { id: actor.id, label: actor.username });

  /** 401/403 padronizados; devolve o ator só para Admin. */
  async function adminOnly(c: Context<E>): Promise<DeviceActor | Response> {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    if (!isAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403);
    return actor;
  }

  routes.get("/devices", async (c) => {
    const actor = await adminOnly(c);
    if (actor instanceof Response) return actor;
    const promoters = await listPromoterDevices(deps.operationDatabase(c), actor.company_id, DEVICE_BOUND_ROLES);
    return c.json({ promoters }, 200, PRIVATE);
  });

  routes.get("/devices/users/:userId/history", async (c) => {
    const actor = await adminOnly(c);
    if (actor instanceof Response) return actor;
    const db = deps.operationDatabase(c);
    if (!(await findBoundUser(db, actor.company_id, c.req.param("userId"), DEVICE_BOUND_ROLES))) return c.json({ error: "Usuário não encontrado" }, 404);
    return c.json({ events: await listDeviceEvents(db, actor.company_id, c.req.param("userId")) }, 200, PRIVATE);
  });

  routes.post("/devices/requests/:id/grant", async (c) => {
    const actor = await adminOnly(c);
    if (actor instanceof Response) return actor;
    const db = deps.operationDatabase(c);
    const request = await findPendingRequest(db, actor.company_id, c.req.param("id"));
    if (!request) return c.json({ error: "Pedido de Liberação não encontrado ou já decidido" }, 404);
    if (!(await findBoundUser(db, actor.company_id, request.userId, DEVICE_BOUND_ROLES))) return c.json({ error: "Usuário não encontrado" }, 404);
    if (await isHashActiveForOtherUser(db, actor.company_id, request.userId, request.hash)) return c.json({ error: "Este Aparelho está vinculado a outro usuário. Desvincule-o dele antes de liberar.", code: "device_in_use" }, 409);
    try { await grantRelease(db, actor.company_id, request, actorOf(actor)); }
    catch { return c.json({ error: "Não foi possível liberar agora. Atualize a lista e tente de novo." }, 409); }
    const until = await latestSyncDeadline(db, actor.company_id, request.userId);
    await restrictOtherSessions(c.env.DB, request.userId, request.hash, until ?? "1970-01-01 00:00:00");
    return c.json({ ok: true, syncUntil: until }, 200, PRIVATE);
  });

  routes.post("/devices/requests/:id/dismiss", async (c) => {
    const actor = await adminOnly(c);
    if (actor instanceof Response) return actor;
    const db = deps.operationDatabase(c);
    const request = await findPendingRequest(db, actor.company_id, c.req.param("id"));
    if (!request) return c.json({ error: "Pedido de Liberação não encontrado ou já decidido" }, 404);
    await dismissRequest(db, actor.company_id, request, actorOf(actor));
    return c.json({ ok: true }, 200, PRIVATE);
  });

  routes.post("/devices/users/:userId/unbind", async (c) => {
    const actor = await adminOnly(c);
    if (actor instanceof Response) return actor;
    const body = await readJsonObject<{ keepPendingSync?: unknown }>(c.req) ?? {};
    if (body.keepPendingSync !== undefined && typeof body.keepPendingSync !== "boolean") return c.json({ error: "Opção de envio de pendências inválida" }, 400);
    const db = deps.operationDatabase(c);
    if (!(await findBoundUser(db, actor.company_id, c.req.param("userId"), DEVICE_BOUND_ROLES))) return c.json({ error: "Usuário não encontrado" }, 404);
    const result = await unbindDevice(db, actor.company_id, c.req.param("userId"), actorOf(actor), body.keepPendingSync !== false);
    if (!result) return c.json({ error: "Este usuário não tem Aparelho vinculado" }, 409);
    await restrictOtherSessions(c.env.DB, c.req.param("userId"), null, result.syncUntil);
    return c.json({ ok: true, syncUntil: result.syncUntil }, 200, PRIVATE);
  });

  return routes;
}
