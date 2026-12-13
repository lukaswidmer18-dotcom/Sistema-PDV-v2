import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createAppHarness, type AppHarness } from "../app-harness";
import { contract } from "./contract";

let h: AppHarness;
let errors: ReturnType<typeof vi.spyOn>;
const SECRET_DETAIL = "SQLITE_ERROR: no such column senha_interna_do_servidor";

beforeEach(() => {
  h = createAppHarness();
  h.addRegion("r1", "Campinas");
  errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

/** Troca o banco da Empresa por um que falha nas consultas de `table`, do jeito que o D1 falha: erro lançado ou promessa rejeitada. */
function breakCompanyDatabase(table: string, mode: "throws" | "rejects") {
  const real = h.env[h.binding] as D1Database;
  const broken = new Proxy(real, {
    get(target, property, receiver) {
      if (property !== "prepare") return Reflect.get(target, property, receiver);
      return (sql: string) => {
        if (!sql.includes(table)) return target.prepare(sql);
        if (mode === "throws") throw new Error(SECRET_DETAIL);
        const statement = target.prepare(sql);
        const failing = { bind: () => failing, first: () => Promise.reject(new Error(SECRET_DETAIL)), all: () => Promise.reject(new Error(SECRET_DETAIL)), run: () => Promise.reject(new Error(SECRET_DETAIL)), raw: () => Promise.reject(new Error(SECRET_DETAIL)) };
        void statement;
        return failing;
      };
    },
  });
  h.env[h.binding] = broken;
}

contract("f", "handler assíncrono que falha devolve erro controlado", () => {
  for (const mode of ["throws", "rejects"] as const) {
    it(`erro ${mode === "throws" ? "lançado" : "por promessa rejeitada"} vira 500 genérico em português, sem detalhe interno`, async () => {
      const admin = h.addUser({ role: "admin" });
      expect((await h.request("/api/regions", { token: admin.token })).status).toBe(200);
      breakCompanyDatabase("FROM regions", mode);
      const failed = await h.request("/api/regions", { token: admin.token });
      expect(failed.status).toBe(500);
      expect(failed.json).toEqual({ error: "Erro interno" });
      for (const leak of ["SQLITE", "senha_interna", "no such column", "at ", "stack", "regions"]) expect(failed.text, leak).not.toContain(leak);
      expect(failed.headers.get("content-type")).toMatch(/json/);
    });

    it(`o erro ${mode === "throws" ? "lançado" : "rejeitado"} fica registrado no log do servidor, com o caminho`, async () => {
      const admin = h.addUser({ role: "admin" });
      breakCompanyDatabase("FROM regions", mode);
      await h.request("/api/regions", { token: admin.token });
      expect(errors).toHaveBeenCalled();
      const logged = errors.mock.calls.map((call) => call.map(String).join(" ")).join("\n");
      expect(logged).toContain("/api/regions");
      expect(logged).toContain("Error");
    });
  }

  it("a falha de uma rota não derruba as outras", async () => {
    const admin = h.addUser({ role: "admin" });
    breakCompanyDatabase("FROM regions", "throws");
    expect((await h.request("/api/regions", { token: admin.token })).status).toBe(500);
    expect((await h.request("/api/products", { token: admin.token })).status).toBe(200);
  });

  it("corpo quebrado é erro do cliente (400), não 500", async () => {
    const admin = h.addUser({ role: "admin" });
    const refused = await h.request("/api/regions", { method: "POST", token: admin.token, rawBody: "{quebrado" });
    expect(refused.status).toBe(400);
    expect(refused.json).toEqual({ error: "Corpo da requisição inválido" });
    expect(errors).not.toHaveBeenCalled();
  });
});
