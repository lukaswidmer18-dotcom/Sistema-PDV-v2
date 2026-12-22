import { beforeEach, describe, expect, it } from "vitest";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";
import { snapshotRevision } from "./route-seed";
import { addPhoto } from "./scheduled-fixture";
import { recalculateVisitScore, scoreCompletedVisit } from "../src/execution-score-storage";

let h: AppHarness;
let ana: TestUser; let bia: TestUser; let admin: TestUser; let supR1: TestUser; let supR2: TestUser; let diretoria: TestUser;
const uuid = () => crypto.randomUUID();
const day = "2026-12-10";

function startVisit(promoterId: string, pdvId: string, id = uuid(), date = day) {
  h.company.sqlite.prepare(`INSERT INTO visits(id,company_id,promoter_id,pdv_id,status,started_at,local_date,time_zone)
    VALUES (?,?,?,?,'IN_PROGRESS',?,?,'America/Sao_Paulo')`).run(id, "c1", promoterId, pdvId, `${date} 12:00:00`, date);
  // Fachada tirada: sem ela o encerramento é recusado.
  addPhoto(h.company.sqlite, { id: uuid(), visitId: id, capturedAt: `${date} 12:01:00` });
  return id;
}
async function record(user: TestUser, visitId: string, body: Record<string, unknown>) {
  const result = await h.request(`/api/visits/${visitId}/form-records`, { method: "POST", token: user.token, body: { clientId: uuid(), ...body } });
  expect(result.status, result.text).toBe(201);
}
const finish = (user: TestUser, visitId: string, noProductsFound = false, extra: Record<string, unknown> = {}) =>
  h.request(`/api/visits/${visitId}/finish`, { method: "PATCH", token: user.token, body: { boxesGenerated: 1, noProductsFound, ...extra } });
const availabilityOf = async (user: TestUser, visitId: string) => {
  const result = await scoreOf(user, visitId);
  expect(result.status, result.text).toBe(200);
  return result.json.pillars.find((pillar: { key: string }) => pillar.key === "availability");
};
const scoreOf = (user: TestUser, visitId: string) => h.request(`/api/visits/${visitId}/score`, { token: user.token });

/** 4 Produtos vinculados ao PDV p1: a (sug. 10), b (sug. 20), c (sug. 5) e d (sem sugerido). */
async function exampleVisit() {
  const id = startVisit(ana.id, "p1");
  await record(ana, id, { kind: "stockout", productId: "d" });
  await record(ana, id, { kind: "validity", productId: "a", expirationDate: "2027-06-01", quantity: 2 });
  await record(ana, id, { kind: "validity", productId: "b", expirationDate: "2027-06-01", quantity: 2 });
  await record(ana, id, { kind: "price", productId: "a", observedPrice: 10.4 });
  await record(ana, id, { kind: "price", productId: "b", observedPrice: 25 });
  expect((await finish(ana, id)).status).toBe(200);
  return id;
}

beforeEach(() => {
  h = createAppHarness();
  h.addRegion("r1", "Campinas"); h.addRegion("r2", "Manaus", "America/Manaus");
  ana = h.addUser({ id: "ana", username: "Ana Promotora", role: "promotor", regionId: "r1" });
  bia = h.addUser({ id: "bia", username: "Bia Promotora", role: "promotor", regionId: "r1" });
  admin = h.addUser({ id: "adm", role: "admin" });
  supR1 = h.addUser({ id: "s1", role: "supervisor", regionId: "r1", username: "Sup Um" });
  supR2 = h.addUser({ id: "s2", role: "supervisor", regionId: "r2", username: "Sup Dois" });
  diretoria = h.addUser({ id: "dir", role: "diretoria", username: "Diretoria Um" });
  h.company.sqlite.exec(`INSERT INTO pdvs(id,company_id,name,clifor,region_id) VALUES ('p1','c1','Loja Um','1','r1'),('p2','c1','Loja Vazia','2','r1');
    INSERT INTO products(id,company_id,name,sku,suggested_price) VALUES ('a','c1','Prod A','A',10),('b','c1','Prod B','B',20),('c','c1','Prod C','C',5),('d','c1','Prod D','D',NULL);
    INSERT INTO product_pdvs(product_id,pdv_id) VALUES ('a','p1'),('b','p1'),('c','p1'),('d','p1')`);
});

