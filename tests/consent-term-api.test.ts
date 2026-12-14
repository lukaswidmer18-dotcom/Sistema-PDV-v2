import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";

/**
 * Termo de ciência versionado e aceite do Promotor (spec acesso-e-termo, ticket 01), pelo Worker real.
 * O harness semeia a versão 1 e já aceita por quem nasce Promotor; aqui `acceptedTerm: false` e `seedTerm: false` testam a recusa.
 */
let h: AppHarness;
let admin: TestUser;
let master: string;

const publish = (title: string, body: string, token = master, companyId = "c1") =>
  h.request(`/api/master/companies/${companyId}/consent-terms`, { method: "POST", masterToken: token, body: { title, body } });
const rows = (sql: string, ...params: string[]) => h.company.sqlite.prepare(sql).all(...params) as Array<Record<string, any>>;
const position = { latitude: -23.56, longitude: -46.64, accuracy: 20 };

function setup(seedTerm = true) {
  h = createAppHarness("c1", { seedTerm });
  h.addRegion("r1");
  admin = h.addUser({ role: "admin" });
  master = h.addMasterSession();
}

describe("Master publica o termo; o Admin só lê", () => {
  beforeEach(() => setup());

  it("publica a versão seguinte sem mexer na anterior", async () => {
    const first = await publish("Termo 2", "Texto novo.");
    expect(first.status).toBe(201);
    expect(first.json.term).toMatchObject({ versionNumber: 2, title: "Termo 2" });
    const list = await h.request("/api/master/companies/c1/consent-terms", { masterToken: master });
    expect(list.json.terms.map((t: any) => t.versionNumber)).toEqual([2, 1]);
    expect(rows("SELECT title,body FROM consent_terms WHERE version_number=1")[0]).toEqual({ title: "Termo de teste", body: "Texto de teste do termo." });
  });

  it("não deixa alterar nem apagar uma versão publicada, nem por SQL direto", () => {
    expect(() => h.company.sqlite.prepare("UPDATE consent_terms SET body='outro' WHERE version_number=1").run()).toThrow(/não pode ser alterado/);
    expect(() => h.company.sqlite.prepare("DELETE FROM consent_terms WHERE version_number=1").run()).toThrow(/não pode ser apagado/);
  });

  it("registra a publicação na trilha do Master, sem o texto do termo", async () => {
    await publish("Termo 2", "Texto sigiloso do jurídico.");
    const audit = h.control.sqlite.prepare("SELECT action,detail FROM master_audit_log WHERE action='company.consent_term.publish'").all() as Array<Record<string, string>>;
    expect(audit).toHaveLength(1);
    expect(audit[0].detail).toBe("Versão 2 substitui a 1");
    expect(JSON.stringify(audit)).not.toContain("sigiloso");
  });

  it("recusa texto ou título vazio e título longo demais", async () => {
    expect((await publish("", "texto")).status).toBe(400);
    expect((await publish("Título", "   ")).status).toBe(400);
    expect((await publish("x".repeat(161), "texto")).status).toBe(400);
    expect((await publish("Título", "x".repeat(20001))).status).toBe(400);
    expect(rows("SELECT id FROM consent_terms")).toHaveLength(1);
  });

  it("Empresa inexistente dá 404 e sem sessão do Master dá 401", async () => {
    expect((await publish("T", "t", master, "nao-existe")).status).toBe(404);
    expect((await h.request("/api/master/companies/c1/consent-terms", { method: "POST", body: { title: "T", body: "t" } })).status).toBe(401);
    expect((await h.request("/api/master/companies/c1/consent-terms")).status).toBe(401);
  });

  it("o Admin não cadastra nem edita: resposta de permissão negada, e o texto fica igual", async () => {
    for (const [method, path] of [["POST", "/api/consent-terms"], ["PUT", "/api/consent-terms/term-1"], ["PATCH", "/api/consent-terms/term-1"], ["DELETE", "/api/consent-terms/term-1"]] as const) {
      const response = await h.request(path, { method, token: admin.token, body: { title: "Troca", body: "Texto trocado" } });
      expect(response.status, `${method} ${path}`).toBe(403);
    }
    // a rota do Master não aceita a sessão do Admin
    expect((await h.request("/api/master/companies/c1/consent-terms", { method: "POST", token: admin.token, body: { title: "T", body: "t" } })).status).toBe(401);
    expect(rows("SELECT title FROM consent_terms")).toEqual([{ title: "Termo de teste" }]);
  });

  it("o Admin lê as versões da própria Empresa; Supervisor, Diretoria e Promotor não", async () => {
    const list = await h.request("/api/consent-terms", { token: admin.token });
    expect(list.status).toBe(200);
    expect(list.json.terms).toHaveLength(1);
    for (const role of ["supervisor", "diretoria", "promotor"] as const) {
      const user = h.addUser({ role, regionId: "r1" });
      expect((await h.request("/api/consent-terms", { token: user.token })).status, role).toBe(403);
    }
    expect((await h.request("/api/consent-terms")).status).toBe(401);
  });
});

