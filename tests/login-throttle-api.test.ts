import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAppHarness, hashPasswordForTest, totpForTest, type AppHarness } from "./app-harness";

/**
 * Ticket 03 de acesso-e-termo: 5 erros em 15 minutos bloqueiam por 15 minutos; a partir do 3º erro o login exige Turnstile;
 * limite por IP; o mesmo mecanismo no login do Master; redefinir a senha destrava. Fala com o Worker como o navegador falaria.
 */
const PASSWORD = "Senha-Forte-123";
const GENERIC = { error: "Usuário ou senha inválidos" };
let h: AppHarness;

beforeEach(() => {
  h = createAppHarness();
  h.env.TURNSTILE_SITE_KEY = "site-key-de-teste";
  h.env.TURNSTILE_SECRET = "segredo-de-teste";
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ success: true, action: "login", hostname: "localhost" }))));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const login = (username: string, password: string, headers?: Record<string, string>) =>
  h.request("/api/login", { method: "POST", body: { username, password, deviceId: crypto.randomUUID() }, headers });
const withToken = (token = "token-do-widget") => ({ "x-turnstile-token": token });
const rows = () => h.control.sqlite.prepare("SELECT * FROM login_attempts").all() as Array<{ subject_hash: string; scope: string; failures: number; window_started_at: string; locked_until: string | null }>;
const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString().replace("T", " ").slice(0, 19);
const minutesAhead = (minutes: number) => minutesAgo(-minutes);
const sessionOf = (response: { headers: Headers }) => /session=([^;]+)/.exec(response.headers.get("set-cookie") ?? "")?.[1];

/** Erra a senha n vezes; o Turnstile já vem resolvido a partir da 4ª tentativa (que é quando o servidor o pede). */
async function wrongPasswords(username: string, times: number) {
  const results = [];
  for (let attempt = 0; attempt < times; attempt += 1) results.push(await login(username, "senha-errada-1", attempt >= 3 ? withToken() : undefined));
  return results;
}

describe("bloqueio por 5 erros em 15 minutos", () => {
  it("o 5º erro bloqueia: a senha certa deixa de entrar, sem cookie, com a mesma mensagem", async () => {
    h.addUser({ role: "supervisor", username: "Sara Supervisora" });
    const wrong = await wrongPasswords("Sara Supervisora", 5);
    for (const response of wrong) { expect(response.status).toBe(401); expect(response.json).toEqual(GENERIC); }
    expect(rows()).toHaveLength(1);
    expect(rows()[0].failures).toBe(5);
    expect(rows()[0].locked_until).not.toBeNull();

    const right = await login("Sara Supervisora", PASSWORD, withToken());
    expect(right.status).toBe(401);
    expect(right.json).toEqual(GENERIC);
    expect(right.headers.get("set-cookie")).toBeNull();
  });

  it("o bloqueio expira sozinho: passados 15 minutos a senha certa entra e o contador some", async () => {
    h.addUser({ role: "supervisor", username: "Sara Supervisora" });
    await wrongPasswords("Sara Supervisora", 5);
    h.control.sqlite.prepare("UPDATE login_attempts SET locked_until=?, window_started_at=?").run(minutesAgo(1), minutesAgo(31));
    const right = await login("Sara Supervisora", PASSWORD);
    expect(right.status, right.text).toBe(200);
    expect(sessionOf(right)).toBeTruthy();
    expect(rows()).toHaveLength(0);
  });

  it("depois do bloqueio vencido o primeiro erro recomeça a contagem em 1, não em 6", async () => {
    h.addUser({ role: "supervisor", username: "Sara Supervisora" });
    await wrongPasswords("Sara Supervisora", 5);
    h.control.sqlite.prepare("UPDATE login_attempts SET locked_until=?").run(minutesAgo(1));
    await login("Sara Supervisora", "senha-errada-1");
    expect(rows()[0].failures).toBe(1);
    expect(rows()[0].locked_until).toBeNull();
  });

  it("erros fora da janela de 15 minutos não somam", async () => {
    h.addUser({ role: "supervisor", username: "Sara Supervisora" });
    await wrongPasswords("Sara Supervisora", 2);
    h.control.sqlite.prepare("UPDATE login_attempts SET window_started_at=?").run(minutesAgo(16));
    await login("Sara Supervisora", "senha-errada-1");
    expect(rows()[0].failures).toBe(1);
    expect(rows()[0].locked_until).toBeNull();
  });

  it("4 erros não bloqueiam: a senha certa ainda entra (com o Turnstile pedido)", async () => {
    h.addUser({ role: "supervisor", username: "Sara Supervisora" });
    await wrongPasswords("Sara Supervisora", 4);
    const right = await login("Sara Supervisora", PASSWORD, withToken());
    expect(right.status, right.text).toBe(200);
  });

  it("login correto zera o contador", async () => {
    h.addUser({ role: "supervisor", username: "Sara Supervisora" });
    await wrongPasswords("Sara Supervisora", 2);
    expect(rows()[0].failures).toBe(2);
    expect((await login("Sara Supervisora", PASSWORD)).status).toBe(200);
    expect(rows()).toHaveLength(0);
    await wrongPasswords("Sara Supervisora", 2);
    expect(rows()[0].failures).toBe(2);
  });

  it("o contador é por nome digitado: errar o nome de uma pessoa não bloqueia outra", async () => {
    h.addUser({ role: "supervisor", username: "Sara Supervisora" });
    h.addUser({ role: "supervisor", username: "Rui Supervisor" });
    await wrongPasswords("Sara Supervisora", 5);
    expect((await login("Rui Supervisor", PASSWORD)).status).toBe(200);
  });

  it("maiúsculas e minúsculas do nome contam como a mesma pessoa", async () => {
    h.addUser({ role: "supervisor", username: "Sara Supervisora" });
    await login("sara supervisora", "senha-errada-1");
    await login("SARA SUPERVISORA", "senha-errada-1");
    expect(rows()).toHaveLength(1);
    expect(rows()[0].failures).toBe(2);
  });
});