describe("nota gravada na conclusão da Visita", () => {
  it("pontua os três Pilares do sistema e mostra a decomposição ao Admin", async () => {
    const id = await exampleVisit();
    const result = await scoreOf(admin, id);
    expect(result.status).toBe(200);
    expect(result.json).toMatchObject({ state: "scored", score: 59.2, configVersion: 0 });
    const pillars = Object.fromEntries(result.json.pillars.map((pillar: { key: string; value: number }) => [pillar.key, pillar.value]));
    expect(pillars).toEqual({ availability: 75, validity: 50, price: 33.3 });
    expect(result.json.pillars[0].detail).toBe("1 de 4 Produtos sem gôndola");
  });

  it("conclusão sem nenhum Pilar aplicável (PDV sem Produtos vinculados) fica sem nota, não zero", async () => {
    const id = startVisit(ana.id, "p2");
    expect((await finish(ana, id, true)).status).toBe(200);
    const result = await scoreOf(admin, id);
    expect(result.json).toMatchObject({ state: "no_score", score: null, reason: "no_applicable_pillar" });
  });

  it("Não encontrei produtos zera os Pilares do sistema", async () => {
    const id = startVisit(ana.id, "p1");
    expect((await finish(ana, id, true)).status).toBe(200);
    expect((await scoreOf(admin, id)).json).toMatchObject({ state: "scored", score: 0 });
  });

  it("não pontua duas vezes nem Visita incompleta ou anulada", async () => {
    const id = await exampleVisit();
    expect(await scoreCompletedVisit(h.company.d1, "c1", id)).toBe("exists");
    const incomplete = startVisit(ana.id, "p1");
    h.company.sqlite.prepare("UPDATE visits SET status='INCOMPLETE' WHERE id=?").run(incomplete);
    expect(await scoreCompletedVisit(h.company.d1, "c1", incomplete)).toBe("skipped");
    expect((await scoreOf(admin, incomplete)).json).toMatchObject({ state: "not_scored", score: null });
    h.company.sqlite.prepare("UPDATE visits SET annulled_at=datetime('now') WHERE id=?").run(id);
    expect((await scoreOf(admin, id)).json).toMatchObject({ state: "annulled", score: null });
    expect(await recalculateVisitScore(h.company.d1, "c1", id)).toBe("skipped");
  });

  it("falha ao pontuar não derruba a conclusão e deixa a nota pendente até o Admin recalcular", async () => {
    const id = startVisit(ana.id, "p1");
    h.company.sqlite.exec("ALTER TABLE visit_scores RENAME TO visit_scores_off");
    const done = await finish(ana, id, true);
    expect(done.status).toBe(200);
    h.company.sqlite.exec("ALTER TABLE visit_scores_off RENAME TO visit_scores");
    expect((await scoreOf(admin, id)).json).toMatchObject({ state: "pending", score: null });
    const recalculated = await h.request(`/api/visits/${id}/score/recalculate`, { method: "POST", token: admin.token });
    expect(recalculated.status).toBe(200);
    expect((await scoreOf(admin, id)).json.state).toBe("scored");
  });
});

describe("Todos disponíveis (etapa de Ruptura)", () => {
  it("conclui a etapa sem listar Produto: Disponibilidade 100", async () => {
    const id = startVisit(ana.id, "p1");
    await record(ana, id, { kind: "validity", productId: "a", expirationDate: "2027-06-01", quantity: 2 });
    expect((await finish(ana, id, false, { allAvailable: true })).status).toBe(200);
    expect(await availabilityOf(admin, id)).toMatchObject({ value: 100, detail: "0 de 4 Produtos sem gôndola" });
    expect(h.company.sqlite.prepare("SELECT all_available AS a FROM visits WHERE id=?").get(id)).toMatchObject({ a: 1 });
  });

  it("sem Ruptura listada e sem a marca a Disponibilidade vale 0", async () => {
    const id = startVisit(ana.id, "p1");
    await record(ana, id, { kind: "validity", productId: "a", expirationDate: "2027-06-01", quantity: 2 });
    expect((await finish(ana, id)).status).toBe(200);
    expect(await availabilityOf(admin, id)).toMatchObject({ value: 0, detail: "Etapa de Ruptura não concluída" });
    expect(h.company.sqlite.prepare("SELECT all_available AS a FROM visits WHERE id=?").get(id)).toMatchObject({ a: 0 });
  });

  it("recusa a marca com Ruptura registrada, com Não encontrei produtos ou com valor que não é booleano", async () => {
    const withStockout = startVisit(ana.id, "p1");
    await record(ana, withStockout, { kind: "stockout", productId: "a" });
    await record(ana, withStockout, { kind: "validity", productId: "b", expirationDate: "2027-06-01", quantity: 1 });
    const conflict = await finish(ana, withStockout, false, { allAvailable: true });
    expect(conflict.status).toBe(422);
    expect(conflict.json.error).toContain("Ruptura registrada");

    const noProducts = startVisit(ana.id, "p1");
    expect((await finish(ana, noProducts, true, { allAvailable: true })).status).toBe(422);

    const text = startVisit(ana.id, "p1");
    await record(ana, text, { kind: "validity", productId: "a", expirationDate: "2027-06-01", quantity: 1 });
    expect((await finish(ana, text, false, { allAvailable: "sim" })).status).toBe(400);
    for (const id of [withStockout, noProducts, text]) {
      expect(h.company.sqlite.prepare("SELECT status FROM visits WHERE id=?").get(id)).toMatchObject({ status: "IN_PROGRESS" });
    }
  });

  it("o recálculo do Admin mantém a marca e Visita sem o campo continua valendo como antes", async () => {
    const id = startVisit(ana.id, "p1");
    await record(ana, id, { kind: "validity", productId: "a", expirationDate: "2027-06-01", quantity: 2 });
    expect((await finish(ana, id, false, { allAvailable: true })).status).toBe(200);
    const again = await h.request(`/api/visits/${id}/score/recalculate`, { method: "POST", token: admin.token, body: {} });
    expect(again.status, again.text).toBe(200);
    expect(await availabilityOf(admin, id)).toMatchObject({ value: 100 });
  });
});

