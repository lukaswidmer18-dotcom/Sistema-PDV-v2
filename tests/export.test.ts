import { beforeEach, describe, expect, it } from "vitest";
import { buildExportCsv, buildExportXlsx, exportFileName } from "../src/export-file";
import type { ExportPayload } from "../src/export-domain";
import { readXlsxGrid } from "../src/import-xlsx";
import { listZipEntries, readZipEntry } from "../src/import-zip";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";

let h: AppHarness;
let admin: TestUser;
let supervisor: TestUser;
let ana: TestUser;
let beto: TestUser;
let director: TestUser;

function addPdv(id: string, name: string, regionId: string) {
  h.company.sqlite.prepare("INSERT INTO pdvs(id,company_id,name,clifor,region_id,latitude,longitude) VALUES (?,?,?,?,?,-22.9,-47.06)")
    .run(id, h.companyId, name, `CL-${id}`, regionId);
}

function addVisit(id: string, promoterId: string, pdvId: string, day = "2026-12-10") {
  h.company.sqlite.prepare(`INSERT INTO visits(id,company_id,promoter_id,pdv_id,status,started_at,completed_at,local_date,time_zone,boxes_generated,start_latitude,start_longitude)
    VALUES (?,?,?,?,'COMPLETED',?,?,?,'America/Sao_Paulo',3,-22.901,-47.06)`)
    .run(id, h.companyId, promoterId, pdvId, `${day} 12:00:00`, `${day} 12:30:00`, day);
}

const log = () => h.company.sqlite.prepare("SELECT user_id,role,report,format,row_count,filters_json FROM export_log ORDER BY created_at,id").all() as Array<Record<string, unknown>>;
const ask = (body: Record<string, unknown>, token = admin.token) => h.request("/api/exports", { method: "POST", token, body });
const visits = (query = "", token = admin.token) => ask({ report: "visits", format: "xlsx", query }, token);

beforeEach(() => {
  h = createAppHarness();
  h.addRegion("r1", "Campinas");
  h.addRegion("r2", "Sorocaba");
  admin = h.addUser({ role: "admin", username: "Admin" });
  supervisor = h.addUser({ role: "supervisor", regionId: "r1", username: "Sup" });
  ana = h.addUser({ role: "promotor", regionId: "r1", username: "Ana" });
  beto = h.addUser({ role: "promotor", regionId: "r2", username: "Beto" });
  director = h.addUser({ role: "diretoria", username: "Diretora" });
  addPdv("p1", "Mercado Central", "r1");
  addPdv("p2", "Atacado Sul", "r2");
  addVisit("v1", ana.id, "p1");
  addVisit("v2", beto.id, "p2", "2026-12-11");
});

