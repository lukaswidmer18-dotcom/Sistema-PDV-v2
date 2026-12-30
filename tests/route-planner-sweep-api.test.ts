import { beforeEach, describe, expect, it } from "vitest";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";
import { snapshotRevision } from "./route-seed";

/**
 * Varredura das Rotas de um dia (spec agentes-planejador-de-rotas, ficha 03), pelo Worker real: o que precisa de atenção
 * em cada Rota, em ordem alfabética. Sem km total por Promotor e sem ordenação por número (ADR 0007). Só o Admin.
 */
let h: AppHarness;
let admin: TestUser;
let supervisor: TestUser;
let ana: TestUser;
let bia: TestUser;
let caio: TestUser;

const DAY = "2027-01-04";
const db = () => h.company.sqlite;
const sweep = (date = DAY, user: TestUser | null = admin) => h.request("/api/route-planner/sweep", { token: user?.token, query: { date } });

function addRoute(routeId: string, pdvs: string[], promoter: TestUser) {
  db().prepare("INSERT INTO routes(id,company_id,promoter_id,route_date,created_by) VALUES (?,?,?,?,?)").run(routeId, "c1", promoter.id, DAY, admin.id);
  pdvs.forEach((pdvId, index) => db().prepare("INSERT INTO route_stops(id,route_id,pdv_id,order_index) VALUES (?,?,?,?)").run(`${routeId}-${pdvId}`, routeId, pdvId, index + 1));
  snapshotRevision(db(), routeId);
}

beforeEach(() => {
  h = createAppHarness("c1");
  h.addRegion("r1");
  admin = h.addUser({ id: "adm", role: "admin", username: "Admin Um" });
  supervisor = h.addUser({ role: "supervisor", regionId: "r1" });
  caio = h.addUser({ role: "promotor", regionId: "r1", username: "Caio" });
  bia = h.addUser({ role: "promotor", regionId: "r1", username: "Bia" });
  ana = h.addUser({ role: "promotor_terceiro", regionId: "r1", username: "Ana" });
  // Em linha: n1 — n2 — n3 perto uns dos outros; "longe" fica a dezenas de km.
  db().exec(`INSERT INTO pdvs(id,company_id,name,clifor,region_id,pdv_class,latitude,longitude) VALUES
    ('n1','c1','Loja N1','1','r1','A',-23.55,-46.63),
    ('n2','c1','Loja N2','2','r1','C',-23.56,-46.64),
    ('n3','c1','Loja N3','3','r1','C',-23.57,-46.65),
    ('n4','c1','Loja N4','6','r1','C',-23.58,-46.66),
    ('far','c1','Loja Longe','4','r1','B',-23.90,-46.95),
    ('blind','c1','Loja sem coordenada','5','r1','B',NULL,NULL)`);
});

describe("varredura do dia", () => {
  it("lista as Rotas em ordem alfabética do Promotor, com o que precisa de atenção e sem km total", async () => {
    addRoute("rb", ["n1", "n2", "far", "n3", "n4", "blind"], bia);
    addRoute("ra", ["n1", "n2", "n3"], ana);
    const response = await sweep();

    expect(response.status).toBe(200);
    const body = response.json;
    expect(body.date).toBe(DAY);
    expect(body.source).toBe("estimativa");
    expect(body.routes.map((route: { name: string }) => route.name)).toEqual(["Ana", "Bia"]);
    const [first, second] = body.routes;
    expect(first).toEqual({ promoterId: ana.id, name: "Ana", routeId: "ra", stops: 3, missingCoordinates: [], outOfWay: [], savableKm: null, missingTransport: true });
    expect(second.missingCoordinates).toEqual(["Loja sem coordenada"]);
    expect(second.outOfWay.map((stop: { name: string }) => stop.name)).toEqual(["Loja Longe"]);
    expect(second.savableKm).toBeGreaterThan(0);
    expect(JSON.stringify(body)).not.toMatch(/totalKm|"km"/);
  });

  it("diz quem está ativo e sem Rota no dia, e quem já tem transporte não fica marcado", async () => {
    addRoute("ra", ["n1", "n2"], ana);
    await h.request(`/api/route-planner/promoters/${ana.id}/transport`, { method: "PUT", token: admin.token, body: { mode: "a_pe" } });
    const body = (await sweep()).json;
    expect(body.routes[0].missingTransport).toBe(false);
    expect(body.withoutRoute).toEqual(["Bia", "Caio"]);
  });

  it("Promotor desativado sem Rota não aparece", async () => {
    db().prepare("UPDATE users SET active=0 WHERE id=?").run(caio.id);
    expect((await sweep()).json.withoutRoute).toEqual(["Ana", "Bia"]);
  });

  it("quem está em Dia sem Rota não é apontado como esquecido; marca removida antes do dia não vale", async () => {
    db().exec(`INSERT INTO route_day_offs(id,company_id,scope,promoter_id,start_date,end_date,created_by)
        VALUES ('m1','c1','promoter','${bia.id}','${DAY}','${DAY}','adm');
      INSERT INTO route_day_offs(id,company_id,scope,promoter_id,start_date,end_date,created_by,removed_at,removed_by,removed_from)
        VALUES ('m2','c1','promoter','${caio.id}','${DAY}','${DAY}','adm',datetime('now'),'adm','${DAY}');`);
    const body = (await sweep()).json;
    expect(body.dayOff).toEqual(["Bia"]);
    expect(body.withoutRoute).toEqual(["Ana", "Caio"]);
  });

  it("Rota de outra Empresa não entra", async () => {
    db().exec(`INSERT INTO companies(id,name) VALUES ('c2','Outra');
      INSERT INTO users(id,company_id,username,username_key,password_hash,role) VALUES ('z','c2','Zeca','zeca','x','promotor');
      INSERT INTO routes(id,company_id,promoter_id,route_date,created_by) VALUES ('rz','c2','z','${DAY}','z');`);
    expect(JSON.stringify((await sweep()).json)).not.toContain("Zeca");
  });

  it("só o Admin; data inválida é recusada", async () => {
    expect((await sweep(DAY, null)).status).toBe(401);
    expect((await sweep(DAY, supervisor)).status).toBe(403);
    expect((await sweep("2027-02-30")).status).toBe(400);
  });
});