describe("resposta idêntica para nome inexistente, senha errada e conta bloqueada", () => {
  it("a sequência de respostas é a mesma para quem existe e para quem não existe", async () => {
    h.addUser({ role: "supervisor", username: "Sara Supervisora" });
    const sequence = async (username: string) => {
      const out = [];
      for (let attempt = 0; attempt < 7; attempt += 1) {
        const response = await login(username, "senha-errada-1", attempt >= 3 && attempt !== 3 ? withToken() : undefined);
        out.push({ status: response.status, json: response.json, cookie: response.headers.get("set-cookie") });
      }
      return out;
    };
    const existing = await sequence("Sara Supervisora");
    const unknown = await sequence("Ninguem Cadastrado");
    expect(unknown).toEqual(existing);
    expect(existing[3].status).toBe(403); // 4ª tentativa sem token: pede a verificação, igual nos dois casos
    expect(existing[4].json).toEqual(GENERIC);
    expect(existing[6].json).toEqual(GENERIC); // já bloqueada
  });

  it("nome que não é nome de pessoa recebe a mesma recusa e não cria contador", async () => {
    for (const garbage of ["", "a", "<script>", "x".repeat(300)]) {
      const response = await login(garbage, "senha-errada-1");
      expect(response.status).toBe(401);
      expect(response.json).toEqual(GENERIC);
    }
    expect(rows()).toHaveLength(0);
  });

  it("a tabela guarda só hash: nenhum texto digitado aparece nela", async () => {
    await login("Ninguem Cadastrado", "senha-errada-1");
    const row = rows()[0];
    expect(row.subject_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(rows()).toLowerCase()).not.toContain("ninguem");
  });
});

