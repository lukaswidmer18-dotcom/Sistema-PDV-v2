import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RecoveryMessage } from "../src/password-recovery";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";

/** Ticket 34, parte 2: link de recuperação de senha. O envio é um dublê; nenhum provedor está ligado. */
const APP_URL = "https://primor.exemplo.com";
const NEW_PASSWORD = "Outra-Senha-456";

let h: AppHarness;
let admin: TestUser;
let sent: RecoveryMessage[];

beforeEach(() => {
  h = createAppHarness();
  h.addRegion("r1", "Campinas");
  admin = h.addUser({ role: "admin", username: "Ana Admin" });
  giveEmail(admin.id, "ana@exemplo.com");
  sent = [];
  h.env.RECOVERY_MAILER = { send: vi.fn(async (message: RecoveryMessage) => { sent.push(message); }) };
  h.env.APP_URL = APP_URL;
  h.env.TURNSTILE_SITE_KEY = "site-key-de-teste";
  h.env.TURNSTILE_SECRET = "segredo-de-teste";
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ success: true, action: "password_recovery", hostname: "localhost" }))));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function giveEmail(id: string, email: string) {
  h.company.sqlite.prepare("UPDATE users SET email=? WHERE id=?").run(email, id);
  h.control.sqlite.prepare("UPDATE auth_users SET email=? WHERE id=?").run(email, id);
}
const ask = (username: string, headers: Record<string, string> = { "x-turnstile-token": "t" }) =>
  h.request("/api/password-recovery/request", { method: "POST", body: { username }, headers });
const reset = (token: string, password = NEW_PASSWORD, confirmation = password) =>
  h.request("/api/password-recovery/reset", { method: "POST", body: { token, password, confirmation } });
const tokenOf = (message: RecoveryMessage) => /\/redefinir-senha#([A-Za-z0-9_-]+)/.exec(message.text)?.[1] ?? "";
const login = (username: string, password: string) =>
  h.request("/api/login", { method: "POST", body: { username, password, deviceId: crypto.randomUUID() } });
async function linkFor(username: string) {
  const before = sent.length;
  expect((await ask(username)).status).toBe(200);
  expect(sent.length).toBe(before + 1);
  return tokenOf(sent[sent.length - 1]);
}

describe("disponibilidade", () => {
  it("sem provedor de envio, sem endereço ou sem Turnstile a tela continua mandando pedir ao Admin", async () => {
    expect((await h.request("/api/password-recovery")).json).toEqual({ available: true, siteKey: "site-key-de-teste" });
    for (const key of ["RECOVERY_MAILER", "APP_URL", "TURNSTILE_SECRET", "TURNSTILE_SITE_KEY"]) {
      const kept = h.env[key];
      delete h.env[key];
      expect((await h.request("/api/password-recovery")).json, key).toEqual({ available: false, siteKey: null });
      expect((await ask("Ana Admin")).status, key).toBe(503);
      h.env[key] = kept;
    }
    expect(sent).toHaveLength(0);
  });
});

describe("pedir o link", () => {
  it("manda para o e-mail cadastrado, com o endereço da configuração, e guarda só o hash", async () => {
    const token = await linkFor("ana admin");
    expect(sent[0].to).toBe("ana@exemplo.com");
    expect(sent[0].text).toContain(`${APP_URL}/redefinir-senha#`);
    expect(sent[0].text).toContain("30 minutos");
    expect(token.length).toBeGreaterThanOrEqual(40);
    const rows = h.control.sqlite.prepare("SELECT * FROM password_reset_tokens").all();
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain(token);
  });

  it("responde igual quando a conta não existe, não tem e-mail ou está desativada", async () => {
    h.addUser({ role: "promotor", regionId: "r1", username: "Sem Email" });
    const off = h.addUser({ role: "supervisor", regionId: "r1", username: "Desativada", active: false });
    giveEmail(off.id, "off@exemplo.com");
    const ok = await ask("Ana Admin");
    for (const name of ["Ninguem", "Sem Email", "Desativada"]) {
      const other = await ask(name);
      expect([other.status, other.text], name).toEqual([ok.status, ok.text]);
    }
    expect(sent).toHaveLength(1);
  });

  it("não manda link para a Diretoria, cuja senha só o dono do produto redefine, e responde igual", async () => {
    const director = h.addUser({ role: "diretoria", username: "Dora" });
    giveEmail(director.id, "dora@exemplo.com");
    const ok = await ask("Ana Admin");
    const other = await ask("Dora");
    expect([other.status, other.text]).toEqual([ok.status, ok.text]);
    expect(sent.map((message) => message.to)).toEqual(["ana@exemplo.com"]);
  });

  it("um link pedido antes de a conta virar Diretoria deixa de valer", async () => {
    const token = await linkFor("Ana Admin");
    h.control.sqlite.prepare("UPDATE auth_users SET role='diretoria' WHERE id=?").run(admin.id);
    expect((await reset(token)).status).toBe(400);
  });

  it("exige Turnstile válido e nome preenchido", async () => {
    expect((await ask("Ana Admin", {})).status).toBe(403);
    expect((await ask("   ")).status).toBe(400);
    expect((await h.request("/api/password-recovery/request", { method: "POST", rawBody: "{" })).status).toBe(400);
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("fora do ar"); }));
    expect((await ask("Ana Admin")).status).toBe(503);
    expect(sent).toHaveLength(0);
  });

  it("limita por usuário sem mudar a resposta, e por IP com 429", async () => {
    const answers = [];
    for (let i = 0; i < 4; i += 1) answers.push(await ask("Ana Admin"));
    expect(new Set(answers.map((answer) => `${answer.status} ${answer.text}`)).size).toBe(1);
    expect(sent).toHaveLength(3);
    h.env.LOGIN_RATE_LIMIT = { limit: async () => ({ success: false }) };
    expect((await ask("Ana Admin")).status).toBe(429);
    expect((await reset("qualquer")).status).toBe(429);
  });

  it("falha no envio não muda a resposta nem leva e-mail ou token para o log", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    h.env.RECOVERY_MAILER = { send: async (message: RecoveryMessage) => { throw new Error(`recusado ${message.to} ${message.text}`); } };
    expect((await ask("Ana Admin")).status).toBe(200);
    expect(logged).toHaveBeenCalled();
    expect(JSON.stringify(logged.mock.calls)).not.toMatch(/exemplo\.com|redefinir-senha/);
  });
});

