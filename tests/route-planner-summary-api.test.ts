import { beforeEach, describe, expect, it } from "vitest";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";
import { addSecondCompany } from "./import-harness";
import { snapshotRevision } from "./route-seed";
import { haversineMeters } from "../src/gps-points";

/**
 * Resumo do período do Planejador (spec agentes-planejador-de-rotas, ficha 03), pelo Worker real:
 * Rotas fechadas separadas das planejadas, km por Classe, Classe C acima da Frequência, completude. Só o Admin; tudo "estimativa".
 */
let h: AppHarness;
let admin: TestUser;
let third: TestUser;
let supervisor: TestUser;
let diretoria: TestUser;
let ana: TestUser;
let bia: TestUser;

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const D3 = day(-3);
const FROM = day(-30);
const TO = day(2);
const db = () => h.company.sqlite;
const summary = (query: Record<string, string> = {}, user: TestUser | null = admin) =>
  h.request("/api/route-planner/summary", { token: user?.token, query: { from: FROM, to: TO, ...query } });

const P1: [number, number] = [-23.55, -46.63];
const P2: [number, number] = [-23.56, -46.64];
const P3: [number, number] = [-23.57, -46.65];
const leg = (a: [number, number], b: [number, number]) => haversineMeters(a, b) * 1.3;
const km = (meters: number) => Math.round(meters / 100) / 10;

function addRoute(routeId: string, date: string, pdvs: string[], promoter = ana) {
  db().prepare("INSERT INTO routes(id,company_id,promoter_id,route_date,created_by) VALUES (?,?,?,?,?)").run(routeId, "c1", promoter.id, date, admin.id);
  pdvs.forEach((pdvId, index) => db().prepare("INSERT INTO route_stops(id,route_id,pdv_id,order_index) VALUES (?,?,?,?)").run(`${routeId}-${pdvId}`, routeId, pdvId, index + 1));
  snapshotRevision(db(), routeId);
}
function addVisit(id: string, pdvId: string, date: string, promoter = ana, status = "COMPLETED") {
  db().prepare(`INSERT INTO visits(id,company_id,promoter_id,pdv_id,status,started_at,local_date,time_zone)
    VALUES (?,?,?,?,?,?,?,'America/Sao_Paulo')`).run(id, "c1", promoter.id, pdvId, status, `${date} 14:00:00`, date);
}

beforeEach(() => {
  h = createAppHarness("c1");
  h.addRegion("r1");
  h.addRegion("r2");
  admin = h.addUser({ id: "adm", role: "admin", username: "Admin Um" });
  third = h.addUser({ role: "admin_terceiro", username: "Admin Terceiro" });
  supervisor = h.addUser({ role: "supervisor", regionId: "r1" });
  diretoria = h.addUser({ role: "diretoria", username: "Diretoria Um" });
  ana = h.addUser({ role: "promotor", regionId: "r1", username: "Ana" });
  bia = h.addUser({ role: "promotor", regionId: "r2", username: "Bia" });
  db().exec(`INSERT INTO pdvs(id,company_id,name,clifor,region_id,pdv_class,latitude,longitude) VALUES
    ('p1','c1','Loja A1','1','r1','A',${P1[0]},${P1[1]}),
    ('p2','c1','Loja C2','2','r1','C',${P2[0]},${P2[1]}),
    ('p3','c1','Loja C3','3','r1','C',${P3[0]},${P3[1]}),
    ('p4','c1','Loja B4 sem coordenada','4','r1','B',NULL,NULL),
    ('q1','c1','Loja R2','5','r2','C',${P1[0]},${P1[1]}),
    ('q2','c1','Loja R2 b','6','r2','C',${P2[0]},${P2[1]})`);
  db().prepare("UPDATE pdvs SET active=0 WHERE id='q2'").run();
});

