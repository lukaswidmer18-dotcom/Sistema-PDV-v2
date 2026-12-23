import { createHmac, randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { createAppHarness, hashTokenForTest, type AppHarness } from "./app-harness";

let h: AppHarness;
beforeEach(() => {
  h = createAppHarness();
});

const STRONG = "Senha-Mestra-2026!";
const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** TOTP de 6 dígitos (RFC 6238, SHA-1, 30 s), como o aplicativo autenticador calcularia. */
function totp(secret: string, offsetSteps = 0) {
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of secret) {
    value = (value << 5) | BASE32.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000) + offsetSteps));
  const digest = createHmac("sha1", Buffer.from(bytes)).update(counter).digest();
  const offset = digest[digest.length - 1] & 15;
  const code = (digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return String(code).padStart(6, "0");
}

const cookieValue = (setCookie: string | null, name: string) => new RegExp(`${name}=([^;]+)`).exec(setCookie ?? "")?.[1];

async function bootstrap(overrides: Record<string, unknown> = {}) {
  return h.request("/api/master/bootstrap", { method: "POST", body: { setupSecret: "segredo-de-teste-123", username: "Marina Master", email: "marina@exemplo.com", password: STRONG, ...overrides } });
}

async function loginMaster(username = "Marina Master", password = STRONG) {
  // O login do Master exige a chave de cifra do autenticador no ambiente (sem ela responde 503, nunca abre só com a senha).
  h.env.MASTER_MFA_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
  const result = await h.request("/api/master/login", { method: "POST", body: { username, password } });
  return { ...result, token: cookieValue(result.headers.get("set-cookie"), "master-session") };
}

/** Configura o autenticador da sessão restrita, como a tela de primeiro acesso do Master faria; a sessão passa a verificada. */
async function enrollMasterMfa(token: string) {
  const setup = await h.request("/api/master/mfa/setup", { method: "POST", masterToken: token });
  expect(setup.status, setup.text).toBe(200);
  const confirmed = await h.request("/api/master/mfa/confirm", { method: "POST", masterToken: token, body: { code: totp(setup.json.secret) } });
  expect(confirmed.status, confirmed.text).toBe(200);
  return { secret: setup.json.secret as string, recoveryCodes: confirmed.json.recoveryCodes as string[] };
}

/** Master pronto para operar: criado pelo bootstrap, com a senha provisória já trocada e o autenticador configurado. */
async function readyMaster() {
  expect((await bootstrap()).status).toBe(201);
  const session = await loginMaster();
  expect(session.token).toBeTruthy();
  const changed = await h.request("/api/master/change-password", { method: "POST", masterToken: session.token, body: { password: "Outra-Senha-2026!", confirmation: "Outra-Senha-2026!" } });
  expect(changed.status).toBe(200);
  const factor = await enrollMasterMfa(session.token as string);
  return { token: session.token as string, id: session.json.user.id as string, ...factor };
}