describe("Promotor lê e aceita a versão vigente", () => {
  let promoter: TestUser;
  beforeEach(() => { setup(); promoter = h.addUser({ role: "promotor", regionId: "r1", acceptedTerm: false }); });

  it("lê o termo vigente como pendente e depois aceita", async () => {
    const before = await h.request("/api/consent-term", { token: promoter.token });
    expect(before.json.consent).toMatchObject({ status: "pending", term: { versionNumber: 1, title: "Termo de teste", body: "Texto de teste do termo." } });
    const accepted = await h.request("/api/consent-term/accept", { method: "POST", token: promoter.token, body: { version: 1 } });
    expect(accepted.status).toBe(200);
    expect(accepted.json.versionNumber).toBe(1);
    const after = await h.request("/api/consent-term", { token: promoter.token });
    expect(after.json.consent).toMatchObject({ status: "accepted", term: { versionNumber: 1 } });
    expect(after.json.consent.acceptedAt).toBeTruthy();
  });

  it("o aceite guarda usuário, versão, instante do servidor e Aparelho", async () => {
    const hash = createHash("sha256").update("install-1").digest("base64");
    h.control.sqlite.prepare("UPDATE sessions SET device_hash=? WHERE user_id=?").run(hash, promoter.id);
    h.company.sqlite.prepare("INSERT INTO user_devices(id,company_id,user_id,device_hash,label) VALUES ('d1','c1',?,?,'Moto G (Chrome)')").run(promoter.id, hash);
    await h.request("/api/consent-term/accept", { method: "POST", token: promoter.token, body: { version: 1, acceptedAt: "2000-01-01 00:00:00" } });
    const [row] = rows("SELECT user_id,version_number,accepted_at,device_hash,device_label FROM consent_acceptances");
    expect(row).toMatchObject({ user_id: promoter.id, version_number: 1, device_hash: hash, device_label: "Moto G (Chrome)" });
    expect(row.accepted_at).not.toBe("2000-01-01 00:00:00");
    expect(Math.abs(Date.parse(`${row.accepted_at}Z`) - Date.now())).toBeLessThan(60_000);
  });

  it("aceitar duas vezes a mesma versão não duplica e mantém o primeiro instante", async () => {
    const first = await h.request("/api/consent-term/accept", { method: "POST", token: promoter.token, body: { version: 1 } });
    const second = await h.request("/api/consent-term/accept", { method: "POST", token: promoter.token, body: { version: 1 } });
    expect(second.status).toBe(200);
    expect(second.json.acceptedAt).toBe(first.json.acceptedAt);
    expect(rows("SELECT id FROM consent_acceptances WHERE user_id=?", promoter.id)).toHaveLength(1);
  });

  it("uma versão nova derruba o aceite e pede nova leitura", async () => {
    await h.request("/api/consent-term/accept", { method: "POST", token: promoter.token, body: { version: 1 } });
    await publish("Termo 2", "Texto da versão 2.");
    const state = await h.request("/api/consent-term", { token: promoter.token });
    expect(state.json.consent).toMatchObject({ status: "pending", term: { versionNumber: 2, body: "Texto da versão 2." } });
    const stale = await h.request("/api/consent-term/accept", { method: "POST", token: promoter.token, body: { version: 1 } });
    expect(stale.status).toBe(409);
    expect(stale.json).toMatchObject({ code: "consent_term_stale", currentVersion: 2 });
    expect((await h.request("/api/consent-term/accept", { method: "POST", token: promoter.token, body: { version: 2 } })).status).toBe(200);
    expect(rows("SELECT version_number FROM consent_acceptances WHERE user_id=? ORDER BY version_number", promoter.id).map((r) => r.version_number)).toEqual([1, 2]);
  });

  it("recusa corpo sem versão e perfis que não são Promotor", async () => {
    expect((await h.request("/api/consent-term/accept", { method: "POST", token: promoter.token, body: {} })).status).toBe(400);
    expect((await h.request("/api/consent-term/accept", { method: "POST", token: promoter.token, body: { version: "1" } })).status).toBe(400);
    expect((await h.request("/api/consent-term/accept", { method: "POST", token: admin.token, body: { version: 1 } })).status).toBe(403);
    expect((await h.request("/api/consent-term", { token: admin.token })).status).toBe(403);
    expect((await h.request("/api/consent-term")).status).toBe(401);
  });

  it("não vê nem aceita termo de outra Empresa", async () => {
    h.company.sqlite.exec(`INSERT INTO companies(id,name) VALUES ('c2','Outra');
      INSERT INTO consent_terms(id,company_id,version_number,title,body,published_by) VALUES ('t-c2',  'c2', 9, 'Termo alheio', 'Texto alheio', 'Teste');`);
    const state = await h.request("/api/consent-term", { token: promoter.token });
    expect(state.json.consent.term.title).toBe("Termo de teste");
    expect((await h.request("/api/consent-term/accept", { method: "POST", token: promoter.token, body: { version: 9 } })).status).toBe(409);
    expect((await h.request("/api/consent-terms", { token: admin.token })).json.terms.map((t: any) => t.title)).toEqual(["Termo de teste"]);
  });
});

