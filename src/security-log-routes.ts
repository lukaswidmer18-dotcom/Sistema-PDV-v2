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
import { SECURITY_EVENT_COLUMNS, USER_ACCESS_COLUMNS } from "./audit-columns";
import { applyColumns, HISTORY_SCAN_MAX, hasColumnView, readColumnView, type Column, type ColumnViewState } from "./column-view";
import { listSecurityEvents, listUserAccess, parsePage, type PageRequest } from "./security-log";

export type SecurityLogRouteEnv = { Bindings: { DB: D1Database }; Variables: Record<string, unknown> };
export type SecurityLogActor = { company_id: string; role: string };

export interface SecurityLogRouteDeps<E extends SecurityLogRouteEnv> {
  requireUser: (c: Context<E>) => Promise<SecurityLogActor | null>;
}

const PRIVATE = { "cache-control": "private, no-store" } as const;

/** Filtra e ordena a lista inteira; `total` passa a ser o das linhas que passaram, para o paginador contar certo. */
function matchedPage<Row>(all: readonly Row[], columns: readonly Column<Row>[], view: ColumnViewState, { page, pageSize }: PageRequest, truncated: boolean) {
  const found = applyColumns(all, columns, view);
  return { rows: found.slice((page - 1) * pageSize, page * pageSize), total: found.length, page, pageSize, truncated };
}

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
    const type = c.req.query("type");
    const view = readColumnView((name) => c.req.query(name), SECURITY_EVENT_COLUMNS);
    if (!hasColumnView(view)) return c.json(await listSecurityEvents(c.env.DB, ready.actor.company_id, { ...page, type }), 200, PRIVATE);
    const all = await listSecurityEvents(c.env.DB, ready.actor.company_id, { page: 1, pageSize: HISTORY_SCAN_MAX, type });
    const { rows: events, ...meta } = matchedPage(all.events, SECURITY_EVENT_COLUMNS, view, page, all.total > all.events.length);
    return c.json({ events, ...meta }, 200, PRIVATE);
  });

  routes.get("/security-log/access", async (c) => {
    const ready = await admin(c);
    if ("error" in ready) return ready.error;
    const page = parsePage(c.req.query("page"), c.req.query("pageSize"));
    const view = readColumnView((name) => c.req.query(name), USER_ACCESS_COLUMNS);
    if (!hasColumnView(view)) return c.json(await listUserAccess(c.env.DB, ready.actor.company_id, page), 200, PRIVATE);
    const all = await listUserAccess(c.env.DB, ready.actor.company_id, { page: 1, pageSize: HISTORY_SCAN_MAX });
    const { rows: users, ...meta } = matchedPage(all.users, USER_ACCESS_COLUMNS, view, page, all.total > all.users.length);
    return c.json({ users, ...meta }, 200, PRIVATE);
  });

  return routes;
}
