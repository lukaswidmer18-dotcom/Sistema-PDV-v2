import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAppHarness, hashTokenForTest, totpForTest, type AppHarness } from "./app-harness";
import { createTestDatabase } from "./d1-sqlite";

/**
 * Ticket 06 de acesso-e-termo, parte do registro de segurança: cada evento é gravado com o ator certo, sem IP e sem senha;
 * só o Admin da própria Empresa lê; a guarda é de 12 meses. Fala com o Worker como o navegador falaria.
 */
const PASSWORD = "Senha-Forte-123";
let h: AppHarness;
let admin: { id: string; username: string; token: string };

beforeEach(() => {
  h = createAppHarness();
  h.env.TURNSTILE_SITE_KEY = "site-key-de-teste";
  h.env.TURNSTILE_SECRET = "segredo-de-teste";
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ success: true, action: "login", hostname: "localhost" }))));
  admin = h.addUser({ role: "admin", username: "Ana Admin" });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const login = (username: string, password: string, headers?: Record<string, string>) =>
  h.request("/api/login", { method: "POST", body: { username, password, deviceId: crypto.randomUUID() }, headers: { "x-turnstile-token": "t", ...headers } });
type EventView = { id: string; type: string; userId: string; userName: string; actorName: string | null; occurredAt: string };
async function events(token = admin.token, query: Record<string, string> = {}) {
  const result = await h.request("/api/security-log/events", { token, query });
  expect(result.status, result.text).toBe(200);
  return result.json as { events: EventView[]; total: number; page: number; pageSize: number };
}
const rows = (sql: string, ...params: unknown[]) => h.control.sqlite.prepare(sql).all(...params) as Array<Record<string, unknown>>;
const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString().replace("T", " ").slice(0, 19);

