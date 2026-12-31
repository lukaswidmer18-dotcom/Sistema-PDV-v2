import { beforeEach, describe, expect, it } from "vitest";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";

let h: AppHarness;
let admin: TestUser;
let supervisor: TestUser;
let n = 0;

type VisitSeed = { promoter: string; pdv: string; status?: string; boxes?: number | null; day?: string; annulled?: boolean; company?: string; lat?: number };

function visit(seed: VisitSeed) {
  n += 1;
  // Um PDV só recebe uma Visita por Promotor por dia: sem `day`, cada Visita cai num dia diferente de dezembro.
  const day = seed.day ?? `2026-12-${String(n).padStart(2, "0")}`;
  h.company.sqlite.prepare(`INSERT INTO visits(id,company_id,promoter_id,pdv_id,status,started_at,completed_at,boxes_generated,local_date,time_zone,annulled_at,start_latitude,start_longitude,end_latitude,end_longitude)
    VALUES (?,?,?,?,?,?,?,?,?,'America/Sao_Paulo',?,?,?,?,?)`)
    .run(`v${n}`, seed.company ?? "c1", seed.promoter, seed.pdv, seed.status ?? "COMPLETED", `${day} 12:00:00`, `${day} 13:00:00`,
      seed.boxes === undefined ? 4 : seed.boxes, day, seed.annulled ? "2026-12-11 10:00:00" : null, seed.lat ?? null, seed.lat ?? null, seed.lat ?? null, seed.lat ?? null);
  return `v${n}`;
}

const period = { from: "2026-12-01", to: "2026-12-31" };
const get = (token: string, query: Record<string, string> = {}, path = "/api/content/boxes") => h.request(path, { token, query: { ...period, ...query } });

beforeEach(() => {
  n = 0;
  h = createAppHarness();
  h.addRegion("r1", "Campinas");
  h.addRegion("r2", "Manaus", "America/Manaus");
  h.addUser({ id: "ana", username: "Ana Promotora", role: "promotor", regionId: "r1" });
  h.addUser({ id: "bia", username: "Bia Promotora", role: "promotor", regionId: "r2" });
  admin = h.addUser({ id: "adm", role: "admin", username: "Admin Um" });
  supervisor = h.addUser({ id: "sup", role: "supervisor", regionId: "r1", username: "Sup Um" });
  h.company.sqlite.exec(`INSERT INTO pdvs(id,company_id,name,clifor,region_id) VALUES ('p1','c1','Loja Centro','111','r1'),('p2','c1','Loja Norte','222','r2'),('p3','c1','Loja 100%','333','r1')`);
});

