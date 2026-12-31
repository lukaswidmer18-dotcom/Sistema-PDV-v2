import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";
import { deliverRevision, snapshotRevision } from "./route-seed";

/**
 * Parada sem Visita na tela Visitas (spec pendencias-e-paineis, ticket 15): a parada de Rota já encerrada e sem Visita aparece como
 * "Não visitada", calculada na leitura. "Hoje" é 23/12/2026, 12:00 em São Paulo; o dia 22 fechou às 03:00 do dia 23.
 */
let h: AppHarness;
let ana: TestUser; let bia: TestUser; let caio: TestUser; let admin: TestUser; let supervisor: TestUser; let diretoria: TestUser;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-23T15:00:00Z"));
  h = createAppHarness();
  h.addRegion("r1", "Campinas");
  h.addRegion("r2", "Santos");
  ana = h.addUser({ id: "ana", username: "Ana Promotora", role: "promotor", regionId: "r1" });
  bia = h.addUser({ id: "bia", username: "Bia Promotora", role: "promotor", regionId: "r1" });
  caio = h.addUser({ id: "caio", username: "Caio Promotor", role: "promotor", regionId: "r2" });
  admin = h.addUser({ id: "adm", role: "admin" });
  supervisor = h.addUser({ id: "sup", role: "supervisor", regionId: "r1" });
  diretoria = h.addUser({ id: "dir", role: "diretoria" });
  h.company.sqlite.exec(`INSERT INTO pdvs(id,company_id,name,clifor,region_id) VALUES
    ('p1','c1','Loja Um','CL-1','r1'),('p2','c1','Loja Dois','CL-2','r1'),('p3','c1','Loja Três','CL-3','r2'),('p4','c1','Loja Quatro','CL-4','r1')`);
});
afterEach(() => { vi.useRealTimers(); });

function stop(promoter: TestUser, date: string, ...pdvs: string[]) {
  const sqlite = h.company.sqlite;
  const routeId = `route-${promoter.id}-${date}`;
  sqlite.prepare("INSERT INTO routes(id,company_id,promoter_id,route_date,created_by) VALUES (?,?,?,?,?)").run(routeId, "c1", promoter.id, date, admin.id);
  pdvs.forEach((pdv, index) => sqlite.prepare("INSERT INTO route_stops(id,route_id,pdv_id,order_index) VALUES (?,?,?,?)").run(`stop-${promoter.id}-${date}-${pdv}`, routeId, pdv, index + 1));
  snapshotRevision(sqlite, routeId);
}
function visit(id: string, promoter: TestUser, date: string, pdv: string, options: { status?: string; linked?: boolean; annulled?: boolean } = {}) {
  h.company.sqlite.prepare(`INSERT INTO visits(id,company_id,promoter_id,pdv_id,route_stop_id,status,started_at,local_date,time_zone,annulled_at)
    VALUES (?,'c1',?,?,?,?,?,?,'America/Sao_Paulo',?)`)
    .run(id, promoter.id, pdv, options.linked === false ? null : `stop-${promoter.id}-${date}-${pdv}`, options.status ?? "COMPLETED", `${date} 12:00:00`, date, options.annulled ? `${date} 20:00:00` : null);
}
type Row = { id: string; missed_stop?: boolean; status: string; local_date: string; pdv_name: string; promoter_name: string; justification_state?: string | null; justification_text?: string | null };
async function list(user: TestUser, query: Record<string, string> = {}) {
  const result = await h.request("/api/visits", { token: user.token, query: { page: "1", missedStops: "1", ...query } });
  expect(result.status, result.text).toBe(200);
  return result.json as { visits: Row[]; hasMore: boolean };
}
const ids = async (user: TestUser, query: Record<string, string> = {}) => (await list(user, query)).visits.map((row) => row.id);