describe("POST /api/exports: Visitas", () => {
  it("devolve ao Admin as linhas e os filtros da tela e registra a exportação", async () => {
    const res = await visits("from=2026-12-10&to=2026-12-10");
    expect(res.status, res.text).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    const payload = res.json as ExportPayload;
    expect(payload.report).toBe("visits");
    expect(payload.rows).toHaveLength(1);
    expect(payload.rows[0]).toMatchObject({ promoter: "Ana", pdv: "Mercado Central", clifor: "CL-p1", status: "COMPLETED", boxes: 3 });
    expect(payload.filters).toContainEqual(["Período", "10/12/2026 a 10/12/2026"]);
    expect(payload.filters).toContainEqual(["Escopo", "Empresa inteira"]);
    expect(Date.parse(payload.generatedAt)).not.toBeNaN();
    expect(log()).toEqual([expect.objectContaining({ user_id: admin.id, role: "admin", report: "visits", format: "xlsx", row_count: 1 })]);
    expect(JSON.parse(String(log()[0].filters_json))).toContainEqual(["Período", "10/12/2026 a 10/12/2026"]);
  });

  it("nunca leva coordenada nem identificador interno", async () => {
    const res = await visits();
    expect(res.text).not.toContain("-22.9");
    expect(res.text).not.toContain("-47.06");
    expect(res.text).not.toContain("promoter_id");
    expect(res.text).not.toContain(`"${ana.id}"`);
  });

  it("o Supervisor só recebe a Região dele, mesmo pedindo o Promotor de outra", async () => {
    const res = await visits("", supervisor.token);
    expect(res.status, res.text).toBe(200);
    expect((res.json as ExportPayload).rows.map((row) => row.promoter)).toEqual(["Ana"]);
    expect((res.json as ExportPayload).filters).toContainEqual(["Escopo", "Região Campinas"]);
    const other = await visits(`promoterId=${beto.id}`, supervisor.token);
    expect((other.json as ExportPayload).rows).toEqual([]);
  });

  it("recusa Promotor, Diretoria e quem não entrou, sem registrar", async () => {
    expect((await visits("", ana.token)).status).toBe(403);
    expect((await visits("", director.token)).status).toBe(403);
    expect((await h.request("/api/exports", { method: "POST", body: { report: "visits", format: "csv", query: "" } })).status).toBe(401);
    expect(log()).toEqual([]);
  });

  it("recusa relatório, formato ou filtro inválido", async () => {
    expect((await ask({ report: "senhas", format: "csv", query: "" })).status).toBe(400);
    expect((await ask({ report: "visits", format: "pdf", query: "" })).status).toBe(400);
    expect((await visits("from=ontem")).status).toBe(400);
    expect(log()).toEqual([]);
  });

  it("se o registro falhar, nenhuma linha sai", async () => {
    h.company.sqlite.exec("CREATE TRIGGER block_export_log BEFORE INSERT ON export_log BEGIN SELECT RAISE(ABORT, 'sem registro'); END;");
    const res = await visits();
    expect(res.status).toBe(500);
    expect(res.text).not.toContain("Mercado Central");
  });

  it("não leva Visita de outra Empresa", async () => {
    h.company.sqlite.exec(`INSERT INTO companies(id,name) VALUES ('c2','Outra');
      INSERT INTO users(id,company_id,username,username_key,role) VALUES ('x1','c2','Xis','xis','promotor');
      INSERT INTO pdvs(id,company_id,name,clifor) VALUES ('px','c2','Loja Alheia','9');
      INSERT INTO visits(id,company_id,promoter_id,pdv_id,status,started_at,local_date,time_zone) VALUES ('vx','c2','x1','px','COMPLETED','2026-12-10 12:00:00','2026-12-10','America/Sao_Paulo');`);
    expect((await visits()).text).not.toContain("Loja Alheia");
  });
});

describe("POST /api/exports: relatórios de Conteúdo", () => {
  const period = "from=2026-12-01&to=2026-12-31";
  const content = (report: string, query = period, token = admin.token) => ask({ report, format: "xlsx", query }, token);

  it("leva só as colunas da visão escolhida, com números como números", async () => {
    const res = await content("boxes");
    expect(res.status, res.text).toBe(200);
    const payload = res.json as ExportPayload;
    expect(payload.columns?.map((column) => column.label)).toEqual(["Promotor", "Visitas com caixas", "Caixas abertas"]);
    expect(payload.rows).toEqual([{ name: "Ana", visits: 1, boxes: 3 }, { name: "Beto", visits: 1, boxes: 3 }]);
    expect(payload.filters).toContainEqual(["Período", "01/12/2026 a 31/12/2026"]);
    expect(payload.filters).toContainEqual(["Visão", "Por Promotor"]);
    expect(log()).toEqual([expect.objectContaining({ report: "boxes", row_count: 2 })]);
  });

  it("o Supervisor só leva a Região dele e a lista de Visitas sai sem identificador", async () => {
    const res = await content("boxes", `${period}&view=visits`, supervisor.token);
    expect((res.json as ExportPayload).rows).toEqual([{ day: "2026-12-10", promoter: "Ana", pdv: "Mercado Central", clifor: "CL-p1", situation: "COMPLETED", boxes: 3 }]);
    expect((res.json as ExportPayload).filters).toContainEqual(["Escopo", "Região Campinas"]);
    expect((await content("boxes", `${period}&regionId=r2`, supervisor.token)).status).toBe(404);
  });

  it.each(["validity", "stockouts", "prices"])("o relatório %s também exporta, em todas as visões", async (report) => {
    for (const view of ["products", "pdvs", "records"]) {
      const res = await content(report, `${period}&view=${view}`);
      expect(res.status, res.text).toBe(200);
      expect((res.json as ExportPayload).columns!.length).toBeGreaterThan(1);
    }
  });

  it("recusa visão inválida e a Diretoria", async () => {
    expect((await content("boxes", `${period}&view=nada`)).status).toBe(400);
    expect((await content("boxes", period, director.token)).status).toBe(403);
  });
});

