import { beforeEach, describe, expect, it } from "vitest";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";
import { addSecondCompany } from "./import-harness";
import { snapshotRevision } from "./route-seed";

/**
 * Fora do caminho e ordem mais curta (spec agentes-planejador-de-rotas, ficha 04), pelo Worker real.
 * `POST /api/route-planner/routes/:routeId/suggest-order` só sugere (nunca grava); aplicar é `PUT /api/routes/:id/stops`
 * com `origin: "planner"`, que gera a Revisão com o Admin como autor e a origem "Planejador".
 */
let h: AppHarness;
let admin: TestUser;
let third: TestUser;
let supervisor: TestUser;
let diretoria: TestUser;
let promoter: TestUser;
let future: string;
let yesterday: string;

const db = () => h.company.sqlite;
const suggest = (routeId: string, user: TestUser | null = admin) => h.request(`/api/route-planner/routes/${routeId}/suggest-order`, { method: "POST", token: user?.token });
const analysis = (routeId: string) => h.request(`/api/route-planner/routes/${routeId}/analysis`, { token: admin.token });
const apply = (routeId: string, pdvIds: string[], origin?: unknown) => h.request(`/api/routes/${routeId}/stops`, { method: "PUT", token: admin.token, body: origin === undefined ? { pdvIds } : { pdvIds, origin } });
const dayShift = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

function addPdv(id: string, latitude: number | null, longitude: number | null = -46.6, regionId = "r1") {
  db().prepare("INSERT INTO pdvs(id,company_id,name,clifor,region_id,latitude,longitude) VALUES (?,'c1',?,?,?,?,?)").run(id, `Loja ${id}`, id, regionId, latitude, longitude);
}

/** Cinco PDVs sobre um meridiano, a 0,05° um do outro: a ordem a,b,c,d,e é a mais curta. */
function addLine() {
  ["a", "b", "c", "d", "e"].forEach((id, index) => addPdv(id, -23 - index * 0.05));
}

function addRoute(routeId: string, date: string, pdvs: string[], promoterId = promoter.id) {
  db().prepare("INSERT INTO routes(id,company_id,promoter_id,route_date,created_by) VALUES (?,?,?,?,?)").run(routeId, "c1", promoterId, date, admin.id);
  pdvs.forEach((pdvId, index) => db().prepare("INSERT INTO route_stops(id,route_id,pdv_id,order_index) VALUES (?,?,?,?)").run(`${routeId}-${pdvId}`, routeId, pdvId, index + 1));
  snapshotRevision(db(), routeId);
}

const revisionRows = (routeId: string) => db().prepare("SELECT revision_number,source,stops_json,created_by FROM route_revisions WHERE route_id=? ORDER BY revision_number").all(routeId) as Array<{ revision_number: number; source: string; stops_json: string; created_by: string | null }>;
const writes = () => (db().prepare("SELECT (SELECT COUNT(*) FROM route_revisions)+(SELECT COUNT(*) FROM route_stops)+(SELECT COUNT(*) FROM routes) AS n").get() as { n: number }).n;

beforeEach(() => {
  h = createAppHarness("c1");
  h.addRegion("r1");
  admin = h.addUser({ id: "adm", role: "admin", username: "Admin Um" });
  third = h.addUser({ role: "admin_terceiro", username: "Admin Terceiro" });
  supervisor = h.addUser({ role: "supervisor", regionId: "r1" });
  diretoria = h.addUser({ role: "diretoria", username: "Diretoria Um" });
  promoter = h.addUser({ role: "promotor", regionId: "r1", username: "Promotor Um" });
  future = dayShift(2);
  yesterday = dayShift(-3);
});

describe("paradas fora do caminho na análise", () => {
  it("Rota em linha não marca ninguém", async () => {
    addLine();
    addPdv("f", -23.25);
    addRoute("rt1", future, ["a", "b", "c", "d", "e", "f"]);
    expect((await analysis("rt1")).json.outOfWay).toEqual([]);
  });

  it("um PDV distante é marcado, com o desvio em km, a fatia da Rota e o nome", async () => {
    addLine();
    addPdv("x", -23.075, -46.3);
    addRoute("rt1", future, ["a", "b", "x", "c", "d", "e"]);
    const { outOfWay } = (await analysis("rt1")).json;
    expect(outOfWay.map((item: { pdvId: string }) => item.pdvId)).toContain("x");
    const x = outOfWay.find((item: { pdvId: string }) => item.pdvId === "x");
    expect(x.name).toBe("Loja x");
    expect(x.detourKm).toBeGreaterThanOrEqual(5);
    expect(x.shareOfRoute).toBeGreaterThanOrEqual(0.3);
    expect(x.shareOfRoute).toBeLessThanOrEqual(1);
  });

  it("parada sem coordenada não é marcada", async () => {
    addLine();
    addPdv("m", null, null);
    addRoute("rt1", future, ["a", "b", "m", "c", "d", "e"]);
    expect((await analysis("rt1")).json.outOfWay).toEqual([]);
  });
});

