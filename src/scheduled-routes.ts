/**
 * Rotas do Master para as rotinas agendadas (docs/runbooks/rotinas-agendadas.md). Nenhuma é pública.
 *
 *  POST /master/scheduled/run    corpo JSON `{}` ou `{ "companyId": "<id da Empresa>" }`: roda as rotinas agora e devolve os contadores
 *  GET  /master/scheduled/runs   últimas execuções registradas (contadores e códigos de erro por Empresa, sem dado pessoal)
 *
 * Vive em arquivo próprio e recebe a autenticação do Master por injeção, como src/photo-routes.ts.
 */
import { Hono } from "hono";
import type { Context } from "hono";
import { readJsonObject } from "./json-body";
import { runScheduledJobs, type ScheduledEnv } from "./scheduled-handler";

export type ScheduledRouteEnv = { Bindings: ScheduledEnv; Variables: object };

export interface ScheduledRouteDeps<E extends ScheduledRouteEnv> {
  requireMaster: (c: Context<E>) => Promise<{ id: string } | null>;
  audit: (c: Context<E>, masterId: string, action: string, options: { companyId?: string; detail?: string }) => Promise<void>;
}

const NO_STORE = { "cache-control": "private, no-store" } as const;
const RUNS_LIMIT = 100;
const COMPANY_ID = /^[A-Za-z0-9_-]{1,80}$/;

type RunRow = { run_id: string; trigger_source: string; company_id: string; started_at: string; finished_at: string; status: string; counters_json: string; error_codes: string | null };

export function createScheduledRoutes<E extends ScheduledRouteEnv>(deps: ScheduledRouteDeps<E>): Hono<E> {
  const routes = new Hono<E>();

  routes.post("/master/scheduled/run", async (c) => {
    const master = await deps.requireMaster(c);
    if (!master) return c.json({ error: "Não autenticado" }, 401, NO_STORE);
    const body = await readJsonObject<{ companyId?: unknown }>(c.req);
    if (!body) return c.json({ error: "Corpo da requisição inválido" }, 400, NO_STORE);
    const companyId = body.companyId;
    if (companyId !== undefined && (typeof companyId !== "string" || !COMPANY_ID.test(companyId))) return c.json({ error: "Empresa inválida" }, 400, NO_STORE);
    const run = await runScheduledJobs(c.env, { trigger: "manual", ...(typeof companyId === "string" ? { companyId } : {}) });
    const failed = run.companies.filter((company) => company.status !== "ok").length;
    await deps.audit(c, master.id, "scheduled.run.manual", {
      ...(typeof companyId === "string" && run.companies.length ? { companyId } : {}),
      detail: `${run.companies.length} Empresa(s), ${failed} com falha`,
    });
    return c.json({ run }, 200, NO_STORE);
  });

  routes.get("/master/scheduled/runs", async (c) => {
    if (!await deps.requireMaster(c)) return c.json({ error: "Não autenticado" }, 401, NO_STORE);
    const rows = await c.env.DB.prepare(`SELECT run_id,trigger_source,company_id,started_at,finished_at,status,counters_json,error_codes
      FROM scheduled_runs ORDER BY started_at DESC,rowid DESC LIMIT ?1`).bind(RUNS_LIMIT).all<RunRow>();
    const runs = rows.results.map((row) => ({
      runId: row.run_id, trigger: row.trigger_source, companyId: row.company_id, startedAt: row.started_at, finishedAt: row.finished_at,
      status: row.status, counters: JSON.parse(row.counters_json) as unknown, errors: row.error_codes ? row.error_codes.split(",") : [],
    }));
    return c.json({ runs }, 200, NO_STORE);
  });

  return routes;
}
