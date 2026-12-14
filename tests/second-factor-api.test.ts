import { beforeEach, describe, expect, it } from "vitest";
import { createAppHarness, totpForTest, type AppHarness } from "./app-harness";

/**
 * Ticket 02 de acesso-e-termo: Admin, Admin Terceiro e Diretoria entram com senha mais código do autenticador.
 * Fala com o Worker como o navegador falaria; só confere o banco onde a pergunta é "o que ficou guardado".
 */
const PASSWORD = "Senha-Forte-123";
let h: AppHarness;
beforeEach(() => {
  h = createAppHarness();
});

async function login(username: string, password = PASSWORD) {
  return h.request("/api/login", { method: "POST", body: { username, password, deviceId: crypto.randomUUID() } });
}
const sessionOf = (response: { headers: Headers }) => /session=([^;]+)/.exec(response.headers.get("set-cookie") ?? "")?.[1];
const stepNow = () => Math.floor(Date.now() / 30_000);

/** Admin que já configurou o autenticador: devolve o necessário para os próximos logins. */
async function adminWithAuthenticator(username = "Ana Admin", role: "admin" | "admin_terceiro" | "diretoria" = "admin") {
  const user = h.addUser({ role, username });
  const entered = await login(username);
  const token = sessionOf(entered)!;
  const setup = await h.completeSecondFactorSetup(token);
  return { user, ...setup };
}
async function challengeFor(username: string) {
  const response = await login(username);
  expect(response.status, response.text).toBe(200);
  expect(response.json.mfa?.required).toBe(true);
  return response.json.mfa.challengeToken as string;
}