describe("configuração e histórico congelados", () => {
  it("recalcular depois de uma correção usa os pesos da época", async () => {
    const first = await exampleVisit();
    await h.request("/api/score/config", { method: "PUT", token: admin.token, body: { weights: { availability: 100, validity: 0, price: 0 } } });
    h.company.sqlite.exec("UPDATE products SET suggested_price=25 WHERE id='b'; DELETE FROM product_pdvs WHERE product_id='c'");
    // Correção do Admin: o preço do Produto a passa para fora da faixa.
    h.company.sqlite.prepare("UPDATE visit_price_checks SET observed_price=20 WHERE visit_id=? AND product_id='a'").run(first);
    const result = await h.request(`/api/visits/${first}/score/recalculate`, { method: "POST", token: admin.token });
    expect(result.status).toBe(200);
    const after = await scoreOf(admin, first);
    expect(after.json.score).toBe(52.5); // 0,5×75 + 0,3×50 + 0,2×0, com a lista e os pesos da época
    expect(after.json.configVersion).toBe(0);
    expect(after.json.correctedAt).not.toBeNull();
    const price = after.json.pillars.find((pillar: { key: string }) => pillar.key === "price");
    expect(price.value).toBe(0);
  });

  it("Visita concluída depois da nova configuração grava a versão nova", async () => {
    await h.request("/api/score/config", { method: "PUT", token: admin.token, body: { weights: { availability: 100, validity: 0, price: 0 } } });
    const ok = startVisit(ana.id, "p1");
    await record(ana, ok, { kind: "stockout", productId: "a" });
    await record(ana, ok, { kind: "validity", productId: "b", expirationDate: "2027-06-01", quantity: 1 });
    expect((await finish(ana, ok)).status).toBe(200);
    expect((await scoreOf(admin, ok)).json).toMatchObject({ score: 75, configVersion: 1 });
  });

  it("o banco recusa reescrever a configuração congelada da Visita", async () => {
    const id = await exampleVisit();
    expect(() => h.company.sqlite.prepare("UPDATE visit_scores SET config_json='{}' WHERE visit_id=?").run(id)).toThrow(/frozen/);
    expect(() => h.company.sqlite.prepare("UPDATE visit_scores SET linked_products_json='[]' WHERE visit_id=?").run(id)).toThrow(/frozen/);
  });
});

