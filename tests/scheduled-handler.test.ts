import { beforeEach, describe, expect, it, vi } from "vitest";
import { SCHEDULED_LIMITS } from "../src/scheduled-jobs";
import { companyBindingName, handleScheduled, runScheduledJobs, type ScheduledEnv } from "../src/scheduled-handler";
import { createTestDatabase } from "./d1-sqlite";
import { addDegustation, addEvent, addJourney, addPhoto, addVisit, count, one, seedCompany } from "./scheduled-fixture";

const A = "aaaaaaaa-0000-4000-8000-000000000001";
const B = "bbbbbbbb-0000-4000-8000-000000000002";
const NOW = new Date("2026-12-12T09:00:00Z");

type World = { control: ReturnType<typeof createTestDatabase>; companies: Record<string, ReturnType<typeof createTestDatabase>>; env: ScheduledEnv };

function createWorld(): World {
  const control = createTestDatabase();
  control.sqlite.exec(`INSERT INTO customers(id,name,status) VALUES ('cu-ok','Cliente','active'),('cu-off','Cliente suspenso','suspended');`);
  const companies: World["companies"] = {};
  const env: ScheduledEnv = { DB: control.d1 };
  const add = (id: string, customer: string, options: { status?: string; provisioned?: number; bind?: boolean } = {}) => {
    control.sqlite.prepare("INSERT INTO companies(id,name,customer_id,status,d1_binding_name,d1_provisioned) VALUES (?,?,?,?,?,?)")
      .run(id, `Empresa ${id.slice(0, 4)}`, customer, options.status ?? "active", companyBindingName(id), options.provisioned ?? 1);
    const db = createTestDatabase();
    seedCompany(db.sqlite, id);
    companies[id] = db;
    if (options.bind !== false) env[companyBindingName(id)] = db.d1;
  };
  add(A, "cu-ok");
  add(B, "cu-ok");
  return Object.assign({ control, companies, env }, { add });
}

function seedWork(db: ReturnType<typeof createTestDatabase>, companyId: string) {
  addJourney(db.sqlite, { id: `j-${companyId}`, companyId, localDate: "2026-12-11", startedAt: "2026-12-11 11:00:00" });
  addVisit(db.sqlite, { id: `v-${companyId}`, companyId, journeyId: `j-${companyId}`, startedAt: "2026-12-11 12:00:00" });
  addEvent(db.sqlite, `v-${companyId}`, "2026-12-11T12:20:00Z", "checklist_answered", companyId);
  addDegustation(db.sqlite, { id: `d-${companyId}`, companyId, eventDate: "2024-05-01", status: "APPROVED" });
  addPhoto(db.sqlite, { id: `ph-${companyId}`, companyId, visitId: `v-${companyId}`, capturedAt: "2025-01-10T12:05:00.000Z" });
}

const stepOf = (run: Awaited<ReturnType<typeof runScheduledJobs>>, companyId: string, step: string) =>
  run.companies.find((company) => company.companyId === companyId)?.steps.find((item) => item.step === step);

let world: World & { add?: unknown };
beforeEach(() => {
  world = createWorld();
  seedWork(world.companies[A], A);
  seedWork(world.companies[B], B);
});