describe("Rotas fechadas e planejadas", () => {
  beforeEach(() => {
    addRoute("closed1", D3, ["p1", "p2", "p3"]);
    addRoute("planned1", day(1), ["p1", "p2"]);
    addVisit("v1", "p1", D3); addVisit("v2", "p2", D3); addVisit("v3", "p3", D3);
  });

  it("separa as Rotas fechadas das planejadas (hoje em diante) e rotula 'estimativa'", async () => {
    const response = await summary();
    expect(response.status).toBe(200);
    const body = response.json;
    expect(body.source).toBe("estimativa");
    expect(Number.isNaN(Date.parse(body.calculatedAt))).toBe(false);
    expect(body.period).toEqual({ from: FROM, to: TO });
    expect(body.closed.routes).toBe(1);
    expect(body.planned.routes).toBe(1);
    expect(body.closed.km).toBe(km(leg(P1, P2) + leg(P2, P3)));
    expect(body.planned.km).toBe(km(leg(P1, P2)));
    expect(body.closed.completedVisits).toBe(3);
    expect(body.closed.kmPerCompletedVisit).toBe(km((leg(P1, P2) + leg(P2, P3)) / 3));
  });

  it("distribui km e Visitas completas por Classe (km vai para o PDV de chegada)", async () => {
    const { byClass } = (await summary()).json.closed;
    expect(byClass.A).toEqual({ km: 0, completedVisits: 1 });
    expect(byClass.B).toEqual({ km: 0, completedVisits: 0 });
    expect(byClass.C).toEqual({ km: km(leg(P1, P2) + leg(P2, P3)), completedVisits: 2 });
  });

  it("Visita não completa e Visita anulada não entram na conta", async () => {
    addVisit("v4", "p1", day(-4), ana, "INCOMPLETE");
    addVisit("v5", "p1", day(-5));
    db().prepare("UPDATE visits SET annulled_at=datetime('now') WHERE id='v5'").run();
    expect((await summary()).json.closed.completedVisits).toBe(3);
  });

  it("Rota planejada nunca soma nas Visitas nem na Rota fechada", async () => {
    const body = (await summary({ from: day(1), to: day(2) })).json;
    expect(body.closed.routes).toBe(0);
    expect(body.closed.km).toBeNull();
    expect(body.planned.routes).toBe(1);
  });

  it("sem parâmetros de combustível: mostra km e o aviso; com parâmetros: litros e centavos inteiros", async () => {
    const without = (await summary()).json;
    expect(without.closed.fuel).toBeNull();
    expect(without.fuelNotice).toBe("combustível não calculado: cadastre preço e consumo");
    db().prepare("INSERT INTO route_cost_settings(company_id,fuel_price_cents,km_per_liter_tenths,updated_by) VALUES ('c1',619,115,?)").run(admin.id);
    const total = leg(P1, P2) + leg(P2, P3);
    const withFuel = (await summary()).json;
    expect(withFuel.fuelNotice).toBeNull();
    expect(withFuel.closed.fuel).toEqual({ millilitres: Math.round((total * 10) / 115), costCents: Math.round((total * 619) / (100 * 115)) });
    expect(withFuel.planned.fuel.costCents).toBe(Math.round((leg(P1, P2) * 619) / (100 * 115)));
  });

  it("PDV sem coordenada: resultado parcial e a conta das paradas de fora", async () => {
    addRoute("closed2", day(-4), ["p1", "p4", "p2"]);
    const body = (await summary()).json;
    expect(body.closed.partial).toBe(true);
    expect(body.closed.missingStops).toBe(1);
    expect(body.closed.routes).toBe(2);
  });

  it("Dia sem Rota (última revisão day_off) não conta como Rota", async () => {
    addRoute("off1", day(-5), ["p1"]);
    db().prepare(`INSERT INTO route_revisions(id,company_id,route_id,revision_number,source,stops_json,created_by) VALUES ('off-r2','c1','off1',2,'day_off','[]',?)`).run(admin.id);
    expect((await summary()).json.closed.routes).toBe(1);
  });

  it("Rota apagada não conta", async () => {
    db().prepare("UPDATE routes SET deleted_at=datetime('now') WHERE id='closed1'").run();
    expect((await summary()).json.closed.routes).toBe(0);
  });

  it("não grava nada", async () => {
    const count = () => (db().prepare("SELECT (SELECT COUNT(*) FROM route_revisions)+(SELECT COUNT(*) FROM visits)+(SELECT COUNT(*) FROM routes) AS n").get() as { n: number }).n;
    const before = count();
    await summary();
    expect(count()).toBe(before);
  });
});