describe("POST /api/exports: nomes de outra Região e lotes grandes", () => {
  it.each(["boxes", "validity", "stockouts", "prices"])("o Supervisor não descobre nome de Promotor nem de PDV de outra Região (%s)", async (report) => {
    const res = await ask({ report, format: "csv", query: `from=2026-12-01&to=2026-12-31&promoterId=${beto.id}&pdvId=p2` }, supervisor.token);
    expect(res.status, res.text).toBe(200);
    expect(res.text).not.toContain("Beto");
    expect(res.text).not.toContain("Atacado Sul");
    expect((res.json as ExportPayload).filters).toContainEqual(["Promotor", "Não encontrado"]);
    expect((res.json as ExportPayload).filters).toContainEqual(["PDV", "Não encontrado"]);
  });

  it("conta as fotos também das Visitas que passam do primeiro lote", async () => {
    const insert = h.company.sqlite.prepare("INSERT INTO visits(id,company_id,promoter_id,pdv_id,status,started_at,local_date,time_zone) VALUES (?,?,?,'p1','COMPLETED',?,?,'America/Sao_Paulo')");
    for (let i = 0; i < 2_100; i += 1) {
      const day = new Date(Date.UTC(2020, 0, 1) + i * 86_400_000).toISOString().slice(0, 10);
      insert.run(`lote-${i}`, h.companyId, ana.id, `${day} 12:00:00`, day);
    }
    const rows = ((await visits()).json as ExportPayload).rows;
    expect(rows.length).toBeGreaterThan(2_100);
    expect(rows.every((row) => row.photosRequired === 1)).toBe(true);
  });
});

describe("POST /api/exports: PDVs em atraso, Desempenho e Diretoria", () => {
  const period = "from=2026-12-01&to=2026-12-31";
  const run = (report: string, query = "", token = admin.token) => ask({ report, format: "csv", query }, token);
  const directorateLog = () => h.control.sqlite.prepare("SELECT user_id,report,row_count FROM directorate_export_log ORDER BY rowid").all();

  it("leva a lista de PDVs em atraso da tela, e ao Supervisor só a Região dele", async () => {
    const all = await run("overdue", "situation=all");
    expect(all.status, all.text).toBe(200);
    expect((all.json as ExportPayload).rows.map((row) => row.pdv).sort()).toEqual(["Atacado Sul", "Mercado Central"]);
    const own = await run("overdue", "situation=all", supervisor.token);
    expect((own.json as ExportPayload).rows.map((row) => row.pdv)).toEqual(["Mercado Central"]);
    expect((await run("overdue", "regionId=r2", supervisor.token)).status).toBe(403);
  });

  it.each(["performance", "score_pdvs", "score_regions"])("o Desempenho (%s) exporta para o Admin e o Supervisor, com período de até 31 dias", async (report) => {
    for (const token of [admin.token, supervisor.token]) {
      const res = await run(report, period, token);
      expect(res.status, res.text).toBe(200);
      expect((res.json as ExportPayload).columns!.length).toBeGreaterThan(1);
    }
    expect((await run(report, "from=2026-01-01&to=2026-12-31")).status).toBe(400);
    expect((await run(report, period, director.token)).status).toBe(403);
  });

  it.each(["performance_regions", "overdue_classes"])("a Diretoria exporta só agregados (%s), sem nome de Promotor nem de PDV", async (report) => {
    const res = await run(report, period, director.token);
    expect(res.status, res.text).toBe(200);
    for (const name of ["Ana", "Beto", "Mercado Central", "Atacado Sul"]) expect(res.text).not.toContain(name);
    expect(directorateLog()).toEqual([expect.objectContaining({ user_id: director.id, report })]);
    expect(log()).toEqual([]);
  });

  it("avisa nos filtros quando os pesos da Nota mudaram dentro do período", async () => {
    h.company.sqlite.prepare("INSERT INTO score_configs(id,company_id,version_number,config_json,is_current,created_by,created_at) VALUES ('s9',?,9,'{}',0,?,'2026-12-15 10:00:00')").run(h.companyId, admin.id);
    const inside = (await run("performance", period)).json as ExportPayload;
    expect(inside.filters.map(([name]) => name)).toContain("Pesos da Nota");
    const outside = (await run("performance", "from=2026-11-01&to=2026-11-30")).json as ExportPayload;
    expect(outside.filters.map(([name]) => name)).not.toContain("Pesos da Nota");
  });
});