describe("Registro de segurança: eventos gravados com o ator certo", () => {
  it("conta bloqueada: um evento por bloqueio, sem ator, e só de nome que existe", async () => {
    h.addUser({ role: "supervisor", username: "Sara Supervisora" });
    for (let attempt = 0; attempt < 5; attempt += 1) expect((await login("Sara Supervisora", "senha-errada-1")).status).toBe(401);
    for (let attempt = 0; attempt < 3; attempt += 1) await login("Sara Supervisora", "senha-errada-1");
    for (let attempt = 0; attempt < 6; attempt += 1) await login("Pessoa Inexistente", "senha-errada-1");

    const log = await events();
    expect(log.total).toBe(1);
    expect(log.events[0]).toMatchObject({ type: "account_locked", userName: "Sara Supervisora", actorName: null });
    expect(rows("SELECT actor_kind,actor_id FROM security_events")).toEqual([{ actor_kind: null, actor_id: null }]);

    h.control.sqlite.prepare("UPDATE login_attempts SET locked_until=?, window_started_at=?").run(minutesAgo(1), minutesAgo(31));
    for (let attempt = 0; attempt < 5; attempt += 1) await login("Sara Supervisora", "senha-errada-1");
    expect((await events()).total).toBe(2);
  });

  it("código do autenticador errado que fecha o 5º erro também registra o bloqueio", async () => {
    const dona = h.addUser({ role: "diretoria", username: "Diana Diretoria" });
    const setup = await h.completeSecondFactorSetup(dona.token);
    expect(setup.secret).toBeTruthy();
    h.control.sqlite.prepare("DELETE FROM login_attempts").run();
    const challenges: string[] = [];
    for (let attempt = 0; attempt < 5; attempt += 1) challenges.push((await login("Diana Diretoria", PASSWORD)).json.mfa.challengeToken);
    for (const challengeToken of challenges) await h.request("/api/login/mfa", { method: "POST", body: { challengeToken, code: "000000" } });
    expect((await events()).events.map((event) => event.type)).toEqual(["account_locked"]);
    // Desafios abertos antes do bloqueio morrem com ele: o código certo não entra por um deles.
    const late = await h.request("/api/login/mfa", { method: "POST", body: { challengeToken: challenges[0], code: totpForTest(setup.secret, 1) } });
    expect(late.status).toBe(401);
    expect(late.json.code).toBe("mfa_challenge_invalid");
  });

  it("senha redefinida: o ator é o Admin que redefiniu", async () => {
    const sara = h.addUser({ role: "supervisor", username: "Sara Supervisora" });
    const reset = await h.request(`/api/users/${sara.id}/reset-password`, { method: "POST", token: admin.token });
    expect(reset.status, reset.text).toBe(200);
    const log = await events();
    expect(log.events).toHaveLength(1);
    expect(log.events[0]).toMatchObject({ type: "password_reset", userId: sara.id, userName: "Sara Supervisora", actorName: "Ana Admin" });
    expect(rows("SELECT actor_kind,actor_id FROM security_events")).toEqual([{ actor_kind: "user", actor_id: admin.id }]);
  });

  it("senha redefinida em sessão de suporte: o ator é o suporte, nunca o Admin emulado nem o nome do Master", async () => {
    const sara = h.addUser({ role: "supervisor", username: "Sara Supervisora" });
    const support = h.startSupportSession();
    const reset = await h.request(`/api/users/${sara.id}/reset-password`, { method: "POST", supportToken: support.token });
    expect(reset.status, reset.text).toBe(200);
    const log = await events();
    expect(log.events[0]).toMatchObject({ type: "password_reset", actorName: "Suporte Primor" });
    expect(rows("SELECT actor_kind,actor_id FROM security_events")).toEqual([{ actor_kind: "master", actor_id: "m1" }]);
    expect(JSON.stringify(log)).not.toContain("Master Teste");
  });

  it("autenticador reiniciado: o ator é o suporte da Central", async () => {
    const diana = h.addUser({ role: "diretoria", username: "Diana Diretoria" });
    await h.completeSecondFactorSetup(diana.token);
    const master = h.addMasterSession();
    const reset = await h.request(`/api/master/companies/${h.companyId}/users/${diana.id}/mfa/reset`, { method: "POST", masterToken: master });
    expect(reset.status, reset.text).toBe(200);
    const log = await events();
    expect(log.events[0]).toMatchObject({ type: "authenticator_reset", userId: diana.id, userName: "Diana Diretoria", actorName: "Suporte Primor" });
    expect(JSON.stringify(log)).not.toContain("Master Teste");
  });

  it("usuário desativado: o ator é o Admin; reativar ou desativar de novo não gera evento", async () => {
    h.addRegion("r1");
    const sara = h.addUser({ role: "supervisor", username: "Sara Supervisora", regionId: "r1" });
    const patch = (active: boolean) => h.request(`/api/users/${sara.id}`, { method: "PATCH", token: admin.token, body: { active, regionId: "r1" } });
    expect((await patch(false)).status).toBe(200);
    expect((await patch(false)).status).toBe(200);
    expect((await patch(true)).status).toBe(200);
    const log = await events();
    expect(log.events).toHaveLength(1);
    expect(log.events[0]).toMatchObject({ type: "user_deactivated", userId: sara.id, userName: "Sara Supervisora", actorName: "Ana Admin" });
    expect((await h.request(`/api/users/${sara.id}`, { method: "PATCH", token: admin.token, body: { active: false, regionId: "r1" } })).status).toBe(200);
    expect((await events()).total).toBe(2);
  });

  it("entrada com senha provisória fica registrada; entrada comum e senha errada, não", async () => {
    h.addUser({ role: "supervisor", username: "Sara Supervisora" });
    h.addUser({ role: "supervisor", username: "Nova Supervisora", mustChangePassword: true, password: "Provisoria-123" });
    expect((await login("Sara Supervisora", PASSWORD)).status).toBe(200);
    expect((await login("Nova Supervisora", "senha-errada-1")).status).toBe(401);
    expect((await events()).total).toBe(0);

    const entered = await login("Nova Supervisora", "Provisoria-123");
    expect(entered.status, entered.text).toBe(200);
    expect(entered.json.user.mustChangePassword).toBe(true);
    const log = await events();
    expect(log.events).toHaveLength(1);
    expect(log.events[0]).toMatchObject({ type: "temporary_password_login", userName: "Nova Supervisora", actorName: null });
  });

  it("filtra por tipo e ignora tipo desconhecido", async () => {
    const sara = h.addUser({ role: "supervisor", username: "Sara Supervisora" });
    await h.request(`/api/users/${sara.id}/reset-password`, { method: "POST", token: admin.token });
    h.control.sqlite.prepare("INSERT INTO security_events(id,company_id,user_id,user_name,event_type) VALUES ('e-lock','c1','x','Alguém','account_locked')").run();
    expect((await events(admin.token, { type: "password_reset" })).events.map((event) => event.type)).toEqual(["password_reset"]);
    expect((await events(admin.token, { type: "account_locked" })).events.map((event) => event.id)).toEqual(["e-lock"]);
    expect((await events(admin.token, { type: "drop table" })).total).toBe(2);
  });
});