describe("filtros", () => {
  beforeEach(() => {
    addRoute("ra", D3, ["p1", "p2"], ana);
    addRoute("rb", D3, ["q1"], bia);
    addVisit("va", "p1", D3, ana);
    addVisit("vb", "q1", D3, bia);
  });

  it("sem filtro soma a Empresa; com regionId, só a Região; com promoterId, só o Promotor", async () => {
    expect((await summary()).json.closed.routes).toBe(2);
    expect((await summary({ regionId: "r1" })).json.closed.routes).toBe(1);
    const byPromoter = (await summary({ promoterId: bia.id })).json;
    expect(byPromoter.closed.routes).toBe(1);
    expect(byPromoter.closed.completedVisits).toBe(1);
    expect(byPromoter.filters).toEqual({ regionId: null, promoterId: bia.id });
  });

  it("Região ou Promotor de outra Empresa ou inexistente: 404", async () => {
    expect((await summary({ regionId: "nao-existe" })).status).toBe(404);
    expect((await summary({ promoterId: "nao-existe" })).status).toBe(404);
    expect((await summary({ promoterId: admin.id })).status).toBe(404); // só Promotor
  });
});

describe("Classe C acima da Frequência", () => {
  beforeEach(() => {
    addVisit("c1", "p2", day(-20)); addVisit("c2", "p2", day(-10)); addVisit("c3", "p2", day(-3));
    addVisit("a1", "p1", day(-6)); addVisit("a2", "p1", day(-5)); // Classe A: não entra aqui
  });

  it("com a Frequência padrão (30 dias): os dois retornos curtos do PDV aparecem", async () => {
    const result = (await summary()).json.classCAboveFrequency;
    expect(result.limitDays).toBe(30);
    expect(result.totalPdvs).toBe(1);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({ pdvId: "p2", name: "Loja C2", count: 2 });
    expect(result.items[0].occurrences.map((item: { daysBetween: number }) => item.daysBetween).sort((a: number, b: number) => a - b)).toEqual([7, 10]);
  });

  it("com a Frequência da própria Empresa: 8 dias pega só o intervalo de 7; 5 dias não pega nenhum", async () => {
    db().prepare("INSERT INTO frequency_settings(company_id,class_a_days,class_b_days,class_c_days) VALUES ('c1',7,14,8)").run();
    const eight = (await summary()).json.classCAboveFrequency;
    expect(eight.limitDays).toBe(8);
    expect(eight.items[0].count).toBe(1);
    db().prepare("UPDATE frequency_settings SET class_c_days=5 WHERE company_id='c1'").run();
    expect((await summary()).json.classCAboveFrequency.items).toEqual([]);
  });

  it("intervalo igual ou maior que a Frequência não aparece (10 e 7 dias, com Frequência de 7)", async () => {
    db().prepare("INSERT INTO frequency_settings(company_id,class_a_days,class_b_days,class_c_days) VALUES ('c1',7,14,7)").run();
    expect((await summary()).json.classCAboveFrequency.items).toEqual([]);
  });

  it("Visita anterior de fora do período conta como a anterior", async () => {
    const body = (await summary({ from: day(-12), to: TO })).json.classCAboveFrequency;
    expect(body.items[0].occurrences.map((item: { previousDate: string }) => item.previousDate)).toContain(day(-20));
  });
});

describe("completude", () => {
  it("3 de 4 PDVs ativos da Região com coordenada, sem combustível: 53%, e diz o que falta", async () => {
    const body = (await summary({ regionId: "r1" })).json.completeness;
    expect(body.percent).toBe(53);
    expect(body.label).toBe("Planejador de Rotas: 53%");
    expect(body.missing).toEqual(["1 de 4 PDVs ativos sem coordenada", "Preço do litro e consumo médio não cadastrados"]);
  });
  it("com combustível cadastrado sobe 30 pontos", async () => {
    db().prepare("INSERT INTO route_cost_settings(company_id,fuel_price_cents,km_per_liter_tenths,updated_by) VALUES ('c1',619,115,?)").run(admin.id);
    expect((await summary({ regionId: "r1" })).json.completeness.percent).toBe(83);
  });
  it("sem filtro, conta todos os PDVs ativos da Empresa (PDV inativo fica de fora)", async () => {
    // ativos: p1,p2,p3,p4,q1 = 5; com coordenada: 4
    expect((await summary()).json.completeness.missing[0]).toBe("1 de 5 PDVs ativos sem coordenada");
  });
  it("100% quando todos têm coordenada e há combustível", async () => {
    db().prepare("UPDATE pdvs SET latitude=-23.5,longitude=-46.6 WHERE latitude IS NULL").run();
    db().prepare("INSERT INTO route_cost_settings(company_id,fuel_price_cents,km_per_liter_tenths,updated_by) VALUES ('c1',619,115,?)").run(admin.id);
    const body = (await summary()).json.completeness;
    expect(body.percent).toBe(100);
    expect(body.missing).toEqual([]);
  });
});

