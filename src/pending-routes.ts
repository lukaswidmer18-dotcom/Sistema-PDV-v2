/**
 * Pendências do painel (spec pendencias-e-paineis, ticket 01). Só leitura.
 * Admin vê a Empresa; Supervisor, três tipos da Região dele; Diretoria e Promotor não têm a página. A Empresa vem sempre da sessão.
 */
import { Hono, type Context } from "hono";
import { ADMIN_PENDING, PENDING_PAGE_SIZE, SUPERVISOR_PENDING, type PendingList, type PendingSummary, type PendingType } from "./pending-domain";
import { pendingSources, type PendingScope } from "./pending-service";
import { supervisorRegion } from "./review-queue";

export type PendingEnv = { Bindings: object; Variables: { companyDb?: D1Database } };
type PendingActor = { id: string; company_id: string; role: string };

export interface PendingRouteDeps<E extends PendingEnv> {
  requireUser: (c: Context<E>) => Promise<PendingActor | null>;
  operationDatabase: (c: Context<E>) => D1Database;
  roleIsAdmin: (role: never) => boolean;
}

const PRIVATE = { "cache-control": "private, no-store" } as const;
const MAX_PAGE = 1000;

export function createPendingRoutes<E extends PendingEnv>(deps: PendingRouteDeps<E>): Hono<E> {
  const routes = new Hono<E>();
  const isAdmin = (role: string) => (deps.roleIsAdmin as (role: string) => boolean)(role);

  async function authorize(c: Context<E>): Promise<{ db: D1Database; scope: PendingScope; types: readonly PendingType[] } | { error: Response }> {
    const actor = await deps.requireUser(c);
    if (!actor) return { error: c.json({ error: "Não autenticado" }, 401) };
    const admin = isAdmin(actor.role);
    if (!admin && actor.role !== "supervisor") return { error: c.json({ error: "Sem permissão" }, 403) };
    const db = deps.operationDatabase(c);
    if (admin) return { db, scope: { companyId: actor.company_id, regionId: null }, types: ADMIN_PENDING };
    const regionId = await supervisorRegion(db, actor.id, actor.company_id);
    if (!regionId) return { error: c.json({ error: "Supervisor sem Região ativa" }, 403) };
    return { db, scope: { companyId: actor.company_id, regionId }, types: SUPERVISOR_PENDING };
  }

  routes.get("/pending", async (c) => {
    const auth = await authorize(c);
    if ("error" in auth) return auth.error;
    const source = pendingSources(auth.db, auth.scope);
    const types = await Promise.all(auth.types.map(async (type) => ({ type, count: await source(type).count() })));
    const summary: PendingSummary = { generatedAt: new Date().toISOString(), total: types.reduce((sum, entry) => sum + entry.count, 0), types };
    return c.json(summary, 200, PRIVATE);
  });

  routes.get("/pending/:type", async (c) => {
    const auth = await authorize(c);
    if ("error" in auth) return auth.error;
    const type = auth.types.find((entry) => entry === c.req.param("type"));
    if (!type) return c.json({ error: "Tipo de pendência não encontrado" }, 404);
    const page = Number(c.req.query("page") ?? "1");
    if (!Number.isInteger(page) || page < 1 || page > MAX_PAGE) return c.json({ error: "Página inválida" }, 400);
    const found = await pendingSources(auth.db, auth.scope)(type).list((page - 1) * PENDING_PAGE_SIZE, PENDING_PAGE_SIZE + 1);
    const list: PendingList = { type, page, hasMore: found.length > PENDING_PAGE_SIZE, items: found.slice(0, PENDING_PAGE_SIZE) };
    return c.json(list, 200, PRIVATE);
  });

  return routes;
}
