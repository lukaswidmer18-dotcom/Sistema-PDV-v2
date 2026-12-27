import { beforeEach, describe, expect, it } from "vitest";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";
import { addSecondCompany, importClient, table } from "./import-harness";

/**
 * Apagar Rota (rotas-nota-e-importacao/10), pelo Worker real: o Admin vê o que muda e confirma com motivo; a Rota some do dia com trilha,
 * Visitas e Notas ficam, a Cobertura deixa de contá-la e a Rota pode ser criada de novo para a mesma data.
 */
let h: AppHarness;
let admin: TestUser;
let supervisor: TestUser;
let promoter: TestUser;
let today: string;
let yesterday: string;
let routeId: string;

const REASON = "Promotor de atestado, Rota refeita";
const position = { latitude: -23.56, longitude: -46.64, accuracy: 20 };
const rows = (sql: string, ...params: Array<string | number>) => h.company.sqlite.prepare(sql).all(...params) as Array<Record<string, any>>;
const localDay = (offset: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(Date.now() + offset * 86_400_000));
const impact = (id: string, user: TestUser | null = admin) => h.request(`/api/routes/${id}/deletion-impact`, { token: user?.token });
const remove = (id: string, body: unknown = { confirm: true, reason: REASON }, user: TestUser | null = admin) => h.request(`/api/routes/${id}`, { method: "DELETE", token: user?.token, body });
const history = (id: string, user: TestUser | null = admin) => h.request(`/api/routes/${id}/revisions`, { token: user?.token });
const create = (date: string, pdvIds: string[]) => h.request("/api/routes", { method: "POST", token: admin.token, body: { promoterId: promoter.id, routeDate: date, pdvIds } });
const activeStops = (id: string) => rows("SELECT pdv_id FROM route_stops WHERE route_id=? AND removed_at IS NULL ORDER BY order_index", id).map((row) => row.pdv_id as string);

function addVisit(id: string, pdvId: string, status: string, annulled = false) {
  h.company.sqlite.prepare(`INSERT INTO visits(id,company_id,promoter_id,pdv_id,route_stop_id,local_date,time_zone,status,annulled_at)
    VALUES (?,?,?,?,?,?,'America/Sao_Paulo',?,?)`).run(id, "c1", promoter.id, pdvId, `${routeId}-${pdvId}`, today, status, annulled ? "2026-12-01 10:00:00" : null);
}

beforeEach(async () => {
  h = createAppHarness("c1");
  h.addRegion("r1");
  admin = h.addUser({ role: "admin" });
  supervisor = h.addUser({ role: "supervisor", regionId: "r1", username: "Supervisor Um" });
  promoter = h.addUser({ role: "promotor", regionId: "r1", username: "Promotor Apagar" });
  h.company.sqlite.exec(`INSERT INTO pdvs(id,company_id,name,clifor,region_id) VALUES
    ('p1','c1','Loja Um','1','r1'),('p2','c1','Loja Dois','2','r1'),('p3','c1','Loja Três','3','r1')`);
  today = localDay(0);
  yesterday = localDay(-1);
  const created = await create(today, ["p1", "p2", "p3"]);
  expect(created.status).toBe(201);
  routeId = created.json.id as string;
  // Paradas com id previsível para ligar Visitas.
  for (const pdv of ["p1", "p2", "p3"]) h.company.sqlite.prepare("UPDATE route_stops SET id=? WHERE route_id=? AND pdv_id=?").run(`${routeId}-${pdv}`, routeId, pdv);
});

describe("o que o Admin vê antes de apagar", () => {
  it("lista os PDVs, as Visitas já ligadas à Rota e o efeito na Cobertura", async () => {
    addVisit("v1", "p1", "COMPLETED");
    addVisit("v2", "p2", "IN_PROGRESS");
    addVisit("v3", "p3", "INCOMPLETE");
    addVisit("v4", "p3", "COMPLETED", true);
    const response = await impact(routeId);
    expect(response.status).toBe(200);
    expect(response.json.pdvs.map((pdv: { pdvName: string }) => pdv.pdvName)).toEqual(["Loja Um", "Loja Dois", "Loja Três"]);
    expect(response.json.visits).toEqual({ completed: 1, inProgress: 1, other: 1 });
    expect(response.json.coverage).toContain("sai da Cobertura");
    expect(response.json.route).toMatchObject({ id: routeId, promoterName: "Promotor Apagar", routeDate: today });
    expect(activeStops(routeId)).toHaveLength(3); // só olhar não muda nada
  });
});

