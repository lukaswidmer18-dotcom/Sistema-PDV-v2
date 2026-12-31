import { beforeEach, describe, expect, it } from "vitest";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";

let h: AppHarness;
let admin: TestUser;
let supervisor: TestUser;
let ana: TestUser;
let bruno: TestUser;
let outsider: TestUser;

function addPdv(id: string, name: string, clifor: string, regionId = "r1") {
  h.company.sqlite.prepare("INSERT INTO pdvs(id,company_id,name,clifor,region_id) VALUES (?,?,?,?,?)").run(id, h.companyId, name, clifor, regionId);
}
function addVisit(id: string, promoterId: string, pdvId: string, status: string, localDate: string | null, startedAt: string) {
  h.company.sqlite.prepare("INSERT INTO visits(id,company_id,promoter_id,pdv_id,status,started_at,local_date,time_zone) VALUES (?,?,?,?,?,?,?,'America/Sao_Paulo')")
    .run(id, h.companyId, promoterId, pdvId, status, startedAt, localDate);
}

beforeEach(() => {
  h = createAppHarness();
  h.addRegion("r1", "Campinas");
  h.addRegion("r2", "Sorocaba");
  admin = h.addUser({ role: "admin", username: "Admin" });
  supervisor = h.addUser({ role: "supervisor", regionId: "r1", username: "Sup" });
  ana = h.addUser({ role: "promotor", regionId: "r1", username: "Ana" });
  bruno = h.addUser({ role: "promotor", regionId: "r1", username: "Bruno" });
  outsider = h.addUser({ role: "promotor", regionId: "r2", username: "Carla" });
  addPdv("p1", "Mercado Central", "CL001");
  addPdv("p2", "Padaria 50%", "CL002");
  addPdv("p3", "Loja Distante", "CL003", "r2");
  addVisit("v1", ana.id, "p1", "COMPLETED", "2026-12-01", "2026-12-01 12:00:00");
  addVisit("v2", ana.id, "p2", "INCOMPLETE", "2026-12-10", "2026-12-10 12:00:00");
  addVisit("v3", bruno.id, "p1", "COMPLETED", "2026-12-15", "2026-12-15 12:00:00");
  addVisit("v4", bruno.id, "p2", "IN_PROGRESS", null, "2026-12-20 12:00:00");
  addVisit("v5", outsider.id, "p3", "COMPLETED", "2026-12-10", "2026-12-10 12:00:00");
});

const ids = async (query: string, token = admin.token): Promise<string[]> => {
  const res = await h.request(`/api/visits?${query}`, { token });
  expect(res.status, res.text.slice(0, 200)).toBe(200);
  return res.json.visits.map((visit: { id: string }) => visit.id).sort();
};

