import { beforeEach, describe, expect, it } from "vitest";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";
import { snapshotRevision } from "./route-seed";

/**
 * Entrega da Revisão da Rota (rotas-nota-e-importacao/01, parte 2), pelo Worker real: o pacote do dia registra a revisão entregue,
 * e a Visita nasce olhando a Rota que o app do Promotor recebeu, não a lista atual.
 */
let h: AppHarness;
let admin: TestUser;
let promoter: TestUser;
let today: string;
let tomorrow: string;
let yesterday: string;

const position = { latitude: -23.56, longitude: -46.64, accuracy: 20 };
const rows = (sql: string, ...params: string[]) => h.company.sqlite.prepare(sql).all(...params) as Array<Record<string, any>>;
const stopId = (pdvId: string) => `rs-${pdvId}`;
const pack = (user = promoter) => h.request("/api/field/package", { token: user.token });
const start = (pdvId: string, justification?: string) =>
  h.request("/api/visits", { method: "POST", token: promoter.token, body: justification === undefined ? { pdvId } : { pdvId, justification } });
const edit = (routeId: string, pdvIds: string[]) => h.request(`/api/routes/${routeId}/stops`, { method: "PUT", token: admin.token, body: { pdvIds } });
const deliveries = (routeId: string) => rows(`SELECT d.revision_id,rv.revision_number,d.promoter_id,d.device_hash FROM route_revision_deliveries d
  JOIN route_revisions rv ON rv.id=d.revision_id WHERE d.route_id=? ORDER BY rv.revision_number`, routeId);

function addRoute(routeId: string, date: string, pdvs: string[]) {
  h.company.sqlite.prepare("INSERT INTO routes(id,company_id,promoter_id,route_date,created_by) VALUES (?,?,?,?,?)").run(routeId, "c1", promoter.id, date, admin.id);
  pdvs.forEach((pdvId, index) => h.company.sqlite.prepare("INSERT INTO route_stops(id,route_id,pdv_id,order_index) VALUES (?,?,?,?)").run(`${routeId === "rt1" ? "" : `${routeId}-`}${stopId(pdvId)}`, routeId, pdvId, index + 1));
  snapshotRevision(h.company.sqlite, routeId);
}

