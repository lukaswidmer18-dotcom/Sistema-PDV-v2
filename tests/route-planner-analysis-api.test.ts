import { beforeEach, describe, expect, it } from "vitest";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";
import { addSecondCompany } from "./import-harness";
import { deliverRevision, snapshotRevision } from "./route-seed";
import { haversineMeters } from "../src/gps-points";

/**
 * Análise de uma Rota pelo Planejador (spec agentes-planejador-de-rotas, ficha 02), pelo Worker real:
 * km perna a perna e combustível estimados, na Revisão vigente (Rota fechada: a entregue). Só o Admin; tudo rotulado "estimativa".
 */
let h: AppHarness;
let admin: TestUser;
let third: TestUser;
let supervisor: TestUser;
let diretoria: TestUser;
let promoter: TestUser;
let future: string;
let yesterday: string;

const analysis = (routeId: string, user: TestUser | null = admin) => h.request(`/api/route-planner/routes/${routeId}/analysis`, { token: user?.token });
const db = () => h.company.sqlite;

function dayShift(days: number) {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

function addRoute(routeId: string, date: string, pdvs: string[], promoterId = promoter.id) {
  db().prepare("INSERT INTO routes(id,company_id,promoter_id,route_date,created_by) VALUES (?,?,?,?,?)").run(routeId, "c1", promoterId, date, admin.id);
  pdvs.forEach((pdvId, index) => db().prepare("INSERT INTO route_stops(id,route_id,pdv_id,order_index) VALUES (?,?,?,?)").run(`${routeId}-${pdvId}`, routeId, pdvId, index + 1));
  snapshotRevision(db(), routeId);
}

const straight = (a: [number, number], b: [number, number]) => haversineMeters(a, b) * 1.3;
const P1: [number, number] = [-23.55, -46.63];
const P2: [number, number] = [-23.56, -46.64];
const P3: [number, number] = [-23.57, -46.65];
const km = (meters: number) => Math.round(meters / 100) / 10;

beforeEach(() => {
  h = createAppHarness("c1");
  h.addRegion("r1");
  admin = h.addUser({ id: "adm", role: "admin", username: "Admin Um" });
  third = h.addUser({ role: "admin_terceiro", username: "Admin Terceiro" });
  supervisor = h.addUser({ role: "supervisor", regionId: "r1" });
  diretoria = h.addUser({ role: "diretoria", username: "Diretoria Um" });
  promoter = h.addUser({ role: "promotor", regionId: "r1", username: "Promotor Um" });
  future = dayShift(1);
  yesterday = dayShift(-3);
  db().exec(`INSERT INTO pdvs(id,company_id,name,clifor,region_id,latitude,longitude) VALUES
    ('p1','c1','Loja Um','1','r1',${P1[0]},${P1[1]}),
    ('p2','c1','Loja Dois','2','r1',${P2[0]},${P2[1]}),
    ('p3','c1','Loja Três','3','r1',${P3[0]},${P3[1]}),
    ('p4','c1','Loja Sem Coordenada','4','r1',NULL,NULL),
    ('p5','c1','Outra Sem Coordenada','5','r1',NULL,NULL)`);
});

describe("análise", () => {
  it("devolve pernas, km, origem 'estimativa' e a data do cálculo", async () => {
    addRoute("rt1", future, ["p1", "p2", "p3"]);
    const response = await analysis("rt1");
    expect(response.status).toBe(200);
    const body = response.json;
    expect(body.source).toBe("estimativa");
    expect(Number.isNaN(Date.parse(body.calculatedAt))).toBe(false);
    expect(body.route).toMatchObject({ id: "rt1", routeDate: future, promoterId: promoter.id, promoterName: "Promotor Um" });
    expect(body.legs).toHaveLength(2);
    expect(body.legs[0]).toMatchObject({ fromPdvId: "p1", toPdvId: "p2", fromName: "Loja Um", toName: "Loja Dois", km: km(straight(P1, P2)) });
    expect(body.legs[1]).toMatchObject({ fromPdvId: "p2", toPdvId: "p3", km: km(straight(P2, P3)) });
    expect(body.totalKm).toBe(km(straight(P1, P2) + straight(P2, P3)));
    expect(body.partial).toBe(false);
    expect(body.missing).toEqual([]);
    expect(body.reason).toBeNull();
  });

  it("sem transporte do Promotor nem padrão da Empresa: mostra o km e avisa que o transporte não foi cadastrado", async () => {
    addRoute("rt1", future, ["p1", "p2"]);
    const body = (await analysis("rt1")).json;
    expect(body.fuel).toBeNull();
    expect(body.fare).toBeNull();
    expect(body.costNotice).toMatch(/^transporte do Promotor não cadastrado/);
    expect(body.transport).toEqual({ mode: null, label: null, basis: null });
    expect(body.totalKm).toBeGreaterThan(0);
  });

  it("com o padrão da Empresa (ficha 01) e Promotor sem transporte: combustível em litros e centavos inteiros, arredondado uma vez", async () => {
    addRoute("rt1", future, ["p1", "p2", "p3"]);
    db().prepare("INSERT INTO route_cost_settings(company_id,fuel_price_cents,km_per_liter_tenths,updated_by) VALUES ('c1',619,115,?)").run(admin.id);
    const total = straight(P1, P2) + straight(P2, P3);
    const body = (await analysis("rt1")).json;
    expect(body.costNotice).toBeNull();
    expect(body.transport).toEqual({ mode: null, label: null, basis: "empresa" });
    expect(body.fuel).toEqual({ millilitres: Math.round((total * 10) / 115), costCents: Math.round((total * 619) / (100 * 115)) });
    expect(Number.isInteger(body.fuel.costCents)).toBe(true);
  });

  describe("transporte do Promotor (ficha 08)", () => {
    const setTransport = (mode: string, extra: Record<string, unknown> = {}) => {
      const row = { fuel_type: null, km_per_liter_tenths: null, fuel_price_cents: null, fare_cents: null, ...extra };
      db().prepare(`INSERT INTO promoter_transport(company_id,user_id,mode,fuel_type,km_per_liter_tenths,fuel_price_cents,fare_cents,updated_by) VALUES ('c1',?,?,?,?,?,?,?)`)
        .run(promoter.id, mode, row.fuel_type, row.km_per_liter_tenths, row.fuel_price_cents, row.fare_cents, admin.id);
    };
    const CAR = { fuel_type: "gasolina", km_per_liter_tenths: 115, fuel_price_cents: 619 };

    it("carro: combustível pelo consumo e preço do Promotor, mesmo com padrão da Empresa diferente", async () => {
      addRoute("rt1", future, ["p1", "p2", "p3"]);
      db().prepare("INSERT INTO route_cost_settings(company_id,fuel_price_cents,km_per_liter_tenths,updated_by) VALUES ('c1',100,100,?)").run(admin.id);
      setTransport("carro", CAR);
      const total = straight(P1, P2) + straight(P2, P3);
      const body = (await analysis("rt1")).json;
      expect(body.transport).toEqual({ mode: "carro", label: "Carro", basis: "promotor" });
      expect(body.fuel).toEqual({ millilitres: Math.round((total * 10) / 115), costCents: Math.round((total * 619) / (100 * 115)) });
      expect(body.fare).toBeNull();
      expect(body.costNotice).toBeNull();
    });
    it("moto também gasta combustível, com o consumo da moto", async () => {
      addRoute("rt1", future, ["p1", "p2"]);
      setTransport("moto", { ...CAR, km_per_liter_tenths: 300 });
      const total = straight(P1, P2);
      const body = (await analysis("rt1")).json;
      expect(body.transport).toMatchObject({ mode: "moto", basis: "promotor" });
      expect(body.fuel).toEqual({ millilitres: Math.round((total * 10) / 300), costCents: Math.round((total * 619) / (100 * 300)) });
    });
    it("transporte público: uma passagem por perna (3 PDVs, 2 passagens), sem combustível", async () => {
      addRoute("rt1", future, ["p1", "p2", "p3"]);
      setTransport("transporte_publico", { fare_cents: 550 });
      const body = (await analysis("rt1")).json;
      expect(body.transport).toEqual({ mode: "transporte_publico", label: "Transporte público", basis: "promotor" });
      expect(body.fare).toEqual({ fareCents: 550, legs: 2, costCents: 1100 });
      expect(body.fuel).toBeNull();
      expect(body.costNotice).toBeNull();
    });
    it("a pé: mostra o km, não calcula custo e diz por quê", async () => {
      addRoute("rt1", future, ["p1", "p2", "p3"]);
      setTransport("a_pe");
      const body = (await analysis("rt1")).json;
      expect(body.totalKm).toBeGreaterThan(0);
      expect(body.fuel).toBeNull();
      expect(body.fare).toBeNull();
      expect(body.transport).toEqual({ mode: "a_pe", label: "A pé", basis: "promotor" });
      expect(body.costNotice).toBe("a pé: sem custo de deslocamento");
    });
    it("não se aplica: mostra o km, não calcula custo, não usa o padrão da Empresa e diz por quê", async () => {
      addRoute("rt1", future, ["p1", "p2", "p3"]);
      db().prepare("INSERT INTO route_cost_settings(company_id,fuel_price_cents,km_per_liter_tenths,updated_by) VALUES ('c1',600,100,?)").run(admin.id);
      setTransport("nao_se_aplica");
      const body = (await analysis("rt1")).json;
      expect(body.totalKm).toBeGreaterThan(0);
      expect(body.fuel).toBeNull();
      expect(body.fare).toBeNull();
      expect(body.transport).toEqual({ mode: "nao_se_aplica", label: "Não se aplica", basis: "promotor" });
      expect(body.costNotice).toBe("transporte não se aplica a este Promotor: sem custo de deslocamento");
    });
    it("parada sem coordenada: a passagem conta todos os trechos entre as paradas, mesmo os de fora do km", async () => {
      addRoute("rt1", future, ["p1", "p4", "p2", "p3"]);
      setTransport("transporte_publico", { fare_cents: 550 });
      const body = (await analysis("rt1")).json;
      expect(body.partial).toBe(true);
      expect(body.legs).toHaveLength(2);
      expect(body.fare).toEqual({ fareCents: 550, legs: 3, costCents: 1650 });
    });
    it("sem distância calculável, o transporte público ainda tem passagem (ônibus não depende de coordenada)", async () => {
      addRoute("rt1", future, ["p4", "p5"]);
      setTransport("transporte_publico", { fare_cents: 550 });
      const body = (await analysis("rt1")).json;
      expect(body.totalKm).toBeNull();
      expect(body.fare).toEqual({ fareCents: 550, legs: 1, costCents: 550 });
      expect(body.fuel).toBeNull();
      expect(body.costNotice).toBeNull();
    });
    it("sem distância calculável, quem usa combustível não tem custo nem aviso", async () => {
      addRoute("rt1", future, ["p4", "p5"]);
      setTransport("carro", CAR);
      const body = (await analysis("rt1")).json;
      expect(body.totalKm).toBeNull();
      expect(body.fuel).toBeNull();
      expect(body.fare).toBeNull();
      expect(body.costNotice).toBeNull();
    });
    it("usa o transporte do Promotor da Rota, não o de outro Promotor", async () => {
      const outro = h.addUser({ role: "promotor", regionId: "r1", username: "Outro Promotor" });
      addRoute("rt1", future, ["p1", "p2"]);
      db().prepare("INSERT INTO promoter_transport(company_id,user_id,mode,fare_cents,updated_by) VALUES ('c1',?,'transporte_publico',999,?)").run(outro.id, admin.id);
      const body = (await analysis("rt1")).json;
      expect(body.fare).toBeNull();
      expect(body.transport.mode).toBeNull();
    });
  });

  it("parada sem coordenada sai do cálculo, aparece na lista e o resultado é parcial", async () => {
    addRoute("rt1", future, ["p1", "p4", "p2"]);
    const body = (await analysis("rt1")).json;
    expect(body.partial).toBe(true);
    expect(body.missing).toEqual([{ pdvId: "p4", name: "Loja Sem Coordenada" }]);
    expect(body.legs).toHaveLength(1);
    expect(body.totalKm).toBe(km(straight(P1, P2)));
  });

  it("Rota só com paradas sem coordenada: sem número, com o motivo e a lista", async () => {
    addRoute("rt1", future, ["p4", "p5"]);
    const response = await analysis("rt1");
    expect(response.status).toBe(200);
    expect(response.json.totalKm).toBeNull();
    expect(response.json.fuel).toBeNull();
    expect(response.json.reason).toBe("Nenhuma parada da Rota tem coordenada");
    expect(response.json.missing).toHaveLength(2);
  });

  it("não traz campo de hora, salário, custo por Visita nem ranking (ADR 0007)", async () => {
    addRoute("rt1", future, ["p1", "p2"]);
    const text = JSON.stringify((await analysis("rt1")).json).toLowerCase();
    for (const forbidden of ["hora", "salario", "salário", "ranking", "perVisit", "pervisit"]) expect(text).not.toContain(forbidden.toLowerCase());
  });

  it("não grava nada", async () => {
    addRoute("rt1", future, ["p1", "p2"]);
    const count = () => (db().prepare("SELECT (SELECT COUNT(*) FROM route_revisions)+(SELECT COUNT(*) FROM route_stops)+(SELECT COUNT(*) FROM routes) AS n").get() as { n: number }).n;
    const before = count();
    await analysis("rt1");
    expect(count()).toBe(before);
  });
});

describe("Revisão", () => {
  it("Rota de dia aberto usa a Revisão vigente (a última)", async () => {
    addRoute("rt1", future, ["p1", "p2", "p3"]);
    db().prepare(`INSERT INTO route_revisions(id,company_id,route_id,revision_number,source,stops_json,created_by)
      VALUES ('rev2','c1','rt1',2,'manual_edit',?,?)`).run(JSON.stringify(["p1", "p3"]), admin.id);
    const body = (await analysis("rt1")).json;
    expect(body.revision).toEqual({ number: 2, basis: "vigente" });
    expect(body.legs).toHaveLength(1);
    expect(body.legs[0]).toMatchObject({ fromPdvId: "p1", toPdvId: "p3" });
    expect(body.totalKm).toBe(km(straight(P1, P3)));
  });

  it("Rota fechada com entrega usa a Revisão entregue, não a atual", async () => {
    addRoute("rt1", yesterday, ["p1", "p2", "p3"]);
    deliverRevision(db(), "rt1", 1);
    db().prepare(`INSERT INTO route_revisions(id,company_id,route_id,revision_number,source,stops_json,created_by)
      VALUES ('rev2','c1','rt1',2,'manual_edit',?,?)`).run(JSON.stringify(["p1", "p3"]), admin.id);
    const body = (await analysis("rt1")).json;
    expect(body.revision).toEqual({ number: 1, basis: "entregue" });
    expect(body.legs).toHaveLength(2);
    expect(body.totalKm).toBe(km(straight(P1, P2) + straight(P2, P3)));
  });

  it("Rota fechada sem entrega usa a última Revisão", async () => {
    addRoute("rt1", yesterday, ["p1", "p2"]);
    const body = (await analysis("rt1")).json;
    expect(body.revision).toEqual({ number: 1, basis: "vigente" });
  });

  it("Rota de dia sem Rota (revisão day_off, sem paradas) responde sem número e diz o motivo", async () => {
    addRoute("rt1", future, ["p1", "p2"]);
    db().prepare(`INSERT INTO route_revisions(id,company_id,route_id,revision_number,source,stops_json,created_by)
      VALUES ('rev2','c1','rt1',2,'day_off','[]',?)`).run(admin.id);
    const body = (await analysis("rt1")).json;
    expect(body.totalKm).toBeNull();
    expect(body.reason).toBe("A Rota não tem paradas");
  });
});

describe("permissões e isolamento", () => {
  beforeEach(() => addRoute("rt1", future, ["p1", "p2"]));

  it("só o Admin: visitante 401; Admin terceiro, Supervisor, Diretoria e Promotor 403", async () => {
    expect((await analysis("rt1", null)).status).toBe(401);
    for (const user of [third, supervisor, diretoria, promoter]) expect((await analysis("rt1", user)).status, user.role).toBe(403);
  });

  it("Rota inexistente responde 404", async () => {
    const response = await analysis("nao-existe");
    expect(response.status).toBe(404);
    expect(response.json.error).toBe("Rota não encontrada");
  });

  it("Rota apagada responde 404", async () => {
    db().prepare("UPDATE routes SET deleted_at=datetime('now') WHERE id='rt1'").run();
    expect((await analysis("rt1")).status).toBe(404);
  });

  it("Rota de outra Empresa responde 404, igual à inexistente", async () => {
    const other = addSecondCompany(h, "c2");
    other.db.sqlite.exec(`INSERT INTO pdvs(id,company_id,name,clifor,latitude,longitude) VALUES ('q1','c2','Loja Alheia','1',-20,-40),('q2','c2','Loja Alheia 2','2',-20.1,-40.1);
      INSERT INTO routes(id,company_id,promoter_id,route_date,created_by) VALUES ('rt-c2','c2','${other.userId}','${future}','${other.userId}');
      INSERT INTO route_stops(id,route_id,pdv_id,order_index) VALUES ('s1','rt-c2','q1',1),('s2','rt-c2','q2',2);`);
    snapshotRevision(other.db.sqlite, "rt-c2");
    const foreign = await analysis("rt-c2");
    expect(foreign.status).toBe(404);
    expect(foreign.json).toEqual((await analysis("nao-existe")).json);
    // e o Admin da outra Empresa enxerga a dele
    const own = await h.request("/api/route-planner/routes/rt-c2/analysis", { token: other.token });
    expect(own.status).toBe(200);
    expect(own.json.legs).toHaveLength(1);
    // e não enxerga a da primeira
    expect((await h.request("/api/route-planner/routes/rt1/analysis", { token: other.token })).status).toBe(404);
  });

  it("PDV de outra Empresa dentro da Revisão não entra na análise", async () => {
    db().prepare(`INSERT INTO route_revisions(id,company_id,route_id,revision_number,source,stops_json,created_by)
      VALUES ('rev2','c1','rt1',2,'manual_edit',?,?)`).run(JSON.stringify(["p1", "pdv-de-outra-empresa", "p2"]), admin.id);
    const body = (await analysis("rt1")).json;
    expect(body.legs).toHaveLength(1);
    expect(body.legs[0]).toMatchObject({ fromPdvId: "p1", toPdvId: "p2" });
  });
});
