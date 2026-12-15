import { beforeEach, describe, expect, it } from "vitest";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";

/**
 * Ordem da Rota com justificativa (rotas-nota-e-importacao/11), pelo Worker real: o PDV esperado é o primeiro da ordem sem
 * Visita completa; sair da ordem, ou da Rota, pede justificativa, nunca bloqueia e a Visita nasce "a revisar".
 */
let h: AppHarness;
let admin: TestUser;
let promoter: TestUser;
let journeyId: string;
let today: string;

const position = { latitude: -23.56, longitude: -46.64, accuracy: 20 };
const rows = (sql: string, ...params: string[]) => h.company.sqlite.prepare(sql).all(...params) as Array<Record<string, any>>;
const start = (pdvId: string, justification?: string, user = promoter) =>
  h.request("/api/visits", { method: "POST", token: user.token, body: justification === undefined ? { pdvId } : { pdvId, justification } });
const stopId = (pdvId: string) => `rs-${pdvId}`;

function addRoute(user: TestUser, pdvs: string[], routeId = "rt1") {
  h.company.sqlite.prepare("INSERT INTO routes(id,company_id,promoter_id,route_date,created_by) VALUES (?,?,?,?,?)").run(routeId, "c1", user.id, today, admin.id);
  pdvs.forEach((pdvId, index) => h.company.sqlite.prepare("INSERT INTO route_stops(id,route_id,pdv_id,order_index) VALUES (?,?,?,?)").run(stopId(pdvId), routeId, pdvId, index + 1));
}

/** Visita já encerrada na parada, sem passar pelo fluxo todo: só importa o estado. */
function addVisit(pdvId: string, status: "COMPLETED" | "INCOMPLETE", id = `v-${pdvId}`) {
  h.company.sqlite.prepare(`INSERT INTO visits(id,company_id,promoter_id,pdv_id,route_stop_id,journey_id,local_date,time_zone,status,incomplete_reason,completed_at)
    VALUES (?,?,?,?,?,?,?,'America/Sao_Paulo',?,?,datetime('now'))`)
    .run(id, "c1", promoter.id, pdvId, stopId(pdvId), journeyId, today, status, status === "INCOMPLETE" ? "Loja fechada" : null);
}

beforeEach(async () => {
  h = createAppHarness("c1");
  h.addRegion("r1");
  h.addRegion("r2");
  admin = h.addUser({ role: "admin" });
  promoter = h.addUser({ role: "promotor", regionId: "r1", username: "Promotor Ordem" });
  h.company.sqlite.exec(`INSERT INTO pdvs(id,company_id,name,clifor,region_id) VALUES
    ('p1','c1','Loja Um','1','r1'),('p2','c1','Loja Dois','2','r1'),('p3','c1','Loja Três','3','r1'),('p4','c1','Loja Quatro','4','r1')`);
  const opened = await h.request("/api/journeys", { method: "POST", token: promoter.token, body: position });
  expect(opened.status).toBe(201);
  journeyId = opened.json.journey.id as string;
  today = rows("SELECT local_date FROM journeys WHERE id=?", journeyId)[0].local_date as string;
});

describe("PDV esperado: o primeiro da ordem", () => {
  it("o primeiro PDV da Rota começa sem justificativa e sem pendência de revisão", async () => {
    addRoute(promoter, ["p1", "p2", "p3"]);
    const started = await start("p1");
    expect(started.status).toBe(201);
    expect(rows("SELECT route_stop_id,sequence_justification FROM visits WHERE id=?", started.json.id)).toEqual([{ route_stop_id: stopId("p1"), sequence_justification: null }]);
    expect(rows("SELECT * FROM visit_review_flags")).toEqual([]);
  });

  it("Visita completa avança a ordem: o próximo PDV passa a ser o esperado", async () => {
    addRoute(promoter, ["p1", "p2", "p3"]);
    addVisit("p1", "COMPLETED");
    const next = await start("p2");
    expect(next.status).toBe(201);
    expect(rows("SELECT * FROM visit_review_flags")).toEqual([]);
  });

  it("Visita incompleta não avança: o PDV continua esperado", async () => {
    addRoute(promoter, ["p1", "p2", "p3"]);
    addVisit("p1", "INCOMPLETE");
    const skipped = await start("p2");
    expect(skipped.status).toBe(422);
    expect(skipped.json.error).toContain("Loja Um");
    expect((await start("p1")).status).toBe(201);
  });

  it("PDV retirado da Rota deixa de ser o esperado", async () => {
    addRoute(promoter, ["p1", "p2", "p3"]);
    h.company.sqlite.prepare("UPDATE route_stops SET removed_at=datetime('now'),removed_by=?,removal_reason='region_transfer',removed_order_index=order_index,order_index=-order_index WHERE id=?").run(admin.id, stopId("p1"));
    const started = await start("p2");
    expect(started.status).toBe(201);
    expect(rows("SELECT * FROM visit_review_flags")).toEqual([]);
  });

  it("a Rota de outro Promotor não conta para a ordem", async () => {
    const other = h.addUser({ role: "promotor", regionId: "r1", username: "Outro Promotor" });
    addRoute(other, ["p3", "p4"], "rt-other");
    addRoute(promoter, ["p1", "p2"]);
    expect((await start("p1")).status).toBe(201);
  });
});

