import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";
import { addSecondCompany } from "./import-harness";
import { snapshotRevision } from "./route-seed";

/**
 * Resumo por perfil (spec pendencias-e-paineis, ticket 05), numa Empresa. "Hoje" é 23/12/2026, 12:00 em São Paulo:
 * o período é 01 a 23/12 e o anterior, 08 a 30/11.
 * Campinas: Ana (1 parada visitada) e Bia (3 sem Visita). Santos: Caio, Dora (visitadas) e Edu (sem Visita).
 */
let h: AppHarness;
let admin: TestUser; let supervisor: TestUser; let diretoria: TestUser; let ana: TestUser;

const exec = (statement: string, ...values: Array<string | number | null>) => h.company.sqlite.prepare(statement).run(...values);

function route(promoter: TestUser, date: string, ...pdvs: string[]) {
  const id = `route-${promoter.id}-${date}`;
  exec("INSERT INTO routes(id,company_id,promoter_id,route_date,created_by) VALUES (?,'c1',?,?,?)", id, promoter.id, date, admin.id);
  pdvs.forEach((pdv, index) => exec("INSERT INTO route_stops(id,route_id,pdv_id,order_index) VALUES (?,?,?,?)", `stop-${promoter.id}-${date}-${pdv}`, id, pdv, index + 1));
  snapshotRevision(h.company.sqlite, id);
}

function visit(promoter: TestUser, date: string, pdv: string, score: number | null) {
  const id = `v-${promoter.id}-${date}-${pdv}`;
  exec(`INSERT INTO visits(id,company_id,promoter_id,pdv_id,route_stop_id,status,started_at,completed_at,local_date,time_zone)
    VALUES (?,'c1',?,?,(SELECT id FROM route_stops WHERE id=?),'COMPLETED',?,?,?,'America/Sao_Paulo')`, id, promoter.id, pdv, `stop-${promoter.id}-${date}-${pdv}`, `${date} 12:00:00`, `${date} 13:00:00`, date);
  if (score !== null) exec(`INSERT INTO visit_scores(visit_id,company_id,score,rules_version,config_json,linked_products_json,pillars_json)
    VALUES (?,'c1',?,1,'{}','[]','[]')`, id, score);
  return id;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-23T15:00:00Z"));
  h = createAppHarness();
  h.addRegion("r1", "Campinas");
  h.addRegion("r2", "Santos");
  const promoter = (id: string, username: string, regionId: string) => h.addUser({ id, username, role: "promotor", regionId });
  ana = promoter("ana", "Ana Promotora", "r1");
  const bia = promoter("bia", "Bia Promotora", "r1");
  const caio = promoter("caio", "Caio Promotor", "r2");
  const dora = promoter("dora", "Dora Promotora", "r2");
  const edu = promoter("edu", "Edu Promotor", "r2");
  admin = h.addUser({ id: "adm", role: "admin" });
  supervisor = h.addUser({ id: "sup", role: "supervisor", regionId: "r1" });
  diretoria = h.addUser({ id: "dir", role: "diretoria" });
  for (let number = 1; number <= 7; number += 1) exec(
    "INSERT INTO pdvs(id,company_id,name,clifor,region_id,pdv_class,created_at) VALUES (?,'c1',?,?,?,'C','2026-01-01 12:00:00')",
    `p${number}`, `Loja ${number}`, `CL-${number}`, number <= 4 ? "r1" : "r2");
  route(ana, "2026-12-10", "p1");
  route(bia, "2026-12-10", "p2", "p3", "p4");
  route(caio, "2026-12-10", "p5");
  route(dora, "2026-12-10", "p6");
  route(edu, "2026-12-10", "p7");
  visit(ana, "2026-12-10", "p1", 80);
  visit(caio, "2026-12-10", "p5", 60);
  visit(dora, "2026-12-10", "p6", 100);
  route(ana, "2026-11-20", "p1");
  visit(ana, "2026-11-20", "p1", 50);
});
afterEach(() => { vi.useRealTimers(); });

const overview = async (user: TestUser) => {
  const result = await h.request("/api/overview", { token: user.token });
  expect(result.status, result.text).toBe(200);
  return result;
};
const directorate = async () => {
  const result = await h.request("/api/overview/directorate", { token: diretoria.token });
  expect(result.status, result.text).toBe(200);
  return result;
};

