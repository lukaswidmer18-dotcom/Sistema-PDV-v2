import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";
import { snapshotRevision } from "./route-seed";

/**
 * Justificativa de PDV não visitado (tickets 05 item 10, 09 item 8, 12 item 9), pelo Worker real: o Promotor justifica parada de hoje
 * ou dos 2 dias anteriores sem Visita completa; nasce pendente; Supervisor da Região ou Admin decide uma vez; aprovada tira a parada da Cobertura.
 */
let h: AppHarness;
let ana: TestUser; let bia: TestUser; let admin: TestUser; let supervisor: TestUser; let outroSupervisor: TestUser; let diretoria: TestUser;

const TEXT = "Loja fechada por reforma no dia";

function sql(query: string, ...params: Array<string | number>) { return h.company.sqlite.prepare(query).all(...params) as Array<Record<string, any>>; }

/** "Hoje" é 23/12/2026 em São Paulo; o dia 22 fechou às 03:00 do dia 23. */
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-23T15:00:00Z"));
  h = createAppHarness();
  h.addRegion("r1", "Campinas");
  h.addRegion("r2", "Santos");
  ana = h.addUser({ id: "ana", username: "Ana Promotora", role: "promotor", regionId: "r1" });
  bia = h.addUser({ id: "bia", username: "Bia Promotora", role: "promotor", regionId: "r1" });
  admin = h.addUser({ id: "adm", role: "admin" });
  supervisor = h.addUser({ id: "sup", role: "supervisor", regionId: "r1" });
  outroSupervisor = h.addUser({ id: "sup2", role: "supervisor", regionId: "r2" });
  diretoria = h.addUser({ id: "dir", role: "diretoria" });
  h.company.sqlite.exec(`INSERT INTO pdvs(id,company_id,name,clifor,region_id) VALUES ('p1','c1','Loja 1','1','r1'),('p2','c1','Loja 2','2','r1')`);
});
afterEach(() => { vi.useRealTimers(); });

function stop(promoter: TestUser, date: string, pdv: string, completed = false) {
  const sqlite = h.company.sqlite;
  const routeId = `route-${promoter.id}-${date}`;
  const stopId = `stop-${promoter.id}-${date}-${pdv}`;
  const existing = sqlite.prepare("SELECT id FROM routes WHERE id=?").get(routeId);
  if (!existing) sqlite.prepare("INSERT INTO routes(id,company_id,promoter_id,route_date,created_by) VALUES (?,?,?,?,?)").run(routeId, "c1", promoter.id, date, admin.id);
  sqlite.prepare("INSERT INTO route_stops(id,route_id,pdv_id,order_index) VALUES (?,?,?,1)").run(stopId, routeId, pdv);
  snapshotRevision(sqlite, routeId);
  if (!completed) return;
  sqlite.prepare(`INSERT INTO visits(id,company_id,promoter_id,pdv_id,route_stop_id,status,started_at,completed_at,boxes_generated,local_date,time_zone)
    VALUES (?,?,?,?,?,'COMPLETED',?,?,1,?,'America/Sao_Paulo')`).run(`visit-${stopId}`, "c1", promoter.id, pdv, stopId, `${date} 12:00:00`, `${date} 13:00:00`, date);
}
const send = (user: TestUser, body: Record<string, unknown>) => h.request("/api/justifications", { method: "POST", token: user.token, body });
const decide = (user: TestUser, id: string, body: Record<string, unknown>) => h.request(`/api/justifications/${id}/decision`, { method: "POST", token: user.token, body });
const list = (user: TestUser, query = "") => h.request(`/api/justifications${query}`, { token: user.token });