describe("Master: configuração inicial", () => {
  it("informa o estado da configuração sem expor segredo", async () => {
    expect((await h.request("/api/master/status")).json).toEqual({ initialized: false, bootstrapAvailable: true, mfaSetupAvailable: false });
    h.env.MASTER_MFA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
    await bootstrap();
    expect((await h.request("/api/master/status")).json).toEqual({ initialized: true, bootstrapAvailable: true, mfaSetupAvailable: true });
  });

  it("recusa a criação sem segredo configurado, com segredo errado, com corpo inválido e com senha fraca", async () => {
    expect((await bootstrap({ setupSecret: "errado" })).status).toBe(401);
    expect((await bootstrap({ setupSecret: undefined })).status).toBe(401);
    expect((await bootstrap({ password: "curta" })).json.error).toBe("Informe nome, e-mail e senha forte válidos");
    expect((await bootstrap({ email: "sem-arroba" })).status).toBe(400);
    expect((await h.request("/api/master/bootstrap", { method: "POST", rawBody: "{" })).json.error).toBe("Corpo da requisição inválido");
    expect(h.control.sqlite.prepare("SELECT COUNT(*) AS n FROM master_users WHERE id<>'m1'").get()).toEqual({ n: 0 });

    delete h.env.MASTER_BOOTSTRAP_SECRET;
    expect((await bootstrap()).status).toBe(503);
  });

  it("cria o primeiro Master uma única vez, com senha provisória que expira", async () => {
    const first = await bootstrap();
    expect(first.status).toBe(201);
    expect(h.control.sqlite.prepare("SELECT must_change_password AS m, temporary_password_expires_at IS NOT NULL AS e FROM master_users").get()).toEqual({ m: 1, e: 1 });
    const second = await bootstrap({ username: "Outra Pessoa", email: "outra@exemplo.com" });
    expect(second.status).toBe(409);
    expect(second.json.error).toBe("O acesso Master inicial já foi criado");
    expect(h.control.sqlite.prepare("SELECT action FROM master_audit_log").all()).toEqual([{ action: "master.bootstrap" }]);
  });
});

describe("Master: login e senha", () => {
  it("dá a mesma resposta para usuário inexistente, senha errada e conta desativada", async () => {
    await bootstrap();
    const wrongPassword = await loginMaster("Marina Master", "senha errada");
    const unknownUser = await loginMaster("Pessoa Inexistente", STRONG);
    expect(wrongPassword.status).toBe(401);
    expect(unknownUser.status).toBe(401);
    expect(unknownUser.json).toEqual(wrongPassword.json);
    expect(wrongPassword.headers.get("set-cookie")).toBeNull();

    h.control.sqlite.prepare("UPDATE master_users SET active=0").run();
    expect((await loginMaster()).json).toEqual(wrongPassword.json);
    expect((await h.request("/api/master/login", { method: "POST", rawBody: "[" })).json.error).toBe("Corpo da requisição inválido");
  });

  it("recusa a senha provisória vencida", async () => {
    await bootstrap();
    h.control.sqlite.prepare("UPDATE master_users SET temporary_password_expires_at=datetime('now','-1 hour')").run();
    expect((await loginMaster()).status).toBe(401);
  });

  it("com senha provisória o Master só troca a senha; o resto fica bloqueado até a troca", async () => {
    await bootstrap();
    const session = await loginMaster();
    expect(session.status).toBe(200);
    expect(session.json.user.mustChangePassword).toBe(true);
    const blocked = await h.request("/api/master/team", { masterToken: session.token });
    expect(blocked.status).toBe(401);
    expect(blocked.json.users).toBeUndefined();

    const change = (body: unknown) => h.request("/api/master/change-password", { method: "POST", masterToken: session.token, body });
    expect((await change({ password: "Outra-Senha-2026!", confirmation: "diferente" })).status).toBe(400);
    expect((await change({ password: STRONG, confirmation: STRONG })).status).toBe(400);
    expect((await change({ password: "curta", confirmation: "curta" })).status).toBe(400);
    expect((await h.request("/api/master/change-password", { method: "POST", masterToken: session.token, rawBody: "{" })).status).toBe(400);
    expect((await h.request("/api/master/change-password", { method: "POST", body: {} })).status).toBe(401);

    expect((await change({ password: "Outra-Senha-2026!", confirmation: "Outra-Senha-2026!" })).status).toBe(200);
    expect((await change({ password: "Mais-Uma-Senha-2026!", confirmation: "Mais-Uma-Senha-2026!" })).status).toBe(409);
    // Sem o autenticador a sessão continua restrita: a Central só abre depois da configuração.
    expect((await h.request("/api/master/team", { masterToken: session.token })).status).toBe(401);
    await enrollMasterMfa(session.token as string);
    expect((await h.request("/api/master/team", { masterToken: session.token })).status).toBe(200);
    const next = await loginMaster("Marina Master", "Outra-Senha-2026!");
    expect(next.status).toBe(200);
    expect(next.json.mfa.required).toBe(true);
  });

  it("o logout apaga a sessão e a mesma credencial deixa de valer", async () => {
    const master = await readyMaster();
    expect((await h.request("/api/master/me", { masterToken: master.token })).status).toBe(200);
    expect((await h.request("/api/master/logout", { method: "POST", masterToken: master.token })).status).toBe(200);
    expect((await h.request("/api/master/me", { masterToken: master.token })).status).toBe(401);
    expect((await h.request("/api/master/logout", { method: "POST" })).status).toBe(200);
  });
});

