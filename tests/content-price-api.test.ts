import { beforeEach, describe, expect, it } from "vitest";
import { priceDifferencePercent } from "../src/content-price-domain";
import { shiftDay } from "../src/content-report-domain";
import { priceToleranceBounds, priceWithinTolerance } from "../src/execution-score";
import { localDateInTimeZone } from "../src/visit-domain";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";

let h: AppHarness;
let admin: TestUser;
let supervisor: TestUser;
let n = 0;
let events = 0;

type VisitSeed = { promoter: string; pdv: string; status?: string; daysAgo?: number; annulled?: boolean; company?: string };
type PriceSeed = { visit: string; product: string; pdv: string; price: number; competitor?: string | null; competitorPrice?: number | null; company?: string };

const TODAY = localDateInTimeZone(new Date(), "America/Sao_Paulo") as string;
const wide = { from: shiftDay(TODAY, -60), to: TODAY };

function visit(seed: VisitSeed) {
  n += 1;
  const day = shiftDay(TODAY, -(seed.daysAgo ?? (n % 55)));
  h.company.sqlite.prepare(`INSERT INTO visits(id,company_id,promoter_id,pdv_id,status,started_at,completed_at,local_date,time_zone,annulled_at)
    VALUES (?,?,?,?,?,?,?,?,'America/Sao_Paulo',?)`)
    .run(`v${n}`, seed.company ?? "c1", seed.promoter, seed.pdv, seed.status ?? "COMPLETED", `${day} 12:00:00`, `${day} 13:00:00`, day,
      seed.annulled ? "2026-12-11 10:00:00" : null);
  return `v${n}`;
}

function price(seed: PriceSeed) {
  events += 1;
  const company = seed.company ?? "c1";
  h.company.sqlite.prepare(`INSERT INTO visit_events(id,company_id,visit_id,sequence_number,event_type,happened_at,format_version,payload_json)
    VALUES (?,?,?,(SELECT COALESCE(MAX(sequence_number),0)+1 FROM visit_events WHERE visit_id=?),'price_recorded','2026-12-10T12:00:00Z',1,'{}')`)
    .run(`e${events}`, company, seed.visit, seed.visit);
  h.company.sqlite.prepare("INSERT OR IGNORE INTO product_pdvs(product_id,pdv_id) VALUES (?,?)").run(seed.product, seed.pdv);
  h.company.sqlite.prepare(`INSERT INTO visit_price_checks(id,company_id,visit_id,event_id,product_id,pdv_id,observed_price,competitor_name,competitor_price)
    VALUES (?,?,?,?,?,?,?,?,?)`)
    .run(`pc${events}`, company, seed.visit, `e${events}`, seed.product, seed.pdv, seed.price, seed.competitor ?? null, seed.competitorPrice ?? null);
}