describe("GET /api/content/boxes: contagem", () => {
  it("soma caixas por Promotor, por PDV e geral, só com Visita concluída ou incompleta com quantidade", async () => {
    visit({ promoter: "ana", pdv: "p1", boxes: 4 });
    visit({ promoter: "ana", pdv: "p1", boxes: 6, status: "INCOMPLETE" });
    visit({ promoter: "ana", pdv: "p3", boxes: 0 });
    visit({ promoter: "bia", pdv: "p2", boxes: 10 });
    // Fora da conta: anulada, em andamento, não atendida e sem quantidade.
    visit({ promoter: "ana", pdv: "p1", boxes: 99, annulled: true });
    visit({ promoter: "ana", pdv: "p1", boxes: 99, status: "IN_PROGRESS" });
    visit({ promoter: "ana", pdv: "p1", boxes: 99, status: "NOT_ATTENDED" });
    visit({ promoter: "ana", pdv: "p1", boxes: null });

    const byPromoter = await get(admin.token);
    expect(byPromoter.status).toBe(200);
    expect(byPromoter.json.totals).toEqual({ boxes: 20, visits: 4, promoters: 2, pdvs: 3 });
    expect(byPromoter.json.rows).toEqual([{ id: "ana", name: "Ana Promotora", visits: 3, boxes: 10 }, { id: "bia", name: "Bia Promotora", visits: 1, boxes: 10 }]);
    expect(byPromoter.json.columns.map((column: { key: string }) => column.key)).toEqual(["name", "visits", "boxes"]);

    const byPdv = await get(admin.token, { view: "pdvs", sort: "boxes", dir: "desc" });
    expect(byPdv.json.rows.map((row: { name: string; boxes: number }) => [row.name, row.boxes])).toEqual([["Loja Centro", 10], ["Loja Norte", 10], ["Loja 100%", 0]]);
  });

  it("o filtro de situação conta só as completas", async () => {
    visit({ promoter: "ana", pdv: "p1", boxes: 4 });
    visit({ promoter: "ana", pdv: "p1", boxes: 6, status: "INCOMPLETE" });
    const result = await get(admin.token, { situation: "completed" });
    expect(result.json.totals).toMatchObject({ boxes: 4, visits: 1 });
  });

  it("a lista de Visitas traz data, Promotor, PDV, situação e quantidade, com a Visita mais recente primeiro", async () => {
    const older = visit({ promoter: "ana", pdv: "p1", boxes: 2, day: "2026-12-02" });
    const newer = visit({ promoter: "bia", pdv: "p2", boxes: 5, day: "2026-12-09", status: "INCOMPLETE" });
    const result = await get(admin.token, { view: "visits" });
    expect(result.json.rows.map((row: { id: string }) => row.id)).toEqual([newer, older]);
    expect(result.json.rows[0]).toMatchObject({ day: "2026-12-09", promoter: "Bia Promotora", pdv: "Loja Norte", clifor: "222", situation: "INCOMPLETE", boxes: 5 });
    expect(result.json.columns.map((column: { key: string }) => column.key)).toEqual(["day", "promoter", "pdv", "clifor", "situation", "boxes"]);
  });

  it("clicar numa linha: filtra por Promotor e por PDV; a busca acha por nome ou Clifor e trata % como texto", async () => {
    visit({ promoter: "ana", pdv: "p1", boxes: 2 });
    visit({ promoter: "bia", pdv: "p2", boxes: 5 });
    visit({ promoter: "ana", pdv: "p3", boxes: 1 });
    expect((await get(admin.token, { view: "visits", promoterId: "bia" })).json.rows).toHaveLength(1);
    expect((await get(admin.token, { view: "visits", pdvId: "p3" })).json.totals.boxes).toBe(1);
    expect((await get(admin.token, { q: "centro" })).json.totals.boxes).toBe(2);
    expect((await get(admin.token, { q: "222" })).json.totals.boxes).toBe(5);
    expect((await get(admin.token, { q: "100%" })).json.totals.boxes).toBe(1);
    expect((await get(admin.token, { q: "%" })).json.totals.boxes).toBe(1);
  });

  it("filtra pelo dia da Visita e respeita as bordas do período", async () => {
    visit({ promoter: "ana", pdv: "p1", boxes: 1, day: "2026-11-30" });
    visit({ promoter: "ana", pdv: "p1", boxes: 2, day: "2026-12-01" });
    visit({ promoter: "ana", pdv: "p1", boxes: 4, day: "2026-12-31" });
    visit({ promoter: "ana", pdv: "p1", boxes: 8, day: "2027-01-01" });
    expect((await get(admin.token)).json.totals).toMatchObject({ boxes: 6, visits: 2 });
  });

  it("recorte sem Visita devolve lista vazia, não erro", async () => {
    const result = await get(admin.token);
    expect(result.status).toBe(200);
    expect(result.json).toMatchObject({ rows: [], hasMore: false, totals: { boxes: 0, visits: 0 } });
  });

  it("o total por Promotor bate com o de caixas do Desempenho para as Visitas completas", async () => {
    visit({ promoter: "ana", pdv: "p1", boxes: 4, day: "2026-12-03" });
    visit({ promoter: "ana", pdv: "p3", boxes: 7, day: "2026-12-04" });
    visit({ promoter: "bia", pdv: "p2", boxes: 5, day: "2026-12-05" });
    visit({ promoter: "bia", pdv: "p2", boxes: 9, day: "2026-12-06", status: "INCOMPLETE" });
    const content = await get(admin.token, { situation: "completed" });
    const performance = await h.request("/api/performance", { token: admin.token, query: { from: "2026-12-01", to: "2026-12-30" } });
    const boxesOf = (rows: Array<{ id: string; boxes: number }>) => Object.fromEntries(rows.map((row) => [row.id, row.boxes]));
    expect(boxesOf(content.json.rows)).toEqual(boxesOf(performance.json.promoters));
    expect(content.json.totals.boxes).toBe(performance.json.totals.boxes);
  });

  it("sem média por hora, produtividade nem duração da Visita, e sem coordenada", async () => {
    visit({ promoter: "ana", pdv: "p1", boxes: 3, lat: -22.123456 });
    for (const view of ["promoters", "pdvs", "visits"]) {
      const result = await get(admin.token, { view });
      expect(result.text).not.toMatch(/latitude|longitude|accuracy|"lat"|"lng"|22\.123456/i);
      expect(result.text).not.toMatch(/average|avg|perHour|porHora|duration|duração|rank|position/i);
    }
  });
});

