/**
 * Copiar Rota (spec rotas-nota-e-importacao, ticket 04).
 *
 *  POST /routes/copy   Admin copia as entradas e a ordem da Rota de um dia ou semana de um Promotor para outras datas e/ou outro Promotor
 *
 * Devolve o resumo: Rotas criadas, Rotas puladas (com o motivo) e avisos de PDV que ficou de fora. Só o Admin; Promotor de outra Empresa é
 * "não encontrado". A Empresa vem sempre da sessão.
 */
import { Hono } from "hono";
import type { Context } from "hono";
import { readJsonObject } from "./json-body";
import { parseCopyBody } from "./route-copy-domain";
import { copyRoutes } from "./route-copy";
import { routeBuildRefusal } from "./route-builder-policy";

export type CopyEnv = { Bindings: object; Variables: { companyDb?: D1Database } };
export type CopyActor = { id: string; company_id: string; role: string };

export interface CopyRouteDeps<E extends CopyEnv> {
  requireUser: (c: Context<E>) => Promise<CopyActor | null>;
  operationDatabase: (c: Context<E>) => D1Database;
  roleIsAdmin: (role: never) => boolean;
  now?: () => Date;
}

const PRIVATE = { "cache-control": "private, no-store" } as const;

export function createCopyRoutes<E extends CopyEnv>(deps: CopyRouteDeps<E>): Hono<E> {
  const routes = new Hono<E>();

  routes.post("/routes/copy", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    const refusal = await routeBuildRefusal(deps.operationDatabase(c), actor);
    if (refusal) return c.json(refusal, 403);
    const body = await readJsonObject(c.req);
    if (!body) return c.json({ error: "Corpo da requisição inválido" }, 400);
    const parsed = parseCopyBody(body);
    if (!parsed.ok) return c.json({ error: parsed.error }, 400);
    const result = await copyRoutes(deps.operationDatabase(c), actor.company_id, actor.id, parsed.value, deps.now?.() ?? new Date());
    if (!result.ok) return c.json({ error: result.error, code: result.code }, result.status);
    return c.json({ ok: true, ...result.summary }, 200, PRIVATE);
  });

  return routes;
}
