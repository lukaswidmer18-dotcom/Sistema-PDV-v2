import { beforeEach, describe, expect, it } from "vitest";
import { fillDailyGaps, routeDayCutoffs, summarizeAggregatePerformance, summarizePerformance } from "../src/performance-domain";
import { loadPerformance, type PerformanceScope } from "../src/performance-service";
import { createTestDatabase } from "./d1-sqlite";
import { deliverRevision, snapshotRevision } from "./route-seed";

type Ctx = ReturnType<typeof createTestDatabase>;
let ctx: Ctx;

// Hoje (no relógio do teste) é 12/12/2026 09:00 em São Paulo.
const NOW = new Date("2026-12-12T12:00:00Z");
let stopCounter = 0;

beforeEach(() => {
  stopCounter = 0;
  ctx = createTestDatabase();
  ctx.sqlite.exec(`
    INSERT INTO companies(id,name) VALUES ('c','Empresa'),('c2','Outra Empresa');
    INSERT INTO regions(id,company_id,name,time_zone) VALUES ('r','c','Campinas','America/Sao_Paulo'),('r2','c','Manaus','America/Manaus'),('x','c2','Alheia','America/Sao_Paulo');
    INSERT INTO users(id,company_id,username,role,region_id) VALUES
      ('a','c','Admin Teste','admin',NULL),('u1','c','Ana','promotor','r'),('u2','c','Bia','promotor','r'),('u3','c','Caio','promotor','r'),('u4','c','Duda','promotor','r2'),
      ('ax','c2','Admin Alheio','admin',NULL),('ux','c2','Xavier','promotor','x');
    INSERT INTO pdvs(id,company_id,name,clifor,address,neighborhood,city,state,channel,network,region_id) VALUES
      ('p1','c','Loja 1','1','Rua A','Centro','Campinas','SP','Loja','Rede','r'),('p2','c','Loja 2','2','Rua B','Centro','Campinas','SP','Loja','Rede','r'),
      ('p3','c','Loja 3','3','Rua C','Centro','Campinas','SP','Loja','Rede','r'),('p4','c','Loja 4','4','Rua D','Centro','Manaus','AM','Loja','Rede','r2'),
      ('px','c2','Loja X','9','Rua X','Centro','Campinas','SP','Loja','Rede','x');
  `);
});

function route(id: string, promoter: string, date: string, pdvs: string[], company = "c", createdAt?: string) {
  ctx.sqlite.prepare("INSERT INTO routes(id,company_id,promoter_id,route_date,created_by) VALUES (?,?,?,?,?)").run(id, company, promoter, date, company === "c" ? "a" : "ax");
  const stops = pdvs.map((pdv, index) => {
    const stopId = `${id}-s${index + 1}-${++stopCounter}`;
    ctx.sqlite.prepare("INSERT INTO route_stops(id,route_id,pdv_id,order_index) VALUES (?,?,?,?)").run(stopId, id, pdv, index + 1);
    return stopId;
  });
  snapshotRevision(ctx.sqlite, id, "created", createdAt);
  return stops;
}

