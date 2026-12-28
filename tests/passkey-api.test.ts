import { beforeEach, describe, expect, it } from "vitest";
import { createAppHarness, hashPasswordForTest, type AppHarness, type TestUser } from "./app-harness";
import { createFakeAuthenticator, type FakeAuthenticator, type FakeOptions } from "./fake-authenticator";

/**
 * Entrar com rosto ou digital (ticket 33): o cadastro pede a sessão aberta e a senha; a entrada dispensa usuário e senha.
 * Fala com o Worker como o navegador falaria, com um autenticador de mentira que assina de verdade.
 */
const PASSWORD = "Senha-Forte-123";
let h: AppHarness;
let admin: TestUser;
let device: FakeAuthenticator;

beforeEach(() => {
  h = createAppHarness();
  admin = h.addUser({ role: "admin", username: "Ana Admin", id: "a1" });
  h.control.sqlite.prepare("INSERT INTO master_users(id,username,username_key,email,password_hash) VALUES ('mm1','Marta Master','marta master','marta@example.com',?)").run(hashPasswordForTest(PASSWORD));
  device = createFakeAuthenticator();
});

const count = (table: string) => (h.control.sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
const cookieValue = (setCookie: string | null, name: string) => new RegExp(`${name}=([^;]+)`).exec(setCookie ?? "")?.[1];

async function registerUser(token = admin.token, authenticator = device) {
  const options = await h.request("/api/passkeys/options", { method: "POST", token, body: { password: PASSWORD } });
  expect(options.status, options.text).toBe(200);
  const saved = await h.request("/api/passkeys", { method: "POST", token, body: { challengeId: options.json.challengeId, response: authenticator.register(options.json.options.challenge) } });
  expect(saved.status, saved.text).toBe(201);
  return options;
}
async function enter(options: FakeOptions = {}, authenticator = device, scope = "") {
  const start = await h.request(`/api${scope}/passkeys/login/options`, { method: "POST", body: {} });
  expect(start.status, start.text).toBe(200);
  return h.request(`/api${scope}/passkeys/login`, { method: "POST", body: { challengeId: start.json.challengeId, response: authenticator.authenticate(start.json.options.challenge, options) } });
}

describe("cadastro do rosto ou digital", () => {
  it("pede sessão e a senha, exige verificação no aparelho e guarda só a chave pública", async () => {
    expect((await h.request("/api/passkeys/options", { method: "POST", body: { password: PASSWORD } })).status).toBe(401);
    const wrong = await h.request("/api/passkeys/options", { method: "POST", token: admin.token, body: { password: "senha-errada-1" } });
    expect(wrong.status).toBe(422);
    expect(count("passkey_challenges")).toBe(0);

    const options = await registerUser();
    expect(options.json.options.authenticatorSelection).toMatchObject({ userVerification: "required", residentKey: "required" });
    expect(options.json.options.rp).toMatchObject({ id: "localhost", name: "Primor" });
    expect(count("passkeys")).toBe(1);
    expect(count("passkey_challenges")).toBe(0);

    const list = await h.request("/api/passkeys", { token: admin.token });
    expect(list.json.passkeys).toHaveLength(1);
    expect(list.json.passkeys[0]).toMatchObject({ id: device.id, lastUsedAt: null });
    expect(list.json.passkeys[0]).not.toHaveProperty("publicKey");
  });

  it("recusa resposta sem verificação do usuário ou de outro endereço, e o desafio não vale duas vezes", async () => {
    const start = async () => (await h.request("/api/passkeys/options", { method: "POST", token: admin.token, body: { password: PASSWORD } })).json;
    const save = (challengeId: string, response: unknown) => h.request("/api/passkeys", { method: "POST", token: admin.token, body: { challengeId, response } });

    const first = await start();
    expect((await save(first.challengeId, device.register(first.options.challenge, { userVerified: false }))).status).toBe(422);
    const second = await start();
    expect((await save(second.challengeId, device.register(second.options.challenge, { origin: "https://golpe.example" }))).status).toBe(422);
    expect((await save(second.challengeId, device.register(second.options.challenge))).status).toBe(422);
    expect(count("passkeys")).toBe(0);
  });

  it("senha errada no cadastro conta no mesmo bloqueio do login", async () => {
    const attempt = (password: string) => h.request("/api/passkeys/options", { method: "POST", token: admin.token, body: { password } });
    for (let i = 0; i < 5; i += 1) expect((await attempt("senha-errada-1")).status).toBe(422);
    expect((await attempt(PASSWORD)).status).toBe(429);
    expect((await h.request("/api/login", { method: "POST", body: { username: "Ana Admin", password: PASSWORD } })).status).toBe(401);
    expect(h.control.sqlite.prepare("SELECT event_type FROM security_events").all()).toEqual([{ event_type: "account_locked" }]);
  });

  it("a sessão de suporte do Master não cadastra o rosto em nome do Admin", async () => {
    const support = h.startSupportSession();
    const result = await h.request("/api/passkeys/options", { method: "POST", supportToken: support.token, body: { password: PASSWORD } });
    expect(result.status).toBe(403);
  });
});

describe("entrada com rosto ou digital", () => {
  it("abre a sessão sem usuário nem senha e anota o uso", async () => {
    await registerUser();
    const result = await enter();
    expect(result.status, result.text).toBe(200);
    expect(result.json.user).toMatchObject({ username: "Ana Admin", role: "admin" });
    const token = cookieValue(result.headers.get("set-cookie"), "session") as string;
    expect((await h.request("/api/me", { token })).status).toBe(200);
    expect((await h.request("/api/passkeys", { token })).json.passkeys[0].lastUsedAt).not.toBeNull();
  });

  it("recusa credencial desconhecida, assinatura sem verificação, outro endereço e desafio repetido", async () => {
    await registerUser();
    expect((await enter({}, createFakeAuthenticator())).status).toBe(401);
    expect((await enter({ userVerified: false })).status).toBe(401);
    expect((await enter({ origin: "https://golpe.example" })).status).toBe(401);

    const start = await h.request("/api/passkeys/login/options", { method: "POST", body: {} });
    const body = { challengeId: start.json.challengeId, response: device.authenticate(start.json.options.challenge) };
    expect((await h.request("/api/passkeys/login", { method: "POST", body })).status).toBe(200);
    expect((await h.request("/api/passkeys/login", { method: "POST", body })).status).toBe(401);
  });

  it("não entra com usuário desativado, Empresa suspensa ou senha provisória", async () => {
    await registerUser();
    h.company.sqlite.prepare("UPDATE users SET active=0 WHERE id='a1'").run();
    expect((await enter()).status).toBe(401);
    h.company.sqlite.prepare("UPDATE users SET active=1 WHERE id='a1'").run();
    h.control.sqlite.prepare("UPDATE auth_users SET active=1 WHERE id='a1'").run();

    h.control.sqlite.prepare("UPDATE companies SET status='suspended'").run();
    expect((await enter()).status).toBe(401);
    h.control.sqlite.prepare("UPDATE companies SET status='active'").run();

    h.company.sqlite.prepare("UPDATE users SET must_change_password=1 WHERE id='a1'").run();
    h.control.sqlite.prepare("UPDATE auth_users SET must_change_password=1 WHERE id='a1'").run();
    expect((await enter()).status).toBe(401);
  });

  it("limita as tentativas por IP", async () => {
    h.env.LOGIN_RATE_LIMIT = { limit: async () => ({ success: false }) };
    expect((await h.request("/api/passkeys/login/options", { method: "POST", body: {} })).status).toBe(429);
    expect((await h.request("/api/master/passkeys/login/options", { method: "POST", body: {} })).status).toBe(429);
  });
});

describe("remoção", () => {
  it("a pessoa remove só o que é dela", async () => {
    await registerUser();
    const other = h.addUser({ role: "admin", username: "Bia Admin", id: "a2" });
    expect((await h.request(`/api/passkeys/${device.id}`, { method: "DELETE", token: other.token })).status).toBe(404);
    expect((await h.request(`/api/passkeys/${device.id}`, { method: "DELETE", token: admin.token })).status).toBe(200);
    expect((await enter()).status).toBe(401);
  });

  it("redefinir a senha apaga o rosto cadastrado", async () => {
    await registerUser();
    const other = h.addUser({ role: "admin", username: "Bia Admin", id: "a2" });
    const reset = await h.request("/api/users/a1/reset-password", { method: "POST", token: other.token, body: {} });
    expect(reset.status, reset.text).toBe(200);
    expect(count("passkeys")).toBe(0);
  });

});

describe("Master", () => {
  async function registerMaster() {
    const login = await h.request("/api/master/login", { method: "POST", body: { username: "Marta Master", password: PASSWORD } });
    const masterToken = cookieValue(login.headers.get("set-cookie"), "master-session") as string;
    const options = await h.request("/api/master/passkeys/options", { method: "POST", masterToken, body: { password: PASSWORD } });
    expect(options.status, options.text).toBe(200);
    expect(options.json.options.user.name).toBe("Marta Master (Master)");
    const saved = await h.request("/api/master/passkeys", { method: "POST", masterToken, body: { challengeId: options.json.challengeId, response: device.register(options.json.options.challenge) } });
    expect(saved.status, saved.text).toBe(201);
    return masterToken;
  }

  it("cadastra, entra e registra na auditoria", async () => {
    await registerMaster();
    const result = await enter({}, device, "/master");
    expect(result.status, result.text).toBe(200);
    const token = cookieValue(result.headers.get("set-cookie"), "master-session") as string;
    expect((await h.request("/api/master/team", { masterToken: token })).status).toBe(200);
    const actions = h.control.sqlite.prepare("SELECT action FROM master_audit_log").all().map((row) => (row as { action: string }).action);
    expect(actions).toContain("master.passkey.added");
  });

  it("a credencial do Master não abre conta de Empresa nem o contrário", async () => {
    await registerMaster();
    expect((await enter()).status).toBe(401);
    const staff = createFakeAuthenticator();
    await registerUser(admin.token, staff);
    expect((await enter({}, staff, "/master")).status).toBe(401);
  });

  it("Master desativado não entra", async () => {
    await registerMaster();
    h.control.sqlite.prepare("UPDATE master_users SET active=0 WHERE id='mm1'").run();
    expect((await enter({}, device, "/master")).status).toBe(401);
  });

  it("redefinir a senha de uma conta Master apaga o rosto dela", async () => {
    await registerMaster();
    const owner = h.addMasterSession();
    const reset = await h.request("/api/master/team/mm1/reset-password", { method: "POST", masterToken: owner, body: {} });
    expect(reset.status, reset.text).toBe(200);
    expect(count("passkeys")).toBe(0);
  });

  it("remover o rosto impede a entrada seguinte", async () => {
    const masterToken = await registerMaster();
    expect((await h.request("/api/master/passkeys", { masterToken })).json.passkeys).toHaveLength(1);
    expect((await h.request(`/api/master/passkeys/${device.id}`, { method: "DELETE", masterToken })).status).toBe(200);
    expect((await enter({}, device, "/master")).status).toBe(401);
  });
});