beforeEach(async () => {
  h = createAppHarness("c1");
  h.addRegion("r1");
  admin = h.addUser({ role: "admin" });
  promoter = h.addUser({ role: "promotor", regionId: "r1", username: "Promotor Entrega" });
  h.company.sqlite.exec(`INSERT INTO pdvs(id,company_id,name,clifor,region_id) VALUES
    ('p1','c1','Loja Um','1','r1'),('p2','c1','Loja Dois','2','r1'),('p3','c1','Loja Três','3','r1'),('p4','c1','Loja Quatro','4','r1')`);
  const opened = await h.request("/api/journeys", { method: "POST", token: promoter.token, body: position });
  expect(opened.status).toBe(201);
  today = rows("SELECT local_date FROM journeys WHERE id=?", opened.json.journey.id)[0].local_date as string;
  const shift = (days: number) => new Date(Date.parse(`${today}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
  tomorrow = shift(1);
  yesterday = shift(-1);
});

describe("pacote do dia registra a revisão entregue", () => {
  it("registra a revisão atual das Rotas de hoje e de amanhã, e repetir a entrega não duplica", async () => {
    addRoute("rt1", today, ["p1", "p2"]);
    addRoute("rt2", tomorrow, ["p3"]);
    expect((await pack()).status).toBe(200);
    expect((await pack()).status).toBe(200);
    expect(deliveries("rt1")).toMatchObject([{ revision_number: 1, promoter_id: promoter.id }]);
    expect(deliveries("rt2")).toMatchObject([{ revision_number: 1, promoter_id: promoter.id }]);
  });

  it("depois que o Admin edita, a próxima entrega registra a revisão 2 e guarda as duas", async () => {
    addRoute("rt1", today, ["p1", "p2"]);
    await pack();
    expect((await edit("rt1", ["p2", "p1", "p3"])).status).toBe(200);
    await pack();
    expect(deliveries("rt1").map((row) => row.revision_number)).toEqual([1, 2]);
  });

  it("Rota de dia passado não ganha entrega: depois do dia a Cobertura não pode mudar", async () => {
    addRoute("rt0", yesterday, ["p1"]);
    await pack();
    expect(deliveries("rt0")).toEqual([]);
  });

  it("não registra entrega para Rota de outro Promotor", async () => {
    const other = h.addUser({ role: "promotor", regionId: "r1", username: "Outro Promotor" });
    h.company.sqlite.prepare("INSERT INTO routes(id,company_id,promoter_id,route_date,created_by) VALUES ('rt9','c1',?,?,?)").run(other.id, today, admin.id);
    h.company.sqlite.prepare("INSERT INTO route_stops(id,route_id,pdv_id,order_index) VALUES ('s9','rt9','p1',1)").run();
    snapshotRevision(h.company.sqlite, "rt9");
    await pack();
    expect(deliveries("rt9")).toEqual([]);
  });

  it("Aparelho diferente da mesma revisão gera um registro por Aparelho", async () => {
    addRoute("rt1", today, ["p1"]);
    await pack();
    h.company.sqlite.prepare(`INSERT OR IGNORE INTO route_revision_deliveries (id,company_id,route_id,revision_id,promoter_id,device_hash)
      SELECT 'dx','c1',route_id,id,?,'hash-outro' FROM route_revisions WHERE route_id='rt1'`).run(promoter.id);
    expect(deliveries("rt1")).toHaveLength(2);
  });
});

describe("a Visita começa pela Rota que o app recebeu", () => {
  it("PDV retirado depois da entrega continua na rota: sem justificativa, na mesma parada, com a revisão guardada", async () => {
    addRoute("rt1", today, ["p1", "p2", "p3"]);
    await pack();
    expect((await edit("rt1", ["p2", "p3"])).status).toBe(200);
    const started = await start("p1");
    expect(started.status).toBe(201);
    const [visit] = rows("SELECT route_stop_id,route_revision_id,sequence_justification FROM visits WHERE id=?", started.json.id);
    expect(visit).toMatchObject({ route_stop_id: stopId("p1"), sequence_justification: null });
    expect(visit.route_revision_id).toBe(deliveries("rt1")[0].revision_id);
    expect(rows("SELECT * FROM visit_review_flags")).toEqual([]);
  });

  it("sem entrega, vale a lista atual e a Visita não guarda revisão", async () => {
    addRoute("rt1", today, ["p1", "p2", "p3"]);
    expect((await edit("rt1", ["p2", "p3"])).status).toBe(200);
    expect((await start("p1")).status).toBe(422); // p1 saiu da Rota e o app nunca baixou a revisão antiga
    const started = await start("p2");
    expect(started.status).toBe(201);
    expect(rows("SELECT route_revision_id FROM visits WHERE id=?", started.json.id)).toEqual([{ route_revision_id: null }]);
  });

  it("PDV incluído depois da entrega ainda não está na Rota do app: pede justificativa de fora da rota", async () => {
    addRoute("rt1", today, ["p1", "p2"]);
    await pack();
    expect((await edit("rt1", ["p1", "p2", "p3"])).status).toBe(200);
    const refused = await start("p3");
    expect(refused.status).toBe(422);
    expect(refused.json.code).toBe("off_route");
    // Com o pacote novo o PDV entra na Rota do app; começar por ele ainda sai da ordem (p1 é o esperado) e pede justificativa.
    await pack();
    const afterPack = await start("p3");
    expect(afterPack.status).toBe(422);
    expect(afterPack.json.code).toBe("out_of_order");
  });

  it("a ordem esperada é a da revisão entregue, não a da lista atual", async () => {
    addRoute("rt1", today, ["p1", "p2", "p3"]);
    await pack();
    expect((await edit("rt1", ["p3", "p2", "p1"])).status).toBe(200);
    const early = await start("p3");
    expect(early.status).toBe(422);
    expect(early.json.code).toBe("out_of_order");
    expect(early.json.error).toContain("Loja Um");
    expect((await start("p1")).status).toBe(201);
  });

  it("entregar a revisão nova atualiza o que vale para a Visita", async () => {
    addRoute("rt1", today, ["p1", "p2", "p3"]);
    await pack();
    expect((await edit("rt1", ["p3", "p2", "p1"])).status).toBe(200);
    await pack();
    const started = await start("p3");
    expect(started.status).toBe(201);
    expect(rows("SELECT rv.revision_number FROM visits v JOIN route_revisions rv ON rv.id=v.route_revision_id WHERE v.id=?", started.json.id)).toEqual([{ revision_number: 2 }]);
  });
});