describe("suggest-order", () => {
  it("ordem em zigue-zague: sugere a ordem em linha, com km atual, sugerido e economizado, origem 'estimativa'", async () => {
    addLine();
    addRoute("rt1", future, ["a", "d", "b", "e", "c"]);
    const response = await suggest("rt1");
    expect(response.status).toBe(200);
    const body = response.json;
    expect(body.suggested).toBe(true);
    expect(body.reason).toBeNull();
    expect(body.source).toBe("estimativa");
    expect(Number.isNaN(Date.parse(body.calculatedAt))).toBe(false);
    expect(body.current.order.map((s: { pdvId: string }) => s.pdvId)).toEqual(["a", "d", "b", "e", "c"]);
    expect(body.proposed.order.map((s: { pdvId: string }) => s.pdvId)).toEqual(["a", "b", "c", "d", "e"]);
    expect(body.proposed.order[1]).toEqual({ pdvId: "b", name: "Loja b" });
    expect(body.current.km).toBeGreaterThan(body.proposed.km);
    expect(body.savedKm).toBeCloseTo(body.current.km - body.proposed.km, 0);
    expect(body.savedKm).toBeGreaterThan(0);
    expect(body.route).toMatchObject({ id: "rt1", routeDate: future, promoterName: "Promotor Um" });
    expect(body.revision).toEqual({ number: 1, basis: "vigente" });
    expect(body.canApply).toBe(true);
    expect(body.applyBlockedReason).toBeNull();
  });

  it("Rota já ótima não sugere troca e diz o motivo", async () => {
    addLine();
    addRoute("rt1", future, ["a", "b", "c", "d", "e"]);
    const body = (await suggest("rt1")).json;
    expect(body.suggested).toBe(false);
    expect(body.reason).toBe("A ordem atual já é a mais curta que o Planejador encontrou");
    expect(body.savedKm).toBe(0);
    expect(body.proposed.order.map((s: { pdvId: string }) => s.pdvId)).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("não grava nada: sem Revisão nova, sem mudar a ordem das paradas", async () => {
    addLine();
    addRoute("rt1", future, ["a", "d", "b", "e", "c"]);
    const before = writes();
    await suggest("rt1");
    expect(writes()).toBe(before);
    expect(revisionRows("rt1")).toHaveLength(1);
  });

  it("parada sem coordenada mantém a posição e vem avisada", async () => {
    addLine();
    addPdv("m", null, null);
    addRoute("rt1", future, ["a", "m", "d", "b", "e", "c"]);
    const body = (await suggest("rt1")).json;
    expect(body.suggested).toBe(true);
    expect(body.proposed.order.map((s: { pdvId: string }) => s.pdvId)).toEqual(["a", "m", "b", "c", "d", "e"]);
    expect(body.partial).toBe(true);
    expect(body.missing).toEqual([{ pdvId: "m", name: "Loja m" }]);
  });

  it("mais de 40 paradas: não sugere e diz o motivo", async () => {
    const ids = Array.from({ length: 41 }, (_, index) => `s${index}`);
    ids.forEach((id, index) => addPdv(id, -23 - (index % 6) * 0.02, -46.6 - index * 0.01));
    addRoute("rt1", future, ids);
    const body = (await suggest("rt1")).json;
    expect(body.suggested).toBe(false);
    expect(body.reason).toBe("A Rota tem mais de 40 paradas: o Planejador só sugere ordem até 40");
  });

  it("Rota de dia fechado: mostra a sugestão, mas não deixa aplicar", async () => {
    addLine();
    addRoute("rt1", yesterday, ["a", "d", "b", "e", "c"]);
    const body = (await suggest("rt1")).json;
    expect(body.suggested).toBe(true);
    expect(body.canApply).toBe(false);
    expect(body.applyBlockedReason).toBe("Dia fechado: só dá para aplicar a ordem em Rota de hoje em diante");
  });

  it("Promotor sem Região: não deixa aplicar", async () => {
    addLine();
    // O banco não deixa montar a Rota de quem não tem Região: a Região sai depois (Promotor desligado da Região).
    addRoute("rt1", future, ["a", "d", "b", "e", "c"]);
    db().prepare("UPDATE users SET region_id=NULL WHERE id=?").run(promoter.id);
    const body = (await suggest("rt1")).json;
    expect(body.canApply).toBe(false);
    expect(body.applyBlockedReason).toBe("O Promotor da Rota não tem Região ativa");
  });

  it("só o Admin: visitante 401; Admin terceiro, Supervisor, Diretoria e Promotor 403", async () => {
    addLine();
    addRoute("rt1", future, ["a", "d", "b", "e", "c"]);
    expect((await suggest("rt1", null)).status).toBe(401);
    for (const user of [third, supervisor, diretoria, promoter]) expect((await suggest("rt1", user)).status, user.role).toBe(403);
  });

  it("Rota inexistente ou apagada responde 404", async () => {
    addLine();
    addRoute("rt1", future, ["a", "b"]);
    expect((await suggest("nao-existe")).status).toBe(404);
    db().prepare("UPDATE routes SET deleted_at=datetime('now') WHERE id='rt1'").run();
    expect((await suggest("rt1")).status).toBe(404);
  });

  it("Rota de outra Empresa responde 404 igual à inexistente, e a sessão do outro Admin só vê a dele", async () => {
    addLine();
    addRoute("rt1", future, ["a", "d", "b", "e", "c"]);
    const other = addSecondCompany(h, "c2");
    other.db.sqlite.exec(`INSERT INTO pdvs(id,company_id,name,clifor,latitude,longitude) VALUES ('q1','c2','Alheia 1','1',-20,-40),('q2','c2','Alheia 2','2',-20.1,-40.1),('q3','c2','Alheia 3','3',-20.2,-40.2);
      INSERT INTO routes(id,company_id,promoter_id,route_date,created_by) VALUES ('rt-c2','c2','${other.userId}','${future}','${other.userId}');
      INSERT INTO route_stops(id,route_id,pdv_id,order_index) VALUES ('s1','rt-c2','q1',1),('s2','rt-c2','q3',2),('s3','rt-c2','q2',3);`);
    snapshotRevision(other.db.sqlite, "rt-c2");
    const foreign = await suggest("rt-c2");
    expect(foreign.status).toBe(404);
    expect(foreign.json).toEqual((await suggest("nao-existe")).json);
    expect((await h.request("/api/route-planner/routes/rt-c2/suggest-order", { method: "POST", token: other.token })).status).toBe(200);
    expect((await h.request("/api/route-planner/routes/rt1/suggest-order", { method: "POST", token: other.token })).status).toBe(404);
  });

  it("não traz hora, salário, custo por Visita nem ranking (ADR 0007)", async () => {
    addLine();
    addRoute("rt1", future, ["a", "d", "b", "e", "c"]);
    const text = JSON.stringify((await suggest("rt1")).json).toLowerCase();
    for (const forbidden of ["hora", "salario", "salário", "ranking", "pervisit"]) expect(text).not.toContain(forbidden);
  });
});

describe("aplicar na Rota (PUT /routes/:id/stops com origin 'planner')", () => {
  it("gera a Revisão com o Admin como autor e a origem 'planner', na ordem sugerida", async () => {
    addLine();
    addRoute("rt1", future, ["a", "d", "b", "e", "c"]);
    const proposed = (await suggest("rt1")).json.proposed.order.map((s: { pdvId: string }) => s.pdvId);
    const response = await apply("rt1", proposed, "planner");
    expect(response.status).toBe(200);
    expect(response.json).toMatchObject({ ok: true, changed: true });
    const revisions = revisionRows("rt1");
    expect(revisions).toHaveLength(2);
    expect(revisions[1]).toMatchObject({ revision_number: 2, source: "planner", created_by: admin.id });
    expect(JSON.parse(revisions[1].stops_json)).toEqual(["a", "b", "c", "d", "e"]);
    // depois de aplicar, a Rota já é a mais curta
    expect((await suggest("rt1")).json.suggested).toBe(false);
  });

  it("o histórico mostra a origem como 'Planejador de Rotas'", async () => {
    addLine();
    addRoute("rt1", future, ["a", "d", "b", "e", "c"]);
    await apply("rt1", ["a", "b", "c", "d", "e"], "planner");
    const history = await h.request("/api/routes/rt1/revisions", { token: admin.token });
    expect(history.json.revisions.at(-1)).toMatchObject({ source: "planner", sourceLabel: "Planejador de Rotas", authorName: "Admin Um" });
  });

  it("sem 'origin' continua sendo edição manual", async () => {
    addLine();
    addRoute("rt1", future, ["a", "d", "b", "e", "c"]);
    await apply("rt1", ["a", "b", "c", "d", "e"]);
    expect(revisionRows("rt1")[1].source).toBe("manual_edit");
  });

  it("'origin' desconhecido é recusado e não grava", async () => {
    addLine();
    addRoute("rt1", future, ["a", "d", "b", "e", "c"]);
    const before = writes();
    for (const origin of ["import", "outra", 7, null]) {
      const response = await apply("rt1", ["a", "b", "c", "d", "e"], origin);
      expect(response.status, String(origin)).toBe(400);
    }
    expect(writes()).toBe(before);
  });

  it("Rota de dia fechado recusa aplicar, mesmo com 'planner'", async () => {
    addLine();
    addRoute("rt1", yesterday, ["a", "d", "b", "e", "c"]);
    const response = await apply("rt1", ["a", "b", "c", "d", "e"], "planner");
    expect(response.status).toBe(409);
    expect(response.json.code).toBe("route_day_closed");
    expect(revisionRows("rt1")).toHaveLength(1);
  });
});