describe("apagar a Rota", () => {
  it("sem confirmação ou sem motivo nada muda", async () => {
    expect((await remove(routeId, { reason: REASON })).status).toBe(422);
    expect((await remove(routeId, { confirm: true })).status).toBe(422);
    expect((await remove(routeId, { confirm: true, reason: "curto" })).status).toBe(422);
    expect((await remove(routeId, { confirm: true, reason: "x".repeat(501) })).status).toBe(422);
    expect(activeStops(routeId)).toHaveLength(3);
    expect(rows("SELECT deleted_at FROM routes WHERE id=?", routeId)).toEqual([{ deleted_at: null }]);
    expect(rows("SELECT revision_number FROM route_revisions WHERE route_id=?", routeId)).toHaveLength(1);
  });

  it("esconde com trilha: a Rota some das listas, as linhas ficam e a revisão final guarda quem, quando e o motivo", async () => {
    const response = await remove(routeId);
    expect(response.status).toBe(200);
    expect(activeStops(routeId)).toEqual([]);
    expect(rows("SELECT COUNT(*) AS n FROM route_stops WHERE route_id=?", routeId)[0].n).toBe(3);
    expect(rows("SELECT removal_reason FROM route_stops WHERE route_id=?", routeId).every((row) => row.removal_reason === "route_deleted")).toBe(true);
    expect(rows("SELECT deleted_by,deletion_reason,deleted_at IS NOT NULL AS gone FROM routes WHERE id=?", routeId)).toEqual([{ deleted_by: admin.id, deletion_reason: REASON, gone: 1 }]);
    const listed = await h.request(`/api/routes?date=${today}`, { token: admin.token });
    expect(listed.json.routes ?? listed.json).toEqual([]);

    const trail = (await history(routeId)).json.revisions;
    expect(trail.map((revision: { number: number; source: string }) => [revision.number, revision.source])).toEqual([[1, "created"], [2, "route_deleted"]]);
    expect(trail[1]).toMatchObject({ sourceLabel: "Rota apagada", authorName: admin.username, note: REASON, stops: [] });
    expect(trail[1].removed).toEqual(["Loja Um", "Loja Dois", "Loja Três"]);
  });

  it("apagar de novo, ou uma Rota inexistente, responde 'não encontrada'", async () => {
    expect((await remove(routeId)).status).toBe(200);
    expect((await remove(routeId)).status).toBe(404);
    expect((await impact(routeId)).status).toBe(404);
    expect((await remove("nao-existe")).status).toBe(404);
  });

  it("Visitas e Notas ficam: a Rota de hoje com Visita pode ser apagada e a Visita continua valendo", async () => {
    addVisit("v1", "p1", "COMPLETED");
    addVisit("v2", "p2", "IN_PROGRESS");
    expect((await remove(routeId)).status).toBe(200);
    expect(rows("SELECT id,status,route_stop_id FROM visits ORDER BY id")).toEqual([
      { id: "v1", status: "COMPLETED", route_stop_id: `${routeId}-p1` },
      { id: "v2", status: "IN_PROGRESS", route_stop_id: `${routeId}-p2` },
    ]);
  });

  it("Rota de dia fechado é recusada com explicação e continua travada", async () => {
    // A API não cria Rota em dia fechado: a Rota de hoje é movida para ontem.
    h.company.sqlite.prepare("UPDATE routes SET route_date=? WHERE id=?").run(yesterday, routeId);
    for (const response of [await remove(routeId), await impact(routeId)]) {
      expect(response.status).toBe(409);
      expect(response.json.code).toBe("route_day_closed");
    }
    expect(activeStops(routeId)).toEqual(["p1", "p2", "p3"]);
  });

  it("Rota apagada não aceita edição de PDVs", async () => {
    await remove(routeId);
    const edited = await h.request(`/api/routes/${routeId}/stops`, { method: "PUT", token: admin.token, body: { pdvIds: ["p1"] } });
    expect(edited.status).toBe(409);
    expect(edited.json.code).toBe("route_deleted");
  });
});