describe("Registro de segurança: nada de IP, senha, código ou segredo", () => {
  it("as tabelas não têm coluna para esses dados", () => {
    for (const table of ["security_events", "user_access"]) {
      const columns = (rows(`PRAGMA table_info(${table})`) as Array<{ name: string }>).map((column) => column.name);
      for (const column of columns) expect(column, `${table}.${column}`).not.toMatch(/ip|senha|password|code|secret|hash|token|agent/i);
    }
  });

  it("depois de bloqueio, redefinição e entrada provisória, nenhuma linha nem resposta carrega IP ou senha", async () => {
    const sara = h.addUser({ role: "supervisor", username: "Sara Supervisora" });
    h.addUser({ role: "supervisor", username: "Nova Supervisora", mustChangePassword: true, password: "Provisoria-123" });
    const ip = { "CF-Connecting-IP": "203.0.113.77" };
    for (let attempt = 0; attempt < 5; attempt += 1) await login("Sara Supervisora", "senha-errada-1", ip);
    await login("Nova Supervisora", "Provisoria-123", ip);
    const reset = await h.request(`/api/users/${sara.id}/reset-password`, { method: "POST", token: admin.token, headers: ip });
    const everything = JSON.stringify([rows("SELECT * FROM security_events"), rows("SELECT * FROM user_access"), (await events()), (await h.request("/api/security-log/access", { token: admin.token, headers: ip })).json]);
    expect(everything).not.toContain("203.0.113.77");
    expect(everything).not.toContain("senha-errada-1");
    expect(everything).not.toContain("Provisoria-123");
    expect(everything).not.toContain(PASSWORD);
    expect(everything).not.toContain(reset.json.temporaryPassword);
  });
});