function visit(id: string, promoter: string, pdv: string, date: string, options: { stop?: string; status?: string; boxes?: number; annulled?: boolean; company?: string; tz?: string } = {}) {
  ctx.sqlite.prepare(`INSERT INTO visits(id,company_id,promoter_id,pdv_id,route_stop_id,status,started_at,completed_at,boxes_generated,local_date,time_zone,annulled_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, options.company ?? "c", promoter, pdv, options.stop ?? null, options.status ?? "COMPLETED", `${date} 12:00:00`, `${date} 13:00:00`, options.boxes ?? 0, date, options.tz ?? "America/Sao_Paulo", options.annulled ? `${date} 20:00:00` : null);
}

const run = (scope: Partial<PerformanceScope> & { from: string; to: string }, now = NOW, db = ctx.d1) =>
  loadPerformance(db, { companyId: "c", kind: "company", ...scope } as PerformanceScope, now);
const byName = (result: Awaited<ReturnType<typeof run>>, name: string) => result.promoters.find((row) => row.name === name);

describe("cobertura só conta o que já fechou", () => {
  it("não conta paradas de hoje nem futuras como não visitadas", async () => {
    const [s10a, s10b] = route("r10", "u1", "2026-12-10", ["p1", "p2"]);
    const [s11] = route("r11", "u1", "2026-12-11", ["p1"]);
    route("r12", "u1", "2026-12-12", ["p1", "p2"]);
    route("r13", "u1", "2026-12-13", ["p1"]);
    visit("v1", "u1", "p1", "2026-12-10", { stop: s10a, boxes: 4 });
    visit("v2", "u1", "p2", "2026-12-10", { stop: s10b, status: "INCOMPLETE" });
    void s11;
    const result = await run({ from: "2026-12-10", to: "2026-12-13" });
    expect(result.totals).toMatchObject({ planned: 3, covered: 1, coverage: 33.3, completed: 1, incomplete: 1, boxes: 4, promoters: 1 });
    expect(byName(result, "Ana")).toMatchObject({ planned: 3, covered: 1, coverage: 33.3 });
  });

  it("o dia da rota fecha às 03:00 locais do dia seguinte", async () => {
    route("r11", "u1", "2026-12-11", ["p1"]);
    const before = await run({ from: "2026-12-11", to: "2026-12-11" }, new Date("2026-12-12T05:59:00Z"));
    const after = await run({ from: "2026-12-11", to: "2026-12-11" }, new Date("2026-12-12T06:00:00Z"));
    expect(before.totals).toMatchObject({ planned: 0, coverage: null });
    expect(after.totals).toMatchObject({ planned: 1, covered: 0, coverage: 0 });
  });

  it("usa o fuso da Região do Promotor, não o de São Paulo", async () => {
    route("m11", "u4", "2026-12-11", ["p4"]);
    route("s11", "u1", "2026-12-11", ["p1"]);
    // 06:30Z = 03:30 em São Paulo (fechou) e 02:30 em Manaus (ainda aberto).
    const result = await run({ from: "2026-12-11", to: "2026-12-11" }, new Date("2026-12-12T06:30:00Z"));
    expect(byName(result, "Ana")).toMatchObject({ planned: 1 });
    expect(byName(result, "Duda")).toMatchObject({ planned: 0, coverage: null });
  });

  it("promotor com Rota só em dia aberto aparece sem dado, não com 0%", async () => {
    route("r12", "u2", "2026-12-12", ["p1"]);
    const result = await run({ from: "2026-12-12", to: "2026-12-12" });
    expect(byName(result, "Bia")).toMatchObject({ planned: 0, covered: 0, coverage: null });
  });

  it("limites do período são inclusivos e o resto fica de fora", async () => {
    route("r08", "u1", "2026-12-08", ["p1"]);
    route("r09", "u1", "2026-12-09", ["p1"]);
    route("r10", "u1", "2026-12-10", ["p1"]);
    route("r11", "u1", "2026-12-11", ["p1"]);
    const result = await run({ from: "2026-12-09", to: "2026-12-10" });
    expect(result.totals.planned).toBe(2);
    expect(result.daily.map((day) => day.day)).toEqual(["2026-12-09", "2026-12-10"]);
  });

  const removeStop = (stopId: string) => ctx.sqlite.prepare("UPDATE route_stops SET removed_at=datetime('now'),removed_by='a',removal_reason='region_transfer',removed_order_index=order_index,order_index=-order_index WHERE id=?").run(stopId);

  it("ignora a parada retirada antes do dia: a revisão vigente às 00:00 já não a tinha", async () => {
    const [kept, removed] = route("r10", "u1", "2026-12-10", ["p1", "p2"], "c", "2026-12-01 12:00:00");
    removeStop(removed);
    snapshotRevision(ctx.sqlite, "r10", "region_transfer", "2026-12-09 12:00:00");
    visit("v1", "u1", "p1", "2026-12-10", { stop: kept });
    const result = await run({ from: "2026-12-10", to: "2026-12-10" });
    expect(result.totals).toMatchObject({ planned: 1, covered: 1, coverage: 100 });
  });

  it("sem entrega, edição feita durante o dia não muda a Cobertura: vale a revisão das 00:00", async () => {
    const [kept, removed] = route("r10", "u1", "2026-12-10", ["p1", "p2"], "c", "2026-12-01 12:00:00");
    removeStop(removed);
    snapshotRevision(ctx.sqlite, "r10", "manual_edit", "2026-12-10 15:00:00");
    visit("v1", "u1", "p1", "2026-12-10", { stop: kept });
    const result = await run({ from: "2026-12-10", to: "2026-12-10" });
    expect(result.totals).toMatchObject({ planned: 2, covered: 1, coverage: 50 });
  });

  it("a revisão das 00:00 conta no fuso da Região: 23:00 do dia anterior vale, 00:30 não", async () => {
    // São Paulo é UTC-3: 02:00Z do dia 10 é 23:00 do dia 9 (vigente às 00:00); 03:30Z é 00:30 do dia 10 (já depois).
    const [kept, removed] = route("r10", "u1", "2026-12-10", ["p1", "p2"], "c", "2026-12-01 12:00:00");
    removeStop(removed);
    snapshotRevision(ctx.sqlite, "r10", "manual_edit", "2026-12-10 02:00:00");
    const [other] = route("r11", "u1", "2026-12-11", ["p1", "p3"], "c", "2026-12-01 12:00:00");
    ctx.sqlite.prepare("UPDATE route_stops SET removed_at=datetime('now'),removed_by='a',removal_reason='manual_edit',removed_order_index=order_index,order_index=-order_index WHERE route_id='r11' AND pdv_id='p3'").run();
    snapshotRevision(ctx.sqlite, "r11", "manual_edit", "2026-12-11 03:30:00");
    visit("v1", "u1", "p1", "2026-12-10", { stop: kept });
    visit("v2", "u1", "p1", "2026-12-11", { stop: other });
    const result = await run({ from: "2026-12-10", to: "2026-12-11" });
    expect(result.totals).toMatchObject({ planned: 3, covered: 2 }); // dia 10: só p1 (1); dia 11: p1 e p3 (2)
  });

  it("Rota criada depois das 00:00 usa a primeira revisão quando nada foi entregue", async () => {
    const [kept, removed] = route("r10", "u1", "2026-12-10", ["p1", "p2"], "c", "2026-12-10 13:00:00");
    removeStop(removed);
    snapshotRevision(ctx.sqlite, "r10", "manual_edit", "2026-12-10 14:00:00");
    visit("v1", "u1", "p1", "2026-12-10", { stop: kept });
    const result = await run({ from: "2026-12-10", to: "2026-12-10" });
    expect(result.totals).toMatchObject({ planned: 2, covered: 1 });
  });

  it("usa a última revisão entregue ao Promotor, mesmo que a lista atual já seja outra", async () => {
    const [kept, removed] = route("r10", "u1", "2026-12-10", ["p1", "p2"], "c", "2026-12-01 12:00:00");
    deliverRevision(ctx.sqlite, "r10", 1);
    removeStop(removed);
    snapshotRevision(ctx.sqlite, "r10", "manual_edit", "2026-12-09 12:00:00");
    visit("v1", "u1", "p1", "2026-12-10", { stop: kept });
    const delivered = await run({ from: "2026-12-10", to: "2026-12-10" });
    expect(delivered.totals).toMatchObject({ planned: 2, covered: 1, coverage: 50 });
    deliverRevision(ctx.sqlite, "r10", 2);
    const redelivered = await run({ from: "2026-12-10", to: "2026-12-10" });
    expect(redelivered.totals).toMatchObject({ planned: 1, covered: 1, coverage: 100 });
  });

  it("PDV retirado depois da entrega, com Visita completa, continua coberto", async () => {
    const [kept, removed] = route("r10", "u1", "2026-12-10", ["p1", "p2"], "c", "2026-12-01 12:00:00");
    deliverRevision(ctx.sqlite, "r10", 1);
    visit("v1", "u1", "p1", "2026-12-10", { stop: kept });
    visit("v2", "u1", "p2", "2026-12-10", { stop: removed });
    removeStop(removed);
    snapshotRevision(ctx.sqlite, "r10", "manual_edit");
    const result = await run({ from: "2026-12-10", to: "2026-12-10" });
    expect(result.totals).toMatchObject({ planned: 2, covered: 2, coverage: 100 });
  });

  it("Visita anulada sai da cobertura e das somas", async () => {
    const [stop] = route("r10", "u1", "2026-12-10", ["p1"]);
    visit("v1", "u1", "p1", "2026-12-10", { stop, boxes: 9, annulled: true });
    const result = await run({ from: "2026-12-10", to: "2026-12-10" });
    expect(result.totals).toMatchObject({ planned: 1, covered: 0, coverage: 0, completed: 0, boxes: 0 });
    expect(result.daily).toEqual([{ day: "2026-12-10", completed: 0, boxes: 0 }]);
  });

  it("Visita fora da Rota soma visitas mas não cobertura", async () => {
    route("r10", "u1", "2026-12-10", ["p1"]);
    visit("v1", "u1", "p2", "2026-12-10", { boxes: 2 });
    const result = await run({ from: "2026-12-10", to: "2026-12-10" });
    expect(result.totals).toMatchObject({ planned: 1, covered: 0, completed: 1, boxes: 2 });
  });

  it("isola Empresas: dados da outra Empresa nunca entram", async () => {
    route("r10", "u1", "2026-12-10", ["p1"]);
    const [other] = route("rx", "ux", "2026-12-10", ["px"], "c2");
    visit("vx", "ux", "px", "2026-12-10", { stop: other, boxes: 50, company: "c2" });
    const result = await run({ from: "2026-12-10", to: "2026-12-10" });
    expect(result.totals).toMatchObject({ planned: 1, completed: 0, boxes: 0, promoters: 1 });
    expect(result.promoters.map((row) => row.name)).toEqual(["Ana"]);
    const other2 = await run({ companyId: "c2", from: "2026-12-10", to: "2026-12-10" });
    expect(other2.totals).toMatchObject({ planned: 1, covered: 1, boxes: 50 });
  });

  it("período sem dados devolve cobertura sem dado e todos os dias zerados", async () => {
    const result = await run({ from: "2026-12-01", to: "2026-12-03" });
    expect(result.totals).toMatchObject({ planned: 0, covered: 0, coverage: null, completed: 0, promoters: 0 });
    expect(result.promoters).toEqual([]);
    expect(result.daily).toEqual([
      { day: "2026-12-01", completed: 0, boxes: 0 }, { day: "2026-12-02", completed: 0, boxes: 0 }, { day: "2026-12-03", completed: 0, boxes: 0 },
    ]);
  });

  it("dias sem Visita entram no gráfico com zero", async () => {
    visit("v1", "u1", "p1", "2026-12-02");
    const result = await run({ from: "2026-12-01", to: "2026-12-03" });
    expect(result.daily).toEqual([
      { day: "2026-12-01", completed: 0, boxes: 0 }, { day: "2026-12-02", completed: 1, boxes: 0 }, { day: "2026-12-03", completed: 0, boxes: 0 },
    ]);
  });
});

describe("Região segue o Promotor, não o PDV", () => {
  it("mudar o PDV de Região não reescreve a cobertura do passado", async () => {
    const [stop] = route("r10", "u1", "2026-12-10", ["p1"]);
    visit("v1", "u1", "p1", "2026-12-10", { stop });
    ctx.sqlite.exec("UPDATE pdvs SET region_id='r2' WHERE id='p1'");
    const campinas = await run({ kind: "region", regionId: "r", from: "2026-12-10", to: "2026-12-10" } as never);
    const manaus = await run({ kind: "region", regionId: "r2", from: "2026-12-10", to: "2026-12-10" } as never);
    expect(campinas.totals).toMatchObject({ planned: 1, covered: 1, coverage: 100, completed: 1 });
    expect(manaus.totals).toMatchObject({ planned: 0, coverage: null, completed: 0 });
  });

  it("Supervisor só enxerga Promotores da própria Região", async () => {
    route("r10", "u1", "2026-12-10", ["p1"]);
    route("m10", "u4", "2026-12-10", ["p4"]);
    const result = await run({ kind: "region", regionId: "r", from: "2026-12-10", to: "2026-12-10" } as never);
    expect(result.promoters.map((row) => row.name)).toEqual(["Ana"]);
    expect(result.totals.planned).toBe(1);
  });

  it("usa a Região da Jornada do dia quando o Promotor mudou de Região depois", async () => {
    const [stop] = route("r10", "u1", "2026-12-10", ["p1"]);
    ctx.sqlite.exec(`INSERT INTO journeys(id,company_id,promoter_id,region_id,local_date,time_zone,started_at) VALUES ('j1','c','u1','r','2026-12-10','America/Sao_Paulo','2026-12-10 11:00:00')`);
    visit("v1", "u1", "p1", "2026-12-10", { stop });
    ctx.sqlite.exec("UPDATE users SET region_id='r2' WHERE id='u1'");
    const campinas = await run({ kind: "region", regionId: "r", from: "2026-12-10", to: "2026-12-10" } as never);
    expect(campinas.totals).toMatchObject({ planned: 1, covered: 1 });
  });
});

describe("Diretoria recebe só agregado", () => {
  function recordingDb(inner: Ctx) {
    const seen: Array<{ sql: string; rows: unknown[] }> = [];
    const wrap = (sql: string, params: unknown[] = []): any => ({
      bind: (...values: unknown[]) => wrap(sql, values),
      all: async () => { const result = await (inner.d1.prepare(sql) as any).bind(...params).all(); seen.push({ sql, rows: result.results }); return result; },
      first: async () => { const row = await (inner.d1.prepare(sql) as any).bind(...params).first(); seen.push({ sql, rows: row ? [row] : [] }); return row; },
      run: async () => (inner.d1.prepare(sql) as any).bind(...params).run(),
    });
    return { db: { prepare: (sql: string) => wrap(sql), batch: inner.d1.batch.bind(inner.d1) } as unknown as D1Database, seen };
  }

  function seedBigRegionAndSmallRegion() {
    ctx.sqlite.exec(`INSERT INTO users(id,company_id,username,role,region_id) VALUES ('u5','c','Eva','promotor','r')`);
    for (const promoter of ["u1", "u2", "u3"]) {
      const [stop] = route(`r-${promoter}`, promoter, "2026-12-10", ["p1"]);
      visit(`v-${promoter}`, promoter, "p1", "2026-12-10", { stop, boxes: 1 });
    }
    route("m10", "u4", "2026-12-10", ["p4"]);
    visit("vm", "u4", "p4", "2026-12-10", { boxes: 7 });
  }

  it("não carrega linha de Promotor nem devolve nomes ou ids", async () => {
    seedBigRegionAndSmallRegion();
    const { db, seen } = recordingDb(ctx);
    const result = await run({ kind: "aggregate", from: "2026-12-10", to: "2026-12-10" } as never, NOW, db);
    expect(seen.length).toBeGreaterThan(0);
    for (const call of seen) for (const row of call.rows) {
      expect(Object.keys(row as object), call.sql).not.toEqual(expect.arrayContaining(["promoter_id"]));
      expect(Object.keys(row as object), call.sql).not.toEqual(expect.arrayContaining(["username"]));
    }
    expect(result.promoters).toEqual([]);
    const payload = JSON.stringify(result);
    for (const name of ["Ana", "Bia", "Caio", "Duda", "Eva", "u1", "u4"]) expect(payload).not.toContain(name);
  });

  it("agrupa Região com menos de 3 Promotores em 'Outras Regiões' e mantém o total", async () => {
    seedBigRegionAndSmallRegion();
    const result = await run({ kind: "aggregate", from: "2026-12-10", to: "2026-12-10" } as never) as any;
    expect(result.regions.map((region: { name: string }) => region.name)).toEqual(["Campinas"]);
    expect(result.regions[0]).toMatchObject({ planned: 3, covered: 3, coverage: 100, completed: 3, promoters: 3 });
    expect(JSON.stringify(result)).not.toContain("Manaus");
    expect(result.otherRegions).toBeNull();
    expect(result.totals).toMatchObject({ planned: 4, covered: 3, completed: 4, boxes: 10, promoters: 4 });
  });

  it("só mostra a linha de outras Regiões quando ela soma 3 Promotores ou mais", async () => {
    const rows = [
      { region_id: "a", region_name: "A", planned: 2, covered: 1, route_promoters: 2 },
      { region_id: "b", region_name: "B", planned: 2, covered: 2, route_promoters: 2 },
      { region_id: "c", region_name: "C", planned: 5, covered: 5, route_promoters: 5 },
    ];
    const visits = [
      { region_id: "a", region_name: "A", completed: 1, incomplete: 0, not_attended: 0, boxes: 3 },
      { region_id: "b", region_name: "B", completed: 2, incomplete: 1, not_attended: 0, boxes: 4 },
      { region_id: "c", region_name: "C", completed: 5, incomplete: 0, not_attended: 0, boxes: 10 },
    ];
    const summary = summarizeAggregatePerformance(rows, visits, [], 9, { from: "2026-12-10", to: "2026-12-10" });
    expect(summary.regions.map((region) => region.name)).toEqual(["C"]);
    expect(summary.otherRegions).toMatchObject({ regionCount: 2, planned: 4, covered: 3, coverage: 75, completed: 3, incomplete: 1, boxes: 7, promoters: 4 });
    const lone = summarizeAggregatePerformance(rows.slice(0, 1), visits.slice(0, 1), [], 2, { from: "2026-12-10", to: "2026-12-10" });
    expect(lone.regions).toEqual([]);
    expect(lone.otherRegions).toBeNull();
    expect(lone.totals).toMatchObject({ planned: 2, covered: 1, completed: 1 });
  });
});

describe("domínio de desempenho", () => {
  it("calcula o corte de fechamento por fuso", () => {
    const cutoffs = routeDayCutoffs([{ id: "sp", time_zone: "America/Sao_Paulo" }, { id: "am", time_zone: "America/Manaus" }, { id: "bad", time_zone: "Marte/Olimpo" }], new Date("2026-12-12T06:30:00Z"));
    expect(cutoffs).toEqual({ sp: "2026-12-12", am: "2026-12-11" });
  });

  it("cobertura sem planejado é null, nunca 0", () => {
    const result = summarizePerformance([], [{ promoter_id: "u", username: "Sem Rota", completed: 2, incomplete: 0, not_attended: 0, boxes: 1 }], []);
    expect(result.promoters[0]).toMatchObject({ planned: 0, coverage: null, completed: 2 });
    expect(result.totals.coverage).toBeNull();
  });

  it("ordena por cobertura com os sem dado no fim", () => {
    const result = summarizePerformance(
      [{ promoter_id: "a", username: "A", planned: 4, covered: 1 }, { promoter_id: "b", username: "B", planned: 4, covered: 4 }],
      [{ promoter_id: "c", username: "C", completed: 9, incomplete: 0, not_attended: 0, boxes: 0 }], []);
    expect(result.promoters.map((row) => row.name)).toEqual(["B", "A", "C"]);
  });

  it("preenche os dias sem Visita", () => {
    expect(fillDailyGaps("2026-02-27", "2026-03-02", [{ day: "2026-03-01", completed: 2, boxes: 5 }])).toEqual([
      { day: "2026-02-27", completed: 0, boxes: 0 }, { day: "2026-02-28", completed: 0, boxes: 0 },
      { day: "2026-03-01", completed: 2, boxes: 5 }, { day: "2026-03-02", completed: 0, boxes: 0 },
    ]);
  });
});