describe("GET /api/visits?missedStops=1", () => {
  it("lista a parada encerrada sem Visita como Não visitada", async () => {
    stop(ana, "2026-12-22", "p1");
    expect((await list(admin)).visits).toEqual([expect.objectContaining({
      id: "stop:stop-ana-2026-12-22-p1", missed_stop: true, status: "NOT_ATTENDED", local_date: "2026-12-22", started_at: null, completed_at: null,
      pdv_id: "p1", pdv_name: "Loja Um", clifor: "CL-1", promoter_id: "ana", promoter_name: "Ana Promotora", justification_state: null, justification_text: null,
    })]);
  });

  it("não lista hoje, futuro nem o dia que ainda não fechou às 03:00", async () => {
    stop(ana, "2026-12-23", "p1");
    stop(ana, "2026-12-24", "p1");
    expect(await ids(admin)).toEqual([]);
    stop(ana, "2026-12-22", "p2");
    vi.setSystemTime(new Date("2026-12-23T05:00:00Z"));
    expect(await ids(admin)).toEqual([]);
  });

  it.each(["COMPLETED", "INCOMPLETE", "IN_PROGRESS"])("parada com Visita %s não repete como Não visitada", async (status) => {
    stop(ana, "2026-12-22", "p1");
    visit("v1", ana, "2026-12-22", "p1", { status });
    expect(await ids(admin)).toEqual(["v1"]);
  });

  it("Visita do mesmo PDV e dia, sem vínculo com a parada, também conta", async () => {
    stop(ana, "2026-12-22", "p1");
    visit("v1", ana, "2026-12-22", "p1", { linked: false });
    expect(await ids(admin)).toEqual(["v1"]);
  });

  it("Visita anulada não conta: a parada volta a aparecer", async () => {
    stop(ana, "2026-12-22", "p1");
    visit("v1", ana, "2026-12-22", "p1", { annulled: true });
    expect(await ids(admin)).toEqual(["stop:stop-ana-2026-12-22-p1"]);
  });

  it("Rota apagada não entra", async () => {
    stop(ana, "2026-12-22", "p1");
    h.company.sqlite.exec("UPDATE routes SET deleted_at=datetime('now') WHERE id='route-ana-2026-12-22'");
    expect(await ids(admin)).toEqual([]);
  });

  it("Visita antiga sem data local conta pelo dia do início", async () => {
    stop(ana, "2026-12-22", "p1");
    visit("v1", ana, "2026-12-22", "p1", { linked: false });
    h.company.sqlite.exec("UPDATE visits SET local_date=NULL WHERE id='v1'");
    expect(await ids(admin)).toEqual(["v1"]);
  });

  it("Dia sem Rota fica de fora", async () => {
    stop(ana, "2026-12-22", "p1");
    snapshotRevision(h.company.sqlite, "route-ana-2026-12-22", "day_off");
    expect(await ids(admin)).toEqual([]);
  });

  it("vale a mesma revisão da Rota que a Cobertura usa: a última entregue ao Promotor", async () => {
    stop(ana, "2026-12-22", "p1");
    deliverRevision(h.company.sqlite, "route-ana-2026-12-22", 1);
    h.company.sqlite.exec("INSERT INTO route_stops(id,route_id,pdv_id,order_index) VALUES ('stop-extra','route-ana-2026-12-22','p2',2)");
    snapshotRevision(h.company.sqlite, "route-ana-2026-12-22", "edited");
    expect(await ids(admin)).toEqual(["stop:stop-ana-2026-12-22-p1"]);
  });

  it("mostra a Justificativa, e a aprovada continua listada", async () => {
    stop(ana, "2026-12-22", "p1", "p2");
    const insert = h.company.sqlite.prepare("INSERT INTO stop_justifications(id,company_id,promoter_id,pdv_id,route_date,text,state,decided_by,decided_at) VALUES (?,'c1','ana',?,'2026-12-22',?,?,?,?)");
    insert.run("j1", "p1", "Loja fechada por reforma", "APPROVED", "adm", "2026-12-23 12:00:00");
    insert.run("j2", "p2", "Sem acesso ao depósito", "PENDING", null, null);
    const rows = (await list(admin)).visits;
    expect(rows.map((row) => [row.pdv_name, row.justification_state, row.justification_text])).toEqual([
      ["Loja Dois", "PENDING", "Sem acesso ao depósito"],
      ["Loja Um", "APPROVED", "Loja fechada por reforma"],
    ]);
  });

  it("o Supervisor só vê a Região dele; Diretoria é recusada", async () => {
    stop(ana, "2026-12-22", "p1");
    stop(caio, "2026-12-22", "p3");
    expect(await ids(supervisor)).toEqual(["stop:stop-ana-2026-12-22-p1"]);
    expect(await ids(admin)).toHaveLength(2);
    expect((await h.request("/api/visits", { token: diretoria.token, query: { page: "1", missedStops: "1" } })).status).toBe(403);
  });

  it("o Promotor e quem não pede não recebem paradas", async () => {
    stop(ana, "2026-12-22", "p1");
    expect(await ids(ana)).toEqual([]);
    const plain = await h.request("/api/visits", { token: admin.token, query: { page: "1" } });
    expect(plain.json.visits).toEqual([]);
    expect((await h.request("/api/visits", { token: admin.token })).json.visits).toEqual([]);
  });

  it("os filtros valem para as paradas", async () => {
    stop(ana, "2026-12-21", "p1");
    stop(bia, "2026-12-22", "p2");
    visit("v1", ana, "2026-12-20", "p4", { linked: false });
    const anas = "stop:stop-ana-2026-12-21-p1";
    const bias = "stop:stop-bia-2026-12-22-p2";
    expect(await ids(admin, { status: "NOT_ATTENDED" })).toEqual([bias, anas]);
    expect(await ids(admin, { status: "COMPLETED" })).toEqual(["v1"]);
    expect(await ids(admin, { status: "ANNULLED" })).toEqual([]);
    expect(await ids(admin, { promoterId: "ana" })).toEqual([anas, "v1"]);
    expect(await ids(admin, { q: "Dois" })).toEqual([bias]);
    expect(await ids(admin, { q: "CL-1" })).toEqual([anas]);
    expect(await ids(admin, { from: "2026-12-22" })).toEqual([bias]);
    expect(await ids(admin, { to: "2026-12-21" })).toEqual([anas, "v1"]);
  });

  it("com mais Visitas que a página, a parada no meio delas entra e a mais antiga fica para depois", async () => {
    const day = (number: number) => `2026-12-${String(number).padStart(2, "0")}`;
    for (let number = 8; number <= 19; number += 1) visit(`v-${day(number)}`, ana, day(number), "p2", { linked: false });
    stop(ana, day(15), "p1");
    stop(ana, day(5), "p1");
    const first = await list(admin, { pageSize: "10" });
    const second = await list(admin, { pageSize: "10", page: "2" });
    expect(first.visits.map((row) => row.id)).toEqual([...[19, 18, 17, 16, 15].map((n) => `v-${day(n)}`), `stop:stop-ana-${day(15)}-p1`, ...[14, 13, 12, 11].map((n) => `v-${day(n)}`)]);
    expect(first.hasMore).toBe(true);
    expect(second.visits.map((row) => row.id)).toEqual([...[10, 9, 8].map((n) => `v-${day(n)}`), `stop:stop-ana-${day(5)}-p1`]);
    expect(second.hasMore).toBe(false);
  });

  it("intercala por dia e pagina Visitas e paradas juntas", async () => {
    const days = Array.from({ length: 12 }, (_, index) => `2026-12-${String(index + 1).padStart(2, "0")}`);
    days.forEach((day, index) => {
      if (index % 2 === 0) stop(ana, day, "p1");
      else visit(`v-${day}`, ana, day, "p2", { linked: false });
    });
    const expected = [...days].reverse().map((day) => (Number(day.slice(8)) % 2 === 1 ? `stop:stop-ana-${day}-p1` : `v-${day}`));
    const first = await list(admin, { pageSize: "10" });
    const second = await list(admin, { pageSize: "10", page: "2" });
    expect(first.visits.map((row) => row.id)).toEqual(expected.slice(0, 10));
    expect(first.hasMore).toBe(true);
    expect(second.visits.map((row) => row.id)).toEqual(expected.slice(10));
    expect(second.hasMore).toBe(false);
  });
});

describe("filtro por coluna nas paradas sem Visita (ticket 30)", () => {
  it("vale para Visitas e paradas juntas", async () => {
    stop(ana, "2026-12-22", "p1");
    stop(bia, "2026-12-22", "p2");
    visit("v1", ana, "2026-12-21", "p1", { linked: false });
    expect(await ids(admin, { "f.status": "NOT_ATTENDED", csort: "promoter", cdir: "desc" })).toEqual(["stop:stop-bia-2026-12-22-p2", "stop:stop-ana-2026-12-22-p1"]);
    expect(await ids(admin, { "f.promoter": "ana", csort: "start", cdir: "asc" })).toEqual(["v1", "stop:stop-ana-2026-12-22-p1"]);
  });
});
