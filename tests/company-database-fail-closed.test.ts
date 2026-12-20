import { beforeEach, describe, expect, it } from "vitest";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";
import { POISON_MARK, poisonControlDatabase } from "./isolation-seed";

/**
 * Empresa sem banco operacional utilizável falha fechada: erro controlado e nunca cai no banco de controle.
 * O banco de controle recebe linhas operacionais "envenenadas" com o id da Empresa; se algum caminho cair nele, a marca aparece.
 */
let h: AppHarness;
let admin: TestUser;
let promotor: TestUser;

beforeEach(() => {
  h = createAppHarness("c1");
  admin = h.addUser({ role: "admin", username: "Admin Alfa" });
  promotor = h.addUser({ role: "promotor", username: "Promotor Alfa", password: "Senha-Forte-123" });
  poisonControlDatabase(h.control.sqlite, "c1");
});

const breakers: Array<{ name: string; apply: () => void }> = [
  { name: "banco não provisionado", apply: () => h.control.sqlite.exec("UPDATE companies SET d1_provisioned=0 WHERE id='c1'") },
  { name: "binding ausente neste Worker", apply: () => { delete h.env[h.binding]; } },
  { name: "binding que não é um banco", apply: () => { h.env[h.binding] = "não sou um D1"; } },
  { name: "nome de binding inválido no cadastro", apply: () => h.control.sqlite.exec("UPDATE companies SET d1_binding_name='COMPANY_DE_OUTRA_EMPRESA' WHERE id='c1'") },
  { name: "nome de binding vazio no cadastro", apply: () => h.control.sqlite.exec("UPDATE companies SET d1_binding_name=NULL WHERE id='c1'") },
];

describe.each(breakers)("$name", ({ apply }) => {
  beforeEach(() => apply());

  it("o login da Empresa recusa com mensagem controlada", async () => {
    const result = await h.request("/api/login", { method: "POST", body: { username: "Promotor Alfa", password: "Senha-Forte-123", deviceId: crypto.randomUUID() } });
    expect(result.status).toBe(503);
    expect(result.json).toEqual({ error: "Empresa sem banco operacional provisionado" });
    expect(result.text).not.toContain(POISON_MARK);
  });

  for (const path of ["/api/me", "/api/pdvs", "/api/regions", "/api/products", "/api/visits", "/api/review", "/api/degustation/requests", "/api/queue/refusals"]) {
    it(`GET ${path} com sessão válida devolve 503 controlado, sem detalhe interno e sem o banco de controle`, async () => {
      const result = await h.request(path, { token: admin.token });
      expect(result.status, result.text.slice(0, 200)).toBe(503);
      expect(result.json).toEqual({ error: "Empresa sem banco operacional provisionado", code: "company_database_unavailable" });
      expect(result.text).not.toContain(POISON_MARK);
      expect(result.text).not.toContain("COMPANY_");
    });
  }

  it("escrita com sessão válida também falha fechada e não grava no banco de controle", async () => {
    const before = h.control.sqlite.prepare("SELECT COUNT(*) AS n FROM pdvs").get();
    const result = await h.request("/api/pdvs", { method: "POST", body: { name: "Loja Nova", clifor: "999" }, token: admin.token });
    expect(result.status).toBe(503);
    expect(h.control.sqlite.prepare("SELECT COUNT(*) AS n FROM pdvs").get()).toEqual(before);
  });

  it("o Promotor também recebe 503 controlado", async () => {
    const result = await h.request("/api/journeys/current", { token: promotor.token });
    expect(result.status).toBe(503);
    expect(result.json.code).toBe("company_database_unavailable");
  });
});

describe("rotas públicas da Degustação", () => {
  it("Empresa sem banco provisionado não recebe solicitação e não cai no banco de controle", async () => {
    h.control.sqlite.exec("UPDATE companies SET d1_provisioned=0 WHERE id='c1'");
    const status = await h.request("/api/public/degustation/c1/config");
    expect(status.status).toBeGreaterThanOrEqual(400);
    expect(status.text).not.toContain(POISON_MARK);
  });
});