describe("primeiro acesso: sessão restrita à configuração", () => {
  it("senha correta sem autenticador abre sessão que só alcança a configuração", async () => {
    h.addUser({ role: "admin", username: "Ana Admin" });
    const entered = await login("Ana Admin");
    expect(entered.status, entered.text).toBe(200);
    expect(entered.json.user.mfaSetupRequired).toBe(true);
    const token = sessionOf(entered)!;
    for (const path of ["/api/regions", "/api/pdvs", "/api/users", "/api/visits", "/api/performance", "/api/review"]) {
      const refused = await h.request(path, { token });
      expect(refused.status, path).toBe(403);
      expect(refused.json.code, path).toBe("mfa_setup_required");
    }
    const me = await h.request("/api/me", { token });
    expect(me.status).toBe(200);
    expect(me.json.user.mfaSetupRequired).toBe(true);
  });

  it("configura: mostra a semente, recusa código errado, ativa com código certo e libera a sessão", async () => {
    h.addUser({ role: "admin", username: "Ana Admin" });
    const token = sessionOf(await login("Ana Admin"))!;

    expect((await h.request("/api/mfa/confirm", { method: "POST", token, body: { code: "123456" } })).json.code).toBe("mfa_setup_missing");
    const setup = await h.request("/api/mfa/setup", { method: "POST", token });
    expect(setup.status).toBe(200);
    expect(setup.json.secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(setup.json.otpauthUri).toContain("otpauth://totp/");
    expect(setup.json.otpauthUri).toContain(`secret=${setup.json.secret}`);

    const wrong = await h.request("/api/mfa/confirm", { method: "POST", token, body: { code: totpForTest(setup.json.secret) === "000000" ? "111111" : "000000" } });
    expect(wrong.status).toBe(422);
    expect(wrong.json.code).toBe("mfa_code_invalid");
    expect((await h.request("/api/regions", { token })).status).toBe(403);

    const confirmed = await h.request("/api/mfa/confirm", { method: "POST", token, body: { code: totpForTest(setup.json.secret) } });
    expect(confirmed.status, confirmed.text).toBe(200);
    expect(confirmed.json.recoveryCodes).toHaveLength(10);
    expect(new Set(confirmed.json.recoveryCodes).size).toBe(10);
    for (const code of confirmed.json.recoveryCodes as string[]) expect(code).toMatch(/^[A-Z2-7]{4}(-[A-Z2-7]{4}){3}$/);
    expect((await h.request("/api/regions", { token })).status).toBe(200);
    expect((await h.request("/api/me", { token })).json.user.mfaSetupRequired).toBeUndefined();
  });

  it("depois de ativo, configurar de novo é recusado e nada devolve a semente", async () => {
    const { user, secret, recoveryCodes } = await adminWithAuthenticator();
    const token = sessionOf(await h.request("/api/login/mfa", { method: "POST", body: { challengeToken: await challengeFor("Ana Admin"), code: totpForTest(secret, 1) } }))!;
    expect((await h.request("/api/mfa/setup", { method: "POST", token })).status).toBe(409);
    expect((await h.request("/api/mfa/confirm", { method: "POST", token, body: { code: totpForTest(secret, 1) } })).status).toBe(409);
    for (const path of ["/api/me", "/api/users", "/api/regions"]) {
      const body = (await h.request(path, { token })).text;
      expect(body, path).not.toContain(secret);
      expect(body, path).not.toMatch(/secret|ciphertext|recovery/i);
    }
    // no banco: a semente cifrada e os códigos só como resumo
    const stored = h.control.sqlite.prepare("SELECT secret_ciphertext AS s,pending_ciphertext AS p FROM user_second_factor WHERE user_id=?").get(user.id) as { s: string; p: string | null };
    expect(stored.s).not.toContain(secret);
    expect(stored.s).toMatch(/^k1\./);
    expect(stored.p).toBeNull();
    const hashes = (h.control.sqlite.prepare("SELECT code_hash FROM user_recovery_codes WHERE user_id=?").all(user.id) as Array<{ code_hash: string }>).map((row) => row.code_hash);
    expect(hashes).toHaveLength(10);
    for (const code of recoveryCodes) {
      expect(hashes).not.toContain(code);
      expect(hashes).not.toContain(code.replaceAll("-", ""));
    }
  });
});

describe("login em dois passos", () => {
  it("senha correta devolve desafio, sem sessão e sem dados do usuário; a sessão nasce só com o código", async () => {
    const { secret } = await adminWithAuthenticator();
    const sessionsBefore = (h.control.sqlite.prepare("SELECT COUNT(*) AS n FROM sessions").get() as { n: number }).n;
    const first = await login("Ana Admin");
    expect(first.status).toBe(200);
    expect(first.json.mfa.required).toBe(true);
    expect(first.json.user).toBeUndefined();
    expect(first.headers.get("set-cookie")).toBeNull();
    expect(h.control.sqlite.prepare("SELECT COUNT(*) AS n FROM sessions").get()).toEqual({ n: sessionsBefore });

    const done = await h.request("/api/login/mfa", { method: "POST", body: { challengeToken: first.json.mfa.challengeToken, code: totpForTest(secret, 1) } });
    expect(done.status, done.text).toBe(200);
    expect(done.json.user).toMatchObject({ username: "Ana Admin", role: "admin" });
    const token = sessionOf(done)!;
    expect((await h.request("/api/regions", { token })).status).toBe(200);
  });

  it("senha errada não devolve desafio", async () => {
    await adminWithAuthenticator();
    const wrong = await login("Ana Admin", "Senha-Errada-999");
    expect(wrong.status).toBe(401);
    expect(wrong.json.mfa).toBeUndefined();
    expect(h.control.sqlite.prepare("SELECT COUNT(*) AS n FROM login_challenges").get()).toEqual({ n: 0 });
  });

  it("código já usado é recusado, mesmo em outro desafio", async () => {
    const { secret } = await adminWithAuthenticator();
    const code = totpForTest(secret, 1);
    expect((await h.request("/api/login/mfa", { method: "POST", body: { challengeToken: await challengeFor("Ana Admin"), code } })).status).toBe(200);
    const again = await h.request("/api/login/mfa", { method: "POST", body: { challengeToken: await challengeFor("Ana Admin"), code } });
    expect(again.status).toBe(401);
    expect(again.json.code).toBe("mfa_code_invalid");
    expect(again.headers.get("set-cookie")).toBeNull();
  });

  it("aceita o código do passo anterior e o do atual", async () => {
    const { user, secret } = await adminWithAuthenticator();
    const rewind = () => h.control.sqlite.prepare("UPDATE user_second_factor SET last_totp_step=? WHERE user_id=?").run(stepNow() - 10, user.id);
    rewind();
    const previous = await h.request("/api/login/mfa", { method: "POST", body: { challengeToken: await challengeFor("Ana Admin"), code: totpForTest(secret, -1) } });
    expect(previous.status, previous.text).toBe(200);
    rewind();
    const current = await h.request("/api/login/mfa", { method: "POST", body: { challengeToken: await challengeFor("Ana Admin"), code: totpForTest(secret, 0) } });
    expect(current.status, current.text).toBe(200);
    rewind();
    const stale = await h.request("/api/login/mfa", { method: "POST", body: { challengeToken: await challengeFor("Ana Admin"), code: totpForTest(secret, -3) } });
    expect(stale.status).toBe(401);
  });

  it("formato de código inválido e corpo inválido são recusados sem gastar o desafio a mais", async () => {
    await adminWithAuthenticator();
    const challengeToken = await challengeFor("Ana Admin");
    for (const code of ["12345", "abcdef", "", 123456, null, undefined]) {
      const refused = await h.request("/api/login/mfa", { method: "POST", body: { challengeToken, code } });
      expect(refused.status, String(code)).toBe(401);
    }
    expect((await h.request("/api/login/mfa", { method: "POST", rawBody: "[" })).status).toBe(400);
    expect((await h.request("/api/login/mfa", { method: "POST", body: { code: "123456" } })).json.code).toBe("mfa_challenge_invalid");
  });

  it("5 códigos errados inutilizam o desafio, até para o código certo", async () => {
    const { secret } = await adminWithAuthenticator();
    const challengeToken = await challengeFor("Ana Admin");
    for (let attempt = 0; attempt < 5; attempt += 1) expect((await h.request("/api/login/mfa", { method: "POST", body: { challengeToken, code: "000000" === totpForTest(secret, 1) ? "111111" : "000000" } })).status).toBe(401);
    const late = await h.request("/api/login/mfa", { method: "POST", body: { challengeToken, code: totpForTest(secret, 1) } });
    expect(late.status).toBe(401);
    expect(late.json.code).toBe("mfa_challenge_invalid");
    expect(late.headers.get("set-cookie")).toBeNull();
  });

  it("desafio vencido ou já concluído não vale", async () => {
    const { secret } = await adminWithAuthenticator();
    const expired = await challengeFor("Ana Admin");
    h.control.sqlite.prepare("UPDATE login_challenges SET expires_at=datetime('now','-1 minutes')").run();
    expect((await h.request("/api/login/mfa", { method: "POST", body: { challengeToken: expired, code: totpForTest(secret, 1) } })).json.code).toBe("mfa_challenge_invalid");

    const once = await challengeFor("Ana Admin");
    expect((await h.request("/api/login/mfa", { method: "POST", body: { challengeToken: once, code: totpForTest(secret, 1) } })).status).toBe(200);
    expect((await h.request("/api/login/mfa", { method: "POST", body: { challengeToken: once, code: totpForTest(secret, 2) } })).json.code).toBe("mfa_challenge_invalid");
  });

  it("o desafio guarda só o resumo do token", async () => {
    await adminWithAuthenticator();
    const challengeToken = await challengeFor("Ana Admin");
    const rows = h.control.sqlite.prepare("SELECT token_hash FROM login_challenges").all() as Array<{ token_hash: string }>;
    expect(rows).toHaveLength(1);
    expect(rows[0].token_hash).not.toBe(challengeToken);
  });

  it("senha provisória com autenticador ativo: entra com o código e a sessão segue restrita à troca de senha", async () => {
    const { user, secret } = await adminWithAuthenticator();
    for (const db of [h.control.sqlite, h.company.sqlite]) db.prepare(`UPDATE ${db === h.control.sqlite ? "auth_users" : "users"} SET must_change_password=1,temporary_password_expires_at=datetime('now','+7 days') WHERE id=?`).run(user.id);
    const done = await h.request("/api/login/mfa", { method: "POST", body: { challengeToken: await challengeFor("Ana Admin"), code: totpForTest(secret, 1) } });
    expect(done.status, done.text).toBe(200);
    expect(done.json.user.mustChangePassword).toBe(true);
    expect((await h.request("/api/regions", { token: sessionOf(done)! })).json.code).toBe("password_change_required");
  });
});

describe("códigos de recuperação", () => {
  it("cada código vale uma vez e o login informa quantos restam", async () => {
    const { recoveryCodes } = await adminWithAuthenticator();
    const used = await h.request("/api/login/mfa", { method: "POST", body: { challengeToken: await challengeFor("Ana Admin"), recoveryCode: recoveryCodes[0] } });
    expect(used.status, used.text).toBe(200);
    expect(used.json.recoveryCodesRemaining).toBe(9);
    expect((await h.request("/api/regions", { token: sessionOf(used)! })).status).toBe(200);

    const again = await h.request("/api/login/mfa", { method: "POST", body: { challengeToken: await challengeFor("Ana Admin"), recoveryCode: recoveryCodes[0] } });
    expect(again.status).toBe(401);
    expect(again.json.code).toBe("mfa_code_invalid");
    const next = await h.request("/api/login/mfa", { method: "POST", body: { challengeToken: await challengeFor("Ana Admin"), recoveryCode: recoveryCodes[1] } });
    expect(next.json.recoveryCodesRemaining).toBe(8);
  });

  it("aceita minúsculas, sem traços e com espaços; recusa texto que não é código", async () => {
    const { recoveryCodes } = await adminWithAuthenticator();
    const sloppy = recoveryCodes[2].toLowerCase().replaceAll("-", " ");
    expect((await h.request("/api/login/mfa", { method: "POST", body: { challengeToken: await challengeFor("Ana Admin"), recoveryCode: sloppy } })).status).toBe(200);
    for (const bad of ["ABCD-EFGH", "1111-1111-1111-1111", 42, "ZZZZ-ZZZZ-ZZZZ-ZZZZ"]) {
      h.control.sqlite.prepare("DELETE FROM login_attempts").run(); // aqui o assunto é o código; o bloqueio por tentativas (ticket 03) tem o próprio teste
      expect((await h.request("/api/login/mfa", { method: "POST", body: { challengeToken: await challengeFor("Ana Admin"), recoveryCode: bad } })).status, String(bad)).toBe(401);
    }
  });

  it("código de recuperação de outra pessoa não serve", async () => {
    await adminWithAuthenticator("Ana Admin");
    const other = await adminWithAuthenticator("Bruno Admin");
    const refused = await h.request("/api/login/mfa", { method: "POST", body: { challengeToken: await challengeFor("Ana Admin"), recoveryCode: other.recoveryCodes[0] } });
    expect(refused.status).toBe(401);
  });
});

describe("quem entra em dois passos", () => {
  it.each(["admin", "admin_terceiro", "diretoria"] as const)("%s recebe o desafio", async (role) => {
    await adminWithAuthenticator("Pessoa Coberta", role);
    expect((await login("Pessoa Coberta")).json.mfa.required).toBe(true);
  });

  it.each(["supervisor", "promotor", "promotor_terceiro"] as const)("%s entra só com a senha", async (role) => {
    h.addRegion("r1");
    h.addUser({ role, username: "Pessoa Comum", regionId: "r1" });
    const entered = await login("Pessoa Comum");
    expect(entered.status, entered.text).toBe(200);
    expect(entered.json.mfa).toBeUndefined();
    expect(entered.json.user.mfaSetupRequired).toBeUndefined();
    expect(sessionOf(entered)).toBeTruthy();
    expect((await h.request("/api/mfa/setup", { method: "POST", token: sessionOf(entered)! })).status).toBe(403);
  });

  it("sessão de suporte do Master não exige nem usa o autenticador do Admin", async () => {
    h.addUser({ role: "admin", username: "Ana Admin" });
    const support = h.startSupportSession();
    expect((await h.request("/api/regions", { supportToken: support.token })).status).toBe(200);
    const setup = await h.request("/api/mfa/setup", { method: "POST", supportToken: support.token });
    expect(setup.status).toBe(403);
  });

  it("sem sessão, as rotas do segundo fator respondem 401", async () => {
    expect((await h.request("/api/mfa/setup", { method: "POST" })).status).toBe(401);
    expect((await h.request("/api/mfa/confirm", { method: "POST", body: { code: "123456" } })).status).toBe(401);
    expect((await h.request("/api/master/companies/c1/users/u1/mfa/reset", { method: "POST" })).status).toBe(401);
  });
});

describe("reiniciar o autenticador (dono do produto)", () => {
  it("limpa configuração e códigos, derruba as sessões e registra quem fez", async () => {
    const { user, secret } = await adminWithAuthenticator();
    const open = await h.request("/api/login/mfa", { method: "POST", body: { challengeToken: await challengeFor("Ana Admin"), code: totpForTest(secret, 1) } });
    const token = sessionOf(open)!;
    expect((await h.request("/api/regions", { token })).status).toBe(200);
    const pendingChallenge = await challengeFor("Ana Admin");

    const masterToken = h.addMasterSession();
    const reset = await h.request(`/api/master/companies/${h.companyId}/users/${user.id}/mfa/reset`, { method: "POST", masterToken });
    expect(reset.status, reset.text).toBe(200);

    expect((await h.request("/api/regions", { token })).status).toBe(401);
    expect(h.control.sqlite.prepare("SELECT COUNT(*) AS n FROM sessions WHERE user_id=?").get(user.id)).toEqual({ n: 0 });
    expect(h.control.sqlite.prepare("SELECT COUNT(*) AS n FROM user_second_factor WHERE user_id=?").get(user.id)).toEqual({ n: 0 });
    expect(h.control.sqlite.prepare("SELECT COUNT(*) AS n FROM user_recovery_codes WHERE user_id=?").get(user.id)).toEqual({ n: 0 });
    expect((await h.request("/api/login/mfa", { method: "POST", body: { challengeToken: pendingChallenge, code: totpForTest(secret, 2) } })).status).toBe(401);

    const audit = h.control.sqlite.prepare("SELECT master_user_id,company_id,action,detail,created_at FROM master_audit_log WHERE action='user.mfa.reset'").all() as Array<Record<string, string>>;
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ master_user_id: "m1", company_id: h.companyId, action: "user.mfa.reset" });
    expect(audit[0].detail).toContain("Ana Admin");
    expect(audit[0].created_at).toBeTruthy();
    expect(JSON.stringify(audit)).not.toContain(secret);

    // a próxima entrada volta à configuração, com semente nova
    const again = await login("Ana Admin");
    expect(again.json.user.mfaSetupRequired).toBe(true);
    const fresh = await h.completeSecondFactorSetup(sessionOf(again)!);
    expect(fresh.secret).not.toBe(secret);
  });

  it("Admin não reinicia o autenticador de ninguém pela API; só o Master", async () => {
    const { user } = await adminWithAuthenticator();
    const other = h.addUser({ role: "admin", username: "Bruno Admin" });
    const adminToken = sessionOf(await login("Bruno Admin"))!;
    await h.completeSecondFactorSetup(adminToken);
    const refused = await h.request(`/api/master/companies/${h.companyId}/users/${user.id}/mfa/reset`, { method: "POST", token: adminToken });
    expect(refused.status).toBe(401);
    expect(h.control.sqlite.prepare("SELECT COUNT(*) AS n FROM user_second_factor WHERE user_id=?").get(user.id)).toEqual({ n: 1 });
    expect(other.id).not.toBe(user.id);
  });

  it("recusa pessoa de outra Empresa e perfil sem autenticador", async () => {
    const { user } = await adminWithAuthenticator();
    const promoter = h.addUser({ role: "promotor", username: "Paula Promotora" });
    h.control.sqlite.exec("INSERT INTO customers(id,name) VALUES ('cu-c2','Outro Cliente'); INSERT INTO companies(id,name,customer_id) VALUES ('c2','Outra Empresa','cu-c2');");
    const masterToken = h.addMasterSession();
    const wrongCompany = await h.request(`/api/master/companies/c2/users/${user.id}/mfa/reset`, { method: "POST", masterToken });
    expect(wrongCompany.status).toBe(404);
    expect(h.control.sqlite.prepare("SELECT COUNT(*) AS n FROM user_second_factor WHERE user_id=?").get(user.id)).toEqual({ n: 1 });
    expect((await h.request(`/api/master/companies/${h.companyId}/users/${promoter.id}/mfa/reset`, { method: "POST", masterToken })).status).toBe(409);
    expect((await h.request(`/api/master/companies/${h.companyId}/users/inexistente/mfa/reset`, { method: "POST", masterToken })).status).toBe(404);
  });

  it("trocar a senha não invalida o autenticador", async () => {
    const { user, secret } = await adminWithAuthenticator();
    const actor = h.addUser({ role: "admin", username: "Bruno Admin" });
    const actorToken = sessionOf(await login("Bruno Admin"))!;
    await h.completeSecondFactorSetup(actorToken);
    const reset = await h.request(`/api/users/${user.id}/reset-password`, { method: "POST", token: actorToken });
    expect(reset.status, reset.text).toBe(200);
    expect(h.control.sqlite.prepare("SELECT enabled_at IS NOT NULL AS enabled FROM user_second_factor WHERE user_id=?").get(user.id)).toEqual({ enabled: 1 });
    // a pessoa entra com a senha provisória, o código do mesmo autenticador e só então troca a senha
    const challenge = (await login("Ana Admin", reset.json.temporaryPassword)).json.mfa.challengeToken;
    const done = await h.request("/api/login/mfa", { method: "POST", body: { challengeToken: challenge, code: totpForTest(secret, 1) } });
    expect(done.status, done.text).toBe(200);
    expect(done.json.user.mustChangePassword).toBe(true);
    expect(actor.id).not.toBe(user.id);
  });
});

