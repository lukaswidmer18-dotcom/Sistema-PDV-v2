/**
 * Orquestração das rotinas agendadas (Cron Trigger e disparo manual do Master).
 *
 * Percorre as Empresas ativas do banco de controle, abre o D1 de cada uma (binding COMPANY_<UUID_EM_MAIÚSCULAS>) e roda as rotinas de
 * `scheduled-jobs.ts`, uma Empresa de cada vez. Cada rotina falha isolada: um erro numa etapa ou numa Empresa vira código no resultado e
 * não derruba as demais. O resultado e o registro em `scheduled_runs` (banco de controle) só têm contadores e códigos de erro.
 */
import {
  SCHEDULED_LIMITS, closeForgottenJourneys, closeForgottenVisits, expireVisitPhotos, purgeDegustationPdfs, purgeLocations, purgeQueueRefusals,
  type ScheduledLimits,
} from "./scheduled-jobs";
import { runRepetitionStep } from "./route-repetition-generation";
import { purgeLoginAttempts } from "./login-throttle";
import { purgeSecurityLog } from "./security-log";
import { toDbTimestamp } from "./scheduled-time";

export type ScheduledEnv = { DB: D1Database } & Record<string, unknown>;
export type ScheduledTrigger = "cron" | "manual";
export type StepName = "visits" | "journeys" | "locations" | "degustation" | "photos" | "refusals" | "repetition";
export type StepResult = { step: StepName; ok: boolean; counters?: Record<string, number | boolean>; error?: string };
export type CompanyStatus = "ok" | "partial" | "failed";
export type CompanyRun = { companyId: string; status: CompanyStatus; steps: StepResult[] };
/** Limpeza do banco de controle (uma vez por dia): contadores de login parados há mais de 24 horas e eventos de segurança com mais de 12 meses. `error` leva só o código da falha. */
export type ControlCleanup = { loginAttempts: { purged: number }; securityLog: { events: number; orphanAccess: number } } | { error: string };
export type ScheduledRun = { runId: string; trigger: ScheduledTrigger; startedAt: string; finishedAt: string; companies: CompanyRun[]; control: ControlCleanup | null };
export type ScheduledOptions = { trigger: ScheduledTrigger; now?: Date; limits?: ScheduledLimits; companyId?: string };

/** O Cron roda de hora em hora; a limpeza do controle roda só na execução desta hora (UTC), 03:00 em Brasília. O disparo manual sempre limpa. */
export const CONTROL_CLEANUP_HOUR_UTC = 6;

async function cleanControl(control: D1Database, now: Date): Promise<ControlCleanup> {
  try { return { loginAttempts: await purgeLoginAttempts(control, now), securityLog: await purgeSecurityLog(control, now) }; }
  catch (error) { return { error: errorCode("database", error) }; }
}

/** Mesmo nome de binding que o Worker usa para abrir o banco de cada Empresa. */
export function companyBindingName(companyId: string): string {
  return `COMPANY_${companyId.replace(/[^a-zA-Z0-9]/g, "_").toUpperCase()}`;
}

/** Só o tipo do erro e a etapa, nunca a mensagem: mensagens de banco podem carregar trechos de dado. */
function errorCode(step: StepName | "database", error: unknown): string {
  const name = error instanceof Error ? error.name : "Error";
  return `${step}:${name.replace(/[^A-Za-z0-9_]/g, "").slice(0, 40) || "Error"}`;
}

type Step = { name: StepName; run: (db: D1Database, companyId: string, now: Date, limits: ScheduledLimits, manual: boolean) => Promise<Record<string, number | boolean>> };

const STEPS: readonly Step[] = [
  { name: "visits", run: async (db, companyId, now, limits) => ({ ...await closeForgottenVisits(db, companyId, now, limits) }) },
  { name: "journeys", run: async (db, companyId, now, limits) => ({ ...await closeForgottenJourneys(db, companyId, now, limits) }) },
  { name: "locations", run: async (db, companyId) => ({ ...await purgeLocations(db, companyId) }) },
  { name: "degustation", run: async (db, companyId, now, limits) => ({ ...await purgeDegustationPdfs(db, companyId, now, limits) }) },
  { name: "photos", run: async (db, companyId, now, limits) => ({ ...await expireVisitPhotos(db, companyId, now, limits) }) },
  { name: "refusals", run: async (db, companyId, now, limits) => ({ ...await purgeQueueRefusals(db, companyId, now, limits) }) },
  { name: "repetition", run: async (db, companyId, now, _limits, manual) => ({ ...await runRepetitionStep(db, companyId, now, { hourSlice: manual ? null : now.getUTCHours() }) }) },
];