describe("GET /api/content/boxes: filtros comuns", () => {
  it("aceita 12 meses e recusa 12 meses e um dia, data inexistente e início depois do fim", async () => {
    expect((await get(admin.token, { from: "2026-01-01", to: "2026-12-31" })).status).toBe(200);
    const tooLong = await get(admin.token, { from: "2026-01-01", to: "2027-01-01" });
    expect(tooLong.status).toBe(400);
    expect(tooLong.json.error).toMatch(/12 meses/);
    expect((await get(admin.token, { from: "2026-02-30", to: "2026-03-10" })).status).toBe(400);
    expect((await get(admin.token, { from: "2026-03-10", to: "2026-03-01" })).json.error).toMatch(/inicial/);
  });

  it("sem período usa o mês corrente da Empresa", async () => {
    const result = await h.request("/api/content/boxes", { token: admin.token });
    expect(result.status).toBe(200);
    expect(result.json.from).toMatch(/^\d{4}-\d{2}-01$/);
  });

  it("lista de 50 linhas, com a página 2 e o aviso de que há mais", async () => {
    for (let index = 0; index < 52; index += 1) {
      h.company.sqlite.prepare("INSERT INTO pdvs(id,company_id,name,clifor,region_id) VALUES (?,?,?,?,?)").run(`q${index}`, "c1", `Loja Extra ${index}`, `9${index}`, "r1");
      visit({ promoter: "ana", pdv: `q${index}`, boxes: index + 1, day: "2026-12-10" });
    }
    const first = await get(admin.token, { view: "visits", sort: "boxes", dir: "asc" });
    expect(first.json).toMatchObject({ page: 1, pageSize: 50, hasMore: true });
    expect(first.json.rows).toHaveLength(50);
    expect(first.json.rows[0].boxes).toBe(1);
    const second = await get(admin.token, { view: "visits", sort: "boxes", dir: "asc", page: "2" });
    expect(second.json).toMatchObject({ page: 2, hasMore: false });
    expect(second.json.rows.map((row: { boxes: number }) => row.boxes)).toEqual([51, 52]);
  });

  it("ordena por coluna nos dois sentidos e recusa coluna que não existe", async () => {
    visit({ promoter: "ana", pdv: "p1", boxes: 1 });
    visit({ promoter: "bia", pdv: "p2", boxes: 9 });
    expect((await get(admin.token, { sort: "boxes", dir: "desc" })).json.rows[0].name).toBe("Bia Promotora");
    expect((await get(admin.token, { sort: "boxes", dir: "asc" })).json.rows[0].name).toBe("Ana Promotora");
    expect((await get(admin.token, { sort: "name; DROP TABLE visits" })).status).toBe(400);
    expect((await get(admin.token, { sort: "latitude" })).status).toBe(400);
  });

  it("carrega as Regiões e os Promotores dos filtros", async () => {
    const result = await get(admin.token, {}, "/api/content/filters");
    expect(result.json.regions.map((region: { name: string }) => region.name)).toEqual(["Campinas", "Manaus"]);
    expect(result.json.promoters.map((promoter: { name: string }) => promoter.name)).toEqual(["Ana Promotora", "Bia Promotora"]);
  });
});