describe("permissões e isolamento", () => {
  it("só o Admin apaga; Supervisor e Promotor recebem 403, anônimo 401", async () => {
    for (const user of [supervisor, promoter]) {
      expect((await remove(routeId, undefined, user)).status).toBe(403);
      expect((await impact(routeId, user)).status).toBe(403);
    }
    expect((await remove(routeId, undefined, null)).status).toBe(401);
    expect((await impact(routeId, null)).status).toBe(401);
    expect(activeStops(routeId)).toHaveLength(3);
  });

  it("Admin de outra Empresa recebe 'não encontrada' e nada muda", async () => {
    const second = addSecondCompany(h);
    const asOther = { token: second.token } as TestUser;
    expect((await remove(routeId, undefined, asOther)).status).toBe(404);
    expect((await impact(routeId, asOther)).status).toBe(404);
    expect(activeStops(routeId)).toHaveLength(3);
  });

  it("o Supervisor da Região lê a trilha da exclusão, sem poder apagar", async () => {
    await remove(routeId);
    const trail = await history(routeId, supervisor);
    expect(trail.status).toBe(200);
    expect(trail.json.revisions.at(-1)).toMatchObject({ source: "route_deleted", note: REASON });
  });
});

describe("o que acontece depois", () => {
  it("o app do Promotor não recebe mais a Rota e recebe um aviso neutro com a data", async () => {
    const before = await h.request("/api/field/package", { token: promoter.token });
    expect(before.json.routes).toHaveLength(3);
    expect(before.json.deletedRoutes).toEqual([]);
    await remove(routeId);
    const after = await h.request("/api/field/package", { token: promoter.token });
    expect(after.json.routes).toEqual([]);
    expect(after.json.deletedRoutes).toEqual([{ routeDate: today }]);
    expect(JSON.stringify(after.json)).not.toContain(REASON); // o motivo fica com o Admin
  });

  it("não registra entrega da Rota apagada", async () => {
    await remove(routeId);
    await h.request("/api/field/package", { token: promoter.token });
    expect(rows("SELECT * FROM route_revision_deliveries")).toEqual([]);
  });

  it("Visita iniciada depois da exclusão é 'fora da rota', mesmo com o pacote antigo entregue", async () => {
    await h.request("/api/field/package", { token: promoter.token });
    expect((await h.request("/api/journeys", { method: "POST", token: promoter.token, body: position })).status).toBe(201);
    await remove(routeId);
    const refused = await h.request("/api/visits", { method: "POST", token: promoter.token, body: { pdvId: "p1" } });
    expect(refused.status).toBe(422);
    expect(refused.json.code).toBe("off_route");
    const started = await h.request("/api/visits", { method: "POST", token: promoter.token, body: { pdvId: "p1", justification: "Cliente pediu a visita mesmo assim" } });
    expect(started.status).toBe(201);
    expect(rows("SELECT route_stop_id FROM visits WHERE id=?", started.json.id)).toEqual([{ route_stop_id: null }]);
    expect(rows("SELECT reason FROM visit_review_flags")).toEqual([{ reason: "route_deviation" }]);
  });

  it("Visita que já tinha começado continua 'na rota' (ligada à mesma parada) e termina normalmente", async () => {
    addVisit("v1", "p1", "IN_PROGRESS");
    await remove(routeId);
    expect(rows("SELECT route_stop_id FROM visits WHERE id='v1'")).toEqual([{ route_stop_id: `${routeId}-p1` }]);
  });

  it("criar a Rota de novo para a mesma data reaproveita a linha, reativa as paradas e mantém a trilha", async () => {
    const stopIds = rows("SELECT id FROM route_stops WHERE route_id=? ORDER BY order_index", routeId).map((row) => row.id);
    await remove(routeId);
    const again = await create(today, ["p3", "p1"]);
    expect(again.status).toBe(201);
    expect(again.json.id).toBe(routeId);
    expect(rows("SELECT deleted_at,deleted_by,deletion_reason FROM routes WHERE id=?", routeId)).toEqual([{ deleted_at: null, deleted_by: null, deletion_reason: null }]);
    expect(activeStops(routeId)).toEqual(["p3", "p1"]);
    expect(rows("SELECT id FROM route_stops WHERE route_id=? AND pdv_id='p1'", routeId)).toEqual([{ id: stopIds[0] }]);
    expect(rows("SELECT revision_number,source FROM route_revisions WHERE route_id=? ORDER BY revision_number", routeId)).toEqual([
      { revision_number: 1, source: "created" }, { revision_number: 2, source: "route_deleted" }, { revision_number: 3, source: "created" },
    ]);
  });
});

