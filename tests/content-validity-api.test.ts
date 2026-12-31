import { beforeEach, describe, expect, it } from "vitest";
import { shiftDay } from "../src/content-report-domain";
import { parseValidityFilters, validitySituation } from "../src/content-validity-domain";
import { loadValidityReport } from "../src/content-validity-service";
import { localDateInTimeZone } from "../src/visit-domain";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";

let h: AppHarness;
let admin: TestUser;
let supervisor: TestUser;
let n = 0;
let events = 0;

type VisitSeed = { promoter: string; pdv: string; status?: string; day?: string; annulled?: boolean; company?: string; lat?: number };

function visit(seed: VisitSeed) {
  n += 1;
  // Um PDV só recebe uma Visita por Promotor por dia: sem `day`, cada Visita cai num dia diferente.
  const day = seed.day ?? shiftDay(TODAY, -(n % 55));
  h.company.sqlite.prepare(`INSERT INTO visits(id,company_id,promoter_id,pdv_id,status,started_at,completed_at,local_date,time_zone,annulled_at,start_latitude,start_longitude,end_latitude,end_longitude)
    VALUES (?,?,?,?,?,?,?,?,'America/Sao_Paulo',?,?,?,?,?)`)
    .run(`v${n}`, seed.company ?? "c1", seed.promoter, seed.pdv, seed.status ?? "COMPLETED", `${day} 12:00:00`, `${day} 13:00:00`, day,
      seed.annulled ? "2026-12-11 10:00:00" : null, seed.lat ?? null, seed.lat ?? null, seed.lat ?? null, seed.lat ?? null);
  return `v${n}`;
}

type ValiditySeed = { visit: string; product: string; pdv: string; expiration: string; quantity?: number; company?: string };

function validity(seed: ValiditySeed) {
  events += 1;
  const company = seed.company ?? "c1";
  h.company.sqlite.prepare(`INSERT INTO visit_events(id,company_id,visit_id,sequence_number,event_type,happened_at,format_version,payload_json)
    VALUES (?,?,?,(SELECT COALESCE(MAX(sequence_number),0)+1 FROM visit_events WHERE visit_id=?),'validity_recorded','2026-12-10T12:00:00Z',1,'{}')`)
    .run(`e${events}`, company, seed.visit, seed.visit);
  h.company.sqlite.prepare("INSERT OR IGNORE INTO product_pdvs(product_id,pdv_id) VALUES (?,?)").run(seed.product, seed.pdv);
  h.company.sqlite.prepare(`INSERT INTO visit_validities(id,company_id,visit_id,event_id,product_id,pdv_id,expiration_date,quantity) VALUES (?,?,?,?,?,?,?,?)`)
    .run(`vv${events}`, company, seed.visit, `e${events}`, seed.product, seed.pdv, seed.expiration, seed.quantity ?? 1);
  return `e${events}`;
}

// O "hoje" da Região de Campinas (America/Sao_Paulo), a mesma do PDV p1, para fixar as fronteiras de vencimento.
const TODAY = localDateInTimeZone(new Date(), "America/Sao_Paulo") as string;
const rel = (days: number) => shiftDay(TODAY, days);

const wide = { from: shiftDay(TODAY, -60), to: TODAY };
const get = (token: string, query: Record<string, string> = {}, path = "/api/content/validity") => h.request(path, { token, query: { ...wide, ...query } });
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
  h.company.sqlite.exec(`INSERT INTO pdvs(id,company_id,name,clifor,region_id) VALUES ('p1','c1','Loja Centro','111','r1'),('p2','c1','Loja Norte','222','r2'),('p3','c1','Loja 100%','333','r1');
    INSERT INTO products(id,company_id,name,sku,suggested_price) VALUES ('pr1','c1','Biscoito','B1',7.5),('pr2','c1','Macarrão','M1',9.9),('pr3','c1','Arroz','A1',20);`);
});