async function runCompany(db: D1Database, companyId: string, now: Date, limits: ScheduledLimits, manual: boolean): Promise<CompanyRun> {
  const steps: StepResult[] = [];
  for (const step of STEPS) {
    try {
      steps.push({ step: step.name, ok: true, counters: await step.run(db, companyId, now, limits, manual) });
    } catch (error) {
      steps.push({ step: step.name, ok: false, error: errorCode(step.name, error) });
    }
  }
  const failures = steps.filter((step) => !step.ok).length;
  return { companyId, status: failures === 0 ? "ok" : failures === steps.length ? "failed" : "partial", steps };
}

function resolveCompanyDatabase(env: ScheduledEnv, companyId: string, binding: string | null): D1Database | null {
  if (binding !== companyBindingName(companyId)) return null;
  const db = env[binding];
  return db && typeof (db as D1Database).prepare === "function" ? (db as D1Database) : null;
}

async function recordRun(control: D1Database, run: ScheduledRun, company: CompanyRun): Promise<void> {
  const counters = Object.fromEntries(company.steps.filter((step) => step.counters).map((step) => [step.step, step.counters]));
  const errors = company.steps.flatMap((step) => (step.error ? [step.error] : []));
  await control.prepare(`INSERT INTO scheduled_runs (id,run_id,trigger_source,company_id,started_at,finished_at,status,counters_json,error_codes)
    VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9)`)
    .bind(crypto.randomUUID(), run.runId, run.trigger, company.companyId, run.startedAt, run.finishedAt, company.status, JSON.stringify(counters), errors.length ? errors.join(",") : null).run();
}

/**
 * Roda as rotinas em todas as Empresas ativas (cliente e Empresa ativos, banco provisionado) ou só em `options.companyId`.
 * Lança só se o banco de controle não puder ser lido; falhas por Empresa ou etapa vão no resultado.
 */
export async function runScheduledJobs(env: ScheduledEnv, options: ScheduledOptions): Promise<ScheduledRun> {
  const now = options.now ?? new Date();
  const limits = options.limits ?? SCHEDULED_LIMITS;
  const startedAt = toDbTimestamp(now);
  const companies = (await env.DB.prepare(`SELECT co.id,co.d1_binding_name FROM companies co JOIN customers cu ON cu.id=co.customer_id
      WHERE co.status='active' AND cu.status='active' AND co.d1_provisioned=1 AND (?1 IS NULL OR co.id=?1) ORDER BY co.id`)
    .bind(options.companyId ?? null).all<{ id: string; d1_binding_name: string | null }>()).results;

  const results: CompanyRun[] = [];
  for (const company of companies) {
    const db = resolveCompanyDatabase(env, company.id, company.d1_binding_name);
    if (!db) {
      results.push({ companyId: company.id, status: "failed", steps: [{ step: "visits", ok: false, error: errorCode("database", new Error("binding")) }] });
      continue;
    }
    try { results.push(await runCompany(db, company.id, now, limits, options.trigger === "manual")); }
    catch (error) { results.push({ companyId: company.id, status: "failed", steps: [{ step: "visits", ok: false, error: errorCode("database", error) }] }); }
  }

  const control = options.trigger === "manual" || now.getUTCHours() === CONTROL_CLEANUP_HOUR_UTC ? await cleanControl(env.DB, now) : null;
  const run: ScheduledRun = { runId: crypto.randomUUID(), trigger: options.trigger, startedAt, finishedAt: toDbTimestamp(new Date()), companies: results, control };
  // O registro é auxiliar: se o banco de controle recusar a escrita, o trabalho já feito continua valendo.
  try {
    for (const company of results) await recordRun(env.DB, run, company);
    await env.DB.prepare("DELETE FROM scheduled_runs WHERE started_at < datetime('now','-30 days')").run();
  } catch (error) {
    console.error(`Falha ao registrar a execução agendada (${errorCode("database", error)})`);
  }
  return run;
}

/** Entrada do Cron Trigger: `scheduledTime` é o instante programado, que fixa o relógio da execução. */
export function handleScheduled(controller: { scheduledTime: number }, env: ScheduledEnv, ctx: { waitUntil(promise: Promise<unknown>): void }): void {
  ctx.waitUntil(runScheduledJobs(env, { trigger: "cron", now: new Date(controller.scheduledTime) }));
}
