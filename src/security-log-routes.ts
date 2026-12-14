/**
 * Leitura do registro de segurança pelo Admin da Empresa (spec acesso-e-termo, ticket 06; src/security-log.ts).
 *
 *  GET /security-log/events?page&pageSize&type   eventos de segurança dos últimos 12 meses, mais novos primeiro
 *  GET /security-log/access?page&pageSize        primeiro e último acesso de cada usuário da Empresa
 *
 * Só Admin e Admin Terceiro leem, e sempre da própria Empresa: o filtro vem da sessão, nunca da URL. Supervisor, Diretoria e
 * Promotor recebem 403. A autenticação chega por injeção, como nas demais rotas separadas do Worker.
 */
import { Hono } from "hono";
import type { Context } from "hono";
import { listSecurityEvents, listUserAccess, parsePage } from "./security-log";

export type SecurityLogRouteEnv = { Bindings: { DB: D1Database }; Variables: Record<string, unknown> };
export type SecurityLogActor = { company_id: string; role: string };

export interface SecurityLogRouteDeps<E extends SecurityLogRouteEnv> {
  requireUser: (c: Context<E>) => Promise<SecurityLogActor | null>;
}

const PRIVATE = { "cache-control": "private, no-store" } as const;

export function createSecurityLogRoutes<E extends SecurityLogRouteEnv>(deps: SecurityLogRouteDeps<E>): Hono<E> {
  const routes = new Hono<E>();

  async function admin(c: Context<E>) {
    const actor = await deps.requireUser(c);
    if (!actor) return { error: c.json({ error: "Não autenticado" }, 401) };
    if (actor.role !== "admin" && actor.role !== "admin_terceiro") return { error: c.json({ error: "Sem permissão" }, 403) };
    return { actor };
  }

  routes.get("/security-log/events", async (c) => {
    const ready = await admin(c);
    if ("error" in ready) return ready.error;
    const page = parsePage(c.req.query("page"), c.req.query("pageSize"));
    return c.json(await listSecurityEvents(c.env.DB, ready.actor.company_id, { ...page, type: c.req.query("type") }), 200, PRIVATE);
  });

  routes.get("/security-log/access", async (c) => {
    const ready = await admin(c);
    if ("error" in ready) return ready.error;
    return c.json(await listUserAccess(c.env.DB, ready.actor.company_id, parsePage(c.req.query("page"), c.req.query("pageSize"))), 200, PRIVATE);
  });

  return routes;
}