describe("GET /api/content/validity: situação de vencimento", () => {
  it("cada registro recebe a mesma situação da função pura, nas fronteiras de hoje, 30 e 31 dias", async () => {
    const offsets = [-2, -1, 0, 1, 29, 30, 31, 90];
    offsets.forEach((offset, index) => {
      const v = visit({ promoter: "ana", pdv: "p1", day: shiftDay(TODAY, -index) });
      validity({ visit: v, product: "pr1", pdv: "p1", expiration: rel(offset), quantity: 1 });
    });
    const result = await get(admin.token, { view: "records", sort: "expiration", dir: "asc" });
    const rows = rowsOf(result);
    expect(rows.map((row) => row.expiration)).toEqual(offsets.map(rel));
    for (const row of rows) expect(row.expiry).toBe(validitySituation(String(row.expiration), TODAY));
    expect(rows.map((row) => row.expiry)).toEqual(["expired", "expired", "soon", "soon", "soon", "soon", "later", "later"]);
    expect(rows[2]).toMatchObject({ expiration: TODAY, expiry: "soon" });
    expect(rows[5]).toMatchObject({ expiration: rel(30), expiry: "soon" });
    expect(rows[6]).toMatchObject({ expiration: rel(31), expiry: "later" });
  });

  it("o filtro de situação de vencimento separa vencido, até 30 dias e depois; valor desconhecido é recusado", async () => {
    [[-5, "pr1"], [3, "pr2"], [45, "pr3"]].forEach(([offset, product], index) => {
      const v = visit({ promoter: "ana", pdv: "p1", day: shiftDay(TODAY, -index) });
      validity({ visit: v, product: String(product), pdv: "p1", expiration: rel(Number(offset)) });
    });
    const only = async (expiry: string) => rowsOf(await get(admin.token, { view: "records", expiry })).map((row) => row.product);
    expect(await only("expired")).toEqual(["Biscoito"]);
    expect(await only("soon")).toEqual(["Macarrão"]);
    expect(await only("later")).toEqual(["Arroz"]);
    expect((await get(admin.token, { view: "records", expiry: "all" })).json.rows).toHaveLength(3);
    const invalid = await get(admin.token, { expiry: "amanhã" });
    expect(invalid.status).toBe(400);
  });
});

describe("GET /api/content/validity: fuso da Região do PDV", () => {
  const scope = { companyId: "c1", regionId: null };
  const filters = (query: Record<string, string> = {}) => {
    const parsed = parseValidityFilters({ from: "2026-11-01", to: "2026-12-31", view: "records", ...query }, "2026-12-15");
    if (!parsed.ok) throw new Error(parsed.error);
    return parsed.value;
  };
  const expiryOf = async (now: string, pdv?: string) => {
    const report = await loadValidityReport(h.company.d1, scope, filters(pdv ? { pdvId: pdv } : {}), new Date(now));
    return Object.fromEntries(report.rows.map((row) => [row.pdv, row.expiry]));
  };

  beforeEach(() => {
    h.addRegion("r3", "Auckland", "Pacific/Auckland");
    h.company.sqlite.exec("INSERT INTO pdvs(id,company_id,name,clifor,region_id) VALUES ('p4','c1','Loja Sul','444','r3'),('p5','c1','Loja Sem Região','555',NULL)");
    h.addUser({ id: "cid", username: "Cid Promotor", role: "promotor", regionId: "r3" });
    h.addUser({ id: "dan", username: "Dan Promotor", role: "promotor" });
    const promoterOf: Record<string, string> = { p1: "ana", p4: "cid", p5: "dan" };
    for (const pdv of ["p1", "p4", "p5"]) {
      const v = visit({ promoter: promoterOf[pdv]!, pdv, day: "2026-12-10" });
      validity({ visit: v, product: "pr1", pdv, expiration: "2026-12-15" });
    }
  });

  it("o mesmo vencimento muda de situação conforme o dia de hoje de cada Região", async () => {
    // 15/12 às 12h UTC: ainda é dia 15 em São Paulo (09h), mas já é dia 16 em Auckland (01h).
    const midday = await expiryOf("2026-12-15T12:00:00Z");
    expect(midday["Loja Centro"]).toBe("soon");
    expect(midday["Loja Sul"]).toBe("expired");
  });

  it("o vencido muda sozinho na meia-noite local, sem reprocessar", async () => {
    expect((await expiryOf("2026-12-16T02:59:00Z"))["Loja Centro"]).toBe("soon");
    expect((await expiryOf("2026-12-16T03:00:00Z"))["Loja Centro"]).toBe("expired");
  });

  it("PDV sem Região usa o dia de hoje da Empresa", async () => {
    const result = await expiryOf("2026-12-15T12:00:00Z");
    expect(["soon", "expired"]).toContain(result["Loja Sem Região"]);
    expect(result["Loja Sem Região"]).toBe(result["Loja Centro"]);
  });
});