describe("Registro de segurança: primeiro e último acesso", () => {
  it("grava o primeiro uma vez, atualiza o último e distingue app de painel", async () => {
    h.addUser({ role: "supervisor", username: "Sara Supervisora" });
    h.addUser({ role: "promotor", username: "Paulo Promotor" });
    h.addUser({ role: "supervisor", username: "Sem Acesso" });
    expect((await login("Sara Supervisora", PASSWORD)).status).toBe(200);
    expect((await login("Paulo Promotor", PASSWORD)).status).toBe(200);
    h.control.sqlite.prepare("UPDATE user_access SET first_access_at='2026-01-01 10:00:00', last_access_at='2026-01-01 10:00:00'").run();
    expect((await login("Sara Supervisora", PASSWORD)).status).toBe(200);

    const access = await h.request("/api/security-log/access", { token: admin.token });
    expect(access.status, access.text).toBe(200);
    const byName = Object.fromEntries((access.json.users as Array<Record<string, unknown>>).map((user) => [user.userName, user]));
    expect(byName["Sara Supervisora"]).toMatchObject({ firstAccessAt: "2026-01-01 10:00:00", firstAccessSurface: "painel", lastAccessSurface: "painel", active: true });
    expect(byName["Sara Supervisora"].lastAccessAt).not.toBe("2026-01-01 10:00:00");
    expect(byName["Paulo Promotor"]).toMatchObject({ firstAccessSurface: "app", lastAccessSurface: "app" });
    expect(byName["Sem Acesso"]).toMatchObject({ firstAccessAt: null, lastAccessAt: null, firstAccessSurface: null });
    expect(access.json.total).toBe(4);
  });

  it("login recusado não conta como acesso", async () => {
    h.addUser({ role: "supervisor", username: "Sara Supervisora" });
    await login("Sara Supervisora", "senha-errada-1");
    expect(rows("SELECT * FROM user_access")).toEqual([]);
  });

  it("Admin com autenticador: o acesso só entra depois do código, não da senha", async () => {
    const diana = h.addUser({ role: "diretoria", username: "Diana Diretoria" });
    const { secret } = await h.completeSecondFactorSetup(diana.token);
    const step = await login("Diana Diretoria", PASSWORD);
    expect(step.json.mfa.required).toBe(true);
    expect(rows("SELECT * FROM user_access")).toEqual([]);
    const ok = await h.request("/api/login/mfa", { method: "POST", body: { challengeToken: step.json.mfa.challengeToken, code: totpForTest(secret, 1) } });
    expect(ok.status, ok.text).toBe(200);
    expect(rows("SELECT user_id,first_access_surface FROM user_access")).toEqual([{ user_id: diana.id, first_access_surface: "painel" }]);
  });
});

describe("Registro de segurança: quem lê", () => {
  beforeEach(() => {
    h.control.sqlite.prepare("INSERT INTO security_events(id,company_id,user_id,user_name,event_type) VALUES ('e1','c1','x','Alguém','account_locked')").run();
  });

  it.each(["/api/security-log/events", "/api/security-log/access"])("%s exige sessão", async (path) => {
    expect((await h.request(path)).status).toBe(401);
  });

  it.each(["supervisor", "promotor", "diretoria"] as const)("%s recebe 403 e nenhum dado", async (role) => {
    const user = h.addUser({ role });
    for (const path of ["/api/security-log/events", "/api/security-log/access"]) {
      const result = await h.request(path, { token: user.token });
      expect(result.status, `${role} ${path}`).toBe(403);
      expect(result.text).not.toContain("Alguém");
    }
  });

  it("Admin Terceiro da mesma Empresa lê", async () => {
    const terceiro = h.addUser({ role: "admin_terceiro", username: "Tadeu Terceiro" });
    expect((await events(terceiro.token)).total).toBe(1);
  });

  it("Admin de outra Empresa não vê nada da primeira e a Empresa vem da sessão, não da URL", async () => {
    const second = createTestDatabase();
    second.sqlite.exec("INSERT INTO companies(id,name) VALUES ('c2','Empresa Dois')");
    h.env.COMPANY_C2 = second.d1;
    h.control.sqlite.exec(`INSERT INTO customers(id,name) VALUES ('cu-c2','Cliente Dois');
      INSERT INTO companies(id,name,customer_id,d1_binding_name,d1_provisioned) VALUES ('c2','Empresa Dois','cu-c2','COMPANY_C2',1);
      INSERT INTO auth_users(id,company_id,username,username_key,role,active,password_hash,must_change_password) VALUES ('ax','c2','Alice Outra','alice outra','admin',1,'x',0);
      INSERT INTO security_events(id,company_id,user_id,user_name,event_type) VALUES ('e2','c2','y','Outra Pessoa','user_deactivated');`);
    h.control.sqlite.prepare("INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES ('s-ax','ax',?,datetime('now','+8 hours'))").run(hashTokenForTest("token-ax"));
    const other = await events("token-ax", { companyId: "c1", company_id: "c1" });
    expect(other.events.map((event) => event.id)).toEqual(["e2"]);
    expect(JSON.stringify(other)).not.toContain("Alguém");
    expect((await events()).events.map((event) => event.id)).toEqual(["e1"]);

    const access = await h.request("/api/security-log/access", { token: "token-ax" });
    expect((access.json.users as Array<{ userName: string }>).map((user) => user.userName)).toEqual(["Alice Outra"]);
  });

  it("respostas do registro não são guardadas em cache", async () => {
    expect((await h.request("/api/security-log/events", { token: admin.token })).headers.get("cache-control")).toBe("private, no-store");
  });
});

