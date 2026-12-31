import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ExportPayload } from "../src/export-domain";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";

/** Filtro por coluna e ordem pelo título (ticket 30) em PDVs em atraso, Desempenho e Regiões: tela e exportação. */
let h: AppHarness;
let admin: TestUser;
let director: TestUser;

function addPdv(id: string, name: string, regionId: string, pdvClass: string) {
  h.company.sqlite.prepare("INSERT INTO pdvs(id,company_id,name,clifor,region_id,pdv_class,created_at) VALUES (?,?,?,?,?,?,'2026-10-01 12:00:00')")
    .run(id, h.companyId, name, `CL-${id}`, regionId, pdvClass);
}
function addVisit(id: string, promoterId: string, pdvId: string, day: string) {
  h.company.sqlite.prepare(`INSERT INTO visits(id,company_id,promoter_id,pdv_id,status,started_at,completed_at,local_date,time_zone,boxes_generated)
    VALUES (?,?,?,?,'COMPLETED',?,?,?,'America/Sao_Paulo',3)`).run(id, h.companyId, promoterId, pdvId, `${day} 14:00:00`, `${day} 15:00:00`, day);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-12T15:00:00Z"));
  h = createAppHarness();
  h.addRegion("r1", "Campinas");
  h.addRegion("r2", "Sorocaba", "America/Manaus");
  admin = h.addUser({ role: "admin", username: "Admin" });
  director = h.addUser({ role: "diretoria", username: "Diretora" });
  const ana = h.addUser({ role: "promotor", regionId: "r1", username: "Ana" });
  const beto = h.addUser({ role: "promotor", regionId: "r2", username: "Beto" });
  addPdv("p1", "Mercado São João", "r1", "A");
  addPdv("p2", "Atacado Sul", "r2", "C");
  addPdv("p3", "Loja Central", "r1", "A");
  addVisit("v1", ana.id, "p1", "2026-12-01");
  addVisit("v2", beto.id, "p2", "2026-10-02");
});
afterEach(() => vi.useRealTimers());

const overdue = async (query: Record<string, string>) => {
  const res = await h.request("/api/frequency/overdue", { token: admin.token, query });
  expect(res.status, res.text).toBe(200);
  return res.json;
};
const exported = async (report: string, query: string, token = admin.token) => {
  const res = await h.request("/api/exports", { method: "POST", token, body: { report, format: "xlsx", query } });
  expect(res.status, res.text).toBe(200);
  return res.json as ExportPayload;
};
const column = (payload: ExportPayload, key: string) => payload.rows.map((row) => row[key]);
const period = "from=2026-12-01&to=2026-12-11";

describe("PDVs em atraso", () => {
  it("filtra antes de cortar a página, sem mexer nas contagens do topo", async () => {
    const all = await overdue({ situation: "all" });
    const found = await overdue({ situation: "all", "f.pdv": "sao joao" });
    expect(found.items.map((item: { id: string }) => item.id)).toEqual(["p1"]);
    expect(found.total).toBe(1);
    expect(found).toMatchObject({ activeTotal: all.activeTotal, overdueTotal: all.overdueTotal, counts: all.counts });
  });

  it("ordena pelo título e ignora coluna desconhecida", async () => {
    const sorted = await overdue({ situation: "all", csort: "pdv", cdir: "asc" });
    expect(sorted.items.map((item: { id: string }) => item.id)).toEqual(["p2", "p3", "p1"]);
    expect((await overdue({ situation: "all", "f.senha": "x" })).total).toBe(3);
    expect((await overdue({ situation: "all", "f.pdvClass": "C" })).items.map((item: { id: string }) => item.id)).toEqual(["p2"]);
  });

  it("a data da última Visita filtra, e quem nunca foi visitado não entra num dia", async () => {
    expect((await overdue({ situation: "all", "f.lastVisit": "2026-12-01" })).items.map((item: { id: string }) => item.id)).toEqual(["p1"]);
    const sorted = await overdue({ situation: "all", csort: "lastVisit", cdir: "asc" });
    expect(sorted.items.map((item: { id: string }) => item.id)).toEqual(["p2", "p1", "p3"]);
  });

  it("a exportação leva o mesmo recorte e diz quais colunas", async () => {
    const payload = await exported("overdue", "situation=all&f.region=campinas&csort=pdv&cdir=desc");
    expect(column(payload, "pdv")).toEqual(["Mercado São João", "Loja Central"]);
    expect(payload.filters).toContainEqual(["Colunas", "Região: campinas · ordem: PDV decrescente"]);
  });
});

describe("exportações do Desempenho e das Regiões", () => {
  it("por Promotor", async () => {
    const payload = await exported("performance", `${period}&f.name=an&csort=name&cdir=asc`);
    expect(column(payload, "name")).toEqual(["Ana"]);
    expect(payload.filters).toContainEqual(["Colunas", "Promotor: an · ordem: Promotor crescente"]);
  });

  it("Nota por PDV e por Região", async () => {
    const pdvs = await exported("score_pdvs", `${period}&f.pdv=nada`);
    expect(pdvs.rows).toEqual([]);
    expect(pdvs.filters).toContainEqual(["Colunas", "PDV: nada"]);
    expect((await exported("score_regions", `${period}&f.region=nada`)).rows).toEqual([]);
  });

  it("por Região da Diretoria: o total da Empresa fica fora do filtro", async () => {
    const payload = await exported("performance_regions", `${period}&f.region=nada`, director.token);
    expect(column(payload, "region")).toEqual(["Total da Empresa"]);
  });

  it("cadastro de Regiões", async () => {
    const payload = await exported("regions", "f.region=soro");
    expect(column(payload, "region")).toEqual(["Sorocaba"]);
    expect(payload.filters).toContainEqual(["Colunas", "Região: soro"]);
    expect(column(await exported("regions", "csort=region&cdir=desc"), "region")).toEqual(["Sorocaba", "Campinas"]);
  });
});