describe("GET /api/content/validity: visões e totais", () => {
  beforeEach(() => {
    const a = visit({ promoter: "ana", pdv: "p1", day: shiftDay(TODAY, -1) });
    validity({ visit: a, product: "pr1", pdv: "p1", expiration: rel(-3), quantity: 5 });
    validity({ visit: a, product: "pr2", pdv: "p1", expiration: rel(10), quantity: 2 });
    const b = visit({ promoter: "ana", pdv: "p3", day: shiftDay(TODAY, -1) });
    validity({ visit: b, product: "pr1", pdv: "p3", expiration: rel(-1), quantity: 4 });
    validity({ visit: b, product: "pr2", pdv: "p3", expiration: rel(60), quantity: 8 });
    const c = visit({ promoter: "bia", pdv: "p2", day: shiftDay(TODAY, -2) });
    validity({ visit: c, product: "pr2", pdv: "p2", expiration: rel(5), quantity: 1 });
  });

  it("por Produto: quantidade vencida, a vencer, depois e número de PDVs afetados", async () => {
    const result = await get(admin.token);
    expect(result.status).toBe(200);
    expect(result.json.view).toBe("products");
    expect(result.json.columns.map((column: { key: string }) => column.key)).toEqual(["name", "expired", "soon", "later", "pdvs"]);
    expect(rowsOf(result)).toEqual([
      { id: "pr1", name: "Biscoito", expired: 9, soon: 0, later: 0, pdvs: 2 },
      { id: "pr2", name: "Macarrão", expired: 0, soon: 3, later: 8, pdvs: 2 },
    ]);
    expect(result.json.totals).toEqual({ records: 5, expired: 9, soon: 3, later: 8, pdvs: 3, products: 2 });
  });

  it("por PDV: os mesmos números por PDV e os Produtos afetados", async () => {
    const result = await get(admin.token, { view: "pdvs" });
    expect(result.json.columns.map((column: { key: string }) => column.key)).toEqual(["name", "clifor", "expired", "soon", "later", "products"]);
    expect(rowsOf(result)).toEqual([
      { id: "p3", name: "Loja 100%", clifor: "333", expired: 4, soon: 0, later: 8, products: 1 },
      { id: "p1", name: "Loja Centro", clifor: "111", expired: 5, soon: 2, later: 0, products: 2 },
      { id: "p2", name: "Loja Norte", clifor: "222", expired: 0, soon: 1, later: 0, products: 1 },
    ]);
  });

  it("lista de registros: Produto, PDV, vencimento, quantidade, situação, data da Visita e a Visita de origem", async () => {
    const result = await get(admin.token, { view: "records", pdvId: "p1" });
    expect(result.json.columns.map((column: { key: string }) => column.key)).toEqual(["product", "pdv", "clifor", "expiration", "quantity", "expiry", "day", "promoter"]);
    expect(rowsOf(result)).toHaveLength(2);
    expect(rowsOf(result)[0]).toMatchObject({
      product: "Biscoito", pdv: "Loja Centro", clifor: "111", expiration: rel(-3), quantity: 5, expiry: "expired", day: shiftDay(TODAY, -1), promoter: "Ana Promotora", visitId: "v1",
    });
    expect(rowsOf(result)[0]).toHaveProperty("startedAt");
    expect(rowsOf(result)[0]).not.toHaveProperty("eventId");
  });

  it("clicar numa linha agregada: filtra a lista por Produto e por PDV", async () => {
    expect(rowsOf(await get(admin.token, { view: "records", productId: "pr2" }))).toHaveLength(3);
    expect(rowsOf(await get(admin.token, { view: "records", productId: "pr2", pdvId: "p3" }))).toHaveLength(1);
    expect((await get(admin.token, { productId: "pr1", expiry: "expired" })).json.totals).toMatchObject({ records: 2, expired: 9, pdvs: 2 });
  });

  it("a busca de PDV acha por nome ou Clifor e trata % como texto", async () => {
    expect((await get(admin.token, { q: "centro" })).json.totals.records).toBe(2);
    expect((await get(admin.token, { q: "222" })).json.totals.records).toBe(1);
    expect((await get(admin.token, { q: "%" })).json.totals.records).toBe(2);
  });

  it("recorta pelo dia da Visita em que o registro foi colhido, não pela data de vencimento", async () => {
    const edge = await get(admin.token, { from: shiftDay(TODAY, -1), to: shiftDay(TODAY, -1), view: "records" });
    expect(rowsOf(edge)).toHaveLength(4);
    const none = await get(admin.token, { from: TODAY, to: TODAY, view: "records" });
    expect(none.status).toBe(200);
    expect(none.json).toMatchObject({ rows: [], hasMore: false, totals: { records: 0, expired: 0, soon: 0, later: 0, pdvs: 0, products: 0 } });
  });

  it("filtra por Região, por Promotor e por Produto; Produto inexistente é não encontrado", async () => {
    expect((await get(admin.token, { regionId: "r2" })).json.totals.records).toBe(1);
    expect((await get(admin.token, { promoterId: "bia" })).json.totals.records).toBe(1);
    expect((await get(admin.token, { productId: "pr3" })).json.totals.records).toBe(0);
    const missing = await get(admin.token, { productId: "nao-existe" });
    expect(missing.status).toBe(404);
    expect(missing.json.error).toBe("Produto não encontrado");
  });

  it("ordena por coluna e recusa coluna fora da lista", async () => {
    const byQuantity = await get(admin.token, { view: "records", sort: "quantity", dir: "desc" });
    expect(rowsOf(byQuantity).map((row) => row.quantity)).toEqual([8, 5, 4, 2, 1]);
    const byExpiration = await get(admin.token, { view: "records" });
    expect(rowsOf(byExpiration).map((row) => row.expiration)).toEqual([rel(-3), rel(-1), rel(5), rel(10), rel(60)]);
    expect((await get(admin.token, { view: "records", sort: "expiration; DROP TABLE visits" })).status).toBe(400);
    expect((await get(admin.token, { view: "records", sort: "boxes" })).status).toBe(400);
  });
});