describe("Master: equipe", () => {
  it("lista, cria e recusa duplicado e dados inválidos", async () => {
    const master = await readyMaster();
    const list = await h.request("/api/master/team", { masterToken: master.token });
    expect(list.json.users.map((user: { username: string }) => user.username)).toContain("Marina Master");

    const created = await h.request("/api/master/team", { method: "POST", masterToken: master.token, body: { username: "Pedro Suporte", email: "Pedro@Exemplo.com" } });
    expect(created.status).toBe(201);
    expect(created.json.temporaryPassword).toMatch(/^[A-Za-z0-9]{10}$/);
    expect(created.json.expiresInDays).toBe(7);

    expect((await h.request("/api/master/team", { method: "POST", masterToken: master.token, body: { username: "pedro suporte", email: "p2@exemplo.com" } })).status).toBe(409);
    expect((await h.request("/api/master/team", { method: "POST", masterToken: master.token, body: { username: "x", email: "p3@exemplo.com" } })).status).toBe(400);
    expect((await h.request("/api/master/team", { method: "POST", masterToken: master.token, body: { username: "Outro Nome", email: "sem-arroba" } })).status).toBe(400);
    expect((await h.request("/api/master/team", { method: "POST", masterToken: master.token, rawBody: "{" })).status).toBe(400);
    expect(h.control.sqlite.prepare("SELECT action FROM master_audit_log WHERE action='master.user.create'").all()).toHaveLength(1);
  });

  it("desativar uma conta encerra as sessões dela e a conta não desativa a si mesma", async () => {
    const master = await readyMaster();
    const created = await h.request("/api/master/team", { method: "POST", masterToken: master.token, body: { username: "Pedro Suporte", email: "pedro@exemplo.com" } });
    const pedro = await loginMaster("Pedro Suporte", created.json.temporaryPassword);
    expect(pedro.status).toBe(200);
    const patch = (id: string, body: unknown) => h.request(`/api/master/team/${id}`, { method: "PATCH", masterToken: master.token, body });

    expect((await patch(master.id, { active: false })).status).toBe(409);
    expect((await patch(pedro.json.user.id, { active: "não" })).status).toBe(400);
    expect((await patch("nao-existe", { active: false })).status).toBe(404);
    expect((await h.request(`/api/master/team/${pedro.json.user.id}`, { method: "PATCH", masterToken: master.token, rawBody: "[" })).status).toBe(400);

    expect((await patch(pedro.json.user.id, { active: false })).status).toBe(200);
    expect((await h.request("/api/master/me", { masterToken: pedro.token })).status).toBe(401);
    expect((await loginMaster("Pedro Suporte", created.json.temporaryPassword)).status).toBe(401);
    expect((await patch(pedro.json.user.id, { active: true })).status).toBe(200);
  });

  it("redefinir a senha de outra conta derruba as sessões dela; a própria conta não se redefine", async () => {
    const master = await readyMaster();
    const created = await h.request("/api/master/team", { method: "POST", masterToken: master.token, body: { username: "Pedro Suporte", email: "pedro@exemplo.com" } });
    const pedro = await loginMaster("Pedro Suporte", created.json.temporaryPassword);
    const reset = (id: string) => h.request(`/api/master/team/${id}/reset-password`, { method: "POST", masterToken: master.token });

    expect((await reset(master.id)).status).toBe(409);
    expect((await reset("nao-existe")).status).toBe(404);
    const result = await reset(pedro.json.user.id);
    expect(result.status).toBe(200);
    expect(result.json.temporaryPassword).toMatch(/^[A-Za-z0-9]{10}$/);
    expect((await h.request("/api/master/me", { masterToken: pedro.token })).status).toBe(401);
    expect((await loginMaster("Pedro Suporte", result.json.temporaryPassword)).status).toBe(200);
  });

  /** Colega Master pronto para operar (senha já trocada, autenticador verificado), criado pelo dono. */
  async function colleagueSession(owner: { token: string }, username = "Pedro Suporte", email = "pedro@exemplo.com") {
    const created = await h.request("/api/master/team", { method: "POST", masterToken: owner.token, body: { username, email } });
    expect(created.status).toBe(201);
    const id = created.json.id as string;
    h.control.sqlite.prepare("UPDATE master_users SET must_change_password=0 WHERE id=?").run(id);
    const token = `colega-${randomBytes(6).toString("hex")}`;
    h.control.sqlite.prepare("INSERT INTO master_sessions(id,master_user_id,token_hash,expires_at,mfa_verified) VALUES (?,?,?,datetime('now','+8 hours'),1)").run(`ms-${token}`, id, hashTokenForTest(token));
    return { id, token };
  }

  it("a lista marca quem é o dono da plataforma (o primeiro Master)", async () => {
    const owner = await readyMaster();
    const colleague = await colleagueSession(owner);
    const users = (await h.request("/api/master/team", { masterToken: owner.token })).json.users as Array<{ id: string; is_owner: number }>;
    expect(users.find((user) => user.id === owner.id)?.is_owner).toBe(1);
    expect(users.find((user) => user.id === colleague.id)?.is_owner).toBe(0);
  });

  it("outro Master não desativa o dono: a conta, as sessões e o acesso do dono ficam intactos", async () => {
    const owner = await readyMaster();
    const colleague = await colleagueSession(owner);

    const blocked = await h.request(`/api/master/team/${owner.id}`, { method: "PATCH", masterToken: colleague.token, body: { active: false } });
    expect(blocked.status).toBe(403);
    expect(blocked.json.error).toMatch(/dono da plataforma/i);
    expect(h.control.sqlite.prepare("SELECT active FROM master_users WHERE id=?").get(owner.id)).toEqual({ active: 1 });
    expect(h.control.sqlite.prepare("SELECT detail FROM master_audit_log WHERE action='master.user.protected_attempt'").all()).toEqual([{ detail: expect.stringContaining("dono da plataforma") }]);
    expect((await h.request("/api/master/me", { masterToken: owner.token })).status).toBe(200);
    expect((await h.request("/api/master/team", { masterToken: owner.token })).status).toBe(200);
    expect(h.control.sqlite.prepare("SELECT master_user_id AS who, action FROM master_audit_log WHERE action='master.user.protected_attempt'").all()).toEqual([{ who: colleague.id, action: "master.user.protected_attempt" }]);
  });

  it("outro Master não redefine a senha do dono, nem derruba as sessões dele", async () => {
    const owner = await readyMaster();
    const colleague = await colleagueSession(owner);
    const before = h.control.sqlite.prepare("SELECT password_hash FROM master_users WHERE id=?").get(owner.id);

    const blocked = await h.request(`/api/master/team/${owner.id}/reset-password`, { method: "POST", masterToken: colleague.token });
    expect(blocked.status).toBe(403);
    expect(blocked.json.error).toMatch(/dono da plataforma/i);
    expect(blocked.json.temporaryPassword).toBeUndefined();
    expect(h.control.sqlite.prepare("SELECT password_hash FROM master_users WHERE id=?").get(owner.id)).toEqual(before);
    expect((await h.request("/api/master/me", { masterToken: owner.token })).status).toBe(200);
  });

  it("só o dono ativa e desativa: um Master que não é o dono recebe 403 até para outro colega", async () => {
    const owner = await readyMaster();
    const pedro = await colleagueSession(owner);
    const rita = await colleagueSession(owner, "Rita Suporte", "rita@exemplo.com");
    const patch = (token: string, id: string, active: boolean) => h.request(`/api/master/team/${id}`, { method: "PATCH", masterToken: token, body: { active } });

    const blocked = await patch(pedro.token, rita.id, false);
    expect(blocked.status).toBe(403);
    expect(blocked.json.error).toMatch(/dono da plataforma/i);
    expect(h.control.sqlite.prepare("SELECT active FROM master_users WHERE id=?").get(rita.id)).toEqual({ active: 1 });
    expect((await h.request("/api/master/me", { masterToken: rita.token })).status).toBe(200);

    // reativar também é só do dono: senão um colega desfaria o botão de pânico
    expect((await patch(owner.token, rita.id, false)).status).toBe(200);
    expect((await patch(pedro.token, rita.id, true)).status).toBe(403);
    expect(h.control.sqlite.prepare("SELECT active FROM master_users WHERE id=?").get(rita.id)).toEqual({ active: 0 });
    expect((await patch(owner.token, rita.id, true)).status).toBe(200);

    // ninguém se desativa, nem o dono: a recusa de sempre (409), sem contar como tentativa bloqueada
    expect((await patch(pedro.token, pedro.id, false)).status).toBe(409);
    expect((await patch(owner.token, owner.id, false)).status).toBe(409);
    const attempts = h.control.sqlite.prepare("SELECT master_user_id AS who FROM master_audit_log WHERE action='master.user.protected_attempt'").all();
    expect(attempts).toEqual([{ who: pedro.id }, { who: pedro.id }]);
  });

  it("só o dono redefine senhas: um Master que não é o dono recebe 403 até para outro colega", async () => {
    const owner = await readyMaster();
    const pedro = await colleagueSession(owner);
    const rita = await colleagueSession(owner, "Rita Suporte", "rita@exemplo.com");
    const reset = (token: string, id: string) => h.request(`/api/master/team/${id}/reset-password`, { method: "POST", masterToken: token });
    const hashOf = (id: string) => h.control.sqlite.prepare("SELECT password_hash FROM master_users WHERE id=?").get(id);
    const before = hashOf(rita.id);

    const blocked = await reset(pedro.token, rita.id);
    expect(blocked.status).toBe(403);
    expect(blocked.json.error).toMatch(/dono da plataforma/i);
    expect(blocked.json.temporaryPassword).toBeUndefined();
    expect(hashOf(rita.id)).toEqual(before);
    expect((await h.request("/api/master/me", { masterToken: rita.token })).status).toBe(200);
    expect(h.control.sqlite.prepare("SELECT master_user_id AS who FROM master_audit_log WHERE action='master.user.protected_attempt'").all()).toEqual([{ who: pedro.id }]);

    // a própria conta: 409 com a orientação certa para cada papel, sem contar como tentativa bloqueada
    expect((await reset(pedro.token, pedro.id)).json.error).toMatch(/dono da plataforma para redefinir a sua senha/i);
    expect((await reset(owner.token, owner.id)).status).toBe(409);

    // o dono redefine e a sessão da pessoa cai
    const done = await reset(owner.token, rita.id);
    expect(done.status).toBe(200);
    expect(done.json.temporaryPassword).toMatch(/^[A-Za-z0-9]{10}$/);
    expect((await h.request("/api/master/me", { masterToken: rita.token })).status).toBe(401);
  });

  it("o dono desativa qualquer colega e a sessão do colega cai na hora (botão de pânico)", async () => {
    const owner = await readyMaster();
    const colleague = await colleagueSession(owner);
    expect((await h.request("/api/master/me", { masterToken: colleague.token })).status).toBe(200);

    expect((await h.request(`/api/master/team/${colleague.id}`, { method: "PATCH", masterToken: owner.token, body: { active: false } })).status).toBe(200);
    expect((await h.request("/api/master/me", { masterToken: colleague.token })).status).toBe(401);
    expect((await h.request("/api/master/me", { masterToken: owner.token })).status).toBe(200);
  });
});

