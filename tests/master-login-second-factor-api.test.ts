import { randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { createAppHarness, hashPasswordForTest, totpForTest, type AppHarness } from "./app-harness";

/**
 * Ticket 06 de acesso-e-termo, parte do Master: o login pede o código do autenticador (ou um de recuperação) e a sessão nunca
 * nasce verificada sem ele. Sem autenticador a sessão fica restrita à configuração. Fala com o Worker como o navegador falaria.
 */
const PASSWORD = "Senha-Mestra-2026!";
const WRONG = "senha-errada-1";
let h: AppHarness;

beforeEach(() => {
  h = createAppHarness();
  h.env.MASTER_MFA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  h.control.sqlite.prepare("INSERT INTO master_users(id,username,username_key,email,password_hash) VALUES ('mm1','Marta Master','marta master','marta@example.com',?)").run(hashPasswordForTest(PASSWORD));
});

const cookieValue = (setCookie: string | null, name: string) => new RegExp(`${name}=([^;]+)`).exec(setCookie ?? "")?.[1];
const login = (password = PASSWORD, headers?: Record<string, string>) => h.request("/api/master/login", { method: "POST", body: { username: "Marta Master", password }, headers });
const redeem = (body: unknown, headers?: Record<string, string>) => h.request("/api/master/login/mfa", { method: "POST", body, headers });
const sessionCount = () => (h.control.sqlite.prepare("SELECT COUNT(*) AS n FROM master_sessions").get() as { n: number }).n;
const audit = () => (h.control.sqlite.prepare("SELECT action,detail FROM master_audit_log ORDER BY created_at, rowid").all() as Array<{ action: string; detail: string | null }>);
const masterRow = () => h.control.sqlite.prepare("SELECT mfa_enabled AS enabled, password_hash AS hash, must_change_password AS must FROM master_users WHERE id='mm1'").get() as { enabled: number; hash: string; must: number };
/** O aplicativo mostra o código do passo atual; zerar o último aceito deixa cada teste usar o código quantas vezes precisar. */
const freshCode = (secret: string) => { h.control.sqlite.prepare("UPDATE master_users SET last_totp_step=NULL WHERE id='mm1'").run(); return totpForTest(secret); };

/** Primeiro acesso do Master: entra sem autenticador (sessão restrita), configura o aplicativo e guarda os códigos de recuperação. */
async function enroll() {
  const first = await login();
  const token = cookieValue(first.headers.get("set-cookie"), "master-session") as string;
  const setup = await h.request("/api/master/mfa/setup", { method: "POST", masterToken: token });
  const confirmed = await h.request("/api/master/mfa/confirm", { method: "POST", masterToken: token, body: { code: totpForTest(setup.json.secret) } });
  expect(confirmed.status, confirmed.text).toBe(200);
  return { secret: setup.json.secret as string, recoveryCodes: confirmed.json.recoveryCodes as string[], token };
}
async function challengeFor() {
  const result = await login();
  expect(result.status, result.text).toBe(200);
  expect(result.json.mfa.required).toBe(true);
  return result.json.mfa.challengeToken as string;
}

describe("Master sem autenticador: sessão restrita à configuração", () => {
  it("a senha certa abre uma sessão que só troca a senha e configura o autenticador", async () => {
    const result = await login();
    expect(result.status).toBe(200);
    expect(result.json.user).toMatchObject({ username: "Marta Master", mfaSetupRequired: true });
    const token = cookieValue(result.headers.get("set-cookie"), "master-session") as string;
    expect(token).toBeTruthy();
    expect(h.control.sqlite.prepare("SELECT mfa_verified AS v FROM master_sessions").get()).toEqual({ v: 0 });

    for (const path of ["/api/master/team", "/api/master/customers", "/api/master/companies", "/api/master/audit"]) {
      expect((await h.request(path, { masterToken: token })).status, path).toBe(401);
    }
    expect((await h.request("/api/master/support/start", { method: "POST", masterToken: token, body: { companyId: h.companyId, reason: "Motivo escrito por extenso" } })).status).toBe(401);
    const me = await h.request("/api/master/me", { masterToken: token });
    expect(me.status).toBe(200);
    expect(me.json.user.mfaSetupRequired).toBe(true);
    expect(me.json.user.recoveryCodesRemaining).toBeUndefined();
    expect(audit().map((row) => row.action)).toEqual(["master.login.setup_pending"]);
  });

  it("depois de configurar o autenticador a mesma sessão passa a valer e o login seguinte pede o código", async () => {
    const { token } = await enroll();
    expect((await h.request("/api/master/team", { masterToken: token })).status).toBe(200);
    expect((await h.request("/api/master/me", { masterToken: token })).json.user).toMatchObject({ mfaSetupRequired: false, recoveryCodesRemaining: 10 });
    expect((await login()).json.mfa.required).toBe(true);
  });

  it("sem a chave de cifra do ambiente o login fecha (503) e não abre só com a senha", async () => {
    delete h.env.MASTER_MFA_ENCRYPTION_KEY;
    const result = await login();
    expect(result.status).toBe(503);
    expect(result.json.code).toBe("second_factor_unavailable");
    expect(result.headers.get("set-cookie")).toBeNull();
    expect(sessionCount()).toBe(0);
    const step = await redeem({ challengeToken: "x".repeat(40), code: "123456" });
    expect(step.status).toBe(503);
  });
});

describe("Master com autenticador: o código abre a sessão", () => {
  it("a senha certa devolve só um desafio: nenhuma sessão, nenhum cookie e nenhum acesso à Central", async () => {
    await enroll();
    h.control.sqlite.prepare("DELETE FROM master_sessions").run();
    const result = await login();
    expect(result.status).toBe(200);
    expect(result.json.user).toBeUndefined();
    expect(result.json.mfa).toMatchObject({ required: true, expiresInMinutes: 5 });
    expect(result.json.mfa.challengeToken).toHaveLength(72);
    expect(result.headers.get("set-cookie")).toBeNull();
    expect(sessionCount()).toBe(0);
  });

  it("o código certo abre a sessão verificada e registra o login; o desafio vale uma vez", async () => {
    const { secret } = await enroll();
    const token = await challengeFor();
    const ok = await redeem({ challengeToken: token, code: freshCode(secret) });
    expect(ok.status, ok.text).toBe(200);
    expect(ok.json.user).toMatchObject({ username: "Marta Master", mfaSetupRequired: false });
    expect(ok.json.recoveryCodesRemaining).toBeUndefined();
    const session = cookieValue(ok.headers.get("set-cookie"), "master-session");
    expect(session).toBeTruthy();
    expect((await h.request("/api/master/team", { masterToken: session })).status).toBe(200);
    expect(audit().map((row) => row.action)).toContain("master.login");
    expect((await redeem({ challengeToken: token, code: freshCode(secret) })).status).toBe(401);
  });

  it("código errado, ausente ou de formato inválido é recusado sem abrir sessão e com a mesma mensagem", async () => {
    const { secret } = await enroll();
    h.control.sqlite.prepare("DELETE FROM master_sessions").run();
    const token = await challengeFor();
    const real = freshCode(secret);
    const wrong = real === "000000" ? "111111" : "000000";
    const answers: object[] = [{ code: wrong }, {}, { code: "12345" }, { code: 123456 }];
    const bodies = [];
    for (const answer of answers) bodies.push(await redeem({ challengeToken: token, ...answer }));
    for (const response of bodies) {
      expect(response.status).toBe(401);
      expect(response.json.code).toBe("mfa_code_invalid");
      expect(response.headers.get("set-cookie")).toBeNull();
    }
    expect(sessionCount()).toBe(0);
    expect((await redeem({ challengeToken: token, code: real })).status).toBe(200);
  });

  it("o mesmo código do aplicativo não vale duas vezes", async () => {
    const { secret } = await enroll();
    const code = freshCode(secret);
    expect((await redeem({ challengeToken: await challengeFor(), code })).status).toBe(200);
    const replay = await redeem({ challengeToken: await challengeFor(), code });
    expect(replay.status).toBe(401);
    expect(replay.json.code).toBe("mfa_code_invalid");
  });

  it("5 códigos errados queimam o desafio; sem desafio ou com token inventado a resposta é outra", async () => {
    const { secret } = await enroll();
    const token = await challengeFor();
    for (let attempt = 0; attempt < 5; attempt += 1) expect((await redeem({ challengeToken: token, code: "000000" === totpForTest(secret) ? "111111" : "000000" })).json.code).toBe("mfa_code_invalid");
    const burned = await redeem({ challengeToken: token, code: freshCode(secret) });
    expect(burned.status).toBe(401);
    expect(burned.json.code).toBe("mfa_challenge_invalid");
    expect((await redeem({ challengeToken: "inventado".repeat(6), code: "123456" })).json.code).toBe("mfa_challenge_invalid");
    expect((await redeem({ code: "123456" })).json.code).toBe("mfa_challenge_invalid");
    expect((await h.request("/api/master/login/mfa", { method: "POST", rawBody: "[" })).status).toBe(400);
  });

  it("desafio vencido é recusado", async () => {
    const { secret } = await enroll();
    const token = await challengeFor();
    h.control.sqlite.prepare("UPDATE master_login_challenges SET expires_at=datetime('now','-1 minute')").run();
    expect((await redeem({ challengeToken: token, code: freshCode(secret) })).json.code).toBe("mfa_challenge_invalid");
  });

  it("o banco guarda só o resumo do desafio, nunca o token entregue ao navegador", async () => {
    await enroll();
    const token = await challengeFor();
    const stored = h.control.sqlite.prepare("SELECT token_hash FROM master_login_challenges").all() as Array<{ token_hash: string }>;
    expect(stored).toHaveLength(1);
    expect(stored[0].token_hash).not.toContain(token);
  });

  it("conta desativada depois do desafio não entra", async () => {
    const { secret } = await enroll();
    const token = await challengeFor();
    h.control.sqlite.prepare("UPDATE master_users SET active=0").run();
    const result = await redeem({ challengeToken: token, code: freshCode(secret) });
    expect(result.status).toBe(401);
    expect(result.headers.get("set-cookie")).toBeNull();
  });
});

describe("Master: códigos de recuperação", () => {
  it("cada código vale uma vez e o Master vê quantos restam", async () => {
    const { recoveryCodes } = await enroll();
    h.control.sqlite.prepare("DELETE FROM master_sessions").run();
    const first = await redeem({ challengeToken: await challengeFor(), recoveryCode: recoveryCodes[0] });
    expect(first.status, first.text).toBe(200);
    expect(first.json.recoveryCodesRemaining).toBe(9);
    const session = cookieValue(first.headers.get("set-cookie"), "master-session");
    expect((await h.request("/api/master/me", { masterToken: session })).json.user.recoveryCodesRemaining).toBe(9);
    expect(audit().find((row) => row.action === "master.mfa.recovery_used")?.detail).toContain("Restam 9");

    const again = await redeem({ challengeToken: await challengeFor(), recoveryCode: recoveryCodes[0] });
    expect(again.status).toBe(401);
    expect(again.json.code).toBe("mfa_code_invalid");
    const second = await redeem({ challengeToken: await challengeFor(), recoveryCode: recoveryCodes[1].toLowerCase().replace(/-/g, " ") });
    expect(second.status, second.text).toBe(200);
    expect(second.json.recoveryCodesRemaining).toBe(8);
    expect(h.control.sqlite.prepare("SELECT COUNT(*) AS n FROM master_recovery_codes WHERE used_at IS NOT NULL").get()).toEqual({ n: 2 });
  });

  it("um código de recuperação de outro Master não serve", async () => {
    const { recoveryCodes } = await enroll();
    h.control.sqlite.prepare("INSERT INTO master_users(id,username,username_key,email,password_hash,mfa_enabled) VALUES ('mm2','Outro Master','outro master','o@example.com',?,0)").run(hashPasswordForTest(PASSWORD));
    h.control.sqlite.prepare("UPDATE master_recovery_codes SET master_user_id='mm2'").run();
    expect((await redeem({ challengeToken: await challengeFor(), recoveryCode: recoveryCodes[0] })).status).toBe(401);
  });
});

describe("Master: a troca de senha não desativa o autenticador", () => {
  it("senha provisória depois de redefinida pede nome, senha, código e só então a troca", async () => {
    const { secret, recoveryCodes } = await enroll();
    const before = h.control.sqlite.prepare("SELECT mfa_secret_ciphertext AS s FROM master_users WHERE id='mm1'").get();
    h.control.sqlite.prepare("UPDATE master_users SET password_hash=?,must_change_password=1,temporary_password_expires_at=datetime('now','+7 days') WHERE id='mm1'").run(hashPasswordForTest("Provisoria-123"));
    h.control.sqlite.prepare("DELETE FROM master_sessions").run();

    const result = await h.request("/api/master/login", { method: "POST", body: { username: "Marta Master", password: "Provisoria-123" } });
    expect(result.json.mfa.required).toBe(true);
    const ok = await redeem({ challengeToken: result.json.mfa.challengeToken, code: freshCode(secret) });
    expect(ok.status, ok.text).toBe(200);
    expect(ok.json.user.mustChangePassword).toBe(true);
    const session = cookieValue(ok.headers.get("set-cookie"), "master-session") as string;
    expect((await h.request("/api/master/team", { masterToken: session })).status).toBe(401);

    const changed = await h.request("/api/master/change-password", { method: "POST", masterToken: session, body: { password: "Nova-Senha-2026!", confirmation: "Nova-Senha-2026!" } });
    expect(changed.status, changed.text).toBe(200);
    expect(masterRow()).toMatchObject({ enabled: 1, must: 0 });
    expect(h.control.sqlite.prepare("SELECT mfa_secret_ciphertext AS s FROM master_users WHERE id='mm1'").get()).toEqual(before);
    expect(h.control.sqlite.prepare("SELECT COUNT(*) AS n FROM master_recovery_codes WHERE used_at IS NULL").get()).toEqual({ n: recoveryCodes.length });
    expect((await h.request("/api/master/team", { masterToken: session })).status).toBe(200);
    expect((await h.request("/api/master/login", { method: "POST", body: { username: "Marta Master", password: "Nova-Senha-2026!" } })).json.mfa.required).toBe(true);
  });

  it("outro Master redefinir a senha mantém o autenticador", async () => {
    const { secret } = await enroll();
    h.control.sqlite.prepare("INSERT INTO master_users(id,username,username_key,email,password_hash) VALUES ('mm2','Pedro Suporte','pedro suporte','p@example.com',?)").run(hashPasswordForTest(PASSWORD));
    const pedro = await h.request("/api/master/login", { method: "POST", body: { username: "Pedro Suporte", password: PASSWORD } });
    const pedroToken = cookieValue(pedro.headers.get("set-cookie"), "master-session") as string;
    const setup = await h.request("/api/master/mfa/setup", { method: "POST", masterToken: pedroToken });
    await h.request("/api/master/mfa/confirm", { method: "POST", masterToken: pedroToken, body: { code: totpForTest(setup.json.secret) } });

    const reset = await h.request("/api/master/team/mm1/reset-password", { method: "POST", masterToken: pedroToken });
    expect(reset.status, reset.text).toBe(200);
    expect(masterRow().enabled).toBe(1);
    const again = await h.request("/api/master/login", { method: "POST", body: { username: "Marta Master", password: reset.json.temporaryPassword } });
    expect(again.json.mfa.required).toBe(true);
    expect((await redeem({ challengeToken: again.json.mfa.challengeToken, code: freshCode(secret) })).status).toBe(200);
  });
});

describe("Master: bloqueio e limite por IP valem também para o código", () => {
  it("códigos errados contam no mesmo bloqueio do login do Master", async () => {
    const { secret } = await enroll();
    const wrong = totpForTest(secret) === "000000" ? "111111" : "000000";
    // Os desafios saem antes dos erros: a partir do 3º erro o login pediria Turnstile, que este teste não configura.
    const challenges: string[] = [];
    for (let attempt = 0; attempt < 5; attempt += 1) challenges.push(await challengeFor());
    for (const challengeToken of challenges) expect((await redeem({ challengeToken, code: wrong })).status).toBe(401);
    expect(h.control.sqlite.prepare("SELECT scope,failures FROM login_attempts").all()).toEqual([{ scope: "master", failures: 5 }]);
    // O 5º erro apaga os desafios que ainda estavam abertos: nem o código certo entra por um deles durante o bloqueio.
    expect(h.control.sqlite.prepare("SELECT COUNT(*) AS n FROM master_login_challenges").get()).toEqual({ n: 0 });
    expect((await redeem({ challengeToken: challenges[0], code: freshCode(secret) })).json.code).toBe("mfa_challenge_invalid");
    const locked = await login();
    expect(locked.status).toBe(401);
    expect(locked.json).toEqual({ error: "Nome ou senha invalidos" });
    expect(locked.headers.get("set-cookie")).toBeNull();
  });

  it("o limite por IP vale para o segundo passo com a chave do Master", async () => {
    const calls: string[] = [];
    h.env.LOGIN_RATE_LIMIT = { limit: async ({ key }: { key: string }) => { calls.push(key); return { success: false }; } };
    const blocked = await redeem({ challengeToken: "x".repeat(40), code: "123456" }, { "CF-Connecting-IP": "198.51.100.7" });
    expect(blocked.status).toBe(429);
    expect(blocked.json.code).toBe("too_many_requests");
    expect(calls).toEqual(["master-login:198.51.100.7"]);
  });
});