describe("percurso das Empresas", () => {
  it("roda todas as rotinas em cada Empresa ativa, com contadores por etapa", async () => {
    const run = await runScheduledJobs(world.env, { trigger: "cron", now: NOW });
    expect(run.companies.map((company) => [company.companyId, company.status])).toEqual([[A, "ok"], [B, "ok"]]);
    expect(stepOf(run, A, "visits")?.counters).toEqual({ closed: 1, remaining: 0, skipped: 0 });
    expect(stepOf(run, A, "journeys")?.counters).toEqual({ closed: 1, remaining: 0, skipped: 0 });
    expect(stepOf(run, A, "degustation")?.counters).toEqual({ purged: 1, failed: 0, more: false });
    expect(stepOf(run, A, "photos")?.counters).toEqual({ purged: 1, failed: 0, more: false });
    for (const [id, db] of Object.entries(world.companies)) {
      expect(one(db.sqlite, "SELECT status FROM visits WHERE id=?", `v-${id}`)).toEqual({ status: "INCOMPLETE" });
      expect(one(db.sqlite, "SELECT ended_by_system AS s,ended_at FROM journeys WHERE id=?", `j-${id}`)).toEqual({ s: 1, ended_at: "2026-12-11 12:20:00" });
    }
  });

  it("a conferência das Rotas da Repetição roda no Cron (uma fatia por hora) e no disparo manual", async () => {
    const cron = await runScheduledJobs(world.env, { trigger: "cron", now: NOW });
    expect(stepOf(cron, A, "repetition")).toMatchObject({ ok: true, counters: { promoters: 0, created: 0, updated: 0, exceptions: 0, failed: 0, more: false } });
    const manual = await runScheduledJobs(world.env, { trigger: "manual", now: NOW, companyId: A });
    expect(stepOf(manual, A, "repetition")?.ok).toBe(true);
  });

  it("só percorre Empresa e cliente ativos, com banco provisionado", async () => {
    const add = (world as unknown as { add: (id: string, customer: string, options?: object) => void }).add;
    add("suspensa", "cu-ok", { status: "suspended" });
    add("cliente-suspenso", "cu-off");
    add("sem-banco", "cu-ok", { provisioned: 0 });
    const run = await runScheduledJobs(world.env, { trigger: "cron", now: NOW });
    expect(run.companies.map((company) => company.companyId)).toEqual([A, B]);
  });

  it("companyId restringe a execução a uma Empresa", async () => {
    const run = await runScheduledJobs(world.env, { trigger: "manual", now: NOW, companyId: B });
    expect(run.companies.map((company) => company.companyId)).toEqual([B]);
    expect(one(world.companies[A].sqlite, "SELECT ended_at FROM journeys WHERE id=?", `j-${A}`)).toEqual({ ended_at: null });
  });

  it("é idempotente: a segunda execução não encerra nem apaga mais nada", async () => {
    await runScheduledJobs(world.env, { trigger: "cron", now: NOW });
    const run = await runScheduledJobs(world.env, { trigger: "cron", now: new Date("2026-12-12T10:00:00Z") });
    expect(stepOf(run, A, "visits")?.counters).toEqual({ closed: 0, remaining: 0, skipped: 0 });
    expect(stepOf(run, A, "journeys")?.counters).toEqual({ closed: 0, remaining: 0, skipped: 0 });
    expect(stepOf(run, A, "degustation")?.counters).toEqual({ purged: 0, failed: 0, more: false });
    expect(stepOf(run, A, "photos")?.counters).toEqual({ purged: 0, failed: 0, more: false });
  });

  it("lote parcial: devolve o que ficou e termina nas execuções seguintes", async () => {
    for (const index of [1, 2]) addPhoto(world.companies[A].sqlite, { id: `extra-${index}`, companyId: A, visitId: `v-${A}`, capturedAt: `2025-01-10T12:1${index}:00.000Z` });
    const limits = { ...SCHEDULED_LIMITS, photoBatch: 2 };
    const first = await runScheduledJobs(world.env, { trigger: "cron", now: NOW, limits });
    expect(stepOf(first, A, "photos")?.counters).toEqual({ purged: 2, failed: 0, more: true });
    const second = await runScheduledJobs(world.env, { trigger: "cron", now: NOW, limits });
    expect(stepOf(second, A, "photos")?.counters).toEqual({ purged: 1, failed: 0, more: false });
  });
});

