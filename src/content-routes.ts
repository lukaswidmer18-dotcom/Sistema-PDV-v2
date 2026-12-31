/**
 * Rotas da área Conteúdo do painel (spec conteudo-do-painel).
 *
 *  GET /content/filters  Regiões e Promotores que o perfil pode escolher (Admin: Empresa toda; Supervisor: a Região dele)
 *  GET /content/boxes    relatório Caixas abertas: por Promotor, por PDV ou lista de Visitas (50 por página)
 *  GET /content/validity relatório de Validade: por Produto, por PDV ou lista de registros (50 por página)
 *  GET /content/stockouts relatório de Ruptura: por Produto, por PDV, por Região ou lista de Visitas, e a proporção
 *  GET /content/prices    relatório de Preço: por Produto, por PDV ou lista de registros, contra o preço sugerido
 *  GET /content/photos    busca de Fotos do Checklist (24 por página); a Foto de fachada só quando pedida, com registro de acesso
 *
 * Perfis: Admin e Supervisor. Diretoria e Promotor recebem 403, anônimo 401. A Empresa vem sempre da sessão.
 * Nenhuma resposta traz coordenada ou posição (a área Conteúdo nunca vira rastro).
 */
import { Hono } from "hono";
import type { Context } from "hono";
import { contentColumnReport } from "./content-column-view";
import { parsePhotoSearchFilters } from "./content-photo-domain";
import { searchPhotos } from "./content-photo-service";
import { parseContentFilters } from "./content-report-domain";
import { loadBoxesReport, loadFilterOptions, missingFilterTarget, type ContentScope } from "./content-report-service";
import { parsePriceFilters } from "./content-price-domain";
import { loadPriceReport } from "./content-price-service";
import { parseStockoutFilters } from "./content-stockout-domain";
import { loadStockoutReport } from "./content-stockout-service";
import { parseValidityFilters } from "./content-validity-domain";
import { loadValidityReport } from "./content-validity-service";
import { companyLocalDate } from "./performance-service";
import { supervisorRegion } from "./review-queue";

export type ContentEnv = { Bindings: object; Variables: { companyDb?: D1Database } };
export type ContentActor = { id: string; company_id: string; role: string; support_master_id?: string };

export interface ContentRouteDeps<E extends ContentEnv> {
  requireUser: (c: Context<E>) => Promise<ContentActor | null>;
  operationDatabase: (c: Context<E>) => D1Database;
  roleIsAdmin: (role: never) => boolean;
}

const PRIVATE = { "cache-control": "private, no-store" } as const;

export function createContentRoutes<E extends ContentEnv>(deps: ContentRouteDeps<E>): Hono<E> {
  const routes = new Hono<E>();
  const isAdmin = (role: string) => (deps.roleIsAdmin as (role: string) => boolean)(role);

  async function authorize(c: Context<E>): Promise<{ actor: ContentActor; scope: ContentScope; db: D1Database } | { error: Response }> {
    const actor = await deps.requireUser(c);
    if (!actor) return { error: c.json({ error: "Não autenticado" }, 401) };
    const admin = isAdmin(actor.role);
    if (!admin && actor.role !== "supervisor") return { error: c.json({ error: "Sem permissão" }, 403) };
    const db = deps.operationDatabase(c);
    if (admin) return { actor, scope: { companyId: actor.company_id, regionId: null }, db };
    const regionId = await supervisorRegion(db, actor.id, actor.company_id);
    if (!regionId) return { error: c.json({ error: "Supervisor sem Região ativa" }, 403) };
    return { actor, scope: { companyId: actor.company_id, regionId }, db };
  }

  routes.get("/content/filters", async (c) => {
    const auth = await authorize(c);
    if ("error" in auth) return auth.error;
    return c.json(await loadFilterOptions(auth.db, auth.scope), 200, PRIVATE);
  });

  routes.get("/content/boxes", async (c) => {
    const auth = await authorize(c);
    if ("error" in auth) return auth.error;
    const today = await companyLocalDate(auth.db, auth.scope.companyId);
    const filters = parseContentFilters(c.req.query(), today);
    if (!filters.ok) return c.json({ error: filters.error }, 400);
    const missing = await missingFilterTarget(auth.db, auth.scope, filters.value);
    if (missing) return c.json({ error: missing }, 404);
    return c.json(await contentColumnReport(c.req.query(), filters.value.page, (page, pageSize) => loadBoxesReport(auth.db, auth.scope, { ...filters.value, page }, new Date(), pageSize)), 200, PRIVATE);
  });

  routes.get("/content/validity", async (c) => {
    const auth = await authorize(c);
    if ("error" in auth) return auth.error;
    const today = await companyLocalDate(auth.db, auth.scope.companyId);
    const filters = parseValidityFilters(c.req.query(), today);
    if (!filters.ok) return c.json({ error: filters.error }, 400);
    const missing = await missingFilterTarget(auth.db, auth.scope, filters.value);
    if (missing) return c.json({ error: missing }, 404);
    return c.json(await contentColumnReport(c.req.query(), filters.value.page, (page, pageSize) => loadValidityReport(auth.db, auth.scope, { ...filters.value, page }, new Date(), pageSize)), 200, PRIVATE);
  });

  routes.get("/content/stockouts", async (c) => {
    const auth = await authorize(c);
    if ("error" in auth) return auth.error;
    const today = await companyLocalDate(auth.db, auth.scope.companyId);
    const filters = parseStockoutFilters(c.req.query(), today);
    if (!filters.ok) return c.json({ error: filters.error }, 400);
    const missing = await missingFilterTarget(auth.db, auth.scope, filters.value);
    if (missing) return c.json({ error: missing }, 404);
    return c.json(await contentColumnReport(c.req.query(), filters.value.page, (page, pageSize) => loadStockoutReport(auth.db, auth.scope, { ...filters.value, page }, new Date(), pageSize)), 200, PRIVATE);
  });

  routes.get("/content/prices", async (c) => {
    const auth = await authorize(c);
    if ("error" in auth) return auth.error;
    const today = await companyLocalDate(auth.db, auth.scope.companyId);
    const filters = parsePriceFilters(c.req.query(), today);
    if (!filters.ok) return c.json({ error: filters.error }, 400);
    const missing = await missingFilterTarget(auth.db, auth.scope, filters.value);
    if (missing) return c.json({ error: missing }, 404);
    return c.json(await contentColumnReport(c.req.query(), filters.value.page, (page, pageSize) => loadPriceReport(auth.db, auth.scope, { ...filters.value, page }, new Date(), pageSize)), 200, PRIVATE);
  });

  routes.get("/content/photos", async (c) => {
    const auth = await authorize(c);
    if ("error" in auth) return auth.error;
    const today = await companyLocalDate(auth.db, auth.scope.companyId);
    const filters = parsePhotoSearchFilters(c.req.query(), today);
    if (!filters.ok) return c.json({ error: filters.error }, 400);
    const missing = await missingFilterTarget(auth.db, auth.scope, filters.value);
    if (missing) return c.json({ error: missing }, 404);
    const viewer = { id: auth.actor.id, supportMasterId: auth.actor.support_master_id ?? null };
    return c.json(await searchPhotos(auth.db, auth.scope, filters.value, viewer), 200, PRIVATE);
  });

  return routes;
}