describe("GET /api/visits/:id/score: permissões", () => {
  it("Admin, Supervisor da Região e Promotor dono leem; os demais não", async () => {
    const id = await exampleVisit();
    expect((await scoreOf(admin, id)).status).toBe(200);
    expect((await scoreOf(supR1, id)).status).toBe(200);
    expect((await scoreOf(ana, id)).status).toBe(200);
    expect((await scoreOf(bia, id)).status).toBe(404);
    expect((await scoreOf(supR2, id)).status).toBe(404);
    expect((await scoreOf(diretoria, id)).status).toBe(403);
    expect((await h.request(`/api/visits/${id}/score`)).status).toBe(401);
    expect((await scoreOf(admin, "nao-e-uuid")).status).toBe(404);
    expect((await scoreOf(admin, uuid())).status).toBe(404);
  });

  it("o Promotor vê os fatos contáveis, nunca o preço sugerido", async () => {
    const id = await exampleVisit();
    const result = await scoreOf(ana, id);
    expect(result.json.pillars.find((pillar: { key: string }) => pillar.key === "price").detail).toBe("Preço de 2 Produtos fora de ±5% ou sem pesquisa");
    expect(result.text).not.toMatch(/suggest|sugerido/i);
  });

  it("não vaza Visita de outra Empresa", async () => {
    h.company.sqlite.exec(`INSERT INTO companies(id,name) VALUES ('c2','Outra');
      INSERT INTO regions(id,company_id,name,time_zone) VALUES ('x1','c2','Outra Região','America/Sao_Paulo');
      INSERT INTO users(id,company_id,username,username_key,role,region_id,password_hash) VALUES ('xu','c2','Fulano','fulano','promotor','x1','h');
      INSERT INTO pdvs(id,company_id,name,clifor,region_id) VALUES ('xp','c2','Loja X','9','x1')`);
    const other = uuid();
    h.company.sqlite.prepare(`INSERT INTO visits(id,company_id,promoter_id,pdv_id,status,started_at,local_date,time_zone) VALUES (?,?,?,?,'COMPLETED',?,?,?)`)
      .run(other, "c2", "xu", "xp", `${day} 10:00:00`, day, "America/Sao_Paulo");
    expect((await scoreOf(admin, other)).status).toBe(404);
    expect((await h.request(`/api/visits/${other}/score/recalculate`, { method: "POST", token: admin.token })).status).toBe(404);
  });
});

describe("/api/score/config", () => {
  it("devolve o padrão 50/30/20 e só o Admin lê e altera", async () => {
    const result = await h.request("/api/score/config", { token: admin.token });
    expect(result.json).toMatchObject({ version: 0, isDefault: true, weights: { availability: 50, validity: 30, price: 20 }, checklistPillars: [] });
    for (const user of [ana, supR1, diretoria]) {
      expect((await h.request("/api/score/config", { token: user.token })).status).toBe(403);
      expect((await h.request("/api/score/config", { method: "PUT", token: user.token, body: { weights: { availability: 50, validity: 30, price: 20 } } })).status).toBe(403);
    }
    expect((await h.request("/api/score/config")).status).toBe(401);
  });

  it("valida o corpo, a soma 100 e recusa Pilar do Checklist enquanto não houver item que pontua", async () => {
    const put = (body: unknown) => h.request("/api/score/config", { method: "PUT", token: admin.token, body });
    expect((await h.request("/api/score/config", { method: "PUT", token: admin.token, rawBody: "[1]" })).status).toBe(400);
    expect((await put({})).status).toBe(400);
    expect((await put({ weights: { availability: "50", validity: 30, price: 20 } })).status).toBe(400);
    const sum = await put({ weights: { availability: 50, validity: 30, price: 30 } });
    expect(sum.status).toBe(422);
    expect(sum.json.error).toBe("Os pesos devem somar 100");
    expect((await put({ weights: { availability: 50.5, validity: 29.5, price: 20 } })).status).toBe(422);
    expect((await put({ weights: { availability: 40, validity: 30, price: 10 }, checklistPillars: [{ id: "g", name: "Gôndola", weight: 20 }] })).status).toBe(422);
  });

  it("cada alteração cria uma versão e só a última fica vigente", async () => {
    const put = (weights: object) => h.request("/api/score/config", { method: "PUT", token: admin.token, body: { weights } });
    expect((await put({ availability: 60, validity: 20, price: 20 })).json.version).toBe(1);
    expect((await put({ availability: 0, validity: 0, price: 100 })).json.version).toBe(2);
    expect(h.company.sqlite.prepare("SELECT COUNT(*) AS n FROM score_configs WHERE is_current=1").get()).toEqual({ n: 1 });
    expect((await h.request("/api/score/config", { token: admin.token })).json).toMatchObject({ version: 2, isDefault: false, weights: { availability: 0, validity: 0, price: 100 } });
  });
});

