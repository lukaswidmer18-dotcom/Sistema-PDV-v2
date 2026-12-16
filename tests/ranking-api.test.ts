import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";
import { snapshotRevision } from "./route-seed";

let h: AppHarness;
let ana: TestUser; let bia: TestUser; let cris: TestUser; let admin: TestUser;

/** Fixa o "hoje" em 12/12/2026 (Rota do dia 11 já fechou às 03:00 do dia 12; a do dia 12 ainda não). */
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-12T15:00:00Z"));
  h = createAppHarness();
  h.addRegion("r1", "Campinas");
  ana = h.addUser({ id: "ana", username: "Ana Promotora", role: "promotor", regionId: "r1" });
  bia = h.addUser({ id: "bia", username: "Bia Promotora", role: "promotor", regionId: "r1" });
  cris = h.addUser({ id: "cris", username: "Cris Promotora", role: "promotor", regionId: "r1" });
  admin = h.addUser({ id: "adm", role: "admin" });
  h.company.sqlite.exec(`INSERT INTO pdvs(id,company_id,name,clifor,region_id) VALUES ('p1','c1','Loja 1','1','r1'),('p2','c1','Loja 2','2','r1')`);
});
afterEach(() => { vi.useRealTimers(); });

/** Parada de Rota num dia; `score` undefined = sem Visita completa, null = completa sem nota. */
function stop(promoter: TestUser, date: string, pdv: string, score?: number | null) {
  const sqlite = h.company.sqlite;
  const routeId = `route-${promoter.id}-${date}`;
  const stopId = `stop-${promoter.id}-${date}`;
  sqlite.prepare("INSERT INTO routes(id,company_id,promoter_id,route_date,created_by) VALUES (?,?,?,?,?)").run(routeId, "c1", promoter.id, date, admin.id);
  sqlite.prepare("INSERT INTO route_stops(id,route_id,pdv_id,order_index) VALUES (?,?,?,1)").run(stopId, routeId, pdv);
  snapshotRevision(sqlite, routeId);
  if (score === undefined) return;
  const visitId = `visit-${promoter.id}-${date}`;
  sqlite.prepare(`INSERT INTO visits(id,company_id,promoter_id,pdv_id,route_stop_id,status,started_at,completed_at,boxes_generated,local_date,time_zone)
    VALUES (?,?,?,?,?,'COMPLETED',?,?,1,?,'America/Sao_Paulo')`).run(visitId, "c1", promoter.id, pdv, stopId, `${date} 12:00:00`, `${date} 13:00:00`, date);
  sqlite.prepare(`INSERT INTO visit_scores(visit_id,company_id,score,no_score_reason,rules_version,config_json,linked_products_json,pillars_json)
    VALUES (?,?,?,?,1,'{}','[]','[]')`).run(visitId, "c1", score, score === null ? "Sem Pilar aplicável" : null);
}

function seedMonth() {
  stop(ana, "2026-12-01", "p1", 80);
  stop(ana, "2026-12-02", "p1", 100);
  stop(bia, "2026-12-01", "p1", 60);
  stop(bia, "2026-12-02", "p2");
}
const month = (user: TestUser) => h.request("/api/me/month", { token: user.token });

describe("GET /api/me/month (Seu mês do Promotor)", () => {
  it("devolve Nota média, Cobertura e a posição do Promotor com o total do Ranking", async () => {
    seedMonth();
    const result = await month(ana);
    expect(result.status, result.text).toBe(200);
    expect(result.json).toMatchObject({ from: "2026-12-01", to: "2026-12-12", score: 90, scoredVisits: 2, coverage: 100, planned: 2, covered: 2, position: 1, total: 2, noPositionReason: null, uncovered: [] });
  });

  it("lista os PDVs de Rota fechada sem Visita completa, que contam como não visitados", async () => {
    seedMonth();
    const result = await month(bia);
    expect(result.json).toMatchObject({ score: 60, coverage: 50, planned: 2, covered: 1, position: 2, total: 2 });
    expect(result.json.uncovered).toEqual([{ routeDate: "2026-12-02", pdvName: "Loja 2", clifor: "2" }]);
  });

  it("não conta a Rota de hoje, que ainda não fechou", async () => {
    stop(ana, "2026-12-12", "p1");
    const result = await month(ana);
    expect(result.json).toMatchObject({ planned: 0, coverage: null, position: null, uncovered: [] });
  });

  it("sem Rota fechada fica sem posição, com o motivo, e não entra no total", async () => {
    seedMonth();
    const result = await month(cris);
    expect(result.json).toMatchObject({ position: null, total: 2, noPositionReason: "sem Rota fechada no período", score: null, coverage: null });
  });

  it("Visita completa sem nota entra na Cobertura mas dá Nota média 0 na conta do Ranking", async () => {
    stop(ana, "2026-12-01", "p1", null);
    const result = await month(ana);
    expect(result.json).toMatchObject({ score: null, coverage: 100, position: 1, total: 1 });
  });

  it("nunca expõe nome nem nota de colega", async () => {
    seedMonth();
    const result = await month(ana);
    expect(result.text).not.toContain("Bia");
    expect(result.text).not.toContain("Cris");
    expect(Object.keys(result.json).sort()).toEqual(["coverage", "covered", "from", "noPositionReason", "planned", "position", "score", "scoredVisits", "to", "total", "uncovered"]);
  });

  it("só o Promotor lê: Admin e Supervisor recebem 403 e quem não entrou, 401", async () => {
    const supervisor = h.addUser({ role: "supervisor", regionId: "r1", username: "Sup Um" });
    expect((await month(admin)).status).toBe(403);
    expect((await month(supervisor)).status).toBe(403);
    expect((await h.request("/api/me/month")).status).toBe(401);
  });
});

describe("GET /api/performance com Ranking", () => {
  it("Admin recebe os Promotores na ordem do Ranking, com posição e pontuação, e os sem posição por último", async () => {
    seedMonth();
    const result = await h.request("/api/performance", { token: admin.token, query: { from: "2026-12-01", to: "2026-12-12" } });
    expect(result.status, result.text).toBe(200);
    expect(result.json.promoters.map((row: { name: string; position: number | null; rankScore: number | null }) => [row.name, row.position, row.rankScore]))
      .toEqual([["Ana Promotora", 1, 95], ["Bia Promotora", 2, 55]]);
    expect(result.json.ranking).toEqual({ ranked: 2, unranked: 0 });
  });

  it("Promotor sem Rota fechada, mas com Visita no período, aparece sem posição e com o motivo", async () => {
    seedMonth();
    stop(cris, "2026-12-12", "p1", 70);
    const result = await h.request("/api/performance", { token: admin.token, query: { from: "2026-12-01", to: "2026-12-12" } });
    const last = result.json.promoters[result.json.promoters.length - 1];
    expect(last).toMatchObject({ name: "Cris Promotora", position: null, rankScore: null, noPositionReason: "sem Rota fechada no período" });
    expect(result.json.ranking).toEqual({ ranked: 2, unranked: 1 });
  });

  it("a Diretoria não recebe Ranking por nome", async () => {
    seedMonth();
    const diretoria = h.addUser({ role: "diretoria", username: "Diretoria Um" });
    const result = await h.request("/api/performance", { token: diretoria.token, query: { from: "2026-12-01", to: "2026-12-12" } });
    expect(result.status, result.text).toBe(200);
    expect(result.json.promoters).toEqual([]);
    expect(result.text).not.toContain("Ana Promotora");
  });
});
