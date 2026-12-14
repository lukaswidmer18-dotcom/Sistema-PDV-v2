import { beforeEach, expect, it } from "vitest";
import { createAppHarness, type AppHarness } from "../app-harness";
import { contract } from "./contract";

let h: AppHarness;
const PASSWORD = "Senha-Forte-123";
beforeEach(() => {
  h = createAppHarness();
  h.addRegion("r1", "Campinas");
});

const login = (username: string, password: string) => h.request("/api/login", { method: "POST", body: { username, password } });
const sessionOf = (response: { headers: Headers }) => /session=([^;]+)/.exec(String(response.headers.get("set-cookie") ?? ""))?.[1];

contract("c", "login e sessão", () => {
  it("5 senhas erradas em 15 minutos bloqueiam a conta por 15 minutos, e ela destrava sozinha", async () => {
    h.addUser({ role: "supervisor", username: "Sara Supervisora", regionId: "r1" });
    // O servidor pede o Turnstile a partir da 4ª tentativa; o contrato vale com a verificação resolvida.
    h.env.TURNSTILE_SITE_KEY = "site-key-de-teste";
    h.env.TURNSTILE_SECRET = "segredo-de-teste";
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async () => new Response(JSON.stringify({ success: true, action: "login", hostname: "localhost" }))) as typeof fetch;
    try {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const wrong = await h.request("/api/login", { method: "POST", body: { username: "Sara Supervisora", password: "senha-errada-1" }, headers: attempt >= 3 ? { "x-turnstile-token": "t" } : {} });
        expect(wrong.json).toEqual({ error: "Usuário ou senha inválidos" });
      }
      const blocked = await h.request("/api/login", { method: "POST", body: { username: "Sara Supervisora", password: PASSWORD }, headers: { "x-turnstile-token": "t" } });
      expect(blocked.status).toBe(401);
      expect(blocked.json).toEqual({ error: "Usuário ou senha inválidos" });
      expect(sessionOf(blocked)).toBeUndefined();
      // 15 minutos depois: o bloqueio venceu e a senha certa entra de novo.
      h.control.sqlite.prepare("UPDATE login_attempts SET locked_until=datetime('now','-1 minutes')").run();
      const again = await login("Sara Supervisora", PASSWORD);
      expect(again.status).toBe(200);
      expect(sessionOf(again)).toBeTruthy();
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  it("usuário inexistente e senha errada devolvem o mesmo código e a mesma mensagem", async () => {
    h.addUser({ role: "admin", username: "Admin Existente" });
    const wrongPassword = await login("Admin Existente", "senha-errada-1");
    const unknownUser = await login("Ninguem Cadastrado", "senha-errada-1");
    expect(wrongPassword.status).toBe(401);
    expect(unknownUser.status).toBe(wrongPassword.status);
    expect(unknownUser.json).toEqual(wrongPassword.json);
    expect(wrongPassword.json).toEqual({ error: "Usuário ou senha inválidos" });
    expect(wrongPassword.headers.get("set-cookie")).toBeNull();
  });

  it("usuário desativado recebe a mesma recusa que senha errada", async () => {
    h.addUser({ role: "admin", username: "Admin Inativo", active: false });
    const refused = await login("Admin Inativo", PASSWORD);
    expect(refused.status).toBe(401);
    expect(refused.json).toEqual({ error: "Usuário ou senha inválidos" });
  });

  it("login certo abre uma sessão que funciona, e sair a encerra", async () => {
    h.addUser({ role: "admin", username: "Admin Login" });
    const entered = await login("Admin Login", PASSWORD);
    expect(entered.status, entered.text).toBe(200);
    const token = sessionOf(entered)!;
    expect(token).toBeTruthy();
    expect((await h.request("/api/me", { token })).status).toBe(200);
    expect((await h.request("/api/logout", { method: "POST", token })).status).toBe(200);
    expect((await h.request("/api/me", { token })).status).toBe(401);
  });

  it("sessão vencida é recusada", async () => {
    const admin = h.addUser({ role: "admin" });
    expect((await h.request("/api/regions", { token: admin.token })).status).toBe(200);
    h.control.sqlite.prepare("UPDATE sessions SET expires_at=datetime('now','-1 minute') WHERE user_id=?").run(admin.id);
    const refused = await h.request("/api/regions", { token: admin.token });
    expect(refused.status).toBe(401);
    expect(refused.json).toEqual({ error: "Não autenticado" });
  });

  it("sem cookie de sessão nenhuma rota operacional responde", async () => {
    for (const path of ["/api/regions", "/api/pdvs", "/api/visits", "/api/performance", "/api/review", "/api/me/month"]) {
      expect((await h.request(path)).status, path).toBe(401);
    }
  });

  it("redefinir a senha derruba as sessões do usuário", async () => {
    const admin = h.addUser({ role: "admin", username: "Admin Um" });
    const supervisor = h.addUser({ role: "supervisor", regionId: "r1", username: "Supervisor Um" });
    expect((await h.request("/api/me", { token: supervisor.token })).status).toBe(200);
    const reset = await h.request(`/api/users/${supervisor.id}/reset-password`, { method: "POST", token: admin.token });
    expect(reset.status, reset.text).toBe(200);
    expect((await h.request("/api/me", { token: supervisor.token })).status).toBe(401);
    expect(h.control.sqlite.prepare("SELECT COUNT(*) AS n FROM sessions WHERE user_id=?").get(supervisor.id)).toEqual({ n: 0 });
  });

  it("desativar o usuário derruba as sessões dele", async () => {
    const admin = h.addUser({ role: "admin", username: "Admin Um" });
    const supervisor = h.addUser({ role: "supervisor", regionId: "r1", username: "Supervisor Um" });
    expect((await h.request("/api/me", { token: supervisor.token })).status).toBe(200);
    const deactivated = await h.request(`/api/users/${supervisor.id}`, { method: "PATCH", token: admin.token, body: { active: false } });
    expect(deactivated.status, deactivated.text).toBe(200);
    expect((await h.request("/api/me", { token: supervisor.token })).status).toBe(401);
    expect((await login("Supervisor Um", PASSWORD)).status).toBe(401);
  });

  it("a sessão da senha provisória só alcança a troca de senha", async () => {
    h.addUser({ role: "admin", username: "Admin Novo", mustChangePassword: true });
    const entered = await login("Admin Novo", PASSWORD);
    expect(entered.status, entered.text).toBe(200);
    expect(entered.json.user.mustChangePassword).toBe(true);
    const token = sessionOf(entered)!;
    for (const path of ["/api/regions", "/api/pdvs", "/api/users", "/api/visits", "/api/performance", "/api/review"]) {
      const refused = await h.request(path, { token });
      expect(refused.status, path).toBe(403);
      expect(refused.text, path).not.toMatch(/"(regions|pdvs|users|visits)":\[/);
    }
    expect((await h.request("/api/me", { token })).status).toBe(200);
    const changed = await h.request("/api/change-password", { method: "POST", token, body: { password: "Senha-Pessoal-Forte-9", confirmation: "Senha-Pessoal-Forte-9" } });
    expect(changed.status, changed.text).toBe(200);
    expect((await h.request("/api/regions", { token })).status).toBe(403);
    await h.completeSecondFactorSetup(token);
    expect((await h.request("/api/regions", { token })).status).toBe(200);
  });

  it("senha provisória vencida não entra", async () => {
    h.addUser({ role: "admin", username: "Admin Vencido", mustChangePassword: true, temporaryPasswordExpiresAt: "2000-01-01 00:00:00" });
    const refused = await login("Admin Vencido", PASSWORD);
    expect(refused.status).toBe(401);
    expect(refused.json).toEqual({ error: "Usuário ou senha inválidos" });
  });
});