describe("isolamento entre pessoas", () => {
  it("a semente pendente de uma pessoa não confirma o autenticador de outra", async () => {
    h.addUser({ role: "admin", username: "Ana Admin" });
    h.addUser({ role: "diretoria", username: "Davi Diretoria" });
    const anaToken = sessionOf(await login("Ana Admin"))!;
    const daviToken = sessionOf(await login("Davi Diretoria"))!;
    const anaSetup = await h.request("/api/mfa/setup", { method: "POST", token: anaToken });
    const cross = await h.request("/api/mfa/confirm", { method: "POST", token: daviToken, body: { code: totpForTest(anaSetup.json.secret) } });
    expect(cross.status).toBe(409);
    expect(h.control.sqlite.prepare("SELECT COUNT(*) AS n FROM user_second_factor WHERE enabled_at IS NOT NULL").get()).toEqual({ n: 0 });
  });

  it("a lista de usuários do Admin não traz dado de autenticador de ninguém", async () => {
    const { secret } = await adminWithAuthenticator("Ana Admin");
    const token = sessionOf(await h.request("/api/login/mfa", { method: "POST", body: { challengeToken: await challengeFor("Ana Admin"), code: totpForTest(secret, 1) } }))!;
    const users = await h.request("/api/users", { token });
    expect(users.status).toBe(200);
    expect(users.text).not.toMatch(/mfa|secret|recovery|totp|challenge/i);
  });

  it("a semente cifrada de uma conta não abre a de outra (o dono entra na cifra)", async () => {
    const ana = await adminWithAuthenticator("Ana Admin");
    const bruno = await adminWithAuthenticator("Bruno Admin");
    const anaRow = h.control.sqlite.prepare("SELECT secret_ciphertext AS s FROM user_second_factor WHERE user_id=?").get(ana.user.id) as { s: string };
    h.control.sqlite.prepare("UPDATE user_second_factor SET secret_ciphertext=? WHERE user_id=?").run(anaRow.s, bruno.user.id);
    const trade = await h.request("/api/login/mfa", { method: "POST", body: { challengeToken: await challengeFor("Bruno Admin"), code: totpForTest(ana.secret, 1) } });
    expect(trade.status).toBe(503);
  });
});

