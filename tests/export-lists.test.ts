import { beforeEach, describe, expect, it } from "vitest";
import { buildExportCsv } from "../src/export-file";
import type { ExportPayload } from "../src/export-domain";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";

let h: AppHarness;
let admin: TestUser;
let supervisor: TestUser;
let ana: TestUser;
let beto: TestUser;
let director: TestUser;

function addPdv(id: string, name: string, regionId: string, coordinates: [number, number] | null = [-22.9, -47.06]) {
  h.company.sqlite.prepare("INSERT INTO pdvs(id,company_id,name,clifor,address,city,state,region_id,pdv_class,latitude,longitude) VALUES (?,?,?,?,?,'Campinas','SP',?,'A',?,?)")
    .run(id, h.companyId, name, `00${id}`, `Rua ${id}`, regionId, coordinates?.[0] ?? null, coordinates?.[1] ?? null);
}

function addJustification(id: string, promoterId: string, pdvId: string, regionId: string) {
  h.company.sqlite.prepare("INSERT INTO stop_justifications(id,company_id,promoter_id,pdv_id,route_date,region_id,text) VALUES (?,?,?,?,'2026-12-10',?,'Loja fechada para balanço')")
    .run(id, h.companyId, promoterId, pdvId, regionId);
}

function addFlag(id: string, visitId: string, reason: string, audience: string) {
  h.company.sqlite.prepare("INSERT INTO visit_review_flags(id,company_id,visit_id,reason,audience,created_at) VALUES (?,?,?,?,?,'2026-12-10 15:00:00')")
    .run(id, h.companyId, visitId, reason, audience);
}

function addVisit(id: string, promoterId: string, pdvId: string) {
  h.company.sqlite.prepare(`INSERT INTO visits(id,company_id,promoter_id,pdv_id,status,started_at,local_date,time_zone,incomplete_reason)
    VALUES (?,?,?,?,'INCOMPLETE','2026-12-10 12:00:00','2026-12-10','America/Sao_Paulo','Sem acesso ao estoque')`)
    .run(id, h.companyId, promoterId, pdvId);
}

const ask = (report: string, query = "", token = admin.token) => h.request("/api/exports", { method: "POST", token, body: { report, format: "xlsx", query } });
const payloadOf = async (report: string, query = "", token = admin.token) => {
  const res = await ask(report, query, token);
  expect(res.status, res.text).toBe(200);
  return res.json as ExportPayload;
};
const labels = (payload: ExportPayload) => payload.columns?.map((column) => column.label);
const logged = () => h.company.sqlite.prepare("SELECT report,row_count FROM export_log ORDER BY created_at,id").all();

beforeEach(() => {
  h = createAppHarness();
  h.addRegion("r1", "Campinas");
  h.addRegion("r2", "Sorocaba", "America/Manaus");
  admin = h.addUser({ role: "admin", username: "Admin" });
  supervisor = h.addUser({ role: "supervisor", regionId: "r1", username: "Sup" });
  ana = h.addUser({ role: "promotor", regionId: "r1", username: "Ana", password: "Segredo-Unico-987" });
  beto = h.addUser({ role: "promotor", regionId: "r2", username: "Beto", acceptedTerm: false });
  director = h.addUser({ role: "diretoria", username: "Diretora" });
  addPdv("p1", "Mercado Central", "r1");
  addPdv("p2", "Atacado Sul", "r2", null);
});

