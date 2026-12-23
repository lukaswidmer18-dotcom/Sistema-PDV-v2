import { constants } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import { OPERATIONAL_SCHEMA, describeMissingSchema, diffSchema, missingOperationalSchema } from "../src/operational-schema";
import { createAppHarness, type AppHarness } from "./app-harness";
import { createTestDatabase } from "./d1-sqlite";

describe("esquema operacional exigido", () => {
  it("o banco com todas as migrations atende ao esquema listado", async () => {
    const { d1 } = createTestDatabase();
    expect(await missingOperationalSchema(d1)).toEqual([]);
  });

  it("cobre as tabelas e colunas que as migrations 0016 a 0021 e 0024 criaram", () => {
    expect(OPERATIONAL_SCHEMA.checklist_items).toContain("active");
    expect(OPERATIONAL_SCHEMA.form_field_configs).toBeDefined();
    expect(OPERATIONAL_SCHEMA.visit_form_extra_answers).toBeDefined();
    expect(OPERATIONAL_SCHEMA.visit_review_flags).toEqual(expect.arrayContaining(["resolved_by", "resolution_note", "resolved_support_session_id"]));
    expect(OPERATIONAL_SCHEMA.degustation_requests).toBeDefined();
    expect(OPERATIONAL_SCHEMA.degustation_pdf_chunks).toBeDefined();
  });

  it("aponta tabela e coluna ausentes, mesmo com `users` presente", async () => {
    const { sqlite, d1 } = createTestDatabase();
    sqlite.exec("DROP TABLE form_field_configs; ALTER TABLE checklist_items DROP COLUMN active;");
    const missing = await missingOperationalSchema(d1);
    expect(missing).toEqual(expect.arrayContaining(["form_field_configs", "checklist_items.active"]));
    expect(missing).not.toContain("users");
  });

  it("no D1 real a tabela interna _cf_KV é protegida: a leitura do esquema não pode tocar nela", async () => {
    const { sqlite, d1 } = createTestDatabase();
    sqlite.exec("CREATE TABLE _cf_KV (key TEXT PRIMARY KEY, value BLOB) WITHOUT ROWID");
    // O D1 recusa (SQLITE_AUTH) qualquer leitura de _cf_KV, inclusive pragma_table_info; o autorizador reproduz isso.
    sqlite.setAuthorizer((_action, arg1, arg2) => (arg1 === "_cf_KV" || arg2 === "_cf_KV" ? constants.SQLITE_DENY : constants.SQLITE_OK));
    expect(await missingOperationalSchema(d1)).toEqual([]);
  });

  it("diffSchema é puro e separa tabela inteira de coluna", () => {
    const present = new Map([["a", new Set(["x"])]]);
    expect(diffSchema({ a: ["x", "y"], b: ["z"] }, present)).toEqual(["a.y", "b"]);
    expect(describeMissingSchema(["b", "a.y"])).toMatch(/tabelas ausentes: b; colunas ausentes: a\.y/);
  });
});

describe("POST /api/master/companies/:id/provision", () => {
  let h: AppHarness;
  let master: string;
  beforeEach(() => { h = createAppHarness(); master = h.addMasterSession(); });

  it("ativa o banco que tem o esquema completo", async () => {
    const result = await h.request("/api/master/companies/c1/provision", { method: "POST", masterToken: master });
    expect(result.status).toBe(200);
    expect(result.json).toEqual({ ok: true, binding: "COMPANY_C1" });
  });

  it("recusa com 409 listando o que falta, sem ativar a Empresa", async () => {
    h.control.sqlite.exec("UPDATE companies SET d1_provisioned=0 WHERE id='c1'");
    h.company.sqlite.exec("DROP TABLE visit_form_extra_answers; ALTER TABLE checklist_items DROP COLUMN active;");
    const result = await h.request("/api/master/companies/c1/provision", { method: "POST", masterToken: master });
    expect(result.status).toBe(409);
    expect(result.json.error).toContain("visit_form_extra_answers");
    expect(result.json.error).toContain("checklist_items.active");
    expect(result.json.missing).toEqual(expect.arrayContaining(["visit_form_extra_answers", "checklist_items.active"]));
    expect(h.control.sqlite.prepare("SELECT d1_provisioned AS p FROM companies WHERE id='c1'").get()).toEqual({ p: 0 });
  });

  it("recusa banco cujo cadastro da Empresa não confere", async () => {
    h.company.sqlite.exec("UPDATE companies SET name='Outra Empresa'");
    const result = await h.request("/api/master/companies/c1/provision", { method: "POST", masterToken: master });
    expect(result.status).toBe(409);
  });

  it("sem o binding no Worker publicado, diz o que falta e que os ambientes não compartilham Empresas", async () => {
    h.control.sqlite.exec("UPDATE companies SET d1_provisioned=0 WHERE id='c1'");
    delete h.env[h.binding];
    const result = await h.request("/api/master/companies/c1/provision", { method: "POST", masterToken: master });
    expect(result.status).toBe(409);
    expect(result.json.code).toBe("company_binding_missing");
    expect(result.json.error).toContain("db/company-databases.json");
    expect(result.json.error).toContain("Homologação e produção não compartilham");
    expect(h.control.sqlite.prepare("SELECT d1_provisioned AS p FROM companies WHERE id='c1'").get()).toEqual({ p: 0 });
  });

  it("exige sessão Master", async () => {
    expect((await h.request("/api/master/companies/c1/provision", { method: "POST" })).status).toBe(401);
  });
});