describe("nota média no Desempenho", () => {
  const period = { from: "2026-12-07", to: "2026-12-12" };
  function scored(promoterId: string, pdvId: string, score: number | null, options: { annulled?: boolean; status?: string; date?: string } = {}) {
    const id = uuid();
    h.company.sqlite.prepare(`INSERT INTO visits(id,company_id,promoter_id,pdv_id,status,started_at,local_date,time_zone,annulled_at) VALUES (?,?,?,?,?,?,?,?,?)`)
      .run(id, "c1", promoterId, pdvId, options.status ?? "COMPLETED", `${options.date ?? day} 10:00:00`, options.date ?? day, "America/Sao_Paulo", options.annulled ? "2026-12-11 10:00:00" : null);
    h.company.sqlite.prepare(`INSERT INTO visit_scores(visit_id,company_id,score,no_score_reason,rules_version,config_json,linked_products_json,pillars_json) VALUES (?,?,?,?,1,'{}','[]','[]')`)
      .run(id, "c1", score, score === null ? "no_applicable_pillar" : null);
  }
  beforeEach(() => {
    scored("ana", "p1", 80); scored("ana", "p2", 60); scored("bia", "p1", 90);
    scored("bia", "p1", 10, { annulled: true }); scored("bia", "p2", null); scored("ana", "p1", 5, { date: "2026-11-01" });
  });

  it("Admin recebe a média simples por período, Promotor, PDV e Região, sem anuladas, sem nota e fora do período", async () => {
    const result = await h.request("/api/performance", { token: admin.token, query: period });
    expect(result.status, result.text).toBe(200);
    expect(result.json.totals).toMatchObject({ score: 76.7, scoredVisits: 3 });
    const byName = Object.fromEntries(result.json.promoters.map((row: { name: string; score: number }) => [row.name, row.score]));
    expect(byName).toEqual({ "Ana Promotora": 70, "Bia Promotora": 90 });
    expect(Object.fromEntries(result.json.scoreByPdv.map((row: { name: string; score: number }) => [row.name, row.score]))).toEqual({ "Loja Um": 85, "Loja Vazia": 60 });
    expect(result.json.scoreByRegion).toEqual([expect.objectContaining({ id: "r1", name: "Campinas", score: 76.7, scoredVisits: 3 })]);
  });

  it("sem nota no período o resultado é null, não 0", async () => {
    const result = await h.request("/api/performance", { token: admin.token, query: { from: "2026-12-01", to: "2026-12-02" } });
    expect(result.json.totals).toMatchObject({ score: null, scoredVisits: 0 });
    expect(result.json.scoreByPdv).toEqual([]);
  });

  it("Supervisor só recebe as Regiões dele", async () => {
    const own = await h.request("/api/performance", { token: supR1.token, query: period });
    expect(own.json.totals.scoredVisits).toBeGreaterThan(0);
    const other = await h.request("/api/performance", { token: supR2.token, query: period });
    expect(other.json.totals).toMatchObject({ score: null, scoredVisits: 0 });
    expect(other.json.scoreByPdv).toEqual([]);
    expect(other.text).not.toMatch(/Ana|Loja Um/);
  });

  it("Diretoria recebe só a média agregada: sem Promotor nem PDV, e Região pequena não aparece sozinha", async () => {
    const result = await h.request("/api/performance", { token: diretoria.token, query: period });
    expect(result.status).toBe(200);
    expect(result.json.totals).toMatchObject({ score: 76.7, scoredVisits: 3 });
    expect(result.json.regions).toEqual([]);
    expect(result.json.scoreByPdv).toBeUndefined();
    expect(result.text).not.toMatch(/Ana|Bia|Promotora|Loja|Campinas/);
  });

  it("Região com Promotores suficientes aparece para a Diretoria com a própria média", async () => {
    for (const id of ["ana", "bia", "extra3"]) {
      if (id === "extra3") h.addUser({ id, role: "promotor", regionId: "r1", username: "Extra 3" });
      h.company.sqlite.prepare("INSERT INTO routes(id,company_id,promoter_id,route_date,created_by) VALUES (?,?,?,?,?)").run(`route-${id}`, "c1", id, "2026-12-07", "adm");
      h.company.sqlite.prepare("INSERT INTO route_stops(id,route_id,pdv_id,order_index) VALUES (?,?,?,1)").run(`stop-${id}`, `route-${id}`, "p1");
      snapshotRevision(h.company.sqlite, `route-${id}`);
    }
    scored("extra3", "p1", 50);
    const result = await h.request("/api/performance", { token: diretoria.token, query: period });
    expect(result.json.regions).toHaveLength(1);
    expect(result.json.regions[0]).toMatchObject({ score: 70, scoredVisits: 4 }); // (80 + 60 + 90 + 50) ÷ 4 = 70
    expect(result.json.promoters).toEqual([]);
    expect(result.text).not.toMatch(/Extra|Ana Promotora|Loja/);
  });
});