describe("Turnstile a partir do 3º erro", () => {
  it("na 4ª tentativa sem token o login pede a verificação, entrega a chave do widget e não conta como erro", async () => {
    h.addUser({ role: "supervisor", username: "Sara Supervisora" });
    await wrongPasswords("Sara Supervisora", 3);
    const asked = await login("Sara Supervisora", PASSWORD);
    expect(asked.status).toBe(403);
    expect(asked.json.code).toBe("turnstile_required");
    expect(asked.json.siteKey).toBe("site-key-de-teste");
    expect(asked.headers.get("set-cookie")).toBeNull();
    expect(rows()[0].failures).toBe(3);
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  });

  it("com token válido a senha certa entra; o Turnstile é conferido para a ação, o host e o IP do login", async () => {
    h.addUser({ role: "supervisor", username: "Sara Supervisora" });
    await wrongPasswords("Sara Supervisora", 3);
    const ok = await login("Sara Supervisora", PASSWORD, { ...withToken("meu-token"), "CF-Connecting-IP": "203.0.113.7" });
    expect(ok.status, ok.text).toBe(200);
    const sent = JSON.parse(String((vi.mocked(fetch).mock.calls[0][1] as RequestInit).body));
    expect(sent).toMatchObject({ secret: "segredo-de-teste", response: "meu-token", remoteip: "203.0.113.7" });
  });

  it("token de outra tela (ação diferente) ou de outro host é recusado", async () => {
    h.addUser({ role: "supervisor", username: "Sara Supervisora" });
    await wrongPasswords("Sara Supervisora", 3);
    vi.mocked(fetch).mockImplementation(async () => new Response(JSON.stringify({ success: true, action: "degustation_request", hostname: "localhost" })));
    expect((await login("Sara Supervisora", PASSWORD, withToken())).json.code).toBe("turnstile_required");
    vi.mocked(fetch).mockImplementation(async () => new Response(JSON.stringify({ success: true, action: "login", hostname: "outro.dev" })));
    expect((await login("Sara Supervisora", PASSWORD, withToken())).json.code).toBe("turnstile_required");
    vi.mocked(fetch).mockImplementation(async () => new Response(JSON.stringify({ success: false })));
    expect((await login("Sara Supervisora", PASSWORD, withToken())).json.code).toBe("turnstile_required");
  });

  it("senha errada com token válido conta como erro e devolve a recusa genérica", async () => {
    h.addUser({ role: "supervisor", username: "Sara Supervisora" });
    await wrongPasswords("Sara Supervisora", 3);
    const wrong = await login("Sara Supervisora", "senha-errada-1", withToken());
    expect(wrong.status).toBe(401);
    expect(wrong.json).toEqual(GENERIC);
    expect(rows()[0].failures).toBe(4);
  });

  it("Turnstile fora do ar derruba só quem já errou 3 vezes", async () => {
    h.addUser({ role: "supervisor", username: "Sara Supervisora" });
    h.addUser({ role: "supervisor", username: "Rui Supervisor" });
    vi.mocked(fetch).mockImplementation(async () => { throw new Error("sem rede"); });
    await wrongPasswords("Sara Supervisora", 3);
    const down = await login("Sara Supervisora", PASSWORD, withToken());
    expect(down.status).toBe(503);
    expect(down.json.code).toBe("turnstile_unavailable");
    expect(down.headers.get("set-cookie")).toBeNull();
    // Quem ainda não errou 3 vezes entra normalmente, e o Turnstile nem é consultado.
    await login("Rui Supervisor", "senha-errada-1");
    expect((await login("Rui Supervisor", PASSWORD)).status).toBe(200);
    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1);
  });

  it("ambiente sem Turnstile configurado fecha para quem errou 3 vezes (falha fechada)", async () => {
    delete h.env.TURNSTILE_SECRET;
    h.addUser({ role: "supervisor", username: "Sara Supervisora" });
    await wrongPasswords("Sara Supervisora", 3);
    const refused = await login("Sara Supervisora", PASSWORD, withToken());
    expect(refused.status).toBe(503);
    expect(refused.json.code).toBe("turnstile_unavailable");
    expect((await login("Rui Desconhecido", PASSWORD)).status).toBe(401);
  });
});

describe("redefinir a senha e desativar o usuário", () => {
  it("o Admin redefine a senha: a conta bloqueada destrava na hora e as sessões caem", async () => {
    const admin = h.addUser({ role: "admin", username: "Ana Admin" });
    const sara = h.addUser({ role: "supervisor", username: "Sara Supervisora" });
    await wrongPasswords("Sara Supervisora", 5);
    expect(rows()[0].locked_until).not.toBeNull();
    expect((await h.request("/api/me", { token: sara.token })).status).toBe(200);

    const reset = await h.request(`/api/users/${sara.id}/reset-password`, { method: "POST", token: admin.token });
    expect(reset.status, reset.text).toBe(200);
    expect(rows()).toHaveLength(0);
    expect((await h.request("/api/me", { token: sara.token })).status).toBe(401);
    const entered = await login("Sara Supervisora", reset.json.temporaryPassword);
    expect(entered.status, entered.text).toBe(200);
  });

  it("desativar o usuário derruba as sessões dele", async () => {
    h.addRegion("r1", "Campinas");
    const admin = h.addUser({ role: "admin", username: "Ana Admin" });
    const sara = h.addUser({ role: "supervisor", username: "Sara Supervisora", regionId: "r1" });
    expect((await h.request("/api/me", { token: sara.token })).status).toBe(200);
    const off = await h.request(`/api/users/${sara.id}`, { method: "PATCH", token: admin.token, body: { active: false } });
    expect(off.status, off.text).toBe(200);
    expect((await h.request("/api/me", { token: sara.token })).status).toBe(401);
    expect((await login("Sara Supervisora", PASSWORD)).status).toBe(401);
  });
});

