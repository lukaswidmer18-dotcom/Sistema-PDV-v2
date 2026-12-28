/**
 * Resumo por perfil (spec pendencias-e-paineis, ticket 05). Só leitura; a Empresa vem sempre da sessão.
 * A Diretoria tem endpoint próprio, sem linha de Promotor nem de Visita. Somar várias Empresas é o ticket 16.
 */
import { Hono, type Context } from "hono";
import { loadDirectorateOverview, loadOverview } from "./overview-service";
import { MIN_PROMOTERS_PER_REGION_FOR_DIRECTORATE } from "./performance-domain";
import { supervisorRegion } from "./review-queue";

export type OverviewEnv = { Bindings: object; Variables: { companyDb?: D1Database } };
type OverviewActor = { id: string; company_id: string; role: string };

export interface OverviewRouteDeps<E extends OverviewEnv> {
  requireUser: (c: Context<E>) => Promise<OverviewActor | null>;
  operationDatabase: (c: Context<E>) => D1Database;
  roleIsAdmin: (role: never) => boolean;
}

const PRIVATE = { "cache-control": "private, no-store" } as const;

export function createOverviewRoutes<E extends OverviewEnv>(deps: OverviewRouteDeps<E>): Hono<E> {
  const routes = new Hono<E>();
  const isAdmin = (role: string) => (deps.roleIsAdmin as (role: string) => boolean)(role);

  routes.get("/overview", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    if (!isAdmin(actor.role) && actor.role !== "supervisor") return c.json({ error: "Sem permissão" }, 403);
    const db = deps.operationDatabase(c);
    const regionId = actor.role === "supervisor" ? await supervisorRegion(db, actor.id, actor.company_id) : null;
    if (actor.role === "supervisor" && !regionId) return c.json({ error: "Supervisor sem Região ativa" }, 403);
    return c.json(await loadOverview(db, { companyId: actor.company_id, regionId, minPromoters: 0 }), 200, PRIVATE);
  });

  routes.get("/overview/directorate", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    if (actor.role !== "diretoria") return c.json({ error: "Sem permissão" }, 403);
    return c.json(await loadDirectorateOverview(deps.operationDatabase(c), actor.company_id, MIN_PROMOTERS_PER_REGION_FOR_DIRECTORATE), 200, PRIVATE);
  });

  return routes;
}
