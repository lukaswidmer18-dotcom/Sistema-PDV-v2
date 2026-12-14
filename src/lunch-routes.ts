/**
 * Rotas do Almoço opcional (spec acesso-e-termo, ticket 05; src/lunch.ts, migration 0038).
 *
 *  POST /journeys/lunch/leave        Promotor: sai para o almoço (Jornada aberta, sem Visita em andamento, opção ligada)
 *  POST /journeys/lunch/return       Promotor: registra o retorno do Almoço aberto
 *  GET  /lunches                     Admin (Empresa) e Supervisor (só a própria Região): Almoços com os comentários
 *  POST /lunches/:id/comments        Admin: comentário com trilha `{ comment }`; os horários nunca mudam
 *  GET  /master/companies/:id/lunch  Master: a opção da Empresa
 *  PUT  /master/companies/:id/lunch  Master: liga ou desliga `{ enabled: boolean }`
 *
 * A Empresa e o Promotor vêm da sessão, nunca do corpo. O corpo de saída e retorno é ignorado: o servidor grava só o próprio relógio.
 * Recebe a autenticação por injeção, como as rotas do Termo de ciência.
 */
import { Hono } from "hono";
import type { Context } from "hono";
import { addLunchComment, isLunchEnabled, LUNCH_REFUSALS, leaveForLunch, listLunches, returnFromLunch, setLunchEnabled, validateLunchComment } from "./lunch";
import { readJsonObject } from "./json-body";

export type LunchEnv = { Bindings: { DB: D1Database }; Variables: { companyDb?: D1Database } };
export type LunchActor = { id: string; company_id: string; role: string; username: string; support_master_id?: string | null };

export interface LunchRouteDeps<E extends LunchEnv> {
  requireUser: (c: Context<E>) => Promise<LunchActor | null>;
  operationDatabase: (c: Context<E>) => D1Database;
  roleIsAdmin: (role: never) => boolean;
  roleIsPromoter: (role: never) => boolean;
  requireMaster: (c: Context<E>) => Promise<{ id: string; username: string } | null>;
  /** Banco operacional de uma Empresa escolhida pelo Master; lança se a Empresa não tem banco provisionado. */
  companyDatabase: (c: Context<E>, companyId: string) => Promise<D1Database>;
  audit: (c: Context<E>, masterId: string, action: string, options: { customerId?: string; companyId?: string; detail?: string }) => Promise<void>;
}

const PRIVATE = { "cache-control": "private, no-store" } as const;