describe("código do autenticador errado conta no mesmo bloqueio", () => {
  async function adminWithAuthenticator(username: string) {
    h.addUser({ role: "admin", username });
    const entered = await login(username, PASSWORD);
    const setup = await h.completeSecondFactorSetup(sessionOf(entered)!);
    return setup.secret;
  }
  async function challenge(username: string, headers?: Record<string, string>) {
    const response = await login(username, PASSWORD, headers);
    expect(response.status, response.text).toBe(200);
    return response.json.mfa.challengeToken as string;
  }
  const wrongCode = (token: string) => h.request("/api/login/mfa", { method: "POST", body: { challengeToken: token, code: "000000" } });

  it("5 códigos errados bloqueiam a conta: nem a senha certa abre um novo desafio", async () => {
    await adminWithAuthenticator("Ana Admin");
    const token = await challenge("Ana Admin");
    for (let attempt = 0; attempt < 5; attempt += 1) expect((await wrongCode(token)).status).toBe(401);
    expect(rows()[0].failures).toBe(5);
    expect(rows()[0].locked_until).not.toBeNull();
    const blocked = await login("Ana Admin", PASSWORD, withToken());
    expect(blocked.status).toBe(401);
    expect(blocked.json).toEqual(GENERIC);
  });

  it("código certo depois de erros zera o contador", async () => {
    const secret = await adminWithAuthenticator("Ana Admin");
    const token = await challenge("Ana Admin");
    await wrongCode(token);
    await wrongCode(token);
    expect(rows()[0].failures).toBe(2);
    const ok = await h.request("/api/login/mfa", { method: "POST", body: { challengeToken: token, code: totpForTest(secret, 1) } });
    expect(ok.status, ok.text).toBe(200);
    expect(rows()).toHaveLength(0);
  });

  it("a senha certa sozinha não zera o contador de quem ainda precisa do código", async () => {
    await adminWithAuthenticator("Ana Admin");
    const token = await challenge("Ana Admin");
    await wrongCode(token);
    await challenge("Ana Admin");
    expect(rows()[0].failures).toBe(1);
  });
});

describe("limite por IP", () => {
  const limiter = (success: boolean) => ({ limit: vi.fn(async () => ({ success })) });

  it("IP acima do limite recebe 429 antes de a senha ser conferida e sem criar contador", async () => {
    h.addUser({ role: "supervisor", username: "Sara Supervisora" });
    const blocked = limiter(false);
    h.env.LOGIN_RATE_LIMIT = blocked;
    const response = await login("Sara Supervisora", PASSWORD, { "CF-Connecting-IP": "198.51.100.9" });
    expect(response.status).toBe(429);
    expect(response.json.code).toBe("too_many_requests");
    expect(response.headers.get("retry-after")).toBe("60");
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(blocked.limit).toHaveBeenCalledWith({ key: "user-login:198.51.100.9" });
    expect(rows()).toHaveLength(0);
  });

  it("vale para o segundo passo do login e para o login do Master, cada um com a própria chave", async () => {
    const blocked = limiter(false);
    h.env.LOGIN_RATE_LIMIT = blocked;
    expect((await h.request("/api/login/mfa", { method: "POST", body: { challengeToken: "x".repeat(40), code: "123456" }, headers: { "CF-Connecting-IP": "198.51.100.9" } })).status).toBe(429);
    expect((await h.request("/api/master/login", { method: "POST", body: { username: "Master Teste", password: "x" }, headers: { "CF-Connecting-IP": "198.51.100.9" } })).status).toBe(429);
    expect(blocked.limit.mock.calls.map((call) => (call as unknown as [{ key: string }])[0].key)).toEqual(["user-login:198.51.100.9", "master-login:198.51.100.9"]);
  });

  it("dentro do limite o login segue; sem o binding ou com falha dele, também (o limite é uma camada a mais)", async () => {
    h.addUser({ role: "supervisor", username: "Sara Supervisora" });
    h.env.LOGIN_RATE_LIMIT = limiter(true);
    expect((await login("Sara Supervisora", PASSWORD)).status).toBe(200);
    h.env.LOGIN_RATE_LIMIT = { limit: vi.fn(async () => { throw new Error("binding fora do ar"); }) };
    expect((await login("Sara Supervisora", PASSWORD)).status).toBe(200);
    delete h.env.LOGIN_RATE_LIMIT;
    expect((await login("Sara Supervisora", PASSWORD)).status).toBe(200);
  });
});