describe("POST /api/justifications (Promotor)", () => {
  it("justifica a parada de um dia passado, dentro do prazo, e nasce pendente", async () => {
    stop(ana, "2026-12-21", "p1");
    const result = await send(ana, { pdvId: "p1", routeDate: "2026-12-21", text: TEXT });
    expect(result.status, result.text).toBe(201);
    expect(result.json.justification).toMatchObject({ pdvId: "p1", routeDate: "2026-12-21", text: TEXT, state: "PENDING" });
    expect(sql("SELECT promoter_id,region_id,state FROM stop_justifications")).toEqual([{ promoter_id: "ana", region_id: "r1", state: "PENDING" }]);
  });

  it("justifica também a parada de hoje que ainda não foi visitada", async () => {
    stop(ana, "2026-12-23", "p1");
    expect((await send(ana, { pdvId: "p1", routeDate: "2026-12-23", text: TEXT })).status).toBe(201);
  });

  it("recusa depois do prazo de 2 dias, data futura e data inválida", async () => {
    stop(ana, "2026-12-20", "p1"); stop(ana, "2026-12-24", "p2");
    expect((await send(ana, { pdvId: "p1", routeDate: "2026-12-20", text: TEXT })).status).toBe(422);
    expect((await send(ana, { pdvId: "p2", routeDate: "2026-12-24", text: TEXT })).status).toBe(422);
    expect((await send(ana, { pdvId: "p1", routeDate: "ontem", text: TEXT })).status).toBe(400);
    expect(sql("SELECT id FROM stop_justifications")).toEqual([]);
  });

  it("exige de 10 a 500 caracteres, sem contar espaços nas pontas", async () => {
    stop(ana, "2026-12-21", "p1");
    expect((await send(ana, { pdvId: "p1", routeDate: "2026-12-21", text: "   curto   " })).status).toBe(400);
    expect((await send(ana, { pdvId: "p1", routeDate: "2026-12-21", text: "a".repeat(501) })).status).toBe(400);
    expect((await send(ana, { pdvId: "p1", routeDate: "2026-12-21", text: 42 })).status).toBe(400);
    expect((await send(ana, { pdvId: "p1", routeDate: "2026-12-21", text: "a".repeat(500) })).status).toBe(201);
  });

  it("só vale para PDV que está na Rota do próprio Promotor naquele dia", async () => {
    stop(ana, "2026-12-21", "p1");
    expect((await send(ana, { pdvId: "p2", routeDate: "2026-12-21", text: TEXT })).status).toBe(422);
    expect((await send(bia, { pdvId: "p1", routeDate: "2026-12-21", text: TEXT })).status).toBe(422);
  });

  it("não vale para PDV que já tem Visita completa", async () => {
    stop(ana, "2026-12-21", "p1", true);
    const result = await send(ana, { pdvId: "p1", routeDate: "2026-12-21", text: TEXT });
    expect(result.status).toBe(409);
    expect(sql("SELECT id FROM stop_justifications")).toEqual([]);
  });

  it("uma só por PDV da Rota: a segunda é recusada e a primeira não muda", async () => {
    stop(ana, "2026-12-21", "p1");
    expect((await send(ana, { pdvId: "p1", routeDate: "2026-12-21", text: TEXT })).status).toBe(201);
    const again = await send(ana, { pdvId: "p1", routeDate: "2026-12-21", text: "Outro texto qualquer aqui" });
    expect(again.status).toBe(409);
    expect(sql("SELECT text FROM stop_justifications")).toEqual([{ text: TEXT }]);
  });

  it("só o Promotor envia", async () => {
    stop(ana, "2026-12-21", "p1");
    for (const user of [admin, supervisor, diretoria]) expect((await send(user, { pdvId: "p1", routeDate: "2026-12-21", text: TEXT })).status).toBe(403);
    expect((await h.request("/api/justifications", { method: "POST", body: { pdvId: "p1" } })).status).toBe(401);
  });
});

