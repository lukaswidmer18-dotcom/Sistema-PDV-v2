import { beforeEach, describe, expect, it } from "vitest";
import { shiftDay } from "../src/content-report-domain";
import { stockoutShares } from "../src/content-stockout-domain";
import { localDateInTimeZone } from "../src/visit-domain";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";

let h: AppHarness;
let admin: TestUser;
let supervisor: TestUser;
let n = 0;
let events = 0;

type VisitSeed = { promoter: string; pdv: string; status?: string; day?: string; annulled?: boolean; company?: string; lat?: number; allAvailable?: boolean };

const TODAY = localDateInTimeZone(new Date(), "America/Sao_Paulo") as string;
const wide = { from: shiftDay(TODAY, -60), to: TODAY };

function visit(seed: VisitSeed) {
  n += 1;
  // Um PDV só recebe uma Visita por Promotor por dia: sem `day`, cada Visita cai num dia diferente.
  const day = seed.day ?? shiftDay(TODAY, -(n % 55));
  h.company.sqlite.prepare(`INSERT INTO visits(id,company_id,promoter_id,pdv_id,status,started_at,completed_at,local_date,time_zone,annulled_at,all_available,start_latitude,start_longitude,end_latitude,end_longitude)
    VALUES (?,?,?,?,?,?,?,?,'America/Sao_Paulo',?,?,?,?,?,?)`)
    .run(`v${n}`, seed.company ?? "c1", seed.promoter, seed.pdv, seed.status ?? "COMPLETED", `${day} 12:00:00`, `${day} 13:00:00`, day,
      seed.annulled ? "2026-12-11 10:00:00" : null, seed.allAvailable ? 1 : 0, seed.lat ?? null, seed.lat ?? null, seed.lat ?? null, seed.lat ?? null);
  return `v${n}`;
}

type StockoutSeed = { visit: string; product: string; pdv: string; observation?: string; company?: string };

function stockout(seed: StockoutSeed) {
  events += 1;
  const company = seed.company ?? "c1";
  h.company.sqlite.prepare(`INSERT INTO visit_events(id,company_id,visit_id,sequence_number,event_type,happened_at,format_version,payload_json)
    VALUES (?,?,?,(SELECT COALESCE(MAX(sequence_number),0)+1 FROM visit_events WHERE visit_id=?),'stockout_recorded','2026-12-10T12:00:00Z',1,'{}')`)
    .run(`e${events}`, company, seed.visit, seed.visit);
  h.company.sqlite.prepare("INSERT OR IGNORE INTO product_pdvs(product_id,pdv_id) VALUES (?,?)").run(seed.product, seed.pdv);
  h.company.sqlite.prepare("INSERT INTO visit_stockouts(id,company_id,visit_id,event_id,product_id,pdv_id,observation) VALUES (?,?,?,?,?,?,?)")
    .run(`vs${events}`, company, seed.visit, `e${events}`, seed.product, seed.pdv, seed.observation ?? "");
}

const get = (token: string, query: Record<string, string> = {}) => h.request("/api/content/stockouts", { token, query: { ...wide, ...query } });
const rowsOf = (result: { json: { rows: Array<Record<string, unknown>> } }) => result.json.rows;

beforeEach(() => {
  n = 0;
  events = 0;
  h = createAppHarness();
  h.addRegion("r1", "Campinas");
  h.addRegion("r2", "Manaus", "America/Manaus");
  h.addUser({ id: "ana", username: "Ana Promotora", role: "promotor", regionId: "r1" });
  h.addUser({ id: "bia", username: "Bia Promotora", role: "promotor", regionId: "r2" });
  admin = h.addUser({ id: "adm", role: "admin", username: "Admin Um" });
  supervisor = h.addUser({ id: "sup", role: "supervisor", regionId: "r1", username: "Sup Um" });
  h.company.sqlite.exec(`INSERT INTO pdvs(id,company_id,name,clifor,region_id) VALUES ('p1','c1','Loja Centro','111','r1'),('p2','c1','Loja Norte','222','r2'),('p3','c1','Loja Sul','333','r1');
    INSERT INTO products(id,company_id,name,sku,suggested_price) VALUES ('pr1','c1','Biscoito','B1',7.5),('pr2','c1','Macarrão','M1',9.9),('pr3','c1','Arroz','A1',20);`);
});