export function createLunchRoutes<E extends LunchEnv>(deps: LunchRouteDeps<E>): Hono<E> {
  const routes = new Hono<E>();
  const isAdmin = (role: string) => (deps.roleIsAdmin as (role: string) => boolean)(role);
  const isPromoter = (role: string) => (deps.roleIsPromoter as (role: string) => boolean)(role);

  async function openJourneyId(db: D1Database, actor: LunchActor): Promise<string | null> {
    const row = await db.prepare("SELECT id FROM journeys WHERE company_id=?1 AND promoter_id=?2 AND ended_at IS NULL LIMIT 1")
      .bind(actor.company_id, actor.id).first<{ id: string }>();
    return row?.id ?? null;
  }

  routes.post("/journeys/lunch/leave", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    if (!isPromoter(actor.role)) return c.json({ error: "Somente Promotores registram o Almoço" }, 403);
    const db = deps.operationDatabase(c);
    const journeyId = await openJourneyId(db, actor);
    if (!journeyId) {
      const refusal = !await isLunchEnabled(db, actor.company_id) ? LUNCH_REFUSALS.disabled : LUNCH_REFUSALS.no_journey;
      return c.json({ error: refusal.error, code: refusal.code }, 409);
    }
    const result = await leaveForLunch(db, actor.company_id, actor.id, journeyId);
    if (!result.ok) { const refusal = LUNCH_REFUSALS[result.reason]; return c.json({ error: refusal.error, code: refusal.code }, 409); }
    return c.json({ lunch: result.lunch }, 201, PRIVATE);
  });

  routes.post("/journeys/lunch/return", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    if (!isPromoter(actor.role)) return c.json({ error: "Somente Promotores registram o Almoço" }, 403);
    const db = deps.operationDatabase(c);
    const journeyId = await openJourneyId(db, actor);
    if (!journeyId) {
      const refusal = !await isLunchEnabled(db, actor.company_id) ? LUNCH_REFUSALS.disabled : LUNCH_REFUSALS.no_open_lunch;
      return c.json({ error: refusal.error, code: refusal.code }, 409);
    }
    const result = await returnFromLunch(db, actor.company_id, actor.id, journeyId);
    if (!result.ok) { const refusal = LUNCH_REFUSALS[result.reason]; return c.json({ error: refusal.error, code: refusal.code }, 409); }
    return c.json({ lunch: result.lunch }, 200, PRIVATE);
  });

  routes.get("/lunches", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    const supervisor = actor.role === "supervisor";
    if (!isAdmin(actor.role) && !supervisor) return c.json({ error: "Sem permissão para consultar o Almoço" }, 403);
    const db = deps.operationDatabase(c);
    let regionId: string | undefined;
    if (supervisor) {
      const region = await db.prepare("SELECT region_id FROM users WHERE id=?1 AND company_id=?2 AND active=1").bind(actor.id, actor.company_id).first<{ region_id: string | null }>();
      if (!region?.region_id) return c.json({ error: "Supervisor sem Região atribuída" }, 403);
      regionId = region.region_id;
    }
    const promoterId = c.req.query("promoterId");
    const lunches = await listLunches(db, actor.company_id, { regionId, promoterId: promoterId || undefined });
    return c.json({ enabled: await isLunchEnabled(db, actor.company_id), canComment: isAdmin(actor.role), lunches }, 200, PRIVATE);
  });

  routes.post("/lunches/:id/comments", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    if (!isAdmin(actor.role)) return c.json({ error: "Somente o Admin comenta o Almoço" }, 403);
    const body = await readJsonObject<{ comment?: unknown }>(c.req);
    if (!body) return c.json({ error: "Corpo da requisição inválido" }, 400);
    const checked = validateLunchComment(body.comment);
    if (!checked.ok) return c.json({ error: checked.error }, 400);
    const created = await addLunchComment(deps.operationDatabase(c), actor.company_id, c.req.param("id"),
      { id: actor.id, name: actor.username, supportMasterId: actor.support_master_id ?? null }, checked.comment);
    if (!created) return c.json({ error: "Almoço não encontrado" }, 404);
    return c.json({ comment: created }, 201, PRIVATE);
  });

  // O Admin não vê nem muda a opção: qualquer escrita dele em /lunch recebe 403.
  routes.on(["PUT", "PATCH", "POST", "DELETE"], ["/lunch", "/lunch/*"], async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    return c.json({ error: "Somente o dono do produto liga ou desliga o Almoço" }, 403);
  });

  routes.get("/master/companies/:id/lunch", async (c) => {
    if (!await deps.requireMaster(c)) return c.json({ error: "Não autenticado" }, 401);
    let db: D1Database;
    try { db = await deps.companyDatabase(c, c.req.param("id")); } catch { return c.json({ error: "Empresa sem banco operacional provisionado" }, 409); }
    return c.json({ enabled: await isLunchEnabled(db, c.req.param("id")) }, 200, PRIVATE);
  });

  routes.put("/master/companies/:id/lunch", async (c) => {
    const master = await deps.requireMaster(c);
    if (!master) return c.json({ error: "Não autenticado" }, 401);
    const companyId = c.req.param("id");
    const company = await c.env.DB.prepare("SELECT id,customer_id FROM companies WHERE id=?1").bind(companyId).first<{ id: string; customer_id: string | null }>();
    if (!company) return c.json({ error: "Empresa não encontrada" }, 404);
    const body = await readJsonObject<{ enabled?: unknown }>(c.req);
    if (!body || typeof body.enabled !== "boolean") return c.json({ error: "Informe enabled como verdadeiro ou falso" }, 400);
    let db: D1Database;
    try { db = await deps.companyDatabase(c, companyId); } catch { return c.json({ error: "Empresa sem banco operacional provisionado" }, 409); }
    const { previous } = await setLunchEnabled(db, companyId, body.enabled, master.username);
    await deps.audit(c, master.id, body.enabled ? "company.lunch.enable" : "company.lunch.disable", {
      customerId: company.customer_id ?? undefined, companyId, detail: body.enabled ? "Almoço ligado" : "Almoço desligado",
    });
    return c.json({ enabled: body.enabled, changed: previous !== body.enabled }, 200, PRIVATE);
  });

  return routes;
}