describe("regras do pedido", () => {
  beforeEach(() => { addRoute("ra", D3, ["p1", "p2"]); addVisit("va", "p1", D3); });

  it("o retorno é dito 'pela Classe' e não há retorno financeiro nem venda", async () => {
    const body = (await summary()).json;
    expect(body.returnBasis).toBe("Retorno pela Classe, sem venda no sistema");
    const text = JSON.stringify(body).toLowerCase();
    for (const forbidden of ["revenue", "faturamento", "lucro", "roi"]) expect(text).not.toContain(forbidden);
  });
  it("sem ranking de Promotores, sem hora, salário nem custo por Visita (ADR 0007)", async () => {
    const body = (await summary()).json;
    expect(Object.keys(body).sort()).toEqual(["calculatedAt", "classCAboveFrequency", "closed", "completeness", "filters", "fuelNotice", "period", "planned", "returnBasis", "source"]);
    const text = JSON.stringify(body).toLowerCase();
    for (const forbidden of ["ranking", "salário", "salario", "hora", "promoters"]) expect(text).not.toContain(forbidden);
  });
});

describe("período", () => {
  it("recusa mais de 92 dias, data inexistente, ausente e invertida (400)", async () => {
    expect((await summary({ from: day(-93), to: day(0) })).status).toBe(400);
    expect((await summary({ from: "2026-02-30", to: "2026-03-10" })).status).toBe(400);
    expect((await summary({ from: "", to: "" })).status).toBe(400);
    expect((await summary({ from: day(2), to: day(-2) })).status).toBe(400);
  });
  it("aceita exatamente 92 dias", async () => {
    expect((await summary({ from: day(-91), to: day(0) })).status).toBe(200);
  });
});

describe("permissões e isolamento", () => {
  it("só o Admin: visitante 401; Admin terceiro, Supervisor, Diretoria e Promotor 403", async () => {
    expect((await summary({}, null)).status).toBe(401);
    for (const user of [third, supervisor, diretoria, ana]) expect((await summary({}, user)).status, user.role).toBe(403);
  });

  it("nunca soma dado de outra Empresa", async () => {
    addRoute("ra", D3, ["p1", "p2"]);
    addVisit("va", "p1", D3);
    const other = addSecondCompany(h, "c2");
    other.db.sqlite.exec(`INSERT INTO pdvs(id,company_id,name,clifor,latitude,longitude) VALUES ('x1','c2','Alheia 1','1',-20,-40),('x2','c2','Alheia 2','2',-20.5,-40.5);
      INSERT INTO routes(id,company_id,promoter_id,route_date,created_by) VALUES ('rx','c2','${other.userId}','${D3}','${other.userId}');
      INSERT INTO route_stops(id,route_id,pdv_id,order_index) VALUES ('sx1','rx','x1',1),('sx2','rx','x2',2);`);
    snapshotRevision(other.db.sqlite, "rx");
    const mine = (await summary()).json;
    expect(mine.closed.routes).toBe(1);
    const theirs = await h.request("/api/route-planner/summary", { token: other.token, query: { from: FROM, to: TO } });
    expect(theirs.status).toBe(200);
    // o Promotor da outra Empresa não tem Região, então o dia dele não tem corte e a Rota fica "planejada" (mesma regra da Cobertura)
    expect(theirs.json.closed.routes).toBe(0);
    expect(theirs.json.planned.routes).toBe(1);
    expect(theirs.json.planned.km).not.toBe(mine.closed.km);
    expect(theirs.json.completeness.missing).toContain("Preço do litro e consumo médio não cadastrados");
    // região da outra Empresa pelo id dela, pedida por mim: 404
    expect((await summary({ regionId: "r-de-outra" })).status).toBe(404);
  });
});
