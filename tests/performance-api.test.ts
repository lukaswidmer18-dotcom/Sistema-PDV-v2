import { beforeEach, describe, expect, it, vi } from "vitest";
import { createAppHarness, type AppHarness } from "./app-harness";
import { snapshotRevision } from "./route-seed";

let h: AppHarness;
const period = { from: "2026-01-05", to: "2026-01-07" };

beforeEach(() => {
  h = createAppHarness();
  h.addRegion("r1", "Campinas");
  h.addRegion("r2", "Manaus", "America/Manaus");
  const ana = h.addUser({ id: "ana", username: "Ana Promotora", role: "promotor", regionId: "r1" });
  const bia = h.addUser({ id: "bia", username: "Bia Promotora", role: "promotor", regionId: "r2" });
  const admin = h.addUser({ id: "adm", role: "admin" });
  h.company.sqlite.exec(`INSERT INTO pdvs(id,company_id,name,clifor,region_id) VALUES ('p1','c1','Loja 1','1','r1'),('p2','c1','Loja 2','2','r2')`);
  for (const [promoter, pdv] of [[ana.id, "p1"], [bia.id, "p2"]]) {
    h.company.sqlite.prepare("INSERT INTO routes(id,company_id,promoter_id,route_date,created_by) VALUES (?,?,?,?,?)").run(`route-${promoter}`, "c1", promoter, "2026-01-05", admin.id);
    h.company.sqlite.prepare("INSERT INTO route_stops(id,route_id,pdv_id,order_index) VALUES (?,?,?,1)").run(`stop-${promoter}`, `route-${promoter}`, pdv);
    snapshotRevision(h.company.sqlite, `route-${promoter}`);
    h.company.sqlite.prepare(`INSERT INTO visits(id,company_id,promoter_id,pdv_id,route_stop_id,status,started_at,completed_at,boxes_generated,local_date,time_zone)
      VALUES (?,?,?,?,?,'COMPLETED','2026-01-05 12:00:00','2026-01-05 13:00:00',3,'2026-01-05','America/Sao_Paulo')`).run(`visit-${promoter}`, "c1", promoter, pdv, `stop-${promoter}`);
  }
});

describe("GET /api/performance", () => {
  it("Admin recebe cobertura por Promotor da Empresa inteira", async () => {
    const admin = h.addUser({ role: "admin", username: "Admin Dois" });
    const result = await h.request("/api/performance", { token: admin.token, query: period });
    expect(result.status).toBe(200);
    expect(result.json.promoters.map((row: { name: string }) => row.name).sort()).toEqual(["Ana Promotora", "Bia Promotora"]);
    expect(result.json.totals).toMatchObject({ planned: 2, covered: 2, coverage: 100 });
    expect(result.json.daily).toHaveLength(3);
  });

  it("Promotor cuja única Visita do período foi anulada não entra na conta", async () => {
    const admin = h.addUser({ role: "admin", username: "Admin Dois" });
    const director = h.addUser({ role: "diretoria", username: "Diretora" });
    const before = await h.request("/api/performance", { token: director.token, query: period });
    const carla = h.addUser({ id: "carla", username: "Carla Promotora", role: "promotor", regionId: "r1" });
    h.company.sqlite.prepare(`INSERT INTO visits(id,company_id,promoter_id,pdv_id,status,started_at,completed_at,local_date,time_zone,annulled_at)
      VALUES ('anulada','c1',?,'p1','COMPLETED','2026-01-05 12:00:00','2026-01-05 13:00:00','2026-01-05','America/Sao_Paulo','2026-01-06 10:00:00')`).run(carla.id);
    const result = await h.request("/api/performance", { token: admin.token, query: period });
    expect(result.json.promoters.map((row: { name: string }) => row.name)).not.toContain("Carla Promotora");
    expect((await h.request("/api/performance", { token: director.token, query: period })).json).toEqual(before.json);
  });

  it("Supervisor só recebe a própria Região", async () => {
    const supervisor = h.addUser({ role: "supervisor", regionId: "r1", username: "Sup Um" });
    const result = await h.request("/api/performance", { token: supervisor.token, query: period });
    expect(result.status).toBe(200);
    expect(result.json.promoters.map((row: { name: string }) => row.name)).toEqual(["Ana Promotora"]);
    expect(result.json.totals.planned).toBe(1);
  });

  it("Diretoria recebe só agregado: sem nomes, sem ids de Promotor e Região pequena agrupada", async () => {
    const diretoria = h.addUser({ role: "diretoria", username: "Diretoria Um" });
    const result = await h.request("/api/performance", { token: diretoria.token, query: period });
    expect(result.status).toBe(200);
    expect(result.json.promoters).toEqual([]);
    expect(result.json.totals).toMatchObject({ planned: 2, covered: 2, completed: 2, boxes: 6, promoters: 2 });
    expect(result.json.regions).toEqual([]);
    expect(result.text).not.toMatch(/Ana|Bia|Promotora|"ana"|"bia"/);
    expect(result.text).not.toContain("Campinas");
    expect(result.text).not.toContain("Manaus");
  });

  it("Promotor não acessa e período inválido ou grande recebe 400", async () => {
    const promoter = h.addUser({ role: "promotor", regionId: "r1" });
    expect((await h.request("/api/performance", { token: promoter.token, query: period })).status).toBe(403);
    const admin = h.addUser({ role: "admin", username: "Admin Tres" });
    expect((await h.request("/api/performance", { token: admin.token, query: { from: "2026-01-01", to: "2026-03-01" } })).status).toBe(400);
    expect((await h.request("/api/performance", { token: admin.token, query: { from: "nada", to: "2026-03-01" } })).status).toBe(400);
  });
});

describe("GET /api/summary", () => {
  it("usa a data local da Região, não a de UTC, quando o dia não é informado", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      // 01:00Z de 12/12 ainda é 11/12 em São Paulo.
      vi.setSystemTime(new Date("2026-12-12T01:00:00Z"));
      const admin = h.addUser({ role: "admin", username: "Admin Resumo" });
      h.company.sqlite.exec(`INSERT INTO visits(id,company_id,promoter_id,pdv_id,status,started_at,local_date,time_zone)
        VALUES ('vh','c1','ana','p1','COMPLETED','2026-12-11 23:00:00','2026-12-11','America/Sao_Paulo')`);
      const result = await h.request("/api/summary", { token: admin.token });
      expect(result.status).toBe(200);
      expect(result.json.visitsToday).toBe(1);
      const explicit = await h.request("/api/summary", { token: admin.token, query: { date: "2026-12-12" } });
      expect(explicit.json.visitsToday).toBe(0);
    } finally { vi.useRealTimers(); }
  });
});
