/**
 * Rota "Seu mês" do app do Promotor (ticket 12, item 17).
 *
 *  GET /me/month  Promotor: Nota média, Cobertura, posição no Ranking e PDVs não visitados do mês corrente.
 *
 * Só o Promotor lê, e só o que é dele; o Ranking com nomes é do Admin e do Supervisor (`GET /performance`).
 */
import { Hono } from "hono";
import type { Context } from "hono";
import { loadPromoterMonth } from "./promoter-month";

export type MonthEnv = { Bindings: object; Variables: { companyDb?: D1Database } };
export type MonthActor = { id: string; company_id: string; role: string };

export interface MonthRouteDeps<E extends MonthEnv> {
  requireUser: (c: Context<E>) => Promise<MonthActor | null>;
  operationDatabase: (c: Context<E>) => D1Database;
  roleIsPromoter: (role: never) => boolean;
}

export function createMonthRoutes<E extends MonthEnv>(deps: MonthRouteDeps<E>): Hono<E> {
  const routes = new Hono<E>();
  routes.get("/me/month", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    if (!(deps.roleIsPromoter as (role: string) => boolean)(actor.role)) return c.json({ error: "Sem permissão" }, 403);
    return c.json(await loadPromoterMonth(deps.operationDatabase(c), actor), 200, { "cache-control": "private, no-store" });
  });
  return routes;
}