describe("stockoutShares", () => {
  it("as três parcelas somam 100 mesmo quando a divisão não é exata", () => {
    for (const counts of [[1, 1, 1], [2, 2, 3], [1, 5, 1], [7, 0, 0], [333, 333, 334]] as const) {
      const shares = stockoutShares({ withStockout: counts[0], allAvailable: counts[1], noRecord: counts[2] });
      expect(shares.withStockout + shares.allAvailable + shares.noRecord).toBe(100);
    }
    expect(stockoutShares({ withStockout: 1, allAvailable: 1, noRecord: 1 })).toEqual({ withStockout: 34, allAvailable: 33, noRecord: 33 });
  });

  it("parcela sem Visita nunca ganha a sobra do arredondamento", () => {
    expect(stockoutShares({ withStockout: 0, allAvailable: 1, noRecord: 2 })).toEqual({ withStockout: 0, allAvailable: 33, noRecord: 67 });
  });

  it("recorte sem Visita completa fica zerado", () => {
    expect(stockoutShares({ withStockout: 0, allAvailable: 0, noRecord: 0 })).toEqual({ withStockout: 0, allAvailable: 0, noRecord: 0 });
  });
});

describe("GET /api/content/stockouts: proporção das Visitas completas", () => {
  beforeEach(() => {
    stockout({ visit: visit({ promoter: "ana", pdv: "p1" }), product: "pr1", pdv: "p1" });
    // Marcada "Todos disponíveis" e ainda assim com Ruptura registrada: conta como com Ruptura.
    stockout({ visit: visit({ promoter: "ana", pdv: "p1", allAvailable: true }), product: "pr2", pdv: "p1" });
    visit({ promoter: "ana", pdv: "p1", allAvailable: true });
    visit({ promoter: "ana", pdv: "p3" });
    stockout({ visit: visit({ promoter: "ana", pdv: "p1", status: "INCOMPLETE" }), product: "pr1", pdv: "p1" });
    stockout({ visit: visit({ promoter: "ana", pdv: "p1", status: "IN_PROGRESS" }), product: "pr1", pdv: "p1" });
    stockout({ visit: visit({ promoter: "ana", pdv: "p1", annulled: true }), product: "pr1", pdv: "p1" });
  });

  it("separa com Ruptura, Todos disponíveis e sem registro, somando 100", async () => {
    const { json } = await get(admin.token);
    expect(json.proportion).toEqual({
      completed: 4, withStockout: 2, allAvailable: 1, noRecord: 1,
      shares: { withStockout: 50, allAvailable: 25, noRecord: 25 },
    });
  });

  it("não muda com o filtro de situação da Visita nem com o de Produto", async () => {
    const base = (await get(admin.token)).json.proportion;
    expect((await get(admin.token, { situation: "completed" })).json.proportion).toEqual(base);
    expect((await get(admin.token, { productId: "pr2" })).json.proportion).toEqual(base);
  });

  it("acompanha o recorte de PDV", async () => {
    expect((await get(admin.token, { pdvId: "p3" })).json.proportion).toMatchObject({ completed: 1, noRecord: 1, shares: { noRecord: 100 } });
  });

  it("a lista inclui a incompleta por padrão e a deixa de fora em só completas; anulada e em andamento nunca entram", async () => {
    expect((await get(admin.token, { view: "records" })).json.totals).toMatchObject({ visits: 3, records: 3 });
    expect((await get(admin.token, { view: "records", situation: "completed" })).json.totals).toMatchObject({ visits: 2, records: 2 });
  });

  it("recorte vazio responde zerado, sem erro", async () => {
    const result = await get(admin.token, { from: "2025-01-01", to: "2025-01-31" });
    expect(result.status).toBe(200);
    expect(result.json.rows).toEqual([]);
    expect(result.json.totals).toEqual({ records: 0, visits: 0, pdvs: 0, products: 0 });
    expect(result.json.proportion).toEqual({ completed: 0, withStockout: 0, allAvailable: 0, noRecord: 0, shares: { withStockout: 0, allAvailable: 0, noRecord: 0 } });
  });
});