describe("GET /api/overview", () => {
  it("Admin recebe o mês, a comparação e a tabela por Região da Empresa", async () => {
    const { json } = await overview(admin);
    expect(json.period).toEqual({ from: "2026-12-01", to: "2026-12-23" });
    expect(json.previous).toEqual({ from: "2026-11-08", to: "2026-11-30" });
    expect(json.totals).toMatchObject({ planned: 7, covered: 3, coverage: 42.9, completed: 3, score: 80 });
    expect(json.previousTotals).toMatchObject({ coverage: 100, completed: 1, score: 50 });
    expect(json.overdue).toEqual({ count: 4, active: 7, percent: 57.1 });
    expect(json.weightsChanged).toBe(false);
    expect(json.regions.map((row: { name: string }) => row.name).sort()).toEqual(["Campinas", "Santos"]);
  });

  it("a Cobertura da Região é a soma das paradas, não a média dos Promotores", async () => {
    const { json } = await overview(admin);
    const campinas = json.regions.find((row: { id: string }) => row.id === "r1");
    // Ana 100% e Bia 0%: a média seria 50%.
    expect(campinas).toMatchObject({ planned: 4, covered: 1, coverage: 25, completed: 1, score: 80, overdue: 3 });
  });

  it("avisa quando o período comparado cruza troca de pesos", async () => {
    exec(`INSERT INTO visit_scores(visit_id,company_id,score,rules_version,config_version,config_json,linked_products_json,pillars_json)
      VALUES (?,'c1',70,1,2,'{}','[]','[]')`, visit(ana, "2026-12-11", "p2", null));
    expect((await overview(admin)).json.weightsChanged).toBe(true);
  });

  it("outra Empresa não vê os números desta", async () => {
    const other = addSecondCompany(h);
    const result = await h.request("/api/overview", { token: other.token });
    expect(result.status, result.text).toBe(200);
    expect(result.json.totals).toMatchObject({ planned: 0, completed: 0, coverage: null });
    expect(result.json.regions).toEqual([]);
  });

  it("Supervisor recebe só a Região dele", async () => {
    const { json, text } = await overview(supervisor);
    expect(json.totals).toMatchObject({ planned: 4, covered: 1, coverage: 25 });
    expect(json.overdue).toEqual({ count: 3, active: 4, percent: 75 });
    expect(json.regions.map((row: { name: string }) => row.name)).toEqual(["Campinas"]);
    expect(text).not.toContain("Santos");
  });

  it("sem sessão, Promotor, Diretoria e Supervisor sem Região são recusados", async () => {
    expect((await h.request("/api/overview")).status).toBe(401);
    expect((await h.request("/api/overview", { token: ana.token })).status).toBe(403);
    expect((await h.request("/api/overview", { token: diretoria.token })).status).toBe(403);
    const loose = h.addUser({ id: "sup2", role: "supervisor" });
    expect((await h.request("/api/overview", { token: loose.token })).status).toBe(403);
  });
});