describe("envio com UUID do aparelho (clientId) e pela fila offline", () => {
  const uuid = () => crypto.randomUUID();
  type Outcome = { id: string; outcome: string; code?: string };
  const batch = async (user: TestUser, records: Array<Record<string, unknown>>) => {
    const response = await h.request("/api/queue/batch", { method: "POST", token: user.token, body: { records } });
    expect(response.status, response.text).toBe(200);
    return response.json.results as Outcome[];
  };
  const record = (id: string, rawAt: string, payload: Record<string, unknown>, visitId = id) => ({
    id, kind: "stop-justification", visitId, formatVersion: 2, rawAt, correctedAt: null, payload,
  });

  it("reenviar o mesmo clientId devolve a original, sem duplicar", async () => {
    stop(ana, "2026-12-21", "p1");
    const clientId = uuid();
    const first = await send(ana, { pdvId: "p1", routeDate: "2026-12-21", text: TEXT, clientId });
    expect(first.status).toBe(201);
    expect(first.json.justification.id).toBe(clientId);
    const again = await send(ana, { pdvId: "p1", routeDate: "2026-12-21", text: TEXT, clientId });
    expect(again.status).toBe(200);
    expect(again.json).toMatchObject({ duplicate: true, justification: { id: clientId, state: "PENDING" } });
    expect(sql("SELECT id FROM stop_justifications")).toEqual([{ id: clientId }]);
  });

  it("o reenvio vale mesmo depois de decidida e depois do prazo (a resposta se perdeu, o fato já existe)", async () => {
    stop(ana, "2026-12-21", "p1");
    const clientId = uuid();
    await send(ana, { pdvId: "p1", routeDate: "2026-12-21", text: TEXT, clientId });
    await decide(admin, clientId, { decision: "APPROVED" });
    vi.setSystemTime(new Date("2026-12-30T15:00:00Z"));
    const again = await send(ana, { pdvId: "p1", routeDate: "2026-12-21", text: TEXT, clientId });
    expect(again.status).toBe(200);
    expect(again.json.justification.state).toBe("APPROVED");
  });

  it("clientId de outro Promotor ou fora do formato é recusado e nada muda", async () => {
    stop(ana, "2026-12-21", "p1"); stop(bia, "2026-12-21", "p1");
    const clientId = uuid();
    await send(ana, { pdvId: "p1", routeDate: "2026-12-21", text: TEXT, clientId });
    expect((await send(bia, { pdvId: "p1", routeDate: "2026-12-21", text: TEXT, clientId })).status).toBe(409);
    expect((await send(bia, { pdvId: "p1", routeDate: "2026-12-21", text: TEXT, clientId: "nao-uuid" })).status).toBe(400);
    expect(sql("SELECT promoter_id FROM stop_justifications")).toEqual([{ promoter_id: "ana" }]);
  });

  it("o lote aceita o registro stop-justification e o reenvio do mesmo UUID volta como duplicado", async () => {
    stop(ana, "2026-12-21", "p1");
    const id = uuid();
    const entry = record(id, "2026-12-23T14:00:00.000Z", { pdvId: "p1", routeDate: "2026-12-21", text: TEXT });
    expect((await batch(ana, [entry]))[0]).toMatchObject({ id, outcome: "accepted" });
    expect((await batch(ana, [entry]))[0]).toMatchObject({ id, outcome: "duplicate" });
    expect(sql("SELECT id,state FROM stop_justifications")).toEqual([{ id, state: "PENDING" }]);
  });

  it("o prazo é julgado pelo dia em que o Promotor justificou, não pelo da chegada", async () => {
    stop(ana, "2026-12-21", "p1");
    vi.setSystemTime(new Date("2026-12-26T15:00:00Z"));
    const direct = await send(ana, { pdvId: "p1", routeDate: "2026-12-21", text: TEXT });
    expect(direct.status).toBe(422);
    const id = uuid();
    const result = await batch(ana, [record(id, "2026-12-22T15:00:00.000Z", { pdvId: "p1", routeDate: "2026-12-21", text: TEXT })]);
    expect(result[0]).toMatchObject({ id, outcome: "accepted" });
    expect(sql("SELECT id FROM stop_justifications")).toEqual([{ id }]);
  });

  it("fato já fora do prazo quando aconteceu é recusado de vez, com o código", async () => {
    stop(ana, "2026-12-18", "p1");
    const id = uuid();
    const result = await batch(ana, [record(id, "2026-12-23T14:00:00.000Z", { pdvId: "p1", routeDate: "2026-12-18", text: TEXT })]);
    expect(result[0]).toMatchObject({ id, outcome: "refused", code: "expired" });
  });

  it("Justificativa de PDV já visitado é recusada pelo lote", async () => {
    stop(ana, "2026-12-21", "p1", true);
    const id = uuid();
    const result = await batch(ana, [record(id, "2026-12-23T14:00:00.000Z", { pdvId: "p1", routeDate: "2026-12-21", text: TEXT })]);
    expect(result[0]).toMatchObject({ outcome: "refused", code: "already_visited" });
  });
});