describe("Master: autenticador (MFA)", () => {
  /** Sessão ainda sem a verificação do autenticador (`mfa_verified=0`), como a de quem acabou de entrar sem MFA configurado. */
  function sessionWithoutMfa() {
    h.addMasterSession();
    const token = `sem-mfa-${randomBytes(6).toString("hex")}`;
    h.control.sqlite.prepare("INSERT INTO master_sessions(id,master_user_id,token_hash,expires_at,mfa_verified) VALUES (?,?,?,datetime('now','+8 hours'),0)").run(`ms-${token}`, "m1", hashTokenForTest(token));
    return token;
  }

  it("não inicia a configuração sem a chave de criptografia nem sem sessão", async () => {
    const token = sessionWithoutMfa();
    expect((await h.request("/api/master/mfa/setup", { method: "POST" })).status).toBe(401);
    const unavailable = await h.request("/api/master/mfa/setup", { method: "POST", masterToken: token });
    expect(unavailable.status).toBe(503);
    expect(unavailable.json.error).toContain("MASTER_MFA_ENCRYPTION_KEY");
  });

  it("configura o autenticador, recusa código errado e entrega dez códigos de recuperação uma única vez", async () => {
    h.env.MASTER_MFA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
    const token = sessionWithoutMfa();
    expect((await h.request("/api/master/mfa/confirm", { method: "POST", masterToken: token, body: { code: "123456" } })).json.error).toBe("Inicie a configuração do autenticador novamente");

    const setup = await h.request("/api/master/mfa/setup", { method: "POST", masterToken: token });
    expect(setup.status).toBe(200);
    expect(setup.json.secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(setup.json.otpauthUri).toContain("otpauth://totp/");
    const stored = h.control.sqlite.prepare("SELECT mfa_pending_ciphertext AS p FROM master_users WHERE id='m1'").get() as { p: string };
    expect(stored.p).not.toContain(setup.json.secret);

    const wrong = await h.request("/api/master/mfa/confirm", { method: "POST", masterToken: token, body: { code: "000000" === totp(setup.json.secret) ? "111111" : "000000" } });
    expect(wrong.status).toBe(401);
    expect((await h.request("/api/master/mfa/confirm", { method: "POST", masterToken: token, body: { code: 123456 } })).status).toBe(401);
    expect((await h.request("/api/master/mfa/confirm", { method: "POST", masterToken: token, rawBody: "[" })).status).toBe(400);

    const confirmed = await h.request("/api/master/mfa/confirm", { method: "POST", masterToken: token, body: { code: totp(setup.json.secret) } });
    expect(confirmed.status).toBe(200);
    expect(confirmed.json.recoveryCodes).toHaveLength(10);
    expect(new Set(confirmed.json.recoveryCodes).size).toBe(10);
    expect(h.control.sqlite.prepare("SELECT mfa_enabled AS e, mfa_pending_ciphertext IS NULL AS cleared FROM master_users WHERE id='m1'").get()).toEqual({ e: 1, cleared: 1 });
    const savedHashes = h.control.sqlite.prepare("SELECT code_hash FROM master_recovery_codes").all() as Array<{ code_hash: string }>;
    expect(savedHashes).toHaveLength(10);
    for (const code of confirmed.json.recoveryCodes as string[]) expect(savedHashes.some((row) => row.code_hash === code)).toBe(false);

    expect((await h.request("/api/master/mfa/setup", { method: "POST", masterToken: token })).status).toBe(409);
    expect((await h.request("/api/master/mfa/confirm", { method: "POST", masterToken: token, body: { code: totp(setup.json.secret) } })).status).toBe(409);
  });
});

describe("Master: suporte à Empresa", () => {
  const start = (token: string, body: unknown) => h.request("/api/master/support/start", { method: "POST", masterToken: token, body });

  it("só abre o suporte com Empresa, motivo por extenso e um Admin ativo para assumir", async () => {
    const master = await readyMaster();
    expect((await start(master.token, { companyId: h.companyId, reason: "curto" })).status).toBe(400);
    expect((await start(master.token, { companyId: "", reason: "Motivo escrito por extenso" })).status).toBe(400);
    expect((await start(master.token, { companyId: "nao-existe", reason: "Motivo escrito por extenso" })).status).toBe(404);
    expect((await h.request("/api/master/support/start", { method: "POST", masterToken: master.token, rawBody: "{" })).status).toBe(400);
    const noAdmin = await start(master.token, { companyId: h.companyId, reason: "Motivo escrito por extenso" });
    expect(noAdmin.status).toBe(409);
    expect(noAdmin.json.error).toBe("Crie o Admin da Empresa antes de iniciar o suporte");
    expect(h.control.sqlite.prepare("SELECT COUNT(*) AS n FROM support_sessions").get()).toEqual({ n: 0 });
  });

  it("abre a sessão de suporte, mostra que está ativa, registra na auditoria e encerra", async () => {
    const master = await readyMaster();
    h.addUser({ role: "admin", username: "Admin Da Empresa" });
    const opened = await start(master.token, { companyId: h.companyId, reason: "Cliente pediu ajuda com a rota" });
    expect(opened.status).toBe(200);
    expect(opened.json).toEqual({ company: "Empresa Teste", expiresInMinutes: 30 });
    const supportToken = cookieValue(opened.headers.get("set-cookie"), "support-session");
    expect(supportToken).toBeTruthy();

    const current = await h.request("/api/master/support/current", { supportToken });
    expect(current.json.active).toBe(true);
    expect(current.json.session).toMatchObject({ company_id: h.companyId, reason: "Cliente pediu ajuda com a rota" });
    expect((await h.request("/api/master/support/current")).json).toEqual({ active: false });

    expect((await h.request("/api/master/support/end", { method: "POST", supportToken })).status).toBe(200);
    expect((await h.request("/api/master/support/current", { supportToken })).json.active).toBe(false);
    const actions = (h.control.sqlite.prepare("SELECT action FROM master_audit_log ORDER BY created_at, rowid").all() as Array<{ action: string }>).map((row) => row.action);
    expect(actions).toContain("support.start");
    expect(actions).toContain("support.end");
    expect((await h.request("/api/master/support/end", { method: "POST" })).status).toBe(200);
  });
});

describe("Master: rotas sem sessão", () => {
  const routes: Array<[string, string]> = [
    ["GET", "/api/master/team"],
    ["POST", "/api/master/team"],
    ["PATCH", "/api/master/team/x"],
    ["POST", "/api/master/team/x/reset-password"],
    ["GET", "/api/master/customers"],
    ["GET", "/api/master/companies"],
    ["POST", "/api/master/customers"],
    ["PATCH", "/api/master/customers/x"],
    ["POST", "/api/master/customers/x/companies"],
    ["PATCH", "/api/master/companies/x"],
    ["POST", "/api/master/companies/x/admin"],
    ["POST", "/api/master/companies/x/provision"],
    ["POST", "/api/master/companies/x/photos/migrate"],
    ["GET", "/api/master/audit"],
    ["POST", "/api/master/support/start"],
    ["GET", "/api/master/me"],
  ];

  it.each(routes)("%s %s devolve 401 sem sessão Master e não vaza dado", async (method, path) => {
    const result = await h.request(path, { method, body: method === "GET" ? undefined : {} });
    expect(result.status).toBe(401);
    expect(result.text).not.toContain("Empresa Teste");
  });

  it("a sessão de um usuário comum (Admin da Empresa) não abre rota Master", async () => {
    const admin = h.addUser({ role: "admin" });
    expect((await h.request("/api/master/customers", { token: admin.token })).status).toBe(401);
  });
});