describe("sem aceite a Jornada e a localização são recusadas; o resto segue", () => {
  let promoter: TestUser;
  beforeEach(() => { setup(); promoter = h.addUser({ role: "promotor", regionId: "r1", acceptedTerm: false, username: "Paula Promotora" }); });

  it("recusa abrir Jornada sem aceite, com motivo legível, e abre depois do aceite", async () => {
    const refused = await h.request("/api/journeys", { method: "POST", token: promoter.token, body: position });
    expect(refused.status).toBe(403);
    expect(refused.json).toMatchObject({ code: "consent_term_required", version: 1 });
    expect(refused.json.error).toMatch(/Termo de ciência/);
    expect(rows("SELECT id FROM journeys")).toHaveLength(0);
    await h.request("/api/consent-term/accept", { method: "POST", token: promoter.token, body: { version: 1 } });
    const opened = await h.request("/api/journeys", { method: "POST", token: promoter.token, body: position });
    expect(opened.status).toBe(201);
    expect(opened.json.journey.location_notice_accepted_at).toBeTruthy();
  });

  it("não exige mais a caixa 'Li e entendi' no corpo da Jornada", async () => {
    h.acceptTerm(promoter.id);
    const opened = await h.request("/api/journeys", { method: "POST", token: promoter.token, body: { ...position, locationNoticeAccepted: false } });
    expect(opened.status).toBe(201);
  });

  it("login, dados próprios e Jornada atual continuam funcionando sem aceite", async () => {
    expect((await h.request("/api/me", { token: promoter.token })).status).toBe(200);
    const current = await h.request("/api/journeys/current", { token: promoter.token });
    expect(current.status).toBe(200);
    expect(current.json.journey).toBeNull();
    const login = await h.request("/api/login", { method: "POST", body: { username: promoter.username, password: "Senha-Forte-123", deviceId: crypto.randomUUID() } });
    expect(login.status).toBe(200);
  });

  it("uma versão nova no meio do dia barra a posição, mas deixa encerrar sem gravar coordenadas", async () => {
    h.acceptTerm(promoter.id);
    const opened = await h.request("/api/journeys", { method: "POST", token: promoter.token, body: position });
    const journeyId = opened.json.journey.id;
    expect((await h.request("/api/journeys/location", { method: "POST", token: promoter.token, body: { journeyId, ...position } })).status).toBe(200);
    await publish("Termo 2", "Versão 2.");
    const blocked = await h.request("/api/journeys/location", { method: "POST", token: promoter.token, body: { journeyId, ...position } });
    expect(blocked.status).toBe(403);
    expect(blocked.json.code).toBe("consent_term_required");
    const finished = await h.request(`/api/journeys/${journeyId}/finish`, { method: "PATCH", token: promoter.token, body: position });
    expect(finished.status).toBe(200);
    expect(rows("SELECT ended_at,ended_latitude,ended_longitude,ended_accuracy FROM journeys WHERE id=?", journeyId)[0]).toMatchObject({ ended_latitude: null, ended_longitude: null, ended_accuracy: null });
    expect(rows("SELECT ended_at FROM journeys WHERE id=?", journeyId)[0].ended_at).toBeTruthy();
  });

  it("com o aceite em dia a posição é gravada normalmente", async () => {
    h.acceptTerm(promoter.id);
    const opened = await h.request("/api/journeys", { method: "POST", token: promoter.token, body: position });
    const journeyId = opened.json.journey.id;
    expect((await h.request(`/api/journeys/${journeyId}/finish`, { method: "PATCH", token: promoter.token, body: position })).status).toBe(200);
    expect(rows("SELECT ended_latitude,ended_longitude FROM journeys WHERE id=?", journeyId)[0]).toEqual({ ended_latitude: -23.56, ended_longitude: -46.64 });
  });
});