describe("fora de ordem: justificativa, sem bloqueio", () => {
  beforeEach(() => addRoute(promoter, ["p1", "p2", "p3"]));

  it("sem justificativa a API recusa com o PDV esperado e o código out_of_order", async () => {
    const refused = await start("p3");
    expect(refused.status).toBe(422);
    expect(refused.json.code).toBe("out_of_order");
    expect(refused.json.error).toContain("A sequência esperada começa em Loja Um");
    expect(refused.json.error.toLocaleLowerCase("pt-BR")).toContain("justificativa");
    expect(rows("SELECT id FROM visits")).toEqual([]);
  });

  it("justificativa curta ou só de espaços é recusada", async () => {
    expect((await start("p3", "curto")).status).toBe(422);
    expect((await start("p3", " ".repeat(20))).status).toBe(422);
    expect(rows("SELECT id FROM visits")).toEqual([]);
  });

  it("com justificativa a Visita começa na parada certa e fica a revisar como Fora de ordem", async () => {
    const started = await start("p3", "O PDV anterior estava fechado para inventário");
    expect(started.status).toBe(201);
    expect(rows("SELECT route_stop_id,sequence_justification FROM visits WHERE id=?", started.json.id)).toEqual([
      { route_stop_id: stopId("p3"), sequence_justification: "O PDV anterior estava fechado para inventário" },
    ]);
    expect(rows("SELECT reason,audience,active FROM visit_review_flags")).toEqual([{ reason: "out_of_order", audience: "BOTH", active: 1 }]);
  });

  it("a ordem não bloqueia: depois de uma Visita fora de ordem o esperado continua sendo o primeiro pendente", async () => {
    const out = await start("p3", "O PDV anterior estava fechado para inventário");
    expect(out.status).toBe(201);
    h.company.sqlite.prepare("UPDATE visits SET status='COMPLETED',completed_at=datetime('now') WHERE id=?").run(out.json.id);
    const refused = await start("p2");
    expect(refused.status).toBe(422);
    expect(refused.json.error).toContain("Loja Um");
  });

  it("a justificativa não leva foto: o corpo só aceita texto", async () => {
    const started = await start("p3", "O PDV anterior estava fechado para inventário");
    expect(started.status).toBe(201);
    expect(rows("SELECT * FROM visit_photos")).toEqual([]);
  });
});

describe("fora da Rota é outro motivo", () => {
  it("PDV que não está na Rota pede justificativa sem falar de sequência e vira Desvio da Rota", async () => {
    addRoute(promoter, ["p1", "p2"]);
    const refused = await start("p4");
    expect(refused.status).toBe(422);
    expect(refused.json.code).toBe("off_route");
    expect(refused.json.error).toBe("Visita fora da rota exige justificativa de 10 a 500 caracteres.");
    const started = await start("p4", "Pedido da gerente da loja hoje cedo");
    expect(started.status).toBe(201);
    expect(rows("SELECT route_stop_id FROM visits WHERE id=?", started.json.id)).toEqual([{ route_stop_id: null }]);
    expect(rows("SELECT reason FROM visit_review_flags")).toEqual([{ reason: "route_deviation" }]);
  });

  it("dia sem Rota: qualquer PDV é fora da rota", async () => {
    const refused = await start("p1");
    expect(refused.status).toBe(422);
    expect(refused.json.code).toBe("off_route");
    expect((await start("p1", "Dia sem Rota, atendi a loja a pedido")).status).toBe(201);
    expect(rows("SELECT reason FROM visit_review_flags")).toEqual([{ reason: "route_deviation" }]);
  });
});

describe("a pendência chega à lista de revisão com o motivo e a justificativa", () => {
  it("o Admin vê Fora de ordem com a justificativa e o Supervisor só vê a própria Região", async () => {
    const supervisor = h.addUser({ role: "supervisor", regionId: "r1" });
    const otherSupervisor = h.addUser({ role: "supervisor", regionId: "r2" });
    addRoute(promoter, ["p1", "p2", "p3"]);
    expect((await start("p3", "O PDV anterior estava fechado para inventário")).status).toBe(201);

    const asAdmin = await h.request("/api/review?state=pending&page=1", { token: admin.token });
    expect(asAdmin.status).toBe(200);
    expect(asAdmin.json.items).toHaveLength(1);
    expect(asAdmin.json.items[0]).toMatchObject({ reason: "out_of_order", sequence_justification: "O PDV anterior estava fechado para inventário", pdv_name: "Loja Três" });

    expect((await h.request("/api/review?state=pending&page=1", { token: supervisor.token })).json.items).toHaveLength(1);
    expect((await h.request("/api/review?state=pending&page=1", { token: otherSupervisor.token })).json.items).toEqual([]);
  });

  it("a ordem não muda a Visita em si: mesma Rota, mesmo PDV e a Visita fora de ordem pode ser concluída", async () => {
    addRoute(promoter, ["p1", "p2"]);
    const started = await start("p2", "O PDV anterior estava fechado para inventário");
    expect(started.status).toBe(201);
    expect(rows("SELECT status,pdv_id FROM visits WHERE id=?", started.json.id)).toEqual([{ status: "IN_PROGRESS", pdv_id: "p2" }]);
  });
});
