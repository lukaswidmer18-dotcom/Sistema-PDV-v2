import { beforeEach, describe, expect, it } from "vitest";
import { closeForgottenJourneys } from "../src/scheduled-jobs";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";

/**
 * Almoço opcional por Empresa (spec acesso-e-termo, ticket 05), pelo Worker real: desligado por padrão, só o Master liga,
 * saída e retorno só com horário, regras com Visita e Jornada, comentário do Admin com trilha e isolamento entre Empresas.
 */
let h: AppHarness;
let admin: TestUser;
let supervisor: TestUser;
let diretoria: TestUser;
let promoter: TestUser;
let master: string;

const position = { latitude: -23.56, longitude: -46.64, accuracy: 20 };
const rows = (sql: string, ...params: string[]) => h.company.sqlite.prepare(sql).all(...params) as Array<Record<string, any>>;
const setLunch = (enabled: unknown, token = master, companyId = "c1") =>
  h.request(`/api/master/companies/${companyId}/lunch`, { method: "PUT", masterToken: token, body: { enabled } });
const startJourney = (user = promoter) => h.request("/api/journeys", { method: "POST", token: user.token, body: position });
const leave = (user = promoter, body: unknown = {}) => h.request("/api/journeys/lunch/leave", { method: "POST", token: user.token, body });
const back = (user = promoter, body: unknown = {}) => h.request("/api/journeys/lunch/return", { method: "POST", token: user.token, body });
const finishJourney = (journeyId: string, user = promoter) => h.request(`/api/journeys/${journeyId}/finish`, { method: "PATCH", token: user.token, body: position });
const startVisit = (user = promoter, pdvId = "p1") =>
  h.request("/api/visits", { method: "POST", token: user.token, body: { pdvId, justification: "Visita fora da rota para o teste do Almoço" } });

async function openJourney(user = promoter): Promise<string> {
  const opened = await startJourney(user);
  expect(opened.status).toBe(201);
  return opened.json.journey.id as string;
}

beforeEach(() => {
  h = createAppHarness("c1");
  h.addRegion("r1");
  h.addRegion("r2");
  admin = h.addUser({ role: "admin" });
  supervisor = h.addUser({ role: "supervisor", regionId: "r1" });
  diretoria = h.addUser({ role: "diretoria" });
  promoter = h.addUser({ role: "promotor", regionId: "r1", username: "Promotor Almoco" });
  master = h.addMasterSession();
  h.company.sqlite.exec(`INSERT INTO pdvs(id,company_id,name,clifor,region_id) VALUES ('p1','c1','Loja Um','1','r1'),('p2','c1','Loja Dois','2','r1')`);
});

