import { beforeEach, describe, expect, it } from "vitest";
import { createAppHarness, type AppHarness } from "./app-harness";

let h: AppHarness;
beforeEach(() => {
  h = createAppHarness();
  h.addRegion("r1", "Campinas");
});

/** Toda rota que mexe em dado da Empresa. As públicas (login, saúde, Degustação pública) ficam de fora de propósito. */
const protectedRoutes: Array<[string, string]> = [
  ["GET", "/api/checklist/config"],
  ["PUT", "/api/checklist/draft"],
  ["PATCH", "/api/checklist/draft/publish"],
  ["GET", "/api/form-fields/config"],
  ["PUT", "/api/form-fields/price"],
  ["GET", "/api/regions"],
  ["POST", "/api/regions"],
  ["PATCH", "/api/regions/r1"],
  ["GET", "/api/field/package"],
  ["GET", "/api/users"],
  ["POST", "/api/users"],
  ["GET", "/api/users/x/region-impact"],
  ["PATCH", "/api/users/x"],
  ["DELETE", "/api/users/x"],
  ["POST", "/api/users/x/reset-password"],
  ["GET", "/api/promoters"],
  ["GET", "/api/pdvs"],
  ["POST", "/api/pdvs"],
  ["GET", "/api/pdvs/x/region-impact"],
  ["PATCH", "/api/pdvs/x"],
  ["DELETE", "/api/pdvs/x"],
  ["GET", "/api/pdvs/x/products"],
  ["PUT", "/api/pdvs/x/products"],
  ["GET", "/api/products"],
  ["POST", "/api/products"],
  ["PATCH", "/api/products/x"],
  ["GET", "/api/routes"],
  ["POST", "/api/routes"],
  ["GET", "/api/journeys/current"],
  ["POST", "/api/journeys"],
  ["PATCH", "/api/journeys/x/finish"],
  ["POST", "/api/journeys/location"],
  ["GET", "/api/consent-term"],
  ["POST", "/api/consent-term/accept"],
  ["GET", "/api/consent-terms"],
  ["POST", "/api/consent-terms"],
  ["GET", "/api/master/companies/c1/consent-terms"],
  ["POST", "/api/master/companies/c1/consent-terms"],
  ["GET", "/api/gps/live"],
  ["GET", "/api/gps/history"],
  ["GET", "/api/gps/access-log"],
  ["GET", "/api/visits"],
  ["POST", "/api/visits"],
  ["GET", "/api/visits/x/form-records"],
  ["POST", "/api/visits/x/form-records"],
  ["DELETE", "/api/visits/x/form-records/y"],
  ["PATCH", "/api/visits/x/finish"],
  ["PATCH", "/api/visits/x/incomplete"],
  ["GET", "/api/performance"],
  ["GET", "/api/review"],
  ["PATCH", "/api/review/x/resolve"],
  ["GET", "/api/summary"],
  ["GET", "/api/degustation/requests"],
  ["GET", "/api/degustation/requests/x/pdf"],
  ["PATCH", "/api/degustation/requests/x/decision"],
  ["DELETE", "/api/degustation/requests/x/pdf"],
  ["GET", "/api/me"],
];

describe("rotas protegidas sem sessão", () => {
  it.each(protectedRoutes)("%s %s devolve 401 e nenhum dado da Empresa", async (method, path) => {
    const result = await h.request(path, { method, body: method === "GET" || method === "DELETE" ? undefined : {} });
    expect(result.status).toBe(401);
    expect(result.text).not.toContain("Campinas");
    expect(result.text).not.toContain("Empresa Teste");
  });

  it("um token inventado também é 401", async () => {
    const admin = h.addUser({ role: "admin" });
    expect((await h.request("/api/users", { token: admin.token })).status).toBe(200);
    expect((await h.request("/api/users", { token: "token-que-nunca-existiu" })).status).toBe(401);
  });

  it("a sessão que venceu deixa de valer", async () => {
    const admin = h.addUser({ role: "admin" });
    h.control.sqlite.prepare("UPDATE sessions SET expires_at=datetime('now','-1 minute') WHERE user_id=?").run(admin.id);
    expect((await h.request("/api/regions", { token: admin.token })).status).toBe(401);
  });

  it("o usuário desativado perde o acesso mesmo com a sessão aberta", async () => {
    const admin = h.addUser({ role: "admin" });
    h.control.sqlite.prepare("UPDATE auth_users SET active=0 WHERE id=?").run(admin.id);
    expect((await h.request("/api/regions", { token: admin.token })).status).toBe(401);
  });
});
