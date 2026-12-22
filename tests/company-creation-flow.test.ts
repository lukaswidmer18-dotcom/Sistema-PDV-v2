import { beforeEach, describe, expect, it } from "vitest";
import { createAppHarness, type AppHarness } from "./app-harness";
import { createTestDatabase } from "./d1-sqlite";

/**
 * Criar uma Empresa nova de ponta a ponta, como o comando técnico faz: cadastrar no controle, registrar o banco
 * (binding publicado no Worker), provisionar (conferir o esquema) e só então ativar e criar o primeiro Admin.
 */
let h: AppHarness;
let master: string;
let companyId: string;
let binding: string;

const bindingFor = (id: string) => `COMPANY_${id.replace(/[^a-zA-Z0-9]/g, "_").toUpperCase()}`;

/** Banco D1 novo da Empresa: todas as migrations e o cadastro dela, como `copy-company-d1` deixa. */
function newCompanyDatabase(id: string, name: string) {
  const db = createTestDatabase();
  db.sqlite.prepare("INSERT INTO companies(id,name) VALUES (?,?)").run(id, name);
  return db;
}

const control = (sql: string, ...params: Array<string | number>) => h.control.sqlite.prepare(sql).get(...params) as Record<string, unknown> | undefined;

beforeEach(async () => {
  h = createAppHarness("c0");
  master = h.addMasterSession();
  const created = await h.request("/api/master/customers", { method: "POST", masterToken: master, body: { name: "Cliente Novo", companyName: "Empresa Nova", contactName: "Maria Souza", contactEmail: "maria@example.com" } });
  expect(created.status, created.text).toBe(201);
  companyId = created.json.companyId;
  binding = bindingFor(companyId);
});

describe("Empresa nova pelo comando técnico", () => {
  it("nasce sem banco: não está ativa e ainda não tem binding", () => {
    expect(control("SELECT d1_provisioned AS p, d1_binding_name AS b FROM companies WHERE id=?", companyId)).toEqual({ p: 0, b: null });
  });

  it("recusa provisionar enquanto o Worker publicado não tem o binding, e explica", async () => {
    const result = await h.request(`/api/master/companies/${companyId}/provision`, { method: "POST", masterToken: master });
    expect(result.status).toBe(409);
    expect(result.json.code).toBe("company_binding_missing");
    expect(result.json.error).toMatch(/ainda não tem o banco desta Empresa/i);
    expect(result.json.error).toMatch(/company-databases\.json/);
    expect(control("SELECT d1_provisioned AS p FROM companies WHERE id=?", companyId)).toEqual({ p: 0 });
  });

  it("recusa criar o primeiro Admin antes de provisionar, sem erro interno", async () => {
    const result = await h.request(`/api/master/companies/${companyId}/admin`, { method: "POST", masterToken: master, body: { username: "Maria Souza" } });
    expect(result.status, result.text).toBe(409);
    expect(result.json.error).toMatch(/banco/i);
  });

  it("recusa banco cujo esquema está incompleto, lista o que falta e deixa a Empresa desativada", async () => {
    const db = newCompanyDatabase(companyId, "Empresa Nova");
    db.sqlite.exec("DROP TABLE visit_form_extra_answers; ALTER TABLE checklist_items DROP COLUMN active;");
    h.env[binding] = db.d1;
    const result = await h.request(`/api/master/companies/${companyId}/provision`, { method: "POST", masterToken: master });
    expect(result.status).toBe(409);
    expect(result.json.missing).toEqual(expect.arrayContaining(["visit_form_extra_answers", "checklist_items.active"]));
    expect(control("SELECT d1_provisioned AS p FROM companies WHERE id=?", companyId)).toEqual({ p: 0 });
    // sem ativação o login da Empresa continua recusado
    expect((await h.request("/api/login", { method: "POST", body: { username: "Maria Souza", password: "Qualquer-Senha-1" } })).status).toBe(401);
  });

  it("caminho feliz: provisiona, ativa, cria o primeiro Admin e ele entra e lê só o banco da Empresa", async () => {
    const db = newCompanyDatabase(companyId, "Empresa Nova");
    h.env[binding] = db.d1;

    const provisioned = await h.request(`/api/master/companies/${companyId}/provision`, { method: "POST", masterToken: master });
    expect(provisioned.status, provisioned.text).toBe(200);
    expect(provisioned.json).toEqual({ ok: true, binding });
    expect(control("SELECT d1_provisioned AS p, d1_binding_name AS b FROM companies WHERE id=?", companyId)).toEqual({ p: 1, b: binding });
    expect(control("SELECT action FROM master_audit_log WHERE company_id=? AND action='company.database.provision'", companyId)).toEqual({ action: "company.database.provision" });

    const admin = await h.request(`/api/master/companies/${companyId}/admin`, { method: "POST", masterToken: master, body: { username: "Maria Souza", email: "maria@example.com" } });
    expect(admin.status, admin.text).toBe(201);
    expect(db.sqlite.prepare("SELECT COUNT(*) AS n FROM users WHERE company_id=? AND role='admin'").get(companyId)).toEqual({ n: 1 });

    const login = await h.request("/api/login", { method: "POST", body: { username: "Maria Souza", password: admin.json.temporaryPassword } });
    expect(login.status, login.text).toBe(200);
    const cookie = String(login.headers.get("set-cookie") ?? "");
    const token = /session=([^;]+)/.exec(cookie)?.[1];
    expect(token).toBeTruthy();

    // a senha provisória só abre a troca de senha; com a senha pessoal o Admin lê o banco da Empresa
    expect((await h.request("/api/regions", { token: token! })).status).toBe(403);
    const changed = await h.request("/api/change-password", { method: "POST", token: token!, body: { password: "Senha-Pessoal-Forte-9", confirmation: "Senha-Pessoal-Forte-9" } });
    expect(changed.status, changed.text).toBe(200);
    // Admin ainda precisa do autenticador: sem ele a sessão só alcança a configuração
    expect((await h.request("/api/regions", { token: token! })).status).toBe(403);
    await h.completeSecondFactorSetup(token!);
    const regions = await h.request("/api/regions", { token: token! });
    expect(regions.status).toBe(200);
    expect(regions.json).toEqual({ regions: [] });
  });
});