describe("Empresa sem termo publicado", () => {
  beforeEach(() => setup(false));

  it("o Promotor vê 'sem termo' e não abre Jornada até o Master publicar", async () => {
    const promoter = h.addUser({ role: "promotor", regionId: "r1" });
    const state = await h.request("/api/consent-term", { token: promoter.token });
    expect(state.json.consent).toEqual({ status: "missing" });
    const refused = await h.request("/api/journeys", { method: "POST", token: promoter.token, body: position });
    expect(refused.status).toBe(409);
    expect(refused.json.code).toBe("consent_term_missing");
    const accept = await h.request("/api/consent-term/accept", { method: "POST", token: promoter.token, body: { version: 1 } });
    expect(accept.status).toBe(409);
    expect(accept.json.code).toBe("consent_term_missing");
    expect((await publish("Primeiro termo", "Texto.")).json.term.versionNumber).toBe(1);
    expect((await h.request("/api/consent-term/accept", { method: "POST", token: promoter.token, body: { version: 1 } })).status).toBe(200);
    expect((await h.request("/api/journeys", { method: "POST", token: promoter.token, body: position })).status).toBe(201);
  });
});

describe("Admin vê 'termo pendente' por Promotor", () => {
  beforeEach(() => setup());

  it("marca só os Promotores sem aceite da versão vigente", async () => {
    const accepted = h.addUser({ role: "promotor", regionId: "r1" });
    const pending = h.addUser({ role: "promotor", regionId: "r1", acceptedTerm: false });
    const pendingThird = h.addUser({ role: "promotor_terceiro", regionId: "r1", acceptedTerm: false });
    const list = await h.request("/api/users", { token: admin.token });
    const byId = new Map<string, any>(list.json.users.map((u: any) => [u.id, u]));
    expect(byId.get(accepted.id).consent_pending).toBe(false);
    expect(byId.get(pending.id).consent_pending).toBe(true);
    expect(byId.get(pendingThird.id).consent_pending).toBe(true);
    expect(byId.get(admin.id).consent_pending).toBe(false);
  });

  it("uma versão nova deixa todos pendentes de novo", async () => {
    const promoters = [h.addUser({ role: "promotor", regionId: "r1" }), h.addUser({ role: "promotor", regionId: "r1" })];
    await publish("Termo 2", "Versão 2.");
    const list = await h.request("/api/users", { token: admin.token });
    for (const promoter of promoters) expect(list.json.users.find((u: any) => u.id === promoter.id).consent_pending).toBe(true);
  });

  it("sem termo publicado ninguém aparece como pendente, e usuário inativo não conta", async () => {
    const inactive = h.addUser({ role: "promotor", regionId: "r1", acceptedTerm: false, active: false });
    const list = await h.request("/api/users", { token: admin.token });
    expect(list.json.users.find((u: any) => u.id === inactive.id).consent_pending).toBe(false);
  });

  it("Supervisor e Diretoria não alteram nada e não leem a lista de usuários do Admin", async () => {
    for (const role of ["supervisor", "diretoria"] as const) {
      const user = h.addUser({ role, regionId: "r1" });
      expect((await h.request("/api/users", { token: user.token })).status, role).toBe(403);
      expect((await h.request("/api/consent-term/accept", { method: "POST", token: user.token, body: { version: 1 } })).status, role).toBe(403);
    }
  });
});
