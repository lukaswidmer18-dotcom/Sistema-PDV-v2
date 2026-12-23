import { beforeEach, describe, expect, it } from "vitest";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";
import { routeStopIsLate, routeStopStatus, visitForStop, type StopRow, type StopVisit } from "../src/route-stop-status";

const row = (patch: Partial<StopRow> = {}): StopRow => ({ route_stop_id: "s1", route_date: "2026-12-14", promoter_id: "u1", pdv_id: "p1", ...patch });
const visit = (patch: Partial<StopVisit> = {}): StopVisit => ({ pdv_id: "p1", status: "COMPLETED", started_at: "2026-12-14 10:00:00", promoter_id: "u1", route_stop_id: "s1", local_date: "2026-12-14", annulled_at: null, ...patch });

describe("situação da parada da Rota (regra pura)", () => {
  it("sem Visita a parada fica Pendente", () => {
    expect(routeStopStatus(row(), [])).toBe("Pendente");
  });

  it("traduz o estado da Visita da própria parada", () => {
    expect(routeStopStatus(row(), [visit({ status: "COMPLETED" })])).toBe("Atendido");
    expect(routeStopStatus(row(), [visit({ status: "IN_PROGRESS" })])).toBe("Em atendimento");
    expect(routeStopStatus(row(), [visit({ status: "NOT_ATTENDED" })])).toBe("Não atendido");
    expect(routeStopStatus(row(), [visit({ status: "INCOMPLETE" })])).toBe("Não atendido");
  });

  it("Visita de outro dia no mesmo PDV não marca a parada de hoje (erro visto na homologação)", () => {
    const old = visit({ route_stop_id: "s-antiga", local_date: "2026-12-11" });
    expect(routeStopStatus(row(), [old])).toBe("Pendente");
    expect(routeStopStatus(row({ route_stop_id: "s-antiga", route_date: "2026-12-11" }), [old])).toBe("Atendido");
  });

  it("Visita de outro Promotor no mesmo PDV e dia não marca a parada", () => {
    expect(routeStopStatus(row(), [visit({ route_stop_id: "s-outra", promoter_id: "u2" })])).toBe("Pendente");
  });

  it("Visita anulada não conta", () => {
    expect(routeStopStatus(row(), [visit({ annulled_at: "2026-12-14 11:00:00" })])).toBe("Pendente");
    const valid = visit({ started_at: "2026-12-14 09:00:00", status: "IN_PROGRESS" });
    expect(routeStopStatus(row(), [visit({ annulled_at: "2026-12-14 11:00:00" }), valid])).toBe("Em atendimento");
  });

  it("com mais de uma Visita na parada vale a primeira da lista (a mais recente)", () => {
    const recent = visit({ status: "COMPLETED", started_at: "2026-12-14 12:00:00" });
    const earlier = visit({ status: "NOT_ATTENDED", started_at: "2026-12-14 09:00:00" });
    expect(visitForStop(row(), [recent, earlier])).toBe(recent);
  });

  it("Visita antiga sem vínculo com a parada vale só no mesmo Promotor, PDV e dia", () => {
    const legacy = visit({ route_stop_id: null });
    expect(routeStopStatus(row(), [legacy])).toBe("Atendido");
    expect(routeStopStatus(row({ route_date: "2026-12-15" }), [legacy])).toBe("Pendente");
    expect(routeStopStatus(row({ promoter_id: "u2" }), [legacy])).toBe("Pendente");
    expect(routeStopStatus(row({ pdv_id: "p2" }), [legacy])).toBe("Pendente");
    expect(routeStopStatus(row(), [visit({ route_stop_id: null, local_date: null })])).toBe("Pendente");
  });

  it("linha da Rota sem identificador de parada não casa com Visita vinculada", () => {
    expect(routeStopStatus(row({ route_stop_id: undefined }), [visit()])).toBe("Pendente");
  });
});