describe("GET /api/overview/directorate", () => {
  it("só a Diretoria entra", async () => {
    for (const user of [admin, supervisor, ana]) expect((await h.request("/api/overview/directorate", { token: user.token })).status).toBe(403);
  });

  it("não devolve Promotor, Visita, PDV nem o nome da Região pequena", async () => {
    const { json, text } = await directorate();
    expect(json.totals).toMatchObject({ planned: 7, covered: 3, coverage: 42.9, completed: 3, score: 80 });
    expect(json.overdue).toEqual({ count: 4, active: 7, percent: 57.1 });
    expect(json.regions.map((row: { name: string }) => row.name)).toEqual(["Santos"]);
    expect(json.regions[0]).toMatchObject({ coverage: 66.7, completed: 2, score: 80, overdue: 1 });
    expect(json.otherRegions).toBeNull();
    expect(text).not.toMatch(/Campinas|Promotora?\b|Loja|CL-|"v-|"ana"|"bia"/);
  });

  it("Região com 3 Promotores com Rota aparece sozinha", async () => {
    const gil = h.addUser({ id: "gil", username: "Gil Promotor", role: "promotor", regionId: "r1" });
    route(gil, "2026-12-10", "p1");
    expect((await directorate()).json.regions.map((row: { name: string }) => row.name).sort()).toEqual(["Campinas", "Santos"]);
  });

  it("quem passou por duas Regiões pequenas conta uma vez só no agrupamento", async () => {
    h.addRegion("r3", "Limeira");
    exec("UPDATE users SET region_id='r3' WHERE id='ana'");
    exec("INSERT INTO journeys(id,company_id,promoter_id,region_id,local_date,time_zone,started_at) VALUES ('j1','c1','ana','r3','2026-12-11','America/Sao_Paulo','2026-12-11 11:00:00')");
    exec("UPDATE users SET region_id='r1' WHERE id='ana'");
    route(ana, "2026-12-11", "p1");
    // Ana e Bia em Campinas, só Ana em Limeira: são 2 pessoas, não 3.
    expect((await directorate()).json.otherRegions).toBeNull();
    const performance = await h.request("/api/performance", { token: diretoria.token, query: { from: "2026-12-01", to: "2026-12-23" } });
    expect(performance.json.otherRegions).toBeNull();
  });

  it("Região com PDV e sem Rota no mês entra na conta de Outras Regiões", async () => {
    h.addRegion("r3", "Limeira");
    h.addRegion("r4", "Jundiaí");
    const gil = h.addUser({ id: "gil", username: "Gil Promotor", role: "promotor", regionId: "r4" });
    for (const [pdv, region] of [["p8", "r3"], ["p9", "r4"]]) exec(
      "INSERT INTO pdvs(id,company_id,name,clifor,region_id,pdv_class,created_at) VALUES (?,'c1',?,?,?,'C','2026-01-01 12:00:00')", pdv, `Loja ${pdv}`, `CL-${pdv}`, region);
    route(gil, "2026-12-10", "p9");
    expect((await directorate()).json.otherRegions).toMatchObject({ regionCount: 3, activePdvs: 6 });
  });

  it("conta Visitas a revisar e anuladas do período", async () => {
    const id = visit(ana, "2026-12-11", "p2", null);
    for (const [flag, reason] of [["f1", "longe"], ["f2", "rápida"]]) exec(
      "INSERT INTO visit_review_flags(id,company_id,visit_id,reason,audience,active) VALUES (?,'c1',?,?,'ADMIN',1)", flag, id, reason);
    exec("UPDATE visits SET annulled_at='2026-12-12 10:00:00' WHERE id=?", visit(ana, "2026-12-12", "p3", null));
    expect((await directorate()).json).toMatchObject({ review: 1, annulled: 1 });
  });

  it("conta Degustações por situação e Região, sem dado de pessoa", async () => {
    const request = (id: string, clifor: string, status: string, eventDate: string) => exec(
      `INSERT INTO degustation_requests(id,company_id,receipt_hash,supervisor,event_date,starts_at,ends_at,city,address,store_name,clifor,product_event,seller,promoter,
        justification,pdf_filename,pdf_size,pdf_chunks,pdf_sha256,status,decision_note,decided_by,decided_at)
       VALUES (?,'c1',?,'Nome Supervisor',?,'09:00','12:00','Santos','Rua A','Mercado Secreto',?,'Iogurte','Nome Vendedor','Nome Indicado',
        'Justificativa longa o bastante para passar da regra de cinquenta letras.','a.pdf',10,1,'x',?,?,?,?)`,
      id, `h-${id}`, eventDate, clifor, status, status === "PENDING" ? null : "Observação interna", status === "PENDING" ? null : admin.id, status === "PENDING" ? null : "2026-12-05 10:00:00");
    request("d1", "CL-5", "PENDING", "2026-12-28");
    request("d2", "CL-5", "PENDING", "2026-12-20");
    request("d3", "CL-6", "APPROVED", "2026-12-15");
    request("d4", "CL-1", "REJECTED", "2026-12-15");
    request("d5", "SEM-PDV", "APPROVED", "2026-12-15");
    request("d6", "CL-6", "APPROVED", "2026-10-15");
    const { json, text } = await directorate();
    expect(json.degustation.total).toEqual({ pending: 2, approved: 2, rejected: 1, overdue: 1 });
    expect(json.degustation.regions).toEqual([
      { name: "Santos", pending: 2, approved: 1, rejected: 0, overdue: 1 },
      { name: "Outras Regiões", pending: 0, approved: 0, rejected: 1, overdue: 0 },
      { name: "Sem Região", pending: 0, approved: 1, rejected: 0, overdue: 0 },
    ]);
    expect(text).not.toMatch(/Nome |Mercado Secreto|Observação|Justificativa/);
  });
});