describe("GET /api/content/validity: quais Visitas entram", () => {
  it("anulada e em andamento nunca entram; incompleta entra por padrão e sai no filtro 'só completas'", async () => {
    validity({ visit: visit({ promoter: "ana", pdv: "p1", day: shiftDay(TODAY, -1) }), product: "pr1", pdv: "p1", expiration: rel(1), quantity: 1 });
    validity({ visit: visit({ promoter: "ana", pdv: "p3", status: "INCOMPLETE", day: shiftDay(TODAY, -1) }), product: "pr1", pdv: "p3", expiration: rel(1), quantity: 2 });
    validity({ visit: visit({ promoter: "ana", pdv: "p1", annulled: true, day: shiftDay(TODAY, -2) }), product: "pr1", pdv: "p1", expiration: rel(1), quantity: 100 });
    validity({ visit: visit({ promoter: "ana", pdv: "p1", status: "IN_PROGRESS", day: shiftDay(TODAY, -3) }), product: "pr1", pdv: "p1", expiration: rel(1), quantity: 100 });
    expect((await get(admin.token)).json.totals).toMatchObject({ records: 2, soon: 3 });
    expect((await get(admin.token, { situation: "completed" })).json.totals).toMatchObject({ records: 1, soon: 1 });
    expect((await get(admin.token, { situation: "tudo" })).status).toBe(400);
  });
});

describe("GET /api/content/validity: campos extras da Empresa", () => {
  it("os campos extras ativos viram colunas da lista de registros, com o valor de cada registro", async () => {
    h.company.sqlite.exec(`INSERT INTO form_field_configs(id,company_id,form_kind,field_key,label,answer_type,required,active,position) VALUES
      ('f1','c1','validity','product_id','Produto','product',1,1,1),
      ('f2','c1','validity','expiration_date','Data de validade','date',1,1,2),
      ('f3','c1','validity','quantity','Quantidade','integer',1,1,3),
      ('f4','c1','validity','lote','Lote','text',0,1,4),
      ('f5','c1','validity','refrigerado','Refrigerado','yes_no',0,1,5),
      ('f6','c1','validity','antigo','Campo antigo','text',0,0,6)`);
    const a = visit({ promoter: "ana", pdv: "p1", day: shiftDay(TODAY, -1) });
    const withExtras = validity({ visit: a, product: "pr1", pdv: "p1", expiration: rel(4), quantity: 3 });
    validity({ visit: a, product: "pr2", pdv: "p1", expiration: rel(5), quantity: 3 });
    const insert = h.company.sqlite.prepare("INSERT INTO visit_form_extra_answers(id,company_id,visit_id,event_id,form_kind,field_key,label_snapshot,answer_type,answer_json) VALUES (?,?,?,?,'validity',?,?,?,?)");
    insert.run("x1", "c1", a, withExtras, "lote", "Lote", "text", JSON.stringify("L-778"));
    insert.run("x2", "c1", a, withExtras, "refrigerado", "Refrigerado", "yes_no", JSON.stringify(true));

    const result = await get(admin.token, { view: "records" });
    expect(result.json.columns.slice(-2)).toEqual([{ key: "extra:lote", label: "Lote" }, { key: "extra:refrigerado", label: "Refrigerado" }]);
    expect(result.json.columns.map((column: { key: string }) => column.key)).not.toContain("extra:antigo");
    expect(result.json.columns.map((column: { key: string }) => column.key)).not.toContain("extra:expiration_date");
    expect(rowsOf(result)[0]).toMatchObject({ product: "Biscoito", "extra:lote": "L-778", "extra:refrigerado": "Sim" });
    expect(rowsOf(result)[1]).toMatchObject({ product: "Macarrão", "extra:lote": null, "extra:refrigerado": null });
    // Nas visões agregadas as colunas extras não entram.
    expect((await get(admin.token)).json.columns.map((column: { key: string }) => column.key)).not.toContain("extra:lote");
  });

  it("sem campos extras configurados a lista traz só as colunas fixas", async () => {
    validity({ visit: visit({ promoter: "ana", pdv: "p1" }), product: "pr1", pdv: "p1", expiration: rel(2) });
    expect((await get(admin.token, { view: "records" })).json.columns).toHaveLength(8);
  });
});