describe("parada atrasada (dia que já passou sem encerramento)", () => {
  const TODAY = "2026-12-15";

  it("a situação não muda: continua Pendente ou Em atendimento", () => {
    expect(routeStopStatus(row(), [])).toBe("Pendente");
    expect(routeStopStatus(row(), [visit({ status: "IN_PROGRESS" })])).toBe("Em atendimento");
  });

  it("dia passado sem Visita ou com a Visita ainda aberta está atrasada", () => {
    expect(routeStopIsLate(row(), [], TODAY)).toBe(true);
    expect(routeStopIsLate(row(), [visit({ status: "IN_PROGRESS" })], TODAY)).toBe(true);
  });

  it("o que já foi encerrado não está atrasado, mesmo em dia passado", () => {
    expect(routeStopIsLate(row(), [visit({ status: "COMPLETED" })], TODAY)).toBe(false);
    expect(routeStopIsLate(row(), [visit({ status: "NOT_ATTENDED" })], TODAY)).toBe(false);
    expect(routeStopIsLate(row(), [visit({ status: "INCOMPLETE" })], TODAY)).toBe(false);
  });

  it("hoje e dias futuros não estão atrasados", () => {
    expect(routeStopIsLate(row({ route_date: TODAY }), [], TODAY)).toBe(false);
    expect(routeStopIsLate(row({ route_date: TODAY }), [visit({ status: "IN_PROGRESS", local_date: TODAY })], TODAY)).toBe(false);
    expect(routeStopIsLate(row({ route_date: "2026-12-16" }), [], TODAY)).toBe(false);
  });
});

describe("o servidor entrega o que a tela precisa para casar Visita e parada", () => {
  let h: AppHarness;
  let admin: TestUser;
  let promoter: TestUser;

  beforeEach(() => {
    h = createAppHarness("c1");
    h.addRegion("r1");
    admin = h.addUser({ role: "admin" });
    promoter = h.addUser({ role: "promotor", regionId: "r1", username: "Promotor Rota" });
    h.company.sqlite.exec(`INSERT INTO pdvs(id,company_id,name,clifor,region_id) VALUES ('p1','c1','Loja Um','1','r1')`);
    for (const [route, date] of [["rt-11", "2026-12-11"], ["rt-14", "2026-12-14"]]) {
      h.company.sqlite.prepare("INSERT INTO routes(id,company_id,promoter_id,route_date,created_by) VALUES (?,?,?,?,?)").run(route, "c1", promoter.id, date, admin.id);
      h.company.sqlite.prepare("INSERT INTO route_stops(id,route_id,pdv_id,order_index) VALUES (?,?,'p1',1)").run(`${route}-s`, route);
    }
    h.company.sqlite.prepare(`INSERT INTO visits(id,company_id,promoter_id,pdv_id,route_stop_id,status,started_at,local_date)
      VALUES ('v1','c1',?,'p1','rt-11-s','COMPLETED','2026-12-11 12:00:00','2026-12-11')`).run(promoter.id);
  });

  it("a lista de Rotas traz o identificador da parada de cada linha", async () => {
    const response = await h.request("/api/routes", { token: admin.token, query: { from: "2026-12-10", to: "2026-12-15" } });
    expect(response.status).toBe(200);
    const rows = response.json.routes as Array<StopRow & { id: string }>;
    expect(rows.map((entry) => entry.route_stop_id)).toEqual(["rt-11-s", "rt-14-s"]);
  });

  it("a lista de Visitas traz Promotor, parada, dia e anulação", async () => {
    const response = await h.request("/api/visits", { token: admin.token });
    expect(response.status).toBe(200);
    expect(response.json.visits[0]).toMatchObject({ id: "v1", promoter_id: promoter.id, route_stop_id: "rt-11-s", local_date: "2026-12-11", annulled_at: null });
  });

  it("ponta a ponta: a Visita de 11/12 marca só a parada de 11/12, a de 14/12 fica Pendente", async () => {
    const routes = (await h.request("/api/routes", { token: admin.token, query: { from: "2026-12-10", to: "2026-12-15" } })).json.routes as StopRow[];
    const visits = (await h.request("/api/visits", { token: admin.token })).json.visits as StopVisit[];
    expect(routes.map((entry) => routeStopStatus(entry, visits))).toEqual(["Atendido", "Pendente"]);
  });

  it("Promotor continua vendo só as próprias Visitas na mesma lista", async () => {
    const other = h.addUser({ role: "promotor", regionId: "r1", username: "Outro Promotor" });
    const own = await h.request("/api/visits", { token: promoter.token });
    const alien = await h.request("/api/visits", { token: other.token });
    expect(own.json.visits).toHaveLength(1);
    expect(alien.json.visits).toHaveLength(0);
  });
});