describe("a opção nasce desligada e só o Master a liga", () => {
  it("Empresa nova não tem Almoço: o app recebe lunchEnabled falso e a API recusa os registros", async () => {
    expect(rows("SELECT * FROM lunch_settings")).toEqual([]);
    await openJourney();
    const current = await h.request("/api/journeys/current", { token: promoter.token });
    expect(current.json).toMatchObject({ lunchEnabled: false, lunch: null });
    const out = await leave();
    expect(out.status).toBe(409);
    expect(out.json.code).toBe("lunch_disabled");
    expect((await back()).json.code).toBe("lunch_disabled");
    expect(rows("SELECT id FROM journey_lunches")).toEqual([]);
  });

  it("o Master liga e desliga, e a trilha do Master guarda quem fez o quê", async () => {
    expect((await h.request("/api/master/companies/c1/lunch", { masterToken: master })).json).toEqual({ enabled: false });
    const on = await setLunch(true);
    expect(on.status).toBe(200);
    expect(on.json).toEqual({ enabled: true, changed: true });
    expect((await setLunch(true)).json.changed).toBe(false);
    expect((await h.request("/api/master/companies/c1/lunch", { masterToken: master })).json).toEqual({ enabled: true });
    expect((await setLunch(false)).json).toEqual({ enabled: false, changed: true });
    const audit = h.control.sqlite.prepare("SELECT action,detail FROM master_audit_log WHERE action LIKE 'company.lunch.%' ORDER BY rowid").all() as Array<Record<string, string>>;
    expect(audit.map((entry) => entry.action)).toEqual(["company.lunch.enable", "company.lunch.enable", "company.lunch.disable"]);
    expect(audit[0].detail).toBe("Almoço ligado");
  });

  it("recusa corpo sem boolean, Empresa inexistente e chamada sem a sessão do Master", async () => {
    for (const enabled of ["true", 1, null, undefined]) expect((await setLunch(enabled)).status, String(enabled)).toBe(400);
    expect((await setLunch(true, master, "nao-existe")).status).toBe(404);
    expect((await h.request("/api/master/companies/c1/lunch", { method: "PUT", body: { enabled: true } })).status).toBe(401);
    expect((await h.request("/api/master/companies/c1/lunch")).status).toBe(401);
    expect(rows("SELECT * FROM lunch_settings")).toEqual([]);
  });

  it("o Admin e os demais perfis não veem nem mudam o controle", async () => {
    for (const user of [admin, supervisor, diretoria, promoter]) {
      // a rota do Master não aceita sessão de usuário
      expect((await h.request("/api/master/companies/c1/lunch", { method: "PUT", token: user.token, body: { enabled: true } })).status).toBe(401);
      expect((await h.request("/api/master/companies/c1/lunch", { token: user.token })).status).toBe(401);
      for (const method of ["PUT", "PATCH", "POST", "DELETE"] as const) {
        const response = await h.request("/api/lunch", { method, token: user.token, body: { enabled: true } });
        expect(response.status, `${user.role} ${method}`).toBe(403);
      }
    }
    expect(rows("SELECT * FROM lunch_settings")).toEqual([]);
  });

  it("ligar numa Empresa não liga em outra", async () => {
    h.company.sqlite.prepare("INSERT INTO companies(id,name) VALUES ('c2','Outra Empresa')").run();
    expect((await setLunch(true)).status).toBe(200);
    expect(rows("SELECT company_id,enabled FROM lunch_settings")).toEqual([{ company_id: "c1", enabled: 1 }]);
  });
});