describe("GET /api/visits com filtros", () => {
  it("sem filtro devolve tudo, como antes", async () => {
    expect(await ids("")).toEqual(["v1", "v2", "v3", "v4", "v5"]);
  });

  it("filtra pelo período, inclusive nas pontas", async () => {
    expect(await ids("from=2026-12-10&to=2026-12-15")).toEqual(["v2", "v3", "v5"]);
    expect(await ids("from=2026-12-16")).toEqual(["v4"]);
    expect(await ids("to=2026-12-01")).toEqual(["v1"]);
  });

  it("Visita sem data local entra pela data de início", async () => {
    expect(await ids("from=2026-12-20&to=2026-12-20")).toEqual(["v4"]);
  });

  it("filtra por Promotor, situação e busca de PDV", async () => {
    expect(await ids(`promoterId=${ana.id}`)).toEqual(["v1", "v2"]);
    expect(await ids("status=COMPLETED")).toEqual(["v1", "v3", "v5"]);
    expect(await ids("q=central")).toEqual(["v1", "v3"]);
    expect(await ids("q=CL002")).toEqual(["v2", "v4"]);
  });

  it("combina os filtros", async () => {
    expect(await ids(`promoterId=${bruno.id}&status=COMPLETED&from=2026-12-01&to=2026-12-31&q=Mercado`)).toEqual(["v3"]);
  });

  it("o curinga da busca não vira padrão: 50% acha só o PDV com 50%", async () => {
    expect(await ids(`q=${encodeURIComponent("50%")}`)).toEqual(["v2", "v4"]);
    expect(await ids(`q=${encodeURIComponent("%")}`)).toEqual(["v2", "v4"]);
  });

  it("filtro com a paginação: hasMore e página seguem o resultado filtrado", async () => {
    const res = await h.request("/api/visits?status=COMPLETED&page=1&pageSize=10", { token: admin.token });
    expect(res.json.visits).toHaveLength(3);
    expect(res.json.hasMore).toBe(false);
  });

  it("recusa filtro inválido com 400", async () => {
    for (const query of ["from=2026-02-30", "status=XYZ", "from=2026-12-10&to=2026-12-01"]) {
      const res = await h.request(`/api/visits?${query}`, { token: admin.token });
      expect(res.status, query).toBe(400);
    }
  });

  it("o Supervisor continua preso à Região dele, mesmo filtrando por Promotor de outra", async () => {
    expect(await ids("", supervisor.token)).toEqual(["v1", "v2", "v3", "v4"]);
    expect(await ids(`promoterId=${outsider.id}`, supervisor.token)).toEqual([]);
  });

  it("o Promotor só filtra as próprias Visitas", async () => {
    expect(await ids(`promoterId=${bruno.id}`, ana.token)).toEqual([]);
    expect(await ids("status=COMPLETED", ana.token)).toEqual(["v1"]);
  });
});

describe("GET /api/visits: filtro por coluna (ticket 30)", () => {
  const page = async (query: string) => {
    const res = await h.request(`/api/visits?page=1&pageSize=10&${query}`, { token: admin.token });
    expect(res.status, res.text.slice(0, 200)).toBe(200);
    return { ids: res.json.visits.map((visit: { id: string }) => visit.id) as string[], body: res.json };
  };

  it("filtra por qualquer coluna, na lista toda", async () => {
    expect((await page("f.pdv=padaria")).ids.sort()).toEqual(["v2", "v4"]);
    expect((await page("f.pdv=cl003")).ids).toEqual(["v5"]);
    expect((await page("f.start=2026-12-20")).ids).toEqual(["v4"]);
    expect((await page("f.status=COMPLETED&f.promoter=ana")).ids).toEqual(["v1"]);
  });

  it("ordena pelo título antes de cortar a página", async () => {
    expect((await page("f.status=COMPLETED&csort=promoter&cdir=desc")).ids).toEqual(["v5", "v3", "v1"]);
    expect((await page("f.promoter=bruno&csort=start&cdir=asc")).ids).toEqual(["v3", "v4"]);
  });

  it("soma com os filtros do topo e diz que olhou tudo", async () => {
    const found = await page(`promoterId=${ana.id}&f.pdv=central`);
    expect(found.ids).toEqual(["v1"]);
    expect(found.body).toMatchObject({ page: 1, hasMore: false, truncated: false });
  });

  it("a coluna Fotos filtra por completas ou faltando", async () => {
    expect((await page("f.photos=complete")).ids).toEqual([]);
    expect((await page("f.photos=missing")).ids).toHaveLength(5);
  });

  it("a exportação sai com o mesmo recorte", async () => {
    const res = await h.request("/api/exports", { method: "POST", token: admin.token, body: { report: "visits", format: "xlsx", query: "f.pdv=padaria&csort=promoter&cdir=desc" } });
    expect(res.status, res.text).toBe(200);
    expect(res.json.rows.map((row: Record<string, unknown>) => row.promoter)).toEqual(["Bruno", "Ana"]);
    expect(res.json.filters).toContainEqual(["Colunas", "PDV: padaria · ordem: Promotor decrescente"]);
  });
});