describe("ambiente sem a chave de cifra", () => {
  it("papel coberto não entra só com a senha: o login fecha com 503", async () => {
    h.addUser({ role: "admin", username: "Ana Admin" });
    delete h.env.USER_MFA_ENCRYPTION_KEY;
    const refused = await login("Ana Admin");
    expect(refused.status).toBe(503);
    expect(refused.json.code).toBe("second_factor_unavailable");
    expect(refused.headers.get("set-cookie")).toBeNull();
    expect(h.control.sqlite.prepare("SELECT COUNT(*) AS n FROM sessions WHERE id NOT LIKE 's-%'").get()).toEqual({ n: 0 });
  });

  it("Supervisor e Promotor seguem entrando", async () => {
    h.addUser({ role: "supervisor", username: "Sara Supervisora" });
    delete h.env.USER_MFA_ENCRYPTION_KEY;
    expect((await login("Sara Supervisora")).status).toBe(200);
  });

  it("chave inválida (tamanho errado) também fecha o login", async () => {
    h.addUser({ role: "diretoria", username: "Davi Diretoria" });
    h.env.USER_MFA_ENCRYPTION_KEY = "c2VtLXRhbWFuaG8=";
    expect((await login("Davi Diretoria")).status).toBe(503);
  });

  it("chave de outro identificador não decifra a semente guardada", async () => {
    const { secret } = await adminWithAuthenticator();
    const challengeToken = await challengeFor("Ana Admin");
    h.env.USER_MFA_KEY_ID = "k2";
    const refused = await h.request("/api/login/mfa", { method: "POST", body: { challengeToken, code: totpForTest(secret, 1) } });
    expect(refused.status).toBe(503);
  });
});