describe("GET /api/content/stockouts: visões", () => {
  beforeEach(() => {
    const a = visit({ promoter: "ana", pdv: "p1", day: shiftDay(TODAY, -1) });
    stockout({ visit: a, product: "pr1", pdv: "p1", observation: "Sem entrega" });
    stockout({ visit: a, product: "pr2", pdv: "p1", observation: "Sem entrega" });
    const b = visit({ promoter: "ana", pdv: "p3", day: shiftDay(TODAY, -2) });
    stockout({ visit: b, product: "pr1", pdv: "p3", observation: "Gôndola vazia" });
    stockout({ visit: b, product: "pr3", pdv: "p3" });
    const c = visit({ promoter: "bia", pdv: "p2", day: shiftDay(TODAY, -3) });
    stockout({ visit: c, product: "pr1", pdv: "p2", observation: "Atraso" });
    stockout({ visit: c, product: "pr2", pdv: "p2", observation: "Pedido não feito" });
  });

  it("por Produto: número de Visitas e de PDVs, ordenável", async () => {
    const byName = await get(admin.token);
    expect(byName.json.view).toBe("products");
    expect(byName.json.columns.map((column: { key: string }) => column.key)).toEqual(["name", "visits", "pdvs"]);
    expect(rowsOf(byName)).toEqual([
      { id: "pr3", name: "Arroz", visits: 1, pdvs: 1 },
      { id: "pr1", name: "Biscoito", visits: 3, pdvs: 3 },
      { id: "pr2", name: "Macarrão", visits: 2, pdvs: 2 },
    ]);
    const byVisits = await get(admin.token, { sort: "visits", dir: "desc" });
    expect(rowsOf(byVisits).map((row) => row.name)).toEqual(["Biscoito", "Macarrão", "Arroz"]);
    expect((await get(admin.token, { sort: "observation" })).status).toBe(400);
  });

  it("por PDV e por Região", async () => {
    expect(rowsOf(await get(admin.token, { view: "pdvs" }))).toEqual([
      { id: "p1", name: "Loja Centro", clifor: "111", visits: 1, products: 2 },
      { id: "p2", name: "Loja Norte", clifor: "222", visits: 1, products: 2 },
      { id: "p3", name: "Loja Sul", clifor: "333", visits: 1, products: 2 },
    ]);
    expect(rowsOf(await get(admin.token, { view: "regions" }))).toEqual([
      { id: "r1", name: "Campinas", visits: 2, pdvs: 2, products: 3 },
      { id: "r2", name: "Manaus", visits: 1, pdvs: 1, products: 2 },
    ]);
  });

  it("registros: uma linha por Visita, mais recente primeiro, com cada observação escrita uma vez", async () => {
    const result = await get(admin.token, { view: "records" });
    expect(result.json.columns.map((column: { key: string }) => column.key)).toEqual(["day", "pdv", "clifor", "region", "products", "observation", "promoter"]);
    expect(rowsOf(result)).toMatchObject([
      { id: "v1", visitId: "v1", pdv: "Loja Centro", region: "Campinas", promoter: "Ana Promotora", products: "Biscoito, Macarrão", observation: "Sem entrega" },
      { id: "v2", pdv: "Loja Sul", products: "Arroz, Biscoito", observation: "Biscoito: Gôndola vazia" },
      { id: "v3", pdv: "Loja Norte", region: "Manaus", products: "Biscoito, Macarrão", observation: "Biscoito: Atraso · Macarrão: Pedido não feito" },
    ]);
    expect(result.json.totals).toEqual({ records: 6, visits: 3, pdvs: 3, products: 3 });
  });

  it("o filtro de Produto recorta a lista e os totais; Produto desconhecido é não encontrado", async () => {
    const result = await get(admin.token, { view: "records", productId: "pr2" });
    expect(rowsOf(result)).toMatchObject([{ id: "v1", products: "Macarrão", observation: "Sem entrega" }, { id: "v3", products: "Macarrão", observation: "Pedido não feito" }]);
    expect(result.json.totals).toEqual({ records: 2, visits: 2, pdvs: 2, products: 1 });
    expect((await get(admin.token, { productId: "nada" })).status).toBe(404);
  });

  it("o Supervisor só enxerga a Região dele, também na proporção", async () => {
    const mine = await get(supervisor.token, { view: "records" });
    expect(rowsOf(mine).map((row) => row.pdv)).toEqual(["Loja Centro", "Loja Sul"]);
    expect(mine.json.proportion).toMatchObject({ completed: 2, withStockout: 2 });
    expect((await get(supervisor.token, { regionId: "r2" })).status).toBe(404);
    expect((await get(admin.token)).json.proportion).toMatchObject({ completed: 3 });
  });

  it("Diretoria e Promotor recebem 403; anônimo 401", async () => {
    const director = h.addUser({ id: "dir", role: "diretoria", username: "Diretor" });
    const promoter = h.addUser({ id: "pro", role: "promotor", username: "Pro Promotor", regionId: "r1" });
    expect((await get(director.token)).status).toBe(403);
    expect((await get(promoter.token)).status).toBe(403);
    expect((await h.request("/api/content/stockouts", { query: wide })).status).toBe(401);
  });

  it("nenhuma resposta traz quantidade, coordenada ou preço sugerido, e é privada", async () => {
    h.company.sqlite.exec("UPDATE visits SET start_latitude=-22.9,start_longitude=-43.2");
    for (const view of ["products", "pdvs", "regions", "records"]) {
      const result = await get(admin.token, { view });
      expect(result.status).toBe(200);
      expect(result.text).not.toMatch(/quantity|quantidade|dep[oó]sito|latitude|longitude|suggested|sugerido|-22\.9\b|-43\.2\b/i);
      expect(result.headers.get("cache-control")).toBe("private, no-store");
    }
  });

  it("nunca mistura Empresas", async () => {
    h.company.sqlite.exec(`INSERT INTO companies(id,name) VALUES ('c2','Outra Empresa');
      INSERT INTO regions(id,company_id,name,time_zone) VALUES ('r9','c2','Região Outra','America/Sao_Paulo');
      INSERT INTO users(id,company_id,username,username_key,role,region_id,active,password_hash,must_change_password) VALUES ('zed','c2','Zed Outra','zed outra','promotor','r9',1,'x',0);
      INSERT INTO pdvs(id,company_id,name,clifor,region_id) VALUES ('p9','c2','Loja Outra','999','r9');
      INSERT INTO products(id,company_id,name,sku) VALUES ('pr9','c2','Produto Alheio','Z9');`);
    stockout({ visit: visit({ promoter: "zed", pdv: "p9", company: "c2", day: shiftDay(TODAY, -1) }), product: "pr9", pdv: "p9", observation: "Segredo alheio", company: "c2" });
    const result = await get(admin.token, { view: "records" });
    expect(result.text).not.toMatch(/Produto Alheio|Loja Outra|Zed|Segredo alheio/);
    expect(result.json.proportion.completed).toBe(3);
    expect((await get(admin.token, { productId: "pr9" })).status).toBe(404);
    expect((await get(admin.token, { pdvId: "p9" })).status).toBe(404);
  });
});

