/**
 * Exportações em Excel e CSV (spec pendencias-e-paineis, ticket 08).
 *
 *  POST /exports { report, format, query }  grava o registro e devolve as linhas e os filtros que o perfil pode levar
 *
 * Admin (Empresa inteira), Supervisor (Região dele) e Diretoria (só os relatórios agregados dela). O Promotor recebe 403.
 * `query` é o endereço de filtros da própria tela. Se o registro falhar, nenhuma linha sai. O arquivo é montado no navegador.
 * O registro do Admin e do Supervisor fica no banco da Empresa; o da Diretoria, no de controle.
 */
import { Hono } from "hono";
import type { Context } from "hono";
import { ADMIN_REPORTS, DIRECTORATE_REPORTS, isExportFormat, isExportReport, type ExportPayload, type ExportReport } from "./export-domain";
import { contentExporter } from "./export-content";
import { LIST_EXPORTERS } from "./export-lists";
import { recordDirectorateExport, recordExport } from "./export-log";
import { PANEL_EXPORTERS } from "./export-panels";
import { exportVisits, type ExportResult, type ExportScope } from "./export-visits";
import { readJsonObject } from "./json-body";
import { supervisorRegion } from "./review-queue";

export type ExportEnv = { Bindings: object; Variables: { companyDb?: D1Database } };
export type ExportActor = { id: string; company_id: string; role: string; support_master_id?: string };

export interface ExportRouteDeps<E extends ExportEnv> {
  requireUser: (c: Context<E>) => Promise<ExportActor | null>;
  operationDatabase: (c: Context<E>) => D1Database;
  roleIsAdmin: (role: never) => boolean;
  controlDatabase: (c: Context<E>) => D1Database;
}

const PRIVATE = { "cache-control": "private, no-store" } as const;
const QUERY_MAX = 2_000;

const PROVIDERS: Record<ExportReport, (db: D1Database, scope: ExportScope, query: URLSearchParams) => Promise<ExportResult>> = {
  visits: exportVisits,
  boxes: contentExporter("boxes"),
  validity: contentExporter("validity"),
  stockouts: contentExporter("stockouts"),
  prices: contentExporter("prices"),
  ...PANEL_EXPORTERS,
  ...LIST_EXPORTERS,
};

export function createExportRoutes<E extends ExportEnv>(deps: ExportRouteDeps<E>): Hono<E> {
  const routes = new Hono<E>();
  const isAdmin = (role: string) => (deps.roleIsAdmin as (role: string) => boolean)(role);

  routes.post("/exports", async (c) => {
    const actor = await deps.requireUser(c);
    if (!actor) return c.json({ error: "Não autenticado" }, 401);
    const admin = isAdmin(actor.role);
    const directorate = actor.role === "diretoria";
    if (!admin && !directorate && actor.role !== "supervisor") return c.json({ error: "Sem permissão para exportar" }, 403);
    const body = await readJsonObject<{ report?: unknown; format?: unknown; query?: unknown }>(c.req);
    const { report, format, query = "" } = body ?? {};
    if (!isExportReport(report)) return c.json({ error: "Relatório inválido" }, 400);
    if (!isExportFormat(format)) return c.json({ error: "Formato inválido" }, 400);
    if (typeof query !== "string" || query.length > QUERY_MAX) return c.json({ error: "Filtros inválidos" }, 400);

    if (DIRECTORATE_REPORTS.includes(report) !== directorate || (ADMIN_REPORTS.includes(report) && !admin)) return c.json({ error: "Sem permissão para exportar este relatório" }, 403);

    const db = deps.operationDatabase(c);
    const regionId = admin || directorate ? null : await supervisorRegion(db, actor.id, actor.company_id);
    if (actor.role === "supervisor" && !regionId) return c.json({ error: "Supervisor sem Região ativa" }, 403);
    const result = await PROVIDERS[report](db, { companyId: actor.company_id, viewerId: actor.id, regionId }, new URLSearchParams(query));
    if (!result.ok) return c.json({ error: result.error }, result.status);

    // Antes de entregar as linhas: exportação sem registro não sai.
    const entry = {
      companyId: actor.company_id, userId: actor.id, role: actor.role, supportMasterId: actor.support_master_id ?? null,
      report, format, filters: result.filters, rowCount: result.rows.length,
    };
    if (directorate) await recordDirectorateExport(deps.controlDatabase(c), entry);
    else await recordExport(db, entry);
    const payload: ExportPayload = { report, generatedAt: new Date().toISOString(), filters: result.filters, rows: result.rows, columns: result.columns };
    return c.json(payload, 200, PRIVATE);
  });

  return routes;
}
