/**
 * Rotas do Termo de ciência (spec acesso-e-termo, ticket 01; src/consent-term.ts, migration 0034).
 *
 *  GET  /consent-term                      Promotor: estado do termo da própria Empresa (sem termo, pendente ou aceito) com o texto vigente
 *  POST /consent-term/accept               Promotor: aceita a versão vigente; corpo `{ version: <número> }`
 *  GET  /consent-terms                     Admin: versões publicadas da própria Empresa (leitura)
 *  POST|PUT|PATCH|DELETE /consent-terms*   Admin e demais perfis: sempre 403; só o Master publica
 *  GET  /master/companies/:id/consent-terms   Master: versões da Empresa
 *  POST /master/companies/:id/consent-terms   Master: publica a versão seguinte `{ title, body }`; a anterior não muda
 *
 * A Empresa vem da sessão, nunca do corpo. Recebe a autenticação por injeção, como as rotas de Aparelho.
 */
import { Hono } from "hono";
import type { Context } from "hono";
import { acceptCurrentTerm, consentStateFor, currentTerm, deviceLabelFor, listTerms, publishTerm, validateTermInput } from "./consent-term";
import { readJsonObject } from "./json-body";

export type ConsentEnv = { Bindings: { DB: D1Database }; Variables: { companyDb?: D1Database } };
export type ConsentActor = { id: string; company_id: string; role: string; support_master_id?: string; device_hash?: string | null };

export interface ConsentRouteDeps<E extends ConsentEnv> {
  requireUser: (c: Context<E>) => Promise<ConsentActor | null>;
  operationDatabase: (c: Context<E>) => D1Database;
  roleIsAdmin: (role: never) => boolean;
  roleIsPromoter: (role: never) => boolean;
  requireMaster: (c: Context<E>) => Promise<{ id: string; username: string } | null>;
  /** Banco operacional de uma Empresa escolhida pelo Master; lança se a Empresa não tem banco provisionado. */
  companyDatabase: (c: Context<E>, companyId: string) => Promise<D1Database>;
  audit: (c: Context<E>, masterId: string, action: string, options: { customerId?: string; companyId?: string; detail?: string }) => Promise<void>;
}

const PRIVATE = { "cache-control": "private, no-store" } as const;

export function createConsentRoutes<E extends ConsentEnv>(deps: ConsentRouteDeps<E>): Hono<E> {
  const routes = new Hono<E>();
  const isAdmin = (role: string) => (deps.roleIsAdmin as (role: string) => boolean)(role);
  const isPromoter = (role: string) => (deps.roleIsPromoter as (role: string) => boolean)(role);

  routes.get("/consent-term", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    if (!isPromoter(actor.role)) return c.json({ error: "O Termo de ciência vale para Promotores" }, 403);
    return c.json({ consent: await consentStateFor(deps.operationDatabase(c), actor.company_id, actor.id) }, 200, PRIVATE);
  });

  routes.post("/consent-term/accept", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    if (!isPromoter(actor.role)) return c.json({ error: "O Termo de ciência vale para Promotores" }, 403);
    const body = await readJsonObject<{ version?: unknown }>(c.req);
    if (!body || typeof body.version !== "number" || !Number.isInteger(body.version)) return c.json({ error: "Informe a versão do termo que você leu" }, 400);
    const db = deps.operationDatabase(c);
    const hash = actor.device_hash ?? null;
    const result = await acceptCurrentTerm(db, actor.company_id, actor.id, body.version, { hash, label: await deviceLabelFor(db, actor.company_id, actor.id, hash) });
    if (!result.ok && result.reason === "missing") return c.json({ error: "A Empresa ainda não publicou o Termo de ciência", code: "consent_term_missing" }, 409);
    if (!result.ok) return c.json({ error: "Há uma versão mais nova do termo. Leia de novo antes de aceitar.", code: "consent_term_stale", currentVersion: result.currentVersion }, 409);
    return c.json({ ok: true, versionNumber: result.versionNumber, acceptedAt: result.acceptedAt }, 200, PRIVATE);
  });

  routes.get("/consent-terms", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    if (!isAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403);
    return c.json({ terms: await listTerms(deps.operationDatabase(c), actor.company_id) }, 200, PRIVATE);
  });

  // O Admin lê, nunca edita: qualquer escrita em /consent-terms recebe 403 depois de autenticar.
  routes.on(["POST", "PUT", "PATCH", "DELETE"], ["/consent-terms", "/consent-terms/*"], async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    return c.json({ error: "Somente o dono do produto publica o Termo de ciência" }, 403);
  });

  routes.get("/master/companies/:id/consent-terms", async (c) => {
    if (!await deps.requireMaster(c)) return c.json({ error: "Não autenticado" }, 401);
    let db: D1Database;
    try { db = await deps.companyDatabase(c, c.req.param("id")); } catch { return c.json({ error: "Empresa sem banco operacional provisionado" }, 409); }
    return c.json({ terms: await listTerms(db, c.req.param("id")) }, 200, PRIVATE);
  });

  routes.post("/master/companies/:id/consent-terms", async (c) => {
    const master = await deps.requireMaster(c);
    if (!master) return c.json({ error: "Não autenticado" }, 401);
    const companyId = c.req.param("id");
    const company = await c.env.DB.prepare("SELECT id,customer_id FROM companies WHERE id=?1").bind(companyId).first<{ id: string; customer_id: string | null }>();
    if (!company) return c.json({ error: "Empresa não encontrada" }, 404);
    const body = await readJsonObject<{ title?: unknown; body?: unknown }>(c.req);
    if (!body) return c.json({ error: "Corpo da requisição inválido" }, 400);
    const input = validateTermInput(body);
    if (!input.ok) return c.json({ error: input.error }, 400);
    let db: D1Database;
    try { db = await deps.companyDatabase(c, companyId); } catch { return c.json({ error: "Empresa sem banco operacional provisionado" }, 409); }
    const previous = await currentTerm(db, companyId);
    const term = await publishTerm(db, companyId, input.value, master.username);
    await deps.audit(c, master.id, "company.consent_term.publish", {
      customerId: company.customer_id ?? undefined, companyId,
      detail: `Versão ${term.versionNumber}${previous ? ` substitui a ${previous.versionNumber}` : " (primeira)"}`,
    });
    return c.json({ term: { id: term.id, versionNumber: term.versionNumber, title: term.title, publishedAt: term.publishedAt } }, 201, PRIVATE);
  });

  return routes;
}