describe("arquivo da exportação", () => {
  const payload: ExportPayload = {
    report: "visits", generatedAt: "2026-12-29T15:30:00.000Z", filters: [["Período", "Todas as datas"], ["PDV", "=HYPERLINK(1)"]],
    rows: [{ promoter: "=cmd|' /c calc'!A1", pdv: "+Loja", clifor: "00123", day: "2026-12-10", startedAt: "2026-12-10 12:00:00", completedAt: null, status: "COMPLETED", annulled: false, sequence: null, boxes: 3, photosMet: 2, photosRequired: 3, reason: "-motivo" }],
  };

  it("no Excel, célula que começa como fórmula sai com prefixo e o código mantém o zero", async () => {
    const grid = await readXlsxGrid(buildExportXlsx(payload), 20);
    expect(grid[0]).toEqual(["Promotor", "PDV", "Clifor", "Dia", "Início", "Fim", "Situação", "Ordem na Rota", "Caixas", "Fotos", "Motivo"]);
    expect(grid[1].slice(0, 4)).toEqual(["'=cmd|' /c calc'!A1", "'+Loja", "00123", "10/12/2026"]);
    expect(grid[1][6]).toBe("Concluída");
    expect(grid[1][9]).toBe("2 de 3");
    expect(grid[1][10]).toBe("'-motivo");
  });

  it("leva a aba Filtros com o período, os filtros e a hora dos dados", async () => {
    const bytes = buildExportXlsx(payload);
    const entries = listZipEntries(bytes);
    const workbook = new TextDecoder().decode(await readZipEntry(bytes, entries.get("xl/workbook.xml")!));
    expect(workbook).toContain('name="Filtros"');
    const sheet = new TextDecoder().decode(await readZipEntry(bytes, entries.get("xl/worksheets/sheet2.xml")!));
    for (const text of ["Todas as datas", "'=HYPERLINK(1)", "Dados até", "Gerado em"]) expect(sheet).toContain(text);
  });

  it("no CSV, os mesmos dados e os filtros vão ao fim", () => {
    const csv = buildExportCsv(payload);
    expect(csv.startsWith("﻿Promotor;PDV;Clifor")).toBe(true);
    expect(csv).toContain("'+Loja");
    expect(csv).toContain("\r\n\r\nFiltros\r\nPeríodo;Todas as datas\r\n");
  });

  it("nos relatórios, grava número como número e diz a moeda e a porcentagem no cabeçalho", async () => {
    const prices: ExportPayload = {
      report: "prices", generatedAt: payload.generatedAt, filters: [],
      columns: [{ key: "day", label: "Data da Visita" }, { key: "observed", label: "Preço pesquisado" }, { key: "difference", label: "Diferença" }, { key: "band", label: "Situação" }],
      rows: [{ day: "2026-12-10", observed: 12.5, difference: -3.2, band: "below" }],
    };
    const bytes = buildExportXlsx(prices);
    const grid = await readXlsxGrid(bytes, 10);
    expect(grid[0]).toEqual(["Data da Visita", "Preço pesquisado (R$)", "Diferença (%)", "Situação"]);
    expect(grid[1]).toEqual(["10/12/2026", "12.5", "-3.2", "Abaixo da faixa"]);
    const sheet = new TextDecoder().decode(await readZipEntry(bytes, listZipEntries(bytes).get("xl/worksheets/sheet1.xml")!));
    expect(sheet).toContain('<c r="B2"><v>12.5</v></c>');
    expect(buildExportCsv(prices)).toContain("10/12/2026;12,5;-3,2;Abaixo da faixa");
  });

  it("dá ao arquivo o nome do relatório e o dia", () => {
    expect(exportFileName("visits", "xlsx", "2026-12-29T15:30:00.000Z")).toBe("visitas-2026-12-29.xlsx");
  });
});