describe("Registro de segurança: lista paginada", () => {
  it("pagina do mais novo ao mais antigo, com total, e corrige página e tamanho inválidos", async () => {
    const insert = h.control.sqlite.prepare("INSERT INTO security_events(id,company_id,user_id,user_name,event_type,occurred_at) VALUES (?,?,?,?,?,?)");
    for (let n = 0; n < 30; n += 1) insert.run(`ev-${String(n).padStart(2, "0")}`, "c1", "u", `Pessoa ${n}`, "account_locked", minutesAgo(30 - n));
    const first = await events(admin.token);
    expect(first).toMatchObject({ total: 30, page: 1, pageSize: 25 });
    expect(first.events).toHaveLength(25);
    expect(first.events[0].id).toBe("ev-29");
    const second = await events(admin.token, { page: "2" });
    expect(second.events.map((event) => event.id)).toEqual(["ev-04", "ev-03", "ev-02", "ev-01", "ev-00"]);
    expect((await events(admin.token, { page: "3" })).events).toEqual([]);
    expect((await events(admin.token, { page: "0", pageSize: "abc" }))).toMatchObject({ page: 1, pageSize: 25 });
    expect((await events(admin.token, { pageSize: "5" })).events).toHaveLength(5);
    expect((await events(admin.token, { pageSize: "9999" })).pageSize).toBe(100);
  });
});

describe("Registro de segurança: guarda de 12 meses", () => {
  const monthsAgo = (months: number) => { const date = new Date(); date.setUTCMonth(date.getUTCMonth() - months); return date.toISOString().replace("T", " ").slice(0, 19); };
  const insert = (id: string, when: string) => h.control.sqlite.prepare("INSERT INTO security_events(id,company_id,user_id,user_name,event_type,occurred_at) VALUES (?,?,?,?,?,?)").run(id, "c1", "u", "Pessoa", "account_locked", when);

  it("a leitura já esconde o que passou de 12 meses, mesmo antes da limpeza", async () => {
    insert("novo", monthsAgo(11));
    insert("velho", monthsAgo(13));
    expect((await events()).events.map((event) => event.id)).toEqual(["novo"]);
    expect(rows("SELECT id FROM security_events ORDER BY id").map((row) => row.id)).toEqual(["novo", "velho"]);
  });

  it("a limpeza diária apaga os eventos vencidos junto dos contadores, e aparece nas rotinas agendadas", async () => {
    insert("novo", monthsAgo(11));
    insert("velho", monthsAgo(13));
    insert("muito-velho", monthsAgo(30));
    h.control.sqlite.prepare("INSERT INTO user_access(user_id,company_id,first_access_at,first_access_surface,last_access_at,last_access_surface) VALUES ('apagado','c1','2026-01-01 00:00:00','painel','2026-01-01 00:00:00','painel')").run();
    h.control.sqlite.prepare("INSERT INTO login_attempts(subject_hash,scope,failures,window_started_at,updated_at) VALUES ('h1','user',1,?,?)").run(minutesAgo(60 * 30), minutesAgo(60 * 30));

    const master = h.addMasterSession();
    const run = await h.request("/api/master/scheduled/run", { method: "POST", masterToken: master, body: {} });
    expect(run.status, run.text).toBe(200);
    expect(run.json.run.control).toEqual({ loginAttempts: { purged: 1 }, securityLog: { events: 2, orphanAccess: 1 } });
    expect(rows("SELECT id FROM security_events").map((row) => row.id)).toEqual(["novo"]);
    expect(rows("SELECT user_id FROM user_access")).toEqual([]);
    expect(rows("SELECT * FROM login_attempts")).toEqual([]);
  });
});