describe("GET /api/content/validity: paginação", () => {
  it("52 registros: 50 na primeira página, 2 na segunda, com 'há mais'", async () => {
    for (let index = 0; index < 52; index += 1) {
      h.company.sqlite.prepare("INSERT INTO pdvs(id,company_id,name,clifor,region_id) VALUES (?,?,?,?,'r1')").run(`px${index}`, "c1", `Loja ${index}`, `9${index}`);
      validity({ visit: visit({ promoter: "ana", pdv: `px${index}` }), product: "pr1", pdv: `px${index}`, expiration: rel(index + 1) });
    }
    const first = await get(admin.token, { view: "records" });
    expect(rowsOf(first)).toHaveLength(50);
    expect(first.json).toMatchObject({ hasMore: true, page: 1, pageSize: 50 });
    const second = await get(admin.token, { view: "records", page: "2" });
    expect(rowsOf(second)).toHaveLength(2);
    expect(second.json.hasMore).toBe(false);
    expect(first.json.totals.records).toBe(52);
  });

  it("período de 12 meses é aceito e 12 meses e um dia é recusado", async () => {
    expect((await get(admin.token, { from: "2026-01-16", to: "2027-01-15" })).status).toBe(200);
    const refused = await get(admin.token, { from: "2026-01-15", to: "2027-01-15" });
    expect(refused.status).toBe(400);
    expect(refused.json.error).toContain("12 meses");
  });

  it("sem período usa o mês corrente da Empresa", async () => {
    const result = await h.request("/api/content/validity", { token: admin.token });
    expect(result.status).toBe(200);
    expect(result.json.from).toBe(`${TODAY.slice(0, 7)}-01`);
    expect(result.json.to).toBe(TODAY);
  });
});

