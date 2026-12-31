/**
 * Abas "Acesso à posição" e "Exportações" da Auditoria (spec pendencias-e-paineis, tickets 07 e 08).
 *
 *  GET /audit/location-access?page&since&until&userId  quem abriu a posição de qual Promotor, e quando
 *  GET /audit/exports?page&since&until&userId          exportações pedidas: quem, relatório, filtros e linhas
 *  GET /audit/people                                   pessoas da Empresa, para o filtro
 *
 * Só Admin e Admin Terceiro, sempre da própria Empresa (vem da sessão). `since` e `until` são instantes ISO que a tela calcula
 * no fuso de quem consulta. Nenhuma resposta traz coordenada, e nenhuma destas consultas apaga registro antigo.
 */
import { Hono } from "hono";
import type { Context } from "hono";
import { EXPORT_LOG_COLUMNS, LOCATION_ACCESS_COLUMNS } from "./audit-columns";
import { HISTORY_SCAN_MAX, hasColumnView, readColumnView, viewPage, type Column } from "./column-view";
import { listLocationAccess, parseAccessContext } from "./gps-access";
import { listExports } from "./export-log";

export type AuditEnv = { Bindings: object; Variables: { companyDb?: D1Database } };
export type AuditActor = { company_id: string; role: string };

export interface AuditRouteDeps<E extends AuditEnv> {
  requireUser: (c: Context<E>) => Promise<AuditActor | null>;
  operationDatabase: (c: Context<E>) => D1Database;
  roleIsAdmin: (role: never) => boolean;
  /** Nome dos Masters das sessões de suporte, que ficam no banco de controle. */
  masterNames: (c: Context<E>, ids: readonly string[]) => Promise<ReadonlyMap<string, string>>;
}

export const AUDIT_PAGE_SIZE = 50;
const PRIVATE = { "cache-control": "private, no-store" } as const;

export type AuditFilters = { page: number; pageSize: number; since: string | null; until: string | null; userId: string | null };

function parseInstant(raw: string | undefined): string | null | undefined {
  if (!raw) return null;
  const time = Date.parse(raw);
  return Number.isNaN(time) ? undefined : new Date(time).toISOString();
}

function parseAuditFilters(read: (name: string) => string | undefined): AuditFilters | null {
  const page = Number(read("page") ?? 1);
  const since = parseInstant(read("since"));
  const until = parseInstant(read("until"));
  if (!Number.isInteger(page) || page < 1 || page > 100_000 || since === undefined || until === undefined) return null;
  return { page, pageSize: AUDIT_PAGE_SIZE, since, until, userId: read("userId")?.slice(0, 80) || null };
}

/** Sem filtro por coluna, a página vem do banco; com ele, o período inteiro é lido até o teto, filtrado e cortado aqui. */
async function auditPage<E extends AuditEnv, Row>(
  c: Context<E>, filters: AuditFilters, columns: readonly Column<Row>[], load: (paging: AuditFilters) => Promise<{ items: Row[]; hasMore: boolean }>,
) {
  const view = readColumnView((name) => c.req.query(name), columns);
  if (!hasColumnView(view)) return { ...(await load(filters)), page: filters.page, pageSize: filters.pageSize };
  const all = await load({ ...filters, page: 1, pageSize: HISTORY_SCAN_MAX });
  const { rows: items, ...meta } = viewPage(all.items, columns, view, filters.page, filters.pageSize, all.hasMore);
  return { items, ...meta };
}

export function createAuditRoutes<E extends AuditEnv>(deps: AuditRouteDeps<E>): Hono<E> {
  const routes = new Hono<E>();
  const isAdmin = (role: string) => (deps.roleIsAdmin as (role: string) => boolean)(role);

  async function authorize(c: Context<E>) {
    const actor = await deps.requireUser(c);
    if (!actor) return { error: c.json({ error: "Não autenticado" }, 401) };
    if (!isAdmin(actor.role)) return { error: c.json({ error: "Sem permissão" }, 403) };
    return { actor, db: deps.operationDatabase(c) };
  }

  routes.get("/audit/location-access", async (c) => {
    const auth = await authorize(c);
    if ("error" in auth) return auth.error;
    const filters = parseAuditFilters((name) => c.req.query(name));
    if (!filters) return c.json({ error: "Filtros inválidos" }, 400);
    const load = async (paging: AuditFilters) => {
      const { items, hasMore } = await listLocationAccess(auth.db, auth.actor.company_id, paging);
      const masterIds = [...new Set(items.map((item) => parseAccessContext(item.context).supportMasterId).filter((id): id is string => Boolean(id)))];
      const masters = await deps.masterNames(c, masterIds);
      return {
        hasMore,
        items: items.map(({ context, ...item }) => {
          const { supportMasterId } = parseAccessContext(context);
          return { ...item, via_support: Boolean(supportMasterId), support_master_name: supportMasterId ? masters.get(supportMasterId) ?? null : null };
        }),
      };
    };
    return c.json(await auditPage(c, filters, LOCATION_ACCESS_COLUMNS, load), 200, PRIVATE);
  });

  routes.get("/audit/exports", async (c) => {
    const auth = await authorize(c);
    if ("error" in auth) return auth.error;
    const filters = parseAuditFilters((name) => c.req.query(name));
    if (!filters) return c.json({ error: "Filtros inválidos" }, 400);
    const load = async (paging: AuditFilters) => {
      const { items, hasMore } = await listExports(auth.db, auth.actor.company_id, paging);
      const masters = await deps.masterNames(c, [...new Set(items.map((item) => item.support_master_id).filter((id): id is string => Boolean(id)))]);
      return {
        hasMore,
        items: items.map(({ support_master_id: supportMasterId, filters_json: filtersJson, ...item }) => ({
          ...item, filters: JSON.parse(filtersJson) as Array<[string, string]>, via_support: Boolean(supportMasterId), support_master_name: supportMasterId ? masters.get(supportMasterId) ?? null : null,
        })),
      };
    };
    return c.json(await auditPage(c, filters, EXPORT_LOG_COLUMNS, load), 200, PRIVATE);
  });

  routes.get("/audit/people", async (c) => {
    const auth = await authorize(c);
    if ("error" in auth) return auth.error;
    const people = await auth.db.prepare("SELECT id,username AS name FROM users WHERE company_id=?1 ORDER BY username COLLATE NOCASE")
      .bind(auth.actor.company_id).all<{ id: string; name: string }>();
    return c.json({ people: people.results }, 200, PRIVATE);
  });

  return routes;
}