describe("GET /api/justifications/mine (Promotor)", () => {
  it("devolve só as do próprio Promotor, com o estado e a nota da decisão", async () => {
    stop(ana, "2026-12-21", "p1"); stop(bia, "2026-12-21", "p2");
    const mine = (await send(ana, { pdvId: "p1", routeDate: "2026-12-21", text: TEXT })).json.justification;
    await send(bia, { pdvId: "p2", routeDate: "2026-12-21", text: TEXT });
    await decide(supervisor, mine.id, { decision: "REJECTED", note: "Loja estava aberta" });
    const result = await h.request("/api/justifications/mine", { token: ana.token });
    expect(result.status).toBe(200);
    expect(result.json.justifications).toHaveLength(1);
    expect(result.json.justifications[0]).toMatchObject({ pdvId: "p1", routeDate: "2026-12-21", state: "REJECTED", decisionNote: "Loja estava aberta" });
    expect(Object.keys(result.json.justifications[0])).not.toContain("decidedBy");
  });
});

describe("GET /api/justifications e decisão (Supervisor e Admin)", () => {
  async function pending() {
    stop(ana, "2026-12-21", "p1");
    return (await send(ana, { pdvId: "p1", routeDate: "2026-12-21", text: TEXT })).json.justification.id as string;
  }

  it("o Admin vê todas; o Supervisor só as da Região dele; Diretoria e Promotor não veem", async () => {
    await pending();
    const adminView = await list(admin);
    expect(adminView.json.justifications).toHaveLength(1);
    expect(adminView.json.justifications[0]).toMatchObject({ promoterName: "Ana Promotora", pdvName: "Loja 1", clifor: "1", state: "PENDING", text: TEXT });
    expect((await list(supervisor)).json.justifications).toHaveLength(1);
    expect((await list(outroSupervisor)).json.justifications).toHaveLength(0);
    expect((await list(diretoria)).status).toBe(403);
    expect((await list(ana)).status).toBe(403);
  });

  it("filtra por estado e recusa estado inválido", async () => {
    const id = await pending();
    expect((await list(admin, "?state=APPROVED")).json.justifications).toHaveLength(0);
    expect((await list(admin, "?state=PENDING")).json.justifications).toHaveLength(1);
    expect((await list(admin, "?state=XYZ")).status).toBe(400);
    await decide(admin, id, { decision: "APPROVED" });
    expect((await list(admin, "?state=APPROVED")).json.justifications).toHaveLength(1);
  });

  it("aprova ou reprova uma vez, com quem decidiu e quando; depois não muda", async () => {
    const id = await pending();
    const approved = await decide(supervisor, id, { decision: "APPROVED", note: "Confirmado com a loja" });
    expect(approved.status, approved.text).toBe(200);
    expect(sql("SELECT state,decided_by,decision_note,decided_at IS NOT NULL AS at FROM stop_justifications")).toEqual([{ state: "APPROVED", decided_by: "sup", decision_note: "Confirmado com a loja", at: 1 }]);
    const second = await decide(admin, id, { decision: "REJECTED" });
    expect(second.status).toBe(409);
    expect(sql("SELECT state FROM stop_justifications")).toEqual([{ state: "APPROVED" }]);
  });

  it("o Supervisor de outra Região não decide; Promotor e Diretoria também não", async () => {
    const id = await pending();
    expect((await decide(outroSupervisor, id, { decision: "APPROVED" })).status).toBe(404);
    expect((await decide(ana, id, { decision: "APPROVED" })).status).toBe(403);
    expect((await decide(diretoria, id, { decision: "APPROVED" })).status).toBe(403);
    expect(sql("SELECT state FROM stop_justifications")).toEqual([{ state: "PENDING" }]);
  });

  it("recusa decisão inválida e Justificativa que não existe", async () => {
    const id = await pending();
    expect((await decide(admin, id, { decision: "TALVEZ" })).status).toBe(400);
    expect((await decide(admin, id, { decision: "APPROVED", note: "n".repeat(501) })).status).toBe(400);
    expect((await decide(admin, "nao-existe", { decision: "APPROVED" })).status).toBe(404);
  });
});