describe("GET /api/content/validity: perfis, escopo e sigilo", () => {
  beforeEach(() => {
    validity({ visit: visit({ promoter: "ana", pdv: "p1", day: shiftDay(TODAY, -1), lat: -22.9 }), product: "pr1", pdv: "p1", expiration: rel(-1), quantity: 3 });
    validity({ visit: visit({ promoter: "bia", pdv: "p2", day: shiftDay(TODAY, -1), lat: -3.1 }), product: "pr2", pdv: "p2", expiration: rel(2), quantity: 6 });
  });

  it("o Supervisor só enxerga a Região dele; pedir outra Região é não encontrado", async () => {
    const mine = await get(supervisor.token, { view: "records" });
    expect(rowsOf(mine).map((row) => row.pdv)).toEqual(["Loja Centro"]);
    expect(mine.json.totals.records).toBe(1);
    expect((await get(supervisor.token, { regionId: "r2" })).status).toBe(404);
    expect((await get(supervisor.token, { regionId: "r1" })).json.totals.records).toBe(1);
    expect((await get(admin.token)).json.totals.records).toBe(2);
  });

  it("sem Jornada, a Visita conta na Região atual do Promotor", async () => {
    h.company.sqlite.exec("UPDATE users SET region_id='r2' WHERE id='ana'");
    // A Visita de Ana passa a contar na Região atual dela (r2): some para o Supervisor de r1.
    expect((await get(supervisor.token)).json.totals.records).toBe(0);
  });

  it("Diretoria e Promotor recebem 403; anônimo 401; Supervisor sem Região 403", async () => {
    const director = h.addUser({ id: "dir", role: "diretoria", username: "Diretor" });
    const promoter = h.addUser({ id: "pro", role: "promotor", username: "Pro Promotor", regionId: "r1" });
    expect((await get(director.token)).status).toBe(403);
    expect((await get(promoter.token)).status).toBe(403);
    expect((await h.request("/api/content/validity", { query: wide })).status).toBe(401);
    const lost = h.addUser({ id: "sup2", role: "supervisor", username: "Sup Sem Região" });
    expect((await get(lost.token)).status).toBe(403);
  });

  it("nenhuma resposta traz coordenada nem o preço sugerido do Produto", async () => {
    for (const view of ["products", "pdvs", "records"]) {
      const result = await get(admin.token, { view });
      expect(result.text).not.toMatch(/latitude|longitude|suggested|sugerido|-22\.9\b|-3\.1\b/i);
    }
  });

  it("nunca mistura Empresas: dado da outra Empresa não aparece e os ids dela dão não encontrado", async () => {
    h.company.sqlite.exec(`INSERT INTO companies(id,name) VALUES ('c2','Outra Empresa');
      INSERT INTO regions(id,company_id,name,time_zone) VALUES ('r9','c2','Região Outra','America/Sao_Paulo');
      INSERT INTO users(id,company_id,username,username_key,role,region_id,active,password_hash,must_change_password) VALUES ('zed','c2','Zed Outra','zed outra','promotor','r9',1,'x',0);
      INSERT INTO pdvs(id,company_id,name,clifor,region_id) VALUES ('p9','c2','Loja Outra','999','r9');
      INSERT INTO products(id,company_id,name,sku) VALUES ('pr9','c2','Produto Alheio','Z9');`);
    validity({ visit: visit({ promoter: "zed", pdv: "p9", company: "c2", day: shiftDay(TODAY, -1) }), product: "pr9", pdv: "p9", expiration: rel(1), quantity: 777, company: "c2" });
    const result = await get(admin.token, { view: "records" });
    expect(result.text).not.toMatch(/Produto Alheio|Loja Outra|Zed/);
    expect(result.json.totals.records).toBe(2);
    expect((await get(admin.token, { productId: "pr9" })).status).toBe(404);
    expect((await get(admin.token, { pdvId: "p9" })).status).toBe(404);
    expect((await get(admin.token, { regionId: "r9" })).status).toBe(404);
    expect((await get(admin.token, {}, "/api/content/filters")).text).not.toMatch(/Produto Alheio/);
  });

  it("a resposta é privada e sem cache", async () => {
    expect((await get(admin.token)).headers.get("cache-control")).toBe("private, no-store");
  });

  it("o filtro traz o catálogo de Produtos ativos da Empresa para o filtro de Produto", async () => {
    h.company.sqlite.exec("UPDATE products SET active=0 WHERE id='pr3'");
    const result = await get(supervisor.token, {}, "/api/content/filters");
    expect(result.json.products).toEqual([{ id: "pr1", name: "Biscoito", sku: "B1" }, { id: "pr2", name: "Macarrão", sku: "M1" }]);
  });
});

describe("GET /api/content/validity: filtro por coluna (ticket 30)", () => {
  it("filtra por situação, vencimento e quantidade", async () => {
    const v = visit({ promoter: "ana", pdv: "p1" });
    validity({ visit: v, product: "pr1", pdv: "p1", expiration: rel(-5), quantity: 3 });
    validity({ visit: v, product: "pr2", pdv: "p1", expiration: rel(60), quantity: 8 });
    const products = async (query: Record<string, string>) => rowsOf(await get(admin.token, { view: "records", ...query })).map((row) => row.product);
    expect(await products({ "f.expiry": "expired" })).toEqual(["Biscoito"]);
    expect(await products({ "f.expiration": rel(60) })).toEqual(["Macarrão"]);
    expect(await products({ "f.quantity": ">=8" })).toEqual(["Macarrão"]);
    expect(rowsOf(await get(admin.token, { "f.expired": ">0" })).map((row) => row.name)).toEqual(["Biscoito"]);
  });
});