describe("GET /api/content/*: escopo e contrato", () => {
  it("Supervisor só enxerga a Região dele nos dados e nos filtros", async () => {
    visit({ promoter: "ana", pdv: "p1", boxes: 2 });
    visit({ promoter: "bia", pdv: "p2", boxes: 5 });
    const data = await get(supervisor.token);
    expect(data.json.rows.map((row: { name: string }) => row.name)).toEqual(["Ana Promotora"]);
    expect(data.json.totals.boxes).toBe(2);
    expect(data.text).not.toMatch(/Bia|Manaus|Loja Norte/);
    const options = await get(supervisor.token, {}, "/api/content/filters");
    expect(options.json.regions).toEqual([{ id: "r1", name: "Campinas" }]);
    expect(options.json.promoters.map((promoter: { name: string }) => promoter.name)).toEqual(["Ana Promotora"]);
  });

  it("Supervisor pedindo outra Região recebe não encontrado; pedir a dele funciona; Promotor de outra Região dá vazio", async () => {
    visit({ promoter: "bia", pdv: "p2", boxes: 5 });
    expect((await get(supervisor.token, { regionId: "r2" })).status).toBe(404);
    expect((await get(supervisor.token, { regionId: "r1" })).status).toBe(200);
    const other = await get(supervisor.token, { promoterId: "bia" });
    expect(other.status).toBe(200);
    expect(other.json.rows).toEqual([]);
  });

  it("Admin filtra por Região", async () => {
    visit({ promoter: "ana", pdv: "p1", boxes: 2 });
    visit({ promoter: "bia", pdv: "p2", boxes: 5 });
    expect((await get(admin.token, { regionId: "r2" })).json.totals.boxes).toBe(5);
  });

  it("Visita fica na Região da Jornada, não na do Promotor hoje", async () => {
    h.company.sqlite.exec(`INSERT INTO journeys(id,company_id,promoter_id,region_id,local_date,started_at,time_zone) VALUES ('j1','c1','ana','r1','2026-12-10','2026-12-10 11:00:00','America/Sao_Paulo')`);
    const id = visit({ promoter: "ana", pdv: "p1", boxes: 3, day: "2026-12-10" });
    h.company.sqlite.prepare("UPDATE visits SET journey_id='j1' WHERE id=?").run(id);
    // A Promotora muda de Região depois: a Visita antiga continua na Região da Jornada.
    h.company.sqlite.exec("UPDATE users SET region_id='r2' WHERE id='ana'");
    expect((await get(supervisor.token)).json.totals.boxes).toBe(3);
    expect((await get(admin.token, { regionId: "r1" })).json.totals.boxes).toBe(3);
    expect((await get(admin.token, { regionId: "r2" })).json.totals.boxes).toBe(0);
  });

  it("Diretoria e Promotor recebem 403 e o anônimo 401, nas duas rotas", async () => {
    const diretoria = h.addUser({ role: "diretoria", username: "Diretoria Um" });
    const promoter = h.addUser({ role: "promotor", regionId: "r1", username: "Promotor Tres" });
    for (const path of ["/api/content/boxes", "/api/content/filters"]) {
      expect((await get(diretoria.token, {}, path)).status).toBe(403);
      expect((await get(promoter.token, {}, path)).status).toBe(403);
      expect((await h.request(path, { query: period })).status).toBe(401);
    }
  });

  it("Supervisor sem Região ativa recebe 403", async () => {
    const orphan = h.addUser({ role: "supervisor", username: "Sup Sem Regiao" });
    expect((await get(orphan.token)).status).toBe(403);
  });

  it("nunca mistura Empresas: dado da outra Empresa não aparece e os ids dela dão não encontrado", async () => {
    h.company.sqlite.exec(`INSERT INTO companies(id,name) VALUES ('c2','Outra Empresa');
      INSERT INTO regions(id,company_id,name,time_zone) VALUES ('r9','c2','Região Outra','America/Sao_Paulo');
      INSERT INTO users(id,company_id,username,username_key,role,region_id,active,password_hash,must_change_password) VALUES ('zed','c2','Zed Outra','zed outra','promotor','r9',1,'x',0);
      INSERT INTO pdvs(id,company_id,name,clifor,region_id) VALUES ('p9','c2','Loja Outra','999','r9');`);
    visit({ promoter: "zed", pdv: "p9", boxes: 77, company: "c2" });
    visit({ promoter: "ana", pdv: "p1", boxes: 2 });
    for (const view of ["promoters", "pdvs", "visits"]) {
      const result = await get(admin.token, { view });
      expect(result.json.totals.boxes).toBe(2);
      expect(result.text).not.toMatch(/Zed|Loja Outra|Região Outra|"boxes":77\b/);
    }
    expect((await get(admin.token, {}, "/api/content/filters")).text).not.toMatch(/Zed|Região Outra/);
    expect((await get(admin.token, { regionId: "r9" })).status).toBe(404);
    expect((await get(admin.token, { promoterId: "zed" })).status).toBe(404);
    expect((await get(admin.token, { pdvId: "p9" })).status).toBe(404);
  });

  it("as respostas não ficam em cache compartilhado", async () => {
    const result = await h.request("/api/content/boxes", { token: admin.token, query: period });
    expect(result.headers.get("cache-control")).toBe("private, no-store");
  });
});