const get = (token: string, query: Record<string, string> = {}) => h.request("/api/content/prices", { token, query: { ...wide, ...query } });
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
    INSERT INTO products(id,company_id,name,sku,suggested_price) VALUES ('pr1','c1','Biscoito','B1',10),('pr2','c1','Macarrão','M1',19.99),('pr3','c1','Arroz','A1',NULL),('pr4','c1','Feijão','F1',0);`);
});

describe("faixa de preço", () => {
  it("os limites em centavos são os mesmos da regra da Nota", () => {
    for (const suggested of [0.01, 0.99, 1, 7.5, 9.9, 10, 19.99, 33.33, 1234.56]) {
      const { minCents, maxCents } = priceToleranceBounds(suggested);
      expect(priceWithinTolerance(minCents / 100, suggested)).toBe(true);
      expect(priceWithinTolerance(maxCents / 100, suggested)).toBe(true);
      expect(priceWithinTolerance((minCents - 1) / 100, suggested)).toBe(false);
      expect(priceWithinTolerance((maxCents + 1) / 100, suggested)).toBe(false);
    }
    expect(priceToleranceBounds(10)).toEqual({ minCents: 950, maxCents: 1050 });
  });

  it("passando de 5% por menos que o arredondamento, a diferença não se mostra como 5,0%", () => {
    // 20,99 contra 19,99 é +5,0025%: está acima da faixa e não pode aparecer como "+5,0%".
    expect(priceWithinTolerance(20.99, 19.99)).toBe(false);
    expect(priceDifferencePercent(20.99, 19.99)).toBe(5.1);
    expect(priceDifferencePercent(18.99, 19.99)).toBe(-5.1);
  });

  it("diferença percentual com uma casa, em centavos; sem base não há diferença", () => {
    expect(priceDifferencePercent(10.5, 10)).toBe(5);
    expect(priceDifferencePercent(9.49, 10)).toBe(-5.1);
    expect(priceDifferencePercent(0.3, 0.1 + 0.2)).toBe(0);
    expect(priceDifferencePercent(5, 0)).toBeNull();
    expect(priceDifferencePercent(5, null)).toBeNull();
    expect(priceDifferencePercent(null, 10)).toBeNull();
  });
});

describe("GET /api/content/prices: registros", () => {
  it("no limite exato de 5% está dentro; um centavo além fica acima ou abaixo", async () => {
    for (const [index, observed] of [10.5, 9.5, 10.51, 9.49].entries()) price({ visit: visit({ promoter: "ana", pdv: "p1", daysAgo: index + 1 }), product: "pr1", pdv: "p1", price: observed });
    const result = await get(admin.token, { view: "records" });
    expect(rowsOf(result).map((row) => [row.observed, row.difference, row.band])).toEqual([
      [10.5, 5, "within"], [9.5, -5, "within"], [10.51, 5.1, "above"], [9.49, -5.1, "below"],
    ]);
    expect(result.json.totals).toEqual({ records: 4, within: 2, above: 1, below: 1, none: 0, pdvs: 1, products: 1 });
  });

  it("Produto sem preço sugerido (ou zero) aparece como sem preço sugerido e fica fora de dentro/fora", async () => {
    const v = visit({ promoter: "ana", pdv: "p1" });
    price({ visit: v, product: "pr3", pdv: "p1", price: 5 });
    price({ visit: v, product: "pr4", pdv: "p1", price: 6 });
    const result = await get(admin.token, { view: "records", sort: "product" });
    expect(rowsOf(result)).toMatchObject([
      { product: "Arroz", suggested: null, difference: null, band: "none" },
      { product: "Feijão", suggested: null, difference: null, band: "none" },
    ]);
    expect(result.json.totals).toMatchObject({ within: 0, above: 0, below: 0, none: 2 });
    expect(rowsOf(await get(admin.token))).toMatchObject([
      { name: "Arroz", within: 0, outside: 0, none: 1 },
      { name: "Feijão", within: 0, outside: 0, none: 1 },
    ]);
  });

  it("concorrente com preço mostra a diferença contra o pesquisado; sem preço, só o nome", async () => {
    price({ visit: visit({ promoter: "ana", pdv: "p1", daysAgo: 1 }), product: "pr1", pdv: "p1", price: 10, competitor: "Marca X", competitorPrice: 8.5 });
    price({ visit: visit({ promoter: "ana", pdv: "p1", daysAgo: 2 }), product: "pr1", pdv: "p1", price: 10, competitor: "Marca Y" });
    price({ visit: visit({ promoter: "ana", pdv: "p1", daysAgo: 3 }), product: "pr1", pdv: "p1", price: 10 });
    const result = await get(admin.token, { view: "records" });
    expect(rowsOf(result)).toMatchObject([
      { competitor: "Marca X", competitorPrice: 8.5, competitorDifference: -15 },
      { competitor: "Marca Y", competitorPrice: null, competitorDifference: null },
      { competitor: null, competitorPrice: null, competitorDifference: null },
    ]);
  });

  it("colunas da lista e ordenação por diferença; coluna desconhecida é recusada", async () => {
    price({ visit: visit({ promoter: "ana", pdv: "p1", daysAgo: 1 }), product: "pr1", pdv: "p1", price: 12 });
    price({ visit: visit({ promoter: "ana", pdv: "p1", daysAgo: 2 }), product: "pr1", pdv: "p1", price: 8 });
    price({ visit: visit({ promoter: "ana", pdv: "p1", daysAgo: 3 }), product: "pr3", pdv: "p1", price: 8 });
    const result = await get(admin.token, { view: "records", sort: "difference", dir: "desc" });
    expect(result.json.columns.map((column: { key: string }) => column.key))
      .toEqual(["day", "product", "pdv", "clifor", "observed", "suggested", "difference", "band", "competitor", "competitorPrice", "competitorDifference", "promoter"]);
    expect(rowsOf(result).map((row) => row.difference)).toEqual([20, -20, null]);
    expect((await get(admin.token, { view: "records", sort: "quantity" })).status).toBe(400);
  });
});

describe("GET /api/content/prices: visões e filtros", () => {
  beforeEach(() => {
    const a = visit({ promoter: "ana", pdv: "p1", daysAgo: 1 });
    price({ visit: a, product: "pr1", pdv: "p1", price: 10 });
    price({ visit: a, product: "pr2", pdv: "p1", price: 25 });
    price({ visit: visit({ promoter: "ana", pdv: "p3", daysAgo: 2 }), product: "pr1", pdv: "p3", price: 8 });
    price({ visit: visit({ promoter: "bia", pdv: "p2", daysAgo: 3 }), product: "pr1", pdv: "p2", price: 11 });
    price({ visit: visit({ promoter: "ana", pdv: "p1", status: "INCOMPLETE", daysAgo: 4 }), product: "pr1", pdv: "p1", price: 10.2 });
    price({ visit: visit({ promoter: "ana", pdv: "p1", status: "IN_PROGRESS", daysAgo: 5 }), product: "pr1", pdv: "p1", price: 99 });
    price({ visit: visit({ promoter: "ana", pdv: "p1", annulled: true, daysAgo: 6 }), product: "pr1", pdv: "p1", price: 99 });
  });

  it("por Produto: dentro e fora da faixa, abrindo pelo nome", async () => {
    const result = await get(admin.token);
    expect(result.json.view).toBe("products");
    expect(result.json.columns.map((column: { key: string }) => column.key)).toEqual(["name", "within", "outside", "above", "below", "none"]);
    expect(rowsOf(result)).toEqual([
      { id: "pr1", name: "Biscoito", within: 2, outside: 2, above: 1, below: 1, none: 0 },
      { id: "pr2", name: "Macarrão", within: 0, outside: 1, above: 1, below: 0, none: 0 },
    ]);
    expect(rowsOf(await get(admin.token, { sort: "outside", dir: "asc" })).map((row) => row.id)).toEqual(["pr2", "pr1"]);
  });

  it("por PDV", async () => {
    expect(rowsOf(await get(admin.token, { view: "pdvs" }))).toEqual([
      { id: "p1", name: "Loja Centro", clifor: "111", within: 2, outside: 1, above: 1, below: 0, none: 0 },
      { id: "p2", name: "Loja Norte", clifor: "222", within: 0, outside: 1, above: 1, below: 0, none: 0 },
      { id: "p3", name: "Loja Sul", clifor: "333", within: 0, outside: 1, above: 0, below: 1, none: 0 },
    ]);
  });

  it("anulada e em andamento nunca entram; incompleta entra por padrão e sai em só completas", async () => {
    expect((await get(admin.token, { view: "records" })).json.totals.records).toBe(5);
    expect((await get(admin.token, { view: "records", situation: "completed" })).json.totals.records).toBe(4);
  });

  it("filtro por situação do preço e por Produto, combinados", async () => {
    const above = await get(admin.token, { view: "records", price: "above" });
    expect(rowsOf(above).map((row) => row.observed)).toEqual([25, 11]);
    expect(above.json.totals).toMatchObject({ records: 2, above: 2, within: 0 });
    expect(rowsOf(await get(admin.token, { view: "records", price: "above", productId: "pr1" })).map((row) => row.observed)).toEqual([11]);
    expect(rowsOf(await get(admin.token, { price: "below" }))).toMatchObject([{ id: "pr1", below: 1 }]);
    expect((await get(admin.token, { price: "caro" })).status).toBe(400);
    expect((await get(admin.token, { productId: "nada" })).status).toBe(404);
  });

  it("recorte vazio responde zerado, sem erro", async () => {
    const result = await get(admin.token, { from: "2025-01-01", to: "2025-01-31" });
    expect(result.status).toBe(200);
    expect(result.json.rows).toEqual([]);
    expect(result.json.totals).toEqual({ records: 0, within: 0, above: 0, below: 0, none: 0, pdvs: 0, products: 0 });
  });

  it("o Supervisor só enxerga a Região dele", async () => {
    expect((await get(supervisor.token, { view: "records" })).json.totals.records).toBe(4);
    expect((await get(supervisor.token, { view: "records" })).text).not.toMatch(/Loja Norte|Bia/);
    expect((await get(supervisor.token, { regionId: "r2" })).status).toBe(404);
  });

  it("Diretoria e Promotor recebem 403; anônimo 401", async () => {
    const director = h.addUser({ id: "dir", role: "diretoria", username: "Diretor" });
    const promoter = h.addUser({ id: "pro", role: "promotor", username: "Pro Promotor", regionId: "r1" });
    for (const token of [director.token, promoter.token]) {
      const result = await get(token);
      expect(result.status).toBe(403);
      expect(result.text).not.toMatch(/19[.,]99|suggested|sugerido/i);
    }
    expect((await h.request("/api/content/prices", { query: wide })).status).toBe(401);
  });

  it("o pacote do Promotor entrega os Produtos sem o preço sugerido", async () => {
    const promoter = h.addUser({ id: "pro", role: "promotor", username: "Pro Promotor", regionId: "r1" });
    const result = await h.request("/api/field/package", { token: promoter.token });
    expect(result.status).toBe(200);
    expect(result.text).toContain("Macarrão");
    expect(result.text).not.toMatch(/19\.99|suggested|sugerido/i);
  });

  it("o preço sugerido não aparece nas outras respostas da área Conteúdo", async () => {
    for (const path of ["filters", "boxes", "validity", "stockouts"]) {
      const result = await h.request(`/api/content/${path}`, { token: admin.token, query: path === "filters" ? {} : { ...wide, view: path === "boxes" ? "visits" : "records" } });
      expect(result.status).toBe(200);
      expect(result.text).not.toMatch(/suggested|sugerido|19\.99/i);
    }
  });

  it("nenhuma resposta traz coordenada, e é privada", async () => {
    h.company.sqlite.exec("UPDATE visits SET start_latitude=-22.9,start_longitude=-43.2,end_latitude=-22.9,end_longitude=-43.2");
    for (const view of ["products", "pdvs", "records"]) {
      const result = await get(admin.token, { view });
      expect(result.status).toBe(200);
      expect(result.text).not.toMatch(/latitude|longitude|-22\.9\b|-43\.2\b/i);
      expect(result.headers.get("cache-control")).toBe("private, no-store");
    }
  });

  it("nunca mistura Empresas", async () => {
    h.company.sqlite.exec(`INSERT INTO companies(id,name) VALUES ('c2','Outra Empresa');
      INSERT INTO regions(id,company_id,name,time_zone) VALUES ('r9','c2','Região Outra','America/Sao_Paulo');
      INSERT INTO users(id,company_id,username,username_key,role,region_id,active,password_hash,must_change_password) VALUES ('zed','c2','Zed Outra','zed outra','promotor','r9',1,'x',0);
      INSERT INTO pdvs(id,company_id,name,clifor,region_id) VALUES ('p9','c2','Loja Outra','999','r9');
      INSERT INTO products(id,company_id,name,sku,suggested_price) VALUES ('pr9','c2','Produto Alheio','Z9',3);`);
    price({ visit: visit({ promoter: "zed", pdv: "p9", company: "c2", daysAgo: 1 }), product: "pr9", pdv: "p9", price: 3, competitor: "Segredo alheio", company: "c2" });
    const result = await get(admin.token, { view: "records" });
    expect(result.text).not.toMatch(/Produto Alheio|Loja Outra|Zed|Segredo alheio/);
    expect(result.json.totals.records).toBe(5);
    expect((await get(admin.token, { productId: "pr9" })).status).toBe(404);
  });
});

describe("GET /api/content/prices: paginação", () => {
  it("52 registros: 50 na primeira página e 2 na segunda", async () => {
    for (let index = 0; index < 52; index += 1) {
      h.company.sqlite.prepare("INSERT INTO pdvs(id,company_id,name,clifor,region_id) VALUES (?,?,?,?,'r1')").run(`px${index}`, "c1", `Loja ${index}`, `9${index}`);
      price({ visit: visit({ promoter: "ana", pdv: `px${index}` }), product: "pr1", pdv: `px${index}`, price: 10 });
    }
    const first = await get(admin.token, { view: "records" });
    expect(rowsOf(first)).toHaveLength(50);
    expect(first.json).toMatchObject({ hasMore: true, page: 1, pageSize: 50 });
    const second = await get(admin.token, { view: "records", page: "2" });
    expect(rowsOf(second)).toHaveLength(2);
    expect(second.json.hasMore).toBe(false);
  });
});

describe("GET /api/content/prices: filtro por coluna (ticket 30)", () => {
  it("filtra pela situação e pelas diferenças calculadas depois da consulta", async () => {
    const v = visit({ promoter: "ana", pdv: "p1", daysAgo: 1 });
    price({ visit: v, product: "pr1", pdv: "p1", price: 10, competitor: "Rival", competitorPrice: 12 });
    price({ visit: v, product: "pr3", pdv: "p1", price: 5 });
    const products = async (query: Record<string, string>) => rowsOf(await get(admin.token, { view: "records", ...query })).map((row) => row.product);
    expect(await products({ "f.band": "none" })).toEqual(["Arroz"]);
    expect(await products({ "f.competitorDifference": ">0" })).toEqual(["Biscoito"]);
    expect(await products({ csort: "competitor", cdir: "asc" })).toEqual(["Biscoito", "Arroz"]);
  });
});