describe("falha isolada", () => {
  it("uma Empresa sem binding falha sozinha; a outra roda normalmente", async () => {
    delete world.env[companyBindingName(A)];
    const run = await runScheduledJobs(world.env, { trigger: "cron", now: NOW });
    expect(run.companies.find((company) => company.companyId === A)).toMatchObject({ status: "failed", steps: [{ ok: false, error: "database:Error" }] });
    expect(run.companies.find((company) => company.companyId === B)?.status).toBe("ok");
    expect(one(world.companies[B].sqlite, "SELECT ended_by_system AS s FROM journeys WHERE id=?", `j-${B}`)).toEqual({ s: 1 });
  });

  it("uma etapa quebrada numa Empresa não derruba as outras etapas nem as outras Empresas", async () => {
    world.companies[A].sqlite.exec("DROP TABLE degustation_pdf_chunks; DROP TABLE degustation_requests;");
    const run = await runScheduledJobs(world.env, { trigger: "cron", now: NOW });
    const a = run.companies.find((company) => company.companyId === A);
    expect(a?.status).toBe("partial");
    expect(a?.steps.filter((step) => !step.ok).map((step) => step.step)).toEqual(["degustation"]);
    expect(a?.steps.find((step) => step.step === "degustation")?.error).toBe("degustation:Error");
    expect(stepOf(run, A, "journeys")?.counters?.closed).toBe(1);
    expect(stepOf(run, A, "photos")?.counters?.purged).toBe(1);
    expect(run.companies.find((company) => company.companyId === B)?.status).toBe("ok");
  });

  it("o resultado e o registro guardam só código de erro, nunca a mensagem nem dado pessoal", async () => {
    world.companies[A].sqlite.exec("DROP TABLE degustation_pdf_chunks; DROP TABLE degustation_requests;");
    const run = await runScheduledJobs(world.env, { trigger: "cron", now: NOW });
    const rows = world.control.sqlite.prepare("SELECT * FROM scheduled_runs ORDER BY company_id").all() as Array<Record<string, string | null>>;
    const everything = JSON.stringify([run, rows]);
    expect(everything).not.toMatch(/Sigiloso|latitude|no such table|-23\./);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ company_id: A, trigger_source: "cron", status: "partial", error_codes: "degustation:Error" });
    expect(JSON.parse(rows[0].counters_json as string).journeys).toEqual({ closed: 1, remaining: 0, skipped: 0 });
    expect(rows[1]).toMatchObject({ company_id: B, status: "ok", error_codes: null });
  });

  it("falha ao registrar a execução não desfaz nem esconde o trabalho feito", async () => {
    world.control.sqlite.exec("DROP TABLE scheduled_runs");
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const run = await runScheduledJobs(world.env, { trigger: "cron", now: NOW });
    expect(run.companies.map((company) => company.status)).toEqual(["ok", "ok"]);
    expect(spy).toHaveBeenCalledOnce();
    expect(spy.mock.calls[0].join(" ")).not.toMatch(/no such table/);
    spy.mockRestore();
  });

  it("falha ao ler as Empresas do banco de controle é erro da execução (aparece como cron falho)", async () => {
    world.control.sqlite.exec("PRAGMA foreign_keys=OFF; DROP TABLE customers");
    await expect(runScheduledJobs(world.env, { trigger: "cron", now: NOW })).rejects.toThrow();
  });
});

describe("registro de execuções", () => {
  it("apaga registros com mais de 30 dias e mantém os novos", async () => {
    world.control.sqlite.exec(`INSERT INTO scheduled_runs(id,run_id,trigger_source,company_id,started_at,finished_at,status,counters_json)
      VALUES ('old','r','cron','${A}','2020-01-01 00:00:00','2020-01-01 00:00:01','ok','{}')`);
    await runScheduledJobs(world.env, { trigger: "cron", now: NOW });
    expect(count(world.control.sqlite, "SELECT COUNT(*) AS n FROM scheduled_runs WHERE id='old'")).toBe(0);
    expect(count(world.control.sqlite, "SELECT COUNT(*) AS n FROM scheduled_runs")).toBe(2);
  });
});

describe("entrada do Cron Trigger", () => {
  it("usa o horário programado como relógio e entrega o trabalho ao waitUntil", async () => {
    const pending: Promise<unknown>[] = [];
    handleScheduled({ scheduledTime: NOW.getTime() }, world.env, { waitUntil: (promise) => { pending.push(promise); } });
    expect(pending).toHaveLength(1);
    await Promise.all(pending);
    expect(one(world.companies[A].sqlite, "SELECT ended_by_system AS s FROM journeys WHERE id=?", `j-${A}`)).toEqual({ s: 1 });
    expect(one(world.control.sqlite, "SELECT trigger_source AS t FROM scheduled_runs LIMIT 1")).toEqual({ t: "cron" });
  });
});
