import { beforeEach, describe, expect, it } from "vitest";
import { visibleNavItems } from "../src/admin-nav";
import { purgeLocations } from "../src/scheduled-jobs";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";

let h: AppHarness;
let admin: TestUser;
let supervisor: TestUser;
let ana: TestUser;
let director: TestUser;

function addAccess(id: string, viewerId: string, subjectId: string, at: string, context = "gps") {
  h.company.sqlite.prepare("INSERT INTO location_access_log(id,company_id,viewer_id,subject_id,accessed_at,context) VALUES (?,?,?,?,?,?)")
    .run(id, h.companyId, viewerId, subjectId, at, context);
}

function addExport(id: string, userId: string, at: string) {
  h.company.sqlite.prepare(`INSERT INTO export_log(id,company_id,user_id,role,report,format,filters_json,row_count,created_at)
    VALUES (?,?,?,'supervisor','visits','csv','[["Período","Todas as datas"]]',7,?)`).run(id, h.companyId, userId, at);
}

const get = (path: string, token = admin.token) => h.request(path, { token });

beforeEach(() => {
  h = createAppHarness();
  h.addRegion("r1", "Campinas");
  admin = h.addUser({ role: "admin", username: "Admin" });
  supervisor = h.addUser({ role: "supervisor", regionId: "r1", username: "Sup" });
  ana = h.addUser({ role: "promotor", regionId: "r1", username: "Ana" });
  director = h.addUser({ role: "diretoria", username: "Diretora" });
  addAccess("a1", admin.id, ana.id, "2026-12-01 10:00:00");
  addAccess("a2", supervisor.id, ana.id, "2026-12-20 10:00:00");
  addExport("e1", supervisor.id, "2026-12-20 11:00:00");
});

describe("GET /api/audit/location-access", () => {
  it("lista quem, de quem e quando, do mais novo ao mais antigo, sem coordenada e sem cache", async () => {
    const res = await get("/api/audit/location-access");
    expect(res.status, res.text).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.json).toMatchObject({ page: 1, pageSize: 50, hasMore: false });
    expect(res.json.items.map((item: Record<string, unknown>) => [item.viewer_name, item.subject_name, item.via_support])).toEqual([["Sup", "Ana", false], ["Admin", "Ana", false]]);
    expect(res.text).not.toContain("latitude");
  });

  it("filtra por período e por pessoa", async () => {
    const byPeriod = await get("/api/audit/location-access?since=2026-12-10T00:00:00.000Z&until=2026-12-31T00:00:00.000Z");
    expect(byPeriod.json.items.map((item: { id: string }) => item.id)).toEqual(["a2"]);
    const byViewer = await get(`/api/audit/location-access?userId=${admin.id}`);
    expect(byViewer.json.items.map((item: { id: string }) => item.id)).toEqual(["a1"]);
    const bySubject = await get(`/api/audit/location-access?userId=${ana.id}`);
    expect(bySubject.json.items).toHaveLength(2);
    expect((await get("/api/audit/location-access?since=ontem")).status).toBe(400);
  });

  it("pagina de 50 em 50", async () => {
    // Uma linha por pessoa, Promotor e dia: dias diferentes para as 55 linhas entrarem.
    for (let index = 0; index < 55; index += 1) addAccess(`p${index}`, admin.id, ana.id, new Date(Date.UTC(2026, 8, 1 + index, 10)).toISOString().slice(0, 19).replace("T", " "));
    const first = await get("/api/audit/location-access");
    expect(first.json.items).toHaveLength(50);
    expect(first.json.hasMore).toBe(true);
    expect((await get("/api/audit/location-access?page=2")).json.items).toHaveLength(7);
    expect((await get("/api/audit/location-access?page=0")).status).toBe(400);
  });
});

describe("GET /api/audit/exports", () => {
  it("mostra o que o Supervisor exportou, sem o conteúdo", async () => {
    const res = await get("/api/audit/exports");
    expect(res.status, res.text).toBe(200);
    expect(res.json.items).toEqual([expect.objectContaining({ user_name: "Sup", role: "supervisor", report: "visits", format: "csv", row_count: 7, filters: [["Período", "Todas as datas"]] })]);
  });

  it("lista as pessoas para o filtro", async () => {
    const res = await get("/api/audit/people");
    expect(res.json.people.map((person: { name: string }) => person.name)).toEqual(["Admin", "Ana", "Diretora", "Sup"]);
  });
});

describe("quem pode ler a Auditoria", () => {
  it("só o Admin: os demais recebem recusa", async () => {
    for (const path of ["/api/audit/location-access", "/api/audit/exports", "/api/audit/people"]) {
      expect((await get(path, supervisor.token)).status, path).toBe(403);
      expect((await get(path, director.token)).status, path).toBe(403);
      expect((await get(path, ana.token)).status, path).toBe(403);
      expect((await h.request(path)).status, path).toBe(401);
    }
    expect(visibleNavItems("diretoria").map((item) => item.label)).not.toContain("Auditoria");
    expect(visibleNavItems("supervisor").map((item) => item.label)).not.toContain("Auditoria");
  });

  it("não mostra registro de outra Empresa", async () => {
    h.company.sqlite.exec(`INSERT INTO companies(id,name) VALUES ('c2','Outra');
      INSERT INTO users(id,company_id,username,username_key,role) VALUES ('x','c2','Xis','xis','admin');
      INSERT INTO location_access_log(id,company_id,viewer_id,subject_id,context) VALUES ('z1','c2','x','x','gps');
      INSERT INTO export_log(id,company_id,user_id,role,report,format,filters_json,row_count) VALUES ('z2','c2','x','admin','visits','csv','[]',1);`);
    expect((await get("/api/audit/location-access")).text).not.toContain("z1");
    expect((await get("/api/audit/exports")).text).not.toContain("z2");
  });
});

describe("retenção", () => {
  it("a rotina diária apaga o registro de exportação com mais de 12 meses", async () => {
    addExport("velho", admin.id, "2025-01-01 10:00:00");
    const result = await purgeLocations(h.company.d1, h.companyId);
    expect(result).toMatchObject({ exportLog: 1 });
    expect(h.company.sqlite.prepare("SELECT id FROM export_log ORDER BY id").all()).toEqual([{ id: "e1" }]);
  });
});

describe("Auditoria: filtro por coluna (ticket 30)", () => {
  it("Acesso à posição filtra e ordena por nome", async () => {
    const found = await get("/api/audit/location-access?f.viewer=sup");
    expect(found.json.items.map((item: { id: string }) => item.id)).toEqual(["a2"]);
    expect(found.json).toMatchObject({ page: 1, hasMore: false, truncated: false });
    const sorted = await get("/api/audit/location-access?csort=viewer&cdir=asc");
    expect(sorted.json.items.map((item: { viewer_name: string }) => item.viewer_name)).toEqual(["Admin", "Sup"]);
    expect((await get("/api/audit/location-access?f.when=2026-12-01&tzo=0")).json.items.map((item: { id: string }) => item.id)).toEqual(["a1"]);
  });

  it("Exportações filtra por relatório, filtros e linhas", async () => {
    addExport("e2", admin.id, "2026-12-21 11:00:00");
    expect((await get("/api/audit/exports?f.user=admin")).json.items.map((item: { id: string }) => item.id)).toEqual(["e2"]);
    expect((await get("/api/audit/exports?f.report=visitas&f.rows=%3E5")).json.items).toHaveLength(2);
    expect((await get("/api/audit/exports?f.filters=nada")).json.items).toEqual([]);
  });
});
