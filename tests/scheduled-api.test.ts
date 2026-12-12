import { beforeEach, describe, expect, it } from "vitest";
import worker from "../src/index";
import { createAppHarness, type AppHarness } from "./app-harness";
import { addJourney, count, one, seedCompany } from "./scheduled-fixture";

describe("disparo manual e consulta das rotinas agendadas (só Master)", () => {
  let h: AppHarness;
  let master: string;
  beforeEach(() => {
    h = createAppHarness("c1");
    seedCompany(h.company.sqlite, "c1");
    addJourney(h.company.sqlite, { id: "j1", localDate: "2020-01-01", startedAt: "2020-01-01 12:00:00" });
    master = h.addMasterSession();
  });

  it("recusa sem sessão, com sessão de Admin e de Promotor (não é rota pública nem do Admin)", async () => {
    const admin = h.addUser({ role: "admin" });
    const promoter = h.addUser({ role: "promotor" });
    for (const token of [undefined, admin.token, promoter.token]) {
      expect((await h.request("/api/master/scheduled/run", { method: "POST", body: {}, ...(token ? { token } : {}) })).status).toBe(401);
      expect((await h.request("/api/master/scheduled/runs", { ...(token ? { token } : {}) })).status).toBe(401);
    }
    expect(one(h.company.sqlite, "SELECT ended_at FROM journeys WHERE id='j1'")).toEqual({ ended_at: null });
  });

  it("o Master dispara a rotina, recebe contadores e a ação fica na auditoria", async () => {
    const result = await h.request("/api/master/scheduled/run", { method: "POST", body: {}, masterToken: master });
    expect(result.status).toBe(200);
    expect(result.headers.get("cache-control")).toBe("private, no-store");
    expect(result.json.run.trigger).toBe("manual");
    expect(result.json.run.companies).toHaveLength(1);
    expect(result.json.run.companies[0].steps.find((step: { step: string }) => step.step === "journeys").counters.closed).toBe(1);
    expect(one(h.company.sqlite, "SELECT ended_by_system AS s FROM journeys WHERE id='j1'")).toEqual({ s: 1 });
    expect(count(h.control.sqlite, "SELECT COUNT(*) AS n FROM master_audit_log WHERE action='scheduled.run.manual'")).toBe(1);
  });

  it("aceita restringir a uma Empresa e recusa corpo ou Empresa inválidos", async () => {
    const one = await h.request("/api/master/scheduled/run", { method: "POST", body: { companyId: "c1" }, masterToken: master });
    expect(one.json.run.companies.map((company: { companyId: string }) => company.companyId)).toEqual(["c1"]);
    const unknown = await h.request("/api/master/scheduled/run", { method: "POST", body: { companyId: "nao-existe" }, masterToken: master });
    expect(unknown.status).toBe(200);
    expect(unknown.json.run.companies).toEqual([]);
    for (const body of [{ companyId: 5 }, { companyId: "a b; DROP" }, { companyId: "x".repeat(81) }]) {
      expect((await h.request("/api/master/scheduled/run", { method: "POST", body, masterToken: master })).status).toBe(400);
    }
    expect((await h.request("/api/master/scheduled/run", { method: "POST", rawBody: "não é json", masterToken: master })).status).toBe(400);
    expect((await h.request("/api/master/scheduled/run", { method: "POST", rawBody: "[]", masterToken: master })).status).toBe(400);
  });

  it("lista as execuções registradas sem dado pessoal", async () => {
    await h.request("/api/master/scheduled/run", { method: "POST", body: {}, masterToken: master });
    const result = await h.request("/api/master/scheduled/runs", { masterToken: master });
    expect(result.status).toBe(200);
    expect(result.json.runs).toHaveLength(1);
    expect(result.json.runs[0]).toMatchObject({ companyId: "c1", trigger: "manual", status: "ok", errors: [] });
    expect(result.text).not.toMatch(/Sigiloso/);
  });
});

describe("export padrão do Worker", () => {
  it("expõe fetch (HTTP) e scheduled (Cron) e continua respondendo à API", async () => {
    expect(typeof worker.fetch).toBe("function");
    expect(typeof worker.scheduled).toBe("function");
    const response = await worker.request("/api/rota-que-nao-existe", {}, {});
    expect(response.status).toBe(404);
  });
});