describe("saída e retorno do Almoço", () => {
  beforeEach(async () => { await setLunch(true); });

  it("grava saída e depois retorno com o relógio do servidor, ignorando o que o corpo trouxer", async () => {
    const journeyId = await openJourney();
    const out = await leave(promoter, { leftAt: "2001-01-01 00:00:00", latitude: 1, longitude: 2, battery: 50 });
    expect(out.status).toBe(201);
    expect(out.json.lunch.returnedAt).toBeNull();
    expect(out.json.lunch.leftAt).not.toBe("2001-01-01 00:00:00");
    const during = await h.request("/api/journeys/current", { token: promoter.token });
    expect(during.json.lunchEnabled).toBe(true);
    expect(during.json.lunch).toMatchObject({ id: out.json.lunch.id, returnedAt: null });
    const returned = await back(promoter, { returnedAt: "2001-01-01 00:00:00" });
    expect(returned.status).toBe(200);
    expect(returned.json.lunch.returnedAt).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
    expect(returned.json.lunch.returnedAt >= returned.json.lunch.leftAt).toBe(true);
    expect(rows("SELECT journey_id,promoter_id FROM journey_lunches")).toEqual([{ journey_id: journeyId, promoter_id: promoter.id }]);
  });

  it("guarda só dois instantes: a tabela não tem coordenada, bateria nem horas calculadas", () => {
    const columns = rows("SELECT name FROM pragma_table_info('journey_lunches')").map((column) => column.name).sort();
    expect(columns).toEqual(["company_id", "id", "journey_id", "left_at", "promoter_id", "returned_at"]);
  });

  it("exige Jornada aberta, e a Jornada é a do próprio Promotor", async () => {
    const semJornada = await leave();
    expect(semJornada.status).toBe(409);
    expect(semJornada.json.code).toBe("lunch_no_journey");
    expect((await back()).json.code).toBe("lunch_not_open");
    const other = h.addUser({ role: "promotor", regionId: "r1", username: "Outro Promotor" });
    await openJourney(other);
    expect((await back()).status).toBe(409);
    expect(rows("SELECT id FROM journey_lunches")).toEqual([]);
  });

  it("um Almoço por Jornada: a segunda saída e o retorno repetido são recusados", async () => {
    await openJourney();
    expect((await leave()).status).toBe(201);
    expect((await leave()).json.code).toBe("lunch_already_taken");
    expect((await back()).status).toBe(200);
    expect((await back()).json.code).toBe("lunch_not_open");
    expect((await leave()).json.code).toBe("lunch_already_taken");
    expect(rows("SELECT id FROM journey_lunches")).toHaveLength(1);
  });

  it("só Promotor registra", async () => {
    for (const user of [admin, supervisor, diretoria]) {
      expect((await leave(user)).status).toBe(403);
      expect((await back(user)).status).toBe(403);
    }
    expect((await h.request("/api/journeys/lunch/leave", { method: "POST", body: {} })).status).toBe(401);
    expect((await h.request("/api/journeys/lunch/return", { method: "POST", body: {} })).status).toBe(401);
  });

  it("os horários não mudam nem se apagam, nem por SQL direto", async () => {
    await openJourney();
    await leave();
    await back();
    expect(() => h.company.sqlite.prepare("UPDATE journey_lunches SET left_at='2001-01-01 00:00:00'").run()).toThrow(/não podem ser alterados/);
    expect(() => h.company.sqlite.prepare("UPDATE journey_lunches SET returned_at='2999-01-01 00:00:00'").run()).toThrow(/não podem ser alterados/);
    expect(() => h.company.sqlite.prepare("DELETE FROM journey_lunches").run()).toThrow(/não pode ser apagado/);
  });

  it("desligar a opção com o Almoço aberto recusa um retorno novo e libera o encerramento da Jornada", async () => {
    const journeyId = await openJourney();
    await leave();
    expect((await finishJourney(journeyId)).status).toBe(409);
    await setLunch(false);
    expect((await back()).json.code).toBe("lunch_disabled");
    expect((await h.request("/api/journeys/current", { token: promoter.token })).json).toMatchObject({ lunchEnabled: false, lunch: null });
    expect((await finishJourney(journeyId)).status).toBe(200);
  });
});

describe("regras com a Visita e com a Jornada", () => {
  beforeEach(async () => { await setLunch(true); });

  it("sair para o almoço com Visita em andamento é recusado", async () => {
    await openJourney();
    expect((await startVisit()).status).toBe(201);
    const out = await leave();
    expect(out.status).toBe(409);
    expect(out.json.code).toBe("lunch_visit_in_progress");
    expect(rows("SELECT id FROM journey_lunches")).toEqual([]);
  });

  it("iniciar Visita nova com o Almoço aberto é recusado até o retorno", async () => {
    await openJourney();
    await leave();
    const refused = await startVisit();
    expect(refused.status).toBe(409);
    expect(refused.json.code).toBe("lunch_open");
    expect(rows("SELECT id FROM visits")).toEqual([]);
    await back();
    expect((await startVisit()).status).toBe(201);
  });

  it("o Almoço fechado não impede Visita depois do retorno, e a Visita antes do almoço não atrapalha", async () => {
    await openJourney();
    const first = await startVisit(promoter, "p1");
    expect(first.status).toBe(201);
    expect((await h.request(`/api/visits/${first.json.id}/incomplete`, { method: "PATCH", token: promoter.token, body: { reason: "Loja fechada no horário da visita" } })).status).toBe(200);
    expect((await leave()).status).toBe(201);
    expect((await back()).status).toBe(200);
    expect((await startVisit(promoter, "p2")).status).toBe(201);
  });

  it("encerrar a Jornada com o Almoço aberto é recusado até o retorno", async () => {
    const journeyId = await openJourney();
    await leave();
    const refused = await finishJourney(journeyId);
    expect(refused.status).toBe(409);
    expect(refused.json.code).toBe("lunch_open");
    expect(rows("SELECT ended_at FROM journeys WHERE id=?", journeyId)).toEqual([{ ended_at: null }]);
    await back();
    expect((await finishJourney(journeyId)).status).toBe(200);
  });

  it("a Jornada encerrada pelo sistema deixa o Almoço sem retorno, sem inventar horário", async () => {
    const journeyId = await openJourney();
    await leave();
    const closed = await closeForgottenJourneys(h.company.d1, "c1", new Date(Date.now() + 3 * 86_400_000));
    expect(closed.closed).toBe(1);
    expect(rows("SELECT ended_by_system FROM journeys WHERE id=?", journeyId)).toEqual([{ ended_by_system: 1 }]);
    expect(rows("SELECT returned_at FROM journey_lunches")).toEqual([{ returned_at: null }]);
  });
});

