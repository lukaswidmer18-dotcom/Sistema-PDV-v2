import { beforeEach, describe, expect, it } from "vitest";
import { createAppHarness, type AppHarness } from "./app-harness";

let h: AppHarness;
beforeEach(() => {
  h = createAppHarness();
  h.addRegion("r1", "Campinas");
});

describe("redefinição de senha por perfil", () => {
  const targetRoles = ["admin", "admin_terceiro", "supervisor", "promotor", "promotor_terceiro", "diretoria"] as const;

  it("Admin Terceiro não redefine a senha de Admin, Admin Terceiro nem Diretoria", async () => {
    const actor = h.addUser({ role: "admin_terceiro", username: "Terceiro Um" });
    for (const role of ["admin", "admin_terceiro", "diretoria"] as const) {
      const target = h.addUser({ role, username: `Alvo ${role}` });
      const before = h.company.sqlite.prepare("SELECT password_hash FROM users WHERE id=?").get(target.id);
      const result = await h.request(`/api/users/${target.id}/reset-password`, { method: "POST", token: actor.token });
      expect(result.status, role).toBeGreaterThanOrEqual(400);
      expect(result.json.temporaryPassword).toBeUndefined();
      expect(h.company.sqlite.prepare("SELECT password_hash FROM users WHERE id=?").get(target.id)).toEqual(before);
    }
  });

  it("Admin Terceiro continua redefinindo Supervisor e Promotor", async () => {
    const actor = h.addUser({ role: "admin_terceiro", username: "Terceiro Um" });
    for (const role of ["supervisor", "promotor", "promotor_terceiro"] as const) {
      const target = h.addUser({ role, regionId: "r1", username: `Alvo ${role}` });
      const result = await h.request(`/api/users/${target.id}/reset-password`, { method: "POST", token: actor.token });
      expect(result.status, role).toBe(200);
      expect(result.json.temporaryPassword).toMatch(/^[A-Za-z0-9]{10}$/);
      expect(h.company.sqlite.prepare("SELECT must_change_password AS m FROM users WHERE id=?").get(target.id)).toEqual({ m: 1 });
    }
  });

  it("Admin redefine Admin e Terceiro, mas nunca a Diretoria nem a si mesmo", async () => {
    const actor = h.addUser({ role: "admin", username: "Admin Um" });
    const outcomes: Record<string, number> = {};
    for (const role of targetRoles) {
      const target = h.addUser({ role, regionId: role === "supervisor" || role.startsWith("promotor") ? "r1" : null, username: `Alvo ${role}` });
      outcomes[role] = (await h.request(`/api/users/${target.id}/reset-password`, { method: "POST", token: actor.token })).status;
    }
    expect(outcomes).toEqual({ admin: 200, admin_terceiro: 200, supervisor: 200, promotor: 200, promotor_terceiro: 200, diretoria: 400 });
    expect((await h.request(`/api/users/${actor.id}/reset-password`, { method: "POST", token: actor.token })).status).toBe(400);
  });

  it("não deixa perfis sem poder de Admin redefinirem senhas", async () => {
    const supervisor = h.addUser({ role: "supervisor", regionId: "r1" });
    const target = h.addUser({ role: "promotor", regionId: "r1" });
    expect((await h.request(`/api/users/${target.id}/reset-password`, { method: "POST", token: supervisor.token })).status).toBe(403);
  });
});

describe("corpo JSON inválido", () => {
  it("devolve 400 em português, sem erro 500, nas rotas que liam o corpo sem proteção", async () => {
    const admin = h.addUser({ role: "admin" });
    const product = { name: "Produto", sku: "SKU1" };
    await h.request("/api/products", { method: "POST", token: admin.token, body: product });
    const productId = (h.company.sqlite.prepare("SELECT id FROM products").get() as { id: string }).id;
    const cases: Array<[string, string, string | undefined]> = [
      ["POST", "/api/login", undefined],
      ["POST", "/api/change-password", admin.token],
      ["PUT", "/api/checklist/draft", admin.token],
      ["PUT", "/api/form-fields/validity", admin.token],
      ["PATCH", `/api/products/${productId}`, admin.token],
      ["POST", "/api/master/login", undefined],
      ["POST", "/api/master/bootstrap", undefined],
    ];
    for (const [method, path, token] of cases) {
      for (const rawBody of ["{não é json", "null", "[1,2]", '"texto"']) {
        const result = await h.request(path, { method, token, rawBody });
        expect(result.status, `${method} ${path} ${rawBody}`).toBeLessThan(500);
        expect(result.status, `${method} ${path} ${rawBody}`).toBeGreaterThanOrEqual(400);
        expect(typeof result.json?.error, `${method} ${path} ${rawBody}`).toBe("string");
      }
    }
    expect((await h.request("/api/login", { method: "POST", rawBody: "{quebrado" })).json).toEqual({ error: "Corpo da requisição inválido" });
  });

  it("não altera o Produto quando o corpo é inválido", async () => {
    const admin = h.addUser({ role: "admin" });
    await h.request("/api/products", { method: "POST", token: admin.token, body: { name: "Original", sku: "S1" } });
    const id = (h.company.sqlite.prepare("SELECT id FROM products").get() as { id: string }).id;
    const result = await h.request(`/api/products/${id}`, { method: "PATCH", token: admin.token, rawBody: "{" });
    expect(result.status).toBe(400);
    expect(h.company.sqlite.prepare("SELECT name FROM products WHERE id=?").get(id)).toEqual({ name: "Original" });
  });
});