describe("GET /api/content/boxes: filtro por coluna (ticket 30)", () => {
  beforeEach(() => {
    visit({ promoter: "ana", pdv: "p1", boxes: 4, day: "2026-12-02" });
    visit({ promoter: "ana", pdv: "p3", boxes: 1, day: "2026-12-03", status: "INCOMPLETE" });
    visit({ promoter: "bia", pdv: "p2", boxes: 9, day: "2026-12-04" });
  });
  const days = (result: { json: { rows: Array<{ day: string }> } }) => result.json.rows.map((row) => row.day);

  it("filtra por qualquer coluna sem mexer nos totais do recorte", async () => {
    const result = await get(admin.token, { view: "visits", "f.promoter": "ana", "f.boxes": ">2" });
    expect(days(result)).toEqual(["2026-12-02"]);
    expect(result.json).toMatchObject({ page: 1, hasMore: false, truncated: false });
    expect(result.json.totals.boxes).toBe(14);
    expect(days(await get(admin.token, { view: "visits", "f.situation": "INCOMPLETE" }))).toEqual(["2026-12-03"]);
    expect((await get(admin.token, { "f.name": "bia" })).json.rows.map((row: { id: string }) => row.id)).toEqual(["bia"]);
  });

  it("ordena por coluna que o relatório não ordenava no banco", async () => {
    const result = await get(admin.token, { view: "visits", csort: "clifor", cdir: "asc" });
    expect(result.json.rows.map((row: { clifor: string }) => row.clifor)).toEqual(["111", "222", "333"]);
  });

  it("o Supervisor continua só na Região dele", async () => {
    expect((await get(supervisor.token, { view: "visits", "f.promoter": "bia" })).json.rows).toEqual([]);
  });

  it("a exportação sai com o mesmo recorte", async () => {
    const res = await h.request("/api/exports", { method: "POST", token: admin.token, body: { report: "boxes", format: "xlsx", query: new URLSearchParams({ ...period, view: "visits", "f.promoter": "ana", csort: "boxes", cdir: "asc" }).toString() } });
    expect(res.status, res.text).toBe(200);
    expect(res.json.rows.map((row: { boxes: number }) => row.boxes)).toEqual([1, 4]);
    expect(res.json.filters).toContainEqual(["Colunas", "Promotor: ana · ordem: Caixas abertas crescente"]);
  });
});