describe("o painel mostra o Almoço como fato do dia, com comentário e trilha", () => {
  beforeEach(async () => { await setLunch(true); });

  async function lunchOfDay(): Promise<string> {
    await openJourney();
    const out = await leave();
    await back();
    return out.json.lunch.id as string;
  }

  it("Admin e Supervisor da Região leem saída e retorno; Diretoria e Promotor não", async () => {
    const lunchId = await lunchOfDay();
    const asAdmin = await h.request("/api/lunches", { token: admin.token });
    expect(asAdmin.status).toBe(200);
    expect(asAdmin.json).toMatchObject({ enabled: true, canComment: true });
    expect(asAdmin.json.lunches).toHaveLength(1);
    expect(asAdmin.json.lunches[0]).toMatchObject({ id: lunchId, promoterName: "Promotor Almoco", regionId: "r1", comments: [] });
    expect(asAdmin.json.lunches[0].leftAt).toBeTruthy();
    expect(asAdmin.json.lunches[0].returnedAt).toBeTruthy();
    const asSupervisor = await h.request("/api/lunches", { token: supervisor.token });
    expect(asSupervisor.json.canComment).toBe(false);
    expect(asSupervisor.json.lunches.map((entry: any) => entry.id)).toEqual([lunchId]);
    expect((await h.request("/api/lunches", { token: diretoria.token })).status).toBe(403);
    expect((await h.request("/api/lunches", { token: promoter.token })).status).toBe(403);
    expect((await h.request("/api/lunches")).status).toBe(401);
  });

  it("nenhuma resposta soma, compara ou alerta sobre horas, e o texto é Almoço, nunca ponto", async () => {
    await lunchOfDay();
    const text = (await h.request("/api/lunches", { token: admin.token })).text;
    for (const word of ["duration", "duração", "minutes", "minutos", "hours", "horas", "saldo", "balance", "ponto", "overtime", "alert"]) {
      expect(text.toLowerCase(), word).not.toContain(word);
    }
    expect(text).not.toMatch(/latitude|longitude|accuracy/i);
  });

  it("o Supervisor de outra Região não vê o Almoço", async () => {
    await lunchOfDay();
    const other = h.addUser({ role: "supervisor", regionId: "r2", username: "Supervisor Dois" });
    expect((await h.request("/api/lunches", { token: other.token })).json.lunches).toEqual([]);
    const semRegiao = h.addUser({ role: "supervisor", username: "Supervisor Sem Regiao" });
    expect((await h.request("/api/lunches", { token: semRegiao.token })).status).toBe(403);
  });

  it("o Admin comenta com trilha de quem e quando, e ninguém edita nem apaga", async () => {
    const lunchId = await lunchOfDay();
    const created = await h.request(`/api/lunches/${lunchId}/comments`, { method: "POST", token: admin.token, body: { comment: "  Conferido com o Promotor por telefone.  " } });
    expect(created.status).toBe(201);
    expect(created.json.comment).toMatchObject({ authorName: admin.username, support: false, comment: "Conferido com o Promotor por telefone." });
    expect(created.json.comment.createdAt).toBeTruthy();
    const listed = (await h.request("/api/lunches", { token: supervisor.token })).json.lunches[0];
    expect(listed.comments).toHaveLength(1);
    expect(listed.comments[0].comment).toBe("Conferido com o Promotor por telefone.");
    expect(() => h.company.sqlite.prepare("UPDATE journey_lunch_comments SET comment='outro'").run()).toThrow(/não pode ser alterado/);
    expect(() => h.company.sqlite.prepare("DELETE FROM journey_lunch_comments").run()).toThrow(/não pode ser apagado/);
    expect(rows("SELECT left_at,returned_at FROM journey_lunches")).toHaveLength(1);
  });

  it("recusa comentário vazio ou longo, Almoço inexistente e quem não é Admin", async () => {
    const lunchId = await lunchOfDay();
    const post = (token: string, body: unknown, id = lunchId) => h.request(`/api/lunches/${id}/comments`, { method: "POST", token, body });
    expect((await post(admin.token, { comment: "   " })).status).toBe(400);
    expect((await post(admin.token, { comment: "x".repeat(501) })).status).toBe(400);
    expect((await post(admin.token, {})).status).toBe(400);
    expect((await post(admin.token, { comment: "ok" }, "nao-existe")).status).toBe(404);
    for (const user of [supervisor, diretoria, promoter]) expect((await post(user.token, { comment: "ok" })).status, user.role).toBe(403);
    expect((await h.request(`/api/lunches/${lunchId}/comments`, { method: "POST", body: { comment: "ok" } })).status).toBe(401);
    expect(rows("SELECT id FROM journey_lunch_comments")).toEqual([]);
  });

  it("não há rota para editar os horários: PUT, PATCH e DELETE do Almoço não existem", async () => {
    const lunchId = await lunchOfDay();
    for (const method of ["PUT", "PATCH", "DELETE"] as const) {
      const response = await h.request(`/api/lunches/${lunchId}`, { method, token: admin.token, body: { leftAt: "2001-01-01 00:00:00" } });
      expect(response.status, method).toBe(404);
    }
  });

  it("o comentário feito em suporte do Master fica marcado como suporte", async () => {
    const lunchId = await lunchOfDay();
    const support = h.startSupportSession();
    const created = await h.request(`/api/lunches/${lunchId}/comments`, { method: "POST", supportToken: support.token, body: { comment: "Verificado em suporte." } });
    expect(created.status).toBe(201);
    expect(created.json.comment.support).toBe(true);
  });
});