describe("troca obrigatória da senha provisória", () => {
  it("bloqueia as rotas de negócio com 403 e código estável enquanto a senha é provisória", async () => {
    const user = h.addUser({ role: "admin", mustChangePassword: true, temporaryPasswordExpiresAt: "2999-01-01 00:00:00" });
    for (const path of ["/api/users", "/api/regions", "/api/pdvs", "/api/products", "/api/performance", "/api/review", "/api/summary", "/api/gps/live", "/api/degustation/requests"]) {
      const result = await h.request(path, { token: user.token });
      expect(result.status, path).toBe(403);
      expect(result.json.code, path).toBe("password_change_required");
      expect(typeof result.json.error).toBe("string");
    }
    const write = await h.request("/api/regions", { method: "POST", token: user.token, body: { name: "Nova", timeZone: "America/Sao_Paulo" } });
    expect(write.status).toBe(403);
    expect(h.company.sqlite.prepare("SELECT COUNT(*) AS n FROM regions WHERE name='Nova'").get()).toEqual({ n: 0 });
  });

  it("bloqueia também o Promotor, inclusive no pacote de campo", async () => {
    const user = h.addUser({ role: "promotor", regionId: "r1", mustChangePassword: true, temporaryPasswordExpiresAt: "2999-01-01 00:00:00" });
    const result = await h.request("/api/field/package", { token: user.token });
    expect(result.status).toBe(403);
    expect(result.json.code).toBe("password_change_required");
  });

  it("mantém /me, /change-password e /logout funcionando para o primeiro acesso", async () => {
    const user = h.addUser({ role: "admin", password: "Provisoria123", mustChangePassword: true, temporaryPasswordExpiresAt: "2999-01-01 00:00:00" });
    const me = await h.request("/api/me", { token: user.token });
    expect(me.status).toBe(200);
    expect(me.json.user.mustChangePassword).toBe(true);

    const weak = await h.request("/api/change-password", { method: "POST", token: user.token, body: { password: "Provisoria123", confirmation: "Provisoria123" } });
    expect(weak.status).toBe(400);
    expect((await h.request("/api/users", { token: user.token })).status).toBe(403);

    const changed = await h.request("/api/change-password", { method: "POST", token: user.token, body: { password: "Senha-Nova-456", confirmation: "Senha-Nova-456" } });
    expect(changed.status).toBe(200);
    expect(changed.json.user.mustChangePassword).toBe(false);
    expect((await h.request("/api/users", { token: user.token })).status).toBe(200);
    expect(h.control.sqlite.prepare("SELECT must_change_password AS m FROM auth_users WHERE id=?").get(user.id)).toEqual({ m: 0 });

    const logout = await h.request("/api/logout", { method: "POST", token: user.token });
    expect(logout.status).toBe(200);
  });

  it("logout continua disponível para quem ainda não trocou a senha", async () => {
    const user = h.addUser({ role: "promotor", regionId: "r1", mustChangePassword: true, temporaryPasswordExpiresAt: "2999-01-01 00:00:00" });
    expect((await h.request("/api/logout", { method: "POST", token: user.token })).status).toBe(200);
    expect((await h.request("/api/me", { token: user.token })).status).toBe(401);
  });

  it("trata senha provisória vencida como troca pendente", async () => {
    const user = h.addUser({ role: "admin", mustChangePassword: true, temporaryPasswordExpiresAt: "2020-01-01 00:00:00" });
    const result = await h.request("/api/users", { token: user.token });
    expect(result.status).toBe(403);
    expect(result.json.code).toBe("password_change_required");
  });

  it("não restringe quem já trocou a senha nem a sessão de suporte", async () => {
    const admin = h.addUser({ role: "admin", mustChangePassword: false });
    expect((await h.request("/api/users", { token: admin.token })).status).toBe(200);
    const support = h.startSupportSession();
    const viaSupport = await h.request("/api/users", { supportToken: support.token });
    expect(viaSupport.status).toBe(200);
  });

  it("exige sessão válida: sem cookie continua 401", async () => {
    expect((await h.request("/api/users")).status).toBe(401);
    expect((await h.request("/api/me")).status).toBe(401);
  });
});

describe("banco operacional da Empresa", () => {
  it("rotas autenticadas usam o banco da Empresa e não o de controle", async () => {
    const admin = h.addUser({ role: "admin" });
    await h.request("/api/regions", { method: "POST", token: admin.token, body: { name: "Sul", timeZone: "America/Sao_Paulo" } });
    expect(h.company.sqlite.prepare("SELECT COUNT(*) AS n FROM regions WHERE name='Sul'").get()).toEqual({ n: 1 });
    expect(h.control.sqlite.prepare("SELECT COUNT(*) AS n FROM regions WHERE name='Sul'").get()).toEqual({ n: 0 });
  });
});