describe("GET /api/content/stockouts: paginação", () => {
  it("52 Visitas com Ruptura: 50 na primeira página e 2 na segunda", async () => {
    for (let index = 0; index < 52; index += 1) {
      h.company.sqlite.prepare("INSERT INTO pdvs(id,company_id,name,clifor,region_id) VALUES (?,?,?,?,'r1')").run(`px${index}`, "c1", `Loja ${index}`, `9${index}`);
      stockout({ visit: visit({ promoter: "ana", pdv: `px${index}` }), product: "pr1", pdv: `px${index}` });
    }
    const first = await get(admin.token, { view: "records" });
    expect(rowsOf(first)).toHaveLength(50);
    expect(rowsOf(first).every((row) => row.products === "Biscoito")).toBe(true);
    expect(first.json).toMatchObject({ hasMore: true, page: 1, pageSize: 50 });
    const second = await get(admin.token, { view: "records", page: "2" });
    expect(rowsOf(second)).toHaveLength(2);
    expect(second.json.hasMore).toBe(false);
  });
});

describe("GET /api/content/stockouts: filtro por coluna (ticket 30)", () => {
  it("filtra pelos Produtos e pela observação, montados depois da consulta", async () => {
    const first = visit({ promoter: "ana", pdv: "p1" });
    const second = visit({ promoter: "bia", pdv: "p2" });
    stockout({ visit: first, product: "pr1", pdv: "p1", observation: "gôndola vazia" });
    stockout({ visit: second, product: "pr3", pdv: "p2" });
    const byProduct = await get(admin.token, { view: "records", "f.products": "arroz" });
    expect(rowsOf(byProduct).map((row) => row.pdv)).toEqual(["Loja Norte"]);
    expect(rowsOf(await get(admin.token, { view: "records", "f.observation": "gondola" })).map((row) => row.pdv)).toEqual(["Loja Centro"]);
    expect(rowsOf(await get(admin.token, { view: "pdvs", "f.products": "1", "f.name": "centro" }))).toHaveLength(1);
  });
});
