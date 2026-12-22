/**
 * Política "Admin terceiro monta Rotas" (src/route-builder-policy.ts, migration 0051).
 *
 *  GET /company/route-builder-policy   Admin e Admin terceiro: o valor, se o usuário pode mudá-lo e se pode montar Rotas agora
 *  PUT /company/route-builder-policy   só o Admin da casa: `{ enabled: boolean }`
 *
 * Supervisor, Promotor e Diretoria recebem 403. A Empresa vem da sessão, nunca do corpo.
 */
import { Hono } from "hono";
import type { Context } from "hono";
import { readJsonObject } from "./json-body";
import { isThirdPartyRouteBuildingOn, setThirdPartyRouteBuilding } from "./route-builder-policy";

export type RouteBuilderPolicyEnv = { Bindings: object; Variables: { companyDb?: D1Database } };
export type RouteBuilderPolicyActor = { id: string; company_id: string; role: string };

export interface RouteBuilderPolicyDeps<E extends RouteBuilderPolicyEnv> {
  requireUser: (c: Context<E>) => Promise<RouteBuilderPolicyActor | null>;
  operationDatabase: (c: Context<E>) => D1Database;
}

const PRIVATE = { "cache-control": "private, no-store" } as const;

export function createRouteBuilderPolicyRoutes<E extends RouteBuilderPolicyEnv>(deps: RouteBuilderPolicyDeps<E>): Hono<E> {
  const routes = new Hono<E>();
  const isHouseAdmin = (role: string) => role === "admin";
  const isAnyAdmin = (role: string) => role === "admin" || role === "admin_terceiro";

  routes.get("/company/route-builder-policy", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    if (!isAnyAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403);
    const on = await isThirdPartyRouteBuildingOn(deps.operationDatabase(c), actor.company_id);
    return c.json({ thirdPartyAdminCanBuild: on, canEdit: isHouseAdmin(actor.role), canBuild: isHouseAdmin(actor.role) || on }, 200, PRIVATE);
  });

  routes.put("/company/route-builder-policy", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    if (!isAnyAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403);
    if (!isHouseAdmin(actor.role)) return c.json({ error: "Somente o Admin da Empresa libera ou bloqueia o Admin terceiro" }, 403);
    const body = await readJsonObject<{ enabled?: unknown }>(c.req);
    if (!body || typeof body.enabled !== "boolean") return c.json({ error: "Informe enabled como verdadeiro ou falso" }, 400);
    const { previous } = await setThirdPartyRouteBuilding(deps.operationDatabase(c), actor.company_id, body.enabled, actor.id);
    return c.json({ thirdPartyAdminCanBuild: body.enabled, changed: previous !== body.enabled }, 200, PRIVATE);
  });

  return routes;
}