describe("login do Master", () => {
  const MASTER_RESPONSE = { error: "Nome ou senha invalidos" };
  beforeEach(() => {
    h.env.MASTER_MFA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
    h.control.sqlite.prepare("INSERT INTO master_users(id,username,username_key,email,password_hash) VALUES ('m1','Marta Master','marta master','m@example.com',?)").run(hashPasswordForTest(PASSWORD));
  });
  const masterLogin = (username: string, password: string, headers?: Record<string, string>) => h.request("/api/master/login", { method: "POST", body: { username, password }, headers });
  async function wrongMaster(times: number, username = "Marta Master") {
    const out = [];
    for (let attempt = 0; attempt < times; attempt += 1) out.push(await masterLogin(username, "senha-errada-1", attempt >= 3 ? { "x-turnstile-token": "t" } : undefined));
    return out;
  }
  const masterTurnstile = (action: string) => vi.mocked(fetch).mockImplementation(async () => new Response(JSON.stringify({ success: true, action, hostname: "localhost" })));

  it("5 erros bloqueiam o Master com a mesma mensagem de sempre; o bloqueio expira sozinho", async () => {
    masterTurnstile("master_login");
    for (const response of await wrongMaster(5)) { expect(response.status).toBe(401); expect(response.json).toEqual(MASTER_RESPONSE); }
    expect(rows()[0].scope).toBe("master");
    const blocked = await masterLogin("Marta Master", PASSWORD, { "x-turnstile-token": "t" });
    expect(blocked.status).toBe(401);
    expect(blocked.json).toEqual(MASTER_RESPONSE);
    h.control.sqlite.prepare("UPDATE login_attempts SET locked_until=?, window_started_at=?").run(minutesAgo(1), minutesAgo(31));
    const entered = await masterLogin("Marta Master", PASSWORD);
    expect(entered.status, entered.text).toBe(200);
    expect(rows()).toHaveLength(0);
  });

  it("a partir do 3º erro pede o Turnstile da tela do Master (ação master_login)", async () => {
    await wrongMaster(3);
    const asked = await masterLogin("Marta Master", PASSWORD);
    expect(asked.status).toBe(403);
    expect(asked.json.code).toBe("turnstile_required");
    masterTurnstile("login"); // token da tela das pessoas não vale aqui
    expect((await masterLogin("Marta Master", PASSWORD, { "x-turnstile-token": "t" })).status).toBe(403);
    masterTurnstile("master_login");
    expect((await masterLogin("Marta Master", PASSWORD, { "x-turnstile-token": "t" })).status).toBe(200);
  });

  it("nome inexistente recebe a mesma resposta e o contador do Master não se mistura com o das pessoas", async () => {
    h.addUser({ role: "supervisor", username: "Marta Master" });
    const unknown = await masterLogin("Ninguem Master", "senha-errada-1");
    const wrong = await masterLogin("Marta Master", "senha-errada-1");
    expect(unknown.json).toEqual(wrong.json);
    expect(unknown.status).toBe(wrong.status);
    await login("Marta Master", "senha-errada-1");
    expect(rows().map((row) => row.scope).sort()).toEqual(["master", "master", "user"]);
  });
});

describe("limpeza diária", () => {
  it("o disparo manual apaga contadores parados há mais de 24 horas e conta quantos", async () => {
    h.addUser({ role: "supervisor", username: "Sara Supervisora" });
    await login("Sara Supervisora", "senha-errada-1");
    await login("Rui Antigo", "senha-errada-1");
    h.control.sqlite.prepare("UPDATE login_attempts SET updated_at=? WHERE failures=1 AND subject_hash=(SELECT subject_hash FROM login_attempts ORDER BY rowid DESC LIMIT 1)").run(minutesAgo(25 * 60));
    expect(rows()).toHaveLength(2);
    const master = h.addMasterSession();
    const run = await h.request("/api/master/scheduled/run", { method: "POST", masterToken: master, body: {} });
    expect(run.status, run.text).toBe(200);
    expect(run.json.run.control).toMatchObject({ loginAttempts: { purged: 1 } });
    expect(rows()).toHaveLength(1);
  });
});