describe("POST /api/exports: cadastros", () => {
  it("leva os Usuários com as colunas da tela, sem senha nem identificador", async () => {
    const res = await ask("users");
    const payload = res.json as ExportPayload;
    expect(res.status, res.text).toBe(200);
    expect(labels(payload)).toEqual(["Nome", "E-mail", "Perfil", "Região", "Status", "Termo de ciência"]);
    expect(payload.rows.find((row) => row.name === "Beto")).toEqual({ name: "Beto", email: "", role: "Promotor", region: "Sorocaba", status: "Ativo", term: "Pendente" });
    expect(res.text).not.toContain("pbkdf2");
    expect(res.text).not.toContain(`"${ana.id}"`);
    expect(logged()).toEqual([{ report: "users", row_count: 5 }]);
  });

  it("respeita a busca da tela e a escreve nos filtros", async () => {
    const payload = await payloadOf("users", "q=an");
    expect(payload.rows.map((row) => row.name)).toEqual(["Ana"]);
    expect(payload.filters).toContainEqual(["Busca", "an"]);
  });

  it("leva os PDVs sem nenhuma coordenada", async () => {
    const res = await ask("pdvs");
    const payload = res.json as ExportPayload;
    expect(res.status, res.text).toBe(200);
    expect(labels(payload)).toEqual(["PDV", "Clifor", "Endereço", "Região", "Classe", "Status"]);
    expect(payload.rows[1]).toEqual({ pdv: "Mercado Central", clifor: "00p1", address: "Rua p1", region: "Campinas", pdvClass: "A", status: "Ativo" });
    expect(res.text).not.toContain("22.9");
    expect(res.text).not.toContain("47.06");
  });

  it("leva Produtos, com o preço como número, e Regiões", async () => {
    h.company.sqlite.prepare("INSERT INTO products(id,company_id,name,brand,sku,suggested_price) VALUES ('pr1',?,'Coxa','Primor','007',12.5)").run(h.companyId);
    const products = await payloadOf("products");
    expect(products.rows).toEqual([{ name: "Coxa", brand: "Primor", sku: "007", suggested: 12.5, status: "Ativo" }]);
    expect(buildExportCsv(products)).toContain("Preço sugerido (R$)");
    const regions = await payloadOf("regions");
    expect(regions.rows).toEqual([
      { region: "Campinas", timeZone: "America/Sao_Paulo", status: "Ativa" },
      { region: "Sorocaba", timeZone: "America/Manaus", status: "Ativa" },
    ]);
  });

  it.each(["users", "pdvs", "products", "regions"])("%s é só do Admin", async (report) => {
    for (const actor of [supervisor, ana, director]) expect((await ask(report, "", actor.token)).status).toBe(403);
    expect(logged()).toEqual([]);
  });

  it("recusa acima do teto de linhas, sem registrar", async () => {
    h.company.sqlite.prepare(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<20001)
      INSERT INTO products(id,company_id,name,sku) SELECT 'x'||i,?,'P'||i,'S'||i FROM n`).run(h.companyId);
    expect((await ask("products")).status).toBe(413);
    expect(logged()).toEqual([]);
  });
});

describe("POST /api/exports: Justificativas e Revisão", () => {
  beforeEach(() => {
    addJustification("j1", ana.id, "p1", "r1");
    addJustification("j2", beto.id, "p2", "r2");
    addVisit("v1", ana.id, "p1");
    addVisit("v2", beto.id, "p2");
    addFlag("f1", "v1", "incomplete_without_facade", "BOTH");
    addFlag("f2", "v2", "route_deviation", "ADMIN");
  });

  it("leva as Justificativas da situação escolhida, e ao Supervisor só a Região dele", async () => {
    const all = await payloadOf("justifications", "state=PENDING");
    expect(all.rows.map((row) => row.promoter).sort()).toEqual(["Ana", "Beto"]);
    expect(all.filters).toContainEqual(["Situação", "Pendente"]);
    const own = await payloadOf("justifications", "state=PENDING", supervisor.token);
    expect(own.rows).toEqual([expect.objectContaining({ promoter: "Ana", pdv: "Mercado Central", clifor: "00p1", day: "2026-12-10", note: "Loja fechada para balanço", state: "Pendente" })]);
    expect(own.filters).toContainEqual(["Escopo", "Região Campinas"]);
    expect((await payloadOf("justifications", "state=APPROVED")).rows).toEqual([]);
    expect((await ask("justifications", "state=NADA")).status).toBe(400);
  });

  it("leva a fila de Revisão de cada perfil, com o motivo em português", async () => {
    const all = await payloadOf("review", "state=pending");
    expect(all.rows.map((row) => row.reason).sort()).toEqual(["Desvio da Rota", "Visita incompleta sem foto da fachada"]);
    const own = await payloadOf("review", "state=pending", supervisor.token);
    expect(own.rows).toEqual([expect.objectContaining({ promoter: "Ana", pdv: "Mercado Central", situation: "INCOMPLETE", incompleteReason: "Sem acesso ao estoque", createdAt: "2026-12-10 15:00:00" })]);
    expect(own.filters).toContainEqual(["Situação", "Pendentes"]);
    expect((await payloadOf("review", "state=resolved")).rows).toEqual([]);
  });

  it("marca na Revisada quem decidiu como Supervisor, como a tela", async () => {
    const resolve = h.company.sqlite.prepare("UPDATE visit_review_flags SET active=0,resolved_at='2026-12-11 10:00:00',resolved_by=?,resolution_note='Conferido' WHERE id=?");
    resolve.run(supervisor.id, "f1");
    resolve.run(admin.id, "f2");
    const payload = await payloadOf("review", "state=resolved");
    expect(payload.rows.map((row) => row.reviewer).sort()).toEqual(["Admin", "Sup (Supervisor)"]);
  });

  it("recusa Promotor e Diretoria", async () => {
    for (const actor of [ana, director]) {
      expect((await ask("justifications", "", actor.token)).status).toBe(403);
      expect((await ask("review", "", actor.token)).status).toBe(403);
    }
  });
});

describe("POST /api/exports: Pendências", () => {
  it("leva a lista do contador aberto", async () => {
    const payload = await payloadOf("pending", "type=pdv_no_coordinates");
    expect(labels(payload)).toEqual(["Item", "Detalhe", "Data"]);
    expect(payload.rows).toEqual([{ item: "Atacado Sul", detail: "00p2 · Campinas", day: null }]);
    expect(payload.filters).toContainEqual(["Pendência", "PDVs sem coordenada"]);
  });

  it("ao Supervisor, só os tipos e a Região dele", async () => {
    addJustification("j1", ana.id, "p1", "r1");
    addJustification("j2", beto.id, "p2", "r2");
    const payload = await payloadOf("pending", "type=justification", supervisor.token);
    expect(payload.rows).toEqual([{ item: "Ana · Mercado Central", detail: "", day: "2026-12-10" }]);
    expect((await ask("pending", "type=pdv_no_coordinates", supervisor.token)).status).toBe(404);
    expect((await ask("pending", "type=nada")).status).toBe(404);
    expect((await ask("pending", "type=review", director.token)).status).toBe(403);
  });
});