describe("isolamento entre Empresas", () => {
  beforeEach(async () => {
    await setLunch(true);
    h.company.sqlite.exec(`INSERT INTO companies(id,name) VALUES ('c2','Outra Empresa');
      INSERT INTO regions(id,company_id,name,time_zone) VALUES ('x1','c2','Região X','America/Sao_Paulo');
      INSERT INTO users(id,company_id,username,username_key,role,region_id,password_hash) VALUES ('xu','c2','Promotor X','promotor x','promotor','x1','h');
      INSERT INTO journeys(id,company_id,promoter_id,region_id,local_date,time_zone,started_at) VALUES ('xj','c2','xu','x1','2026-12-01','America/Sao_Paulo','2026-12-01 10:00:00');
      INSERT INTO journey_lunches(id,company_id,journey_id,promoter_id,left_at,returned_at) VALUES ('xl','c2','xj','xu','2026-12-01 15:00:00','2026-12-01 16:00:00');`);
  });

  it("o Admin da Empresa A não lista nem comenta o Almoço da Empresa B", async () => {
    const list = await h.request("/api/lunches", { token: admin.token });
    expect(list.json.lunches).toEqual([]);
    expect(list.text).not.toContain("Promotor X");
    const comment = await h.request("/api/lunches/xl/comments", { method: "POST", token: admin.token, body: { comment: "invasão" } });
    expect(comment.status).toBe(404);
    expect(rows("SELECT id FROM journey_lunch_comments")).toEqual([]);
  });

  it("a opção da Empresa B não vale para a A: o interruptor é por Empresa", async () => {
    expect(rows("SELECT company_id FROM lunch_settings")).toEqual([{ company_id: "c1" }]);
    await setLunch(false);
    expect(rows("SELECT company_id,enabled FROM lunch_settings")).toEqual([{ company_id: "c1", enabled: 0 }]);
    expect(rows("SELECT id FROM journey_lunches WHERE company_id='c2'")).toHaveLength(1);
  });
});
