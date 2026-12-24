/**
 * Transporte do Promotor no Planejador de Rotas (ticket 32, decisão 15; spec agentes-planejador-de-rotas, ficha 08; src/promoter-transport.ts).
 *
 *  GET /route-planner/promoters/transport        só o Admin: Promotores ativos da Empresa, com o transporte de cada um (ou `transport: null`)
 *  GET /route-planner/promoters/:id/transport     só o Admin: o transporte de um Promotor, quando e por quem
 *  PUT /route-planner/promoters/:id/transport     só o Admin: `{ mode, ... }`; cada meio só aceita os campos dele
 *
 * Admin terceiro, Supervisor, Diretoria e o próprio Promotor recebem 403. A Empresa vem da sessão, nunca do corpo; Promotor de outra
 * Empresa, Admin e id inexistente respondem o mesmo 404. Sem salário, hora nem custo estimado: a lista não traz km nem custo, para
 * não servir de base a ranking de Promotores por deslocamento (ADR 0007).
 */
import { Hono } from "hono";
import type { Context } from "hono";
import { readJsonObject } from "./json-body";
import { loadPromoterTransport, loadTransportByPromoter, parsePromoterTransport, savePromoterTransport } from "./promoter-transport";

export type RoutePlannerTransportEnv = { Bindings: object; Variables: { companyDb?: D1Database } };
export type RoutePlannerTransportActor = { id: string; company_id: string; role: string };

export interface RoutePlannerTransportDeps<E extends RoutePlannerTransportEnv> {
  requireUser: (c: Context<E>) => Promise<RoutePlannerTransportActor | null>;
  operationDatabase: (c: Context<E>) => D1Database;
}

const PRIVATE_HEADERS = { "cache-control": "private, no-store", "x-content-type-options": "nosniff" } as const;
const PROMOTER_ROLES = "('promotor','promotor_terceiro')";
const MAX_LISTED_PROMOTERS = 1000;

type PromoterRow = { id: string; username: string; region_name: string | null };

export function createRoutePlannerTransportRoutes<E extends RoutePlannerTransportEnv>(deps: RoutePlannerTransportDeps<E>): Hono<E> {
  const routes = new Hono<E>();

  async function adminOrReply(c: Context<E>, message: string) {
    const actor = await deps.requireUser(c);
    if (!actor) return { reply: c.json({ error: "Não autenticado" }, 401, PRIVATE_HEADERS) } as const;
    if (actor.role !== "admin") return { reply: c.json({ error: message }, 403, PRIVATE_HEADERS) } as const;
    return { actor } as const;
  }

  async function findPromoter(db: D1Database, companyId: string, id: string): Promise<PromoterRow | null> {
    return db.prepare(`SELECT u.id,u.username,r.name AS region_name FROM users u LEFT JOIN regions r ON r.id=u.region_id AND r.company_id=u.company_id
      WHERE u.id=?1 AND u.company_id=?2 AND u.role IN ${PROMOTER_ROLES}`).bind(id, companyId).first<PromoterRow>();
  }

  routes.get("/route-planner/promoters/transport", async (c) => {
    const auth = await adminOrReply(c, "Somente o Admin vê o transporte dos Promotores");
    if ("reply" in auth) return auth.reply;
    const db = deps.operationDatabase(c);
    const [rows, byPromoter] = await Promise.all([
      db.prepare(`SELECT u.id,u.username,r.name AS region_name FROM users u LEFT JOIN regions r ON r.id=u.region_id AND r.company_id=u.company_id
        WHERE u.company_id=?1 AND u.active=1 AND u.role IN ${PROMOTER_ROLES} ORDER BY u.username COLLATE NOCASE,u.id LIMIT ${MAX_LISTED_PROMOTERS}`)
        .bind(auth.actor.company_id).all<PromoterRow>(),
      loadTransportByPromoter(db, auth.actor.company_id),
    ]);
    const promoters = rows.results.map((row) => ({ id: row.id, name: row.username, regionName: row.region_name, transport: byPromoter.get(row.id) ?? null }));
    return c.json({ promoters, totals: { promoters: promoters.length, registered: promoters.filter((item) => item.transport !== null).length } }, 200, PRIVATE_HEADERS);
  });

  routes.get("/route-planner/promoters/:id/transport", async (c) => {
    const auth = await adminOrReply(c, "Somente o Admin vê o transporte dos Promotores");
    if ("reply" in auth) return auth.reply;
    const db = deps.operationDatabase(c);
    const promoter = await findPromoter(db, auth.actor.company_id, c.req.param("id"));
    if (!promoter) return c.json({ error: "Promotor não encontrado" }, 404, PRIVATE_HEADERS);
    const record = await loadPromoterTransport(db, auth.actor.company_id, promoter.id);
    return c.json({ promoter: { id: promoter.id, name: promoter.username }, ...record }, 200, PRIVATE_HEADERS);
  });

  routes.put("/route-planner/promoters/:id/transport", async (c) => {
    const auth = await adminOrReply(c, "Somente o Admin ajusta o transporte dos Promotores");
    if ("reply" in auth) return auth.reply;
    const body = await readJsonObject(c.req);
    if (!body) return c.json({ error: "Corpo da requisição inválido" }, 400, PRIVATE_HEADERS);
    const parsed = parsePromoterTransport(body);
    if (!parsed.ok) return c.json({ error: parsed.error }, 400, PRIVATE_HEADERS);
    const db = deps.operationDatabase(c);
    const promoter = await findPromoter(db, auth.actor.company_id, c.req.param("id"));
    if (!promoter) return c.json({ error: "Promotor não encontrado" }, 404, PRIVATE_HEADERS);
    await savePromoterTransport(db, auth.actor.company_id, promoter.id, parsed.value, auth.actor.id);
    return c.json({ ok: true, transport: parsed.value }, 200, PRIVATE_HEADERS);
  });

  return routes;
}