describe("redefinir pelo link", () => {
  it("troca a senha, derruba sessões e rosto, destrava a conta e registra o evento", async () => {
    h.control.sqlite.prepare("INSERT INTO passkeys (credential_id,scope,owner_id,public_key,label) VALUES ('cred-1','user',?,'k','Celular')").run(admin.id);
    for (let i = 0; i < 5; i += 1) await login("Ana Admin", "errada-errada");
    const token = await linkFor("Ana Admin");

    expect((await reset(token)).status).toBe(200);

    expect((await h.request("/api/me", { token: admin.token })).status).toBe(401);
    expect(h.control.sqlite.prepare("SELECT COUNT(*) AS n FROM passkeys").get()).toEqual({ n: 0 });
    expect((await login("Ana Admin", "Senha-Forte-123")).status).toBe(401);
    const entered = await login("Ana Admin", NEW_PASSWORD);
    expect(entered.status, entered.text).toBe(200);
    const events = h.control.sqlite.prepare("SELECT event_type,user_id,actor_id FROM security_account_events").all();
    expect(events).toEqual([{ event_type: "password_recovered", user_id: admin.id, actor_id: admin.id }]);
  });

  it("vale uma vez, por 30 minutos, e um pedido novo anula o anterior", async () => {
    const first = await linkFor("Ana Admin");
    const second = await linkFor("Ana Admin");
    expect((await reset(first)).status).toBe(400);
    expect((await reset(second)).status).toBe(200);
    expect((await reset(second)).status).toBe(400);
    const third = await linkFor("Ana Admin");
    h.control.sqlite.prepare("UPDATE password_reset_tokens SET expires_at=datetime('now','-1 second')").run();
    const expired = await reset(third, "Mais-Uma-789");
    expect(expired.status).toBe(400);
    expect(expired.json.error).toBe("Link inválido ou vencido. Peça outro.");
  });

  it("trocar o e-mail ou a senha, ou desativar, mata o link pendente", async () => {
    const byEmail = await linkFor("Ana Admin");
    giveEmail(admin.id, "outro@exemplo.com");
    expect((await reset(byEmail)).status).toBe(400);
    const byPassword = await linkFor("Ana Admin");
    h.control.sqlite.prepare("UPDATE auth_users SET password_hash='trocada' WHERE id=?").run(admin.id);
    expect((await reset(byPassword)).status).toBe(400);
    const supervisor = h.addUser({ role: "supervisor", regionId: "r1", username: "Sofia" });
    giveEmail(supervisor.id, "sofia@exemplo.com");
    const byDeactivation = await linkFor("Sofia");
    h.control.sqlite.prepare("UPDATE auth_users SET active=0 WHERE id=?").run(supervisor.id);
    expect((await reset(byDeactivation)).status).toBe(400);
  });

  it("uma troca feita pelo Admin enquanto o link está sendo usado prevalece", async () => {
    const early = await linkFor("Ana Admin");
    // O Admin já gravou no banco da Empresa; o espelho do controle ainda não foi atualizado.
    h.company.sqlite.prepare("UPDATE users SET password_hash='do-admin' WHERE id=?").run(admin.id);
    expect((await reset(early)).status).toBe(400);
    h.control.sqlite.prepare("UPDATE auth_users SET password_hash='do-admin' WHERE id=?").run(admin.id);
    const late = await linkFor("Ana Admin");
    // A troca cai entre a conferência do link e a gravação (durante o cálculo do hash da senha nova).
    const derive = crypto.subtle.deriveBits.bind(crypto.subtle);
    vi.spyOn(crypto.subtle, "deriveBits").mockImplementation(async (...args) => {
      h.company.sqlite.prepare("UPDATE users SET email='novo@exemplo.com' WHERE id=?").run(admin.id);
      return derive(...args);
    });
    expect((await reset(late)).status).toBe(400);
    expect(h.company.sqlite.prepare("SELECT password_hash FROM users WHERE id=?").get(admin.id)).toEqual({ password_hash: "do-admin" });
    expect((await h.request("/api/me", { token: admin.token })).status).toBe(200);
  });

  it("senha fraca ou confirmação diferente não gastam o link", async () => {
    const token = await linkFor("Ana Admin");
    expect((await reset(token, "curta")).status).toBe(400);
    expect((await reset(token, NEW_PASSWORD, "diferente-1234")).status).toBe(400);
    expect((await reset(token, "ana admin")).status).toBe(400);
    expect((await reset(token)).status).toBe(200);
  });

  it("recusa corpo quebrado e token que não existe", async () => {
    expect((await h.request("/api/password-recovery/reset", { method: "POST", rawBody: "{" })).status).toBe(400);
    expect((await reset("")).status).toBe(400);
    expect((await reset("inventado")).status).toBe(400);
  });
});