describe("Cobertura", () => {
  it("Rota apagada não entra no denominador, nem a favor nem contra, mas a Visita continua nas somas", async () => {
    // Rota de um dia que já fechou, apagada direto no banco: só a regra de Cobertura está em teste aqui.
    // Anteontem, não ontem: o dia da Rota só fecha às 03:00 locais do dia seguinte (ROUTE_DAY_CLOSING_HOUR), então "ontem" ainda está aberto
    // entre 00:00 e 03:00 e o teste falhava nessa janela.
    const closedDay = localDay(-2);
    h.company.sqlite.prepare("INSERT INTO routes(id,company_id,promoter_id,route_date,created_by) VALUES ('old','c1',?,?,?)").run(promoter.id, closedDay, admin.id);
    h.company.sqlite.prepare("INSERT INTO route_stops(id,route_id,pdv_id,order_index) VALUES ('os1','old','p1',1),('os2','old','p2',2)").run();
    h.company.sqlite.prepare(`INSERT INTO route_revisions(id,company_id,route_id,revision_number,source,stops_json,created_by) VALUES ('orv','c1','old',1,'created','["p1","p2"]',?)`).run(admin.id);
    h.company.sqlite.prepare(`INSERT INTO visits(id,company_id,promoter_id,pdv_id,route_stop_id,local_date,time_zone,status,started_at,completed_at,boxes_generated)
      VALUES ('vo','c1',?,'p1','os1',?,'America/Sao_Paulo','COMPLETED',?,?,2)`).run(promoter.id, closedDay, `${closedDay} 12:00:00`, `${closedDay} 13:00:00`);
    const query = `/api/performance?from=${closedDay}&to=${closedDay}`;
    const alive = (await h.request(query, { token: admin.token })).json;
    expect(alive.totals).toMatchObject({ planned: 2, covered: 1 });
    h.company.sqlite.prepare("UPDATE routes SET deleted_at=datetime('now'),deleted_by=?,deletion_reason=? WHERE id='old'").run(admin.id, REASON);
    const gone = (await h.request(query, { token: admin.token })).json;
    expect(gone.totals).toMatchObject({ planned: 0, covered: 0, completed: 1 });
  });
});

describe("importação de Rotas", () => {
  it("a planilha que traz a Rota apagada a recria na mesma linha", async () => {
    await remove(routeId);
    const client = importClient(h, admin.token);
    const head = ["Promotor", "Data", "Clifor", "Ordem"];
    const [year, month, day] = today.split("-");
    const response = await client.commit("routes", table(head, ["Promotor Apagar", `${day}/${month}/${year}`, "2", ""]));
    expect(response.status).toBe(200);
    expect(rows("SELECT deleted_at FROM routes WHERE id=?", routeId)).toEqual([{ deleted_at: null }]);
    expect(activeStops(routeId)).toEqual(["p2"]);
  });
});