describe("Cobertura (ticket 12 item 9)", () => {
  const month = (user: TestUser) => h.request("/api/me/month", { token: user.token });

  async function closedStopWithJustification() {
    stop(ana, "2026-12-21", "p1"); stop(ana, "2026-12-22", "p2", true);
    return (await send(ana, { pdvId: "p1", routeDate: "2026-12-21", text: TEXT })).json.justification.id as string;
  }

  it("pendente e reprovada continuam contando como não visitada", async () => {
    const id = await closedStopWithJustification();
    expect((await month(ana)).json).toMatchObject({ planned: 2, covered: 1, coverage: 50 });
    await decide(admin, id, { decision: "REJECTED" });
    expect((await month(ana)).json).toMatchObject({ planned: 2, covered: 1, coverage: 50 });
  });

  it("aprovada tira a parada da conta: nem visitada, nem falta", async () => {
    const id = await closedStopWithJustification();
    await decide(admin, id, { decision: "APPROVED" });
    const result = await month(ana);
    expect(result.json).toMatchObject({ planned: 1, covered: 1, coverage: 100 });
    expect(result.json.uncovered).toEqual([]);
  });

  it("Visita completa que vem depois deixa a Justificativa sem efeito (a parada conta como visitada)", async () => {
    stop(ana, "2026-12-21", "p1", true);
    h.company.sqlite.prepare(`INSERT INTO stop_justifications(id,company_id,promoter_id,pdv_id,route_date,region_id,text,state,decided_by,decided_at)
      VALUES ('j1','c1','ana','p1','2026-12-21','r1',?,'APPROVED','adm',datetime('now'))`).run(TEXT);
    expect((await month(ana)).json).toMatchObject({ planned: 1, covered: 1, coverage: 100 });
  });
});

describe("lista de Justificativas: página e filtro por coluna (ticket 30)", () => {
  const add = (id: string, promoter: TestUser, pdv: string, date: string, note: string) =>
    h.company.sqlite.prepare("INSERT INTO stop_justifications(id,company_id,promoter_id,pdv_id,route_date,region_id,text) VALUES (?,'c1',?,?,?,'r1',?)").run(id, promoter.id, pdv, date, note);

  beforeEach(() => {
    for (let n = 1; n <= 12; n++) add(`j${n}`, n % 2 ? ana : bia, "p1", `2026-12-${String(n).padStart(2, "0")}`, n === 3 ? "Caminhão quebrou na estrada" : TEXT);
  });

  it("pagina e diz se há mais", async () => {
    const first = await list(admin, "?state=PENDING&page=1&pageSize=10");
    expect(first.json.justifications).toHaveLength(10);
    expect(first.json).toMatchObject({ page: 1, pageSize: 10, hasMore: true });
    expect((await list(admin, "?state=PENDING&page=2&pageSize=10")).json.justifications).toHaveLength(2);
  });

  it("filtra e ordena a lista toda, e o Supervisor segue só na Região dele", async () => {
    const found = await list(admin, `?page=1&f.note=${encodeURIComponent("caminhao")}`);
    expect(found.json.justifications.map((item: { id: string }) => item.id)).toEqual(["j3"]);
    const sorted = await list(supervisor, "?page=1&f.promoter=bia&csort=route&cdir=asc");
    expect(sorted.json.justifications.map((item: { id: string }) => item.id)).toEqual(["j2", "j4", "j6", "j8", "j10", "j12"]);
    expect((await list(outroSupervisor, "?page=1&f.promoter=bia")).json.justifications).toEqual([]);
  });

  it("sem página a resposta é a de antes, e página inválida é recusada", async () => {
    expect((await list(admin)).json.page).toBeUndefined();
    expect((await list(admin, "?page=0")).status).toBe(400);
  });
});
