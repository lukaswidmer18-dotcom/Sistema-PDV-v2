/**
 * Parâmetros de combustível do Planejador de Rotas (ticket 32; spec agentes-planejador-de-rotas, ficha 01; src/route-cost-settings.ts).
 *
 *  GET /route-planner/settings   só o Admin: preço do litro e consumo médio da Empresa (ou `settings: null`), quando e por quem
 *  PUT /route-planner/settings   só o Admin: `{ fuelPriceCents, kmPerLiterTenths }`, inteiros dentro da faixa
 *
 * Admin terceiro, Supervisor, Diretoria e Promotor recebem 403. Não depende de chave do Master (a análise por código é liberada a todo Admin).
 * A Empresa vem da sessão, nunca do corpo. Sem campo de salário ou hora (ADR 0007).
 */
import { Hono } from "hono";
import type { Context } from "hono";
import { readJsonObject } from "./json-body";
import { loadRouteCostSettings, parseRouteCostSettings, saveRouteCostSettings } from "./route-cost-settings";

export type RoutePlannerSettingsEnv = { Bindings: object; Variables: { companyDb?: D1Database } };
export type RoutePlannerSettingsActor = { id: string; company_id: string; role: string };

export interface RoutePlannerSettingsDeps<E extends RoutePlannerSettingsEnv> {
  requireUser: (c: Context<E>) => Promise<RoutePlannerSettingsActor | null>;
  operationDatabase: (c: Context<E>) => D1Database;
}

const PRIVATE_HEADERS = { "cache-control": "private, no-store", "x-content-type-options": "nosniff" } as const;

export function createRoutePlannerSettingsRoutes<E extends RoutePlannerSettingsEnv>(deps: RoutePlannerSettingsDeps<E>): Hono<E> {
  const routes = new Hono<E>();

  routes.get("/route-planner/settings", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401, PRIVATE_HEADERS);
    if (actor.role !== "admin") return c.json({ error: "Somente o Admin vê os parâmetros do Planejador de Rotas" }, 403, PRIVATE_HEADERS);
    const record = await loadRouteCostSettings(deps.operationDatabase(c), actor.company_id);
    return c.json({ ...record, canEdit: true }, 200, PRIVATE_HEADERS);
  });

  routes.put("/route-planner/settings", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401, PRIVATE_HEADERS);
    if (actor.role !== "admin") return c.json({ error: "Somente o Admin ajusta os parâmetros do Planejador de Rotas" }, 403, PRIVATE_HEADERS);
    const body = await readJsonObject(c.req);
    if (!body) return c.json({ error: "Corpo da requisição inválido" }, 400, PRIVATE_HEADERS);
    const parsed = parseRouteCostSettings(body);
    if (!parsed.ok) return c.json({ error: parsed.error }, 400, PRIVATE_HEADERS);
    await saveRouteCostSettings(deps.operationDatabase(c), actor.company_id, parsed.value, actor.id);
    return c.json({ ok: true, settings: parsed.value }, 200, PRIVATE_HEADERS);
  });

  return routes;
}
