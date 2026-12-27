import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";
import { addSecondCompany } from "./import-harness";

/**
 * Revisão da Rota (rotas-nota-e-importacao/01), pelo Worker real: edição pelo Admin, histórico, travamento do dia fechado,
 * permissões, isolamento e as outras origens de revisão (criar, troca de Região, PDV desativado e reativado).
 */
let h: AppHarness;
let admin: TestUser;
let supervisor: TestUser;
let promoter: TestUser;
let otherPromoter: TestUser;
let today: string;
let yesterday: string;

const rows = (sql: string, ...params: Array<string | number>) => h.company.sqlite.prepare(sql).all(...params) as Array<Record<string, any>>;
const localDay = (offset: number) => {
  const date = new Date(Date.now() + offset * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(date);
};
const edit = (routeId: string, pdvIds: unknown, user: TestUser | null = admin) => h.request(`/api/routes/${routeId}/stops`, { method: "PUT", token: user?.token, body: { pdvIds } });
const history = (routeId: string, user: TestUser | null = admin) => h.request(`/api/routes/${routeId}/revisions`, { token: user?.token });
const create = (date: string, pdvIds: string[], user = promoter) => h.request("/api/routes", { method: "POST", token: admin.token, body: { promoterId: user.id, routeDate: date, pdvIds } });
const active = (routeId: string) => rows(`SELECT p.id FROM route_stops rs JOIN pdvs p ON p.id=rs.pdv_id WHERE rs.route_id=? AND rs.removed_at IS NULL ORDER BY rs.order_index`, routeId).map((row) => row.id);
const revisions = (routeId: string) => rows("SELECT revision_number,source,stops_json FROM route_revisions WHERE route_id=? ORDER BY revision_number", routeId)
  .map((row) => ({ n: row.revision_number, source: row.source, stops: JSON.parse(row.stops_json) as string[] }));

beforeEach(() => {
  h = createAppHarness("c1");
  h.addRegion("r1");
  h.addRegion("r2");
  admin = h.addUser({ role: "admin" });
  supervisor = h.addUser({ role: "supervisor", regionId: "r1", username: "Supervisor Um" });
  promoter = h.addUser({ role: "promotor", regionId: "r1", username: "Promotor Um" });
  otherPromoter = h.addUser({ role: "promotor", regionId: "r1", username: "Promotor Dois" });
  h.company.sqlite.exec(`INSERT INTO pdvs(id,company_id,name,clifor,region_id) VALUES
    ('p1','c1','Loja Um','1','r1'),('p2','c1','Loja Dois','2','r1'),('p3','c1','Loja Três','3','r1'),('p4','c1','Loja Quatro','4','r1'),('px','c1','Loja Sul','9','r2')`);
  today = localDay(0);
  yesterday = localDay(-1);
});

describe("criar a Rota", () => {
  it("a Rota nasce com a revisão 1, com a lista na ordem e a origem 'created'", async () => {
    const created = await create(today, ["p2", "p1"]);
    expect(created.status).toBe(201);
    expect(revisions(created.json.id)).toEqual([{ n: 1, source: "created", stops: ["p2", "p1"] }]);
  });

  it("dia fechado não ganha Rota: recusa com route_day_closed e não grava nada", async () => {
    const response = await create(yesterday, ["p1"]);
    expect(response.status).toBe(409);
    expect(response.json).toMatchObject({ code: "route_day_closed" });
    expect(rows("SELECT id FROM routes")).toEqual([]);
  });
});

describe("editar a Rota", () => {
  let routeId: string;
  beforeEach(async () => { routeId = (await create(today, ["p1", "p2", "p3"])).json.id; });

  it("inclui, retira e reordena numa só edição, e grava uma revisão numerada", async () => {
    const response = await edit(routeId, ["p3", "p1", "p4"]);
    expect(response.status).toBe(200);
    expect(response.json).toMatchObject({ ok: true, changed: true });
    expect(active(routeId)).toEqual(["p3", "p1", "p4"]);
    expect(revisions(routeId).map((item) => [item.n, item.source])).toEqual([[1, "created"], [2, "manual_edit"]]);
    expect(revisions(routeId)[1].stops).toEqual(["p3", "p1", "p4"]);
  });

  it("nada é apagado: a parada que sai fica retirada com autor e origem", async () => {
    await edit(routeId, ["p1", "p3"]);
    expect(rows("SELECT pdv_id,removal_reason,removed_by,removed_order_index FROM route_stops WHERE route_id=? AND removed_at IS NOT NULL", routeId))
      .toEqual([{ pdv_id: "p2", removal_reason: "manual_edit", removed_by: admin.id, removed_order_index: 2 }]);
    expect(rows("SELECT COUNT(*) AS n FROM route_stops WHERE route_id=?", routeId)[0].n).toBe(3);
  });

  it("o PDV retirado volta à mesma Rota reativando a mesma linha, sem duplicar", async () => {
    const before = rows("SELECT id FROM route_stops WHERE route_id=? AND pdv_id='p2'", routeId)[0].id;
    await edit(routeId, ["p1", "p3"]);
    const back = await edit(routeId, ["p2", "p1", "p3"]);
    expect(back.status).toBe(200);
    expect(active(routeId)).toEqual(["p2", "p1", "p3"]);
    expect(rows("SELECT id,removed_at,removed_by,removal_reason,removed_order_index FROM route_stops WHERE pdv_id='p2' AND route_id=?", routeId))
      .toEqual([{ id: before, removed_at: null, removed_by: null, removal_reason: null, removed_order_index: null }]);
  });

  it("a Visita já feita continua ligada à parada retirada", async () => {
    const stop = rows("SELECT id FROM route_stops WHERE route_id=? AND pdv_id='p2'", routeId)[0].id;
    h.company.sqlite.prepare("INSERT INTO visits(id,company_id,promoter_id,pdv_id,route_stop_id,status) VALUES ('v1','c1',?,?,?,'COMPLETED')").run(promoter.id, "p2", stop);
    expect((await edit(routeId, ["p1", "p3"])).status).toBe(200);
    expect(rows("SELECT route_stop_id FROM visits WHERE id='v1'")).toEqual([{ route_stop_id: stop }]);
  });

  it("lista igual à atual não gera revisão", async () => {
    const response = await edit(routeId, ["p1", "p2", "p3"]);
    expect(response.json).toMatchObject({ ok: true, changed: false });
    expect(revisions(routeId)).toHaveLength(1);
  });

  it("recusa lista vazia, PDV repetido, inexistente, inativo, de outra Região e corpo inválido", async () => {
    expect((await edit(routeId, [])).status).toBe(422);
    expect((await edit(routeId, ["p1", "p1"])).status).toBe(422);
    expect((await edit(routeId, ["p1", "nao-existe"])).status).toBe(422);
    expect((await edit(routeId, ["p1", "px"])).json.error).toContain("Região");
    h.company.sqlite.exec("UPDATE pdvs SET active=0 WHERE id='p4'");
    expect((await edit(routeId, ["p1", "p4"])).json.error).toContain("inativo");
    expect((await edit(routeId, "p1")).status).toBe(400);
    expect((await edit(routeId, ["p1", 7])).status).toBe(400);
    expect(revisions(routeId)).toHaveLength(1);
    expect(active(routeId)).toEqual(["p1", "p2", "p3"]);
  });

  it("avisa, sem bloquear, quando o PDV incluído já está na Rota de outro Promotor no mesmo dia", async () => {
    await create(today, ["p4"], otherPromoter);
    const response = await edit(routeId, ["p1", "p4"]);
    expect(response.status).toBe(200);
    expect(response.json.warnings).toEqual(['O PDV "Loja Quatro" também está na Rota de Promotor Dois neste dia.']);
    expect(active(routeId)).toEqual(["p1", "p4"]);
  });

  it("Rota de dia futuro edita; Rota de dia fechado fica travada com explicação, e nada muda", async () => {
    const future = (await create(localDay(3), ["p1", "p2"])).json.id;
    expect((await edit(future, ["p2", "p1"])).status).toBe(200);
    const closed = (await create(today, ["p1"], otherPromoter)).json.id;
    h.company.sqlite.prepare("UPDATE routes SET route_date=? WHERE id=?").run(yesterday, closed);
    const refused = await edit(closed, ["p1", "p2"]);
    expect(refused.status).toBe(409);
    expect(refused.json).toMatchObject({ code: "route_day_closed" });
    expect(refused.json.error).toContain("Dia fechado");
    expect(active(closed)).toEqual(["p1"]);
    expect(revisions(closed)).toHaveLength(1);
  });
});

describe("permissões e isolamento da edição", () => {
  it("Supervisor, Promotor e anônimo não editam; Admin de outra Empresa recebe 'não encontrada'", async () => {
    const routeId = (await create(today, ["p1", "p2"])).json.id;
    expect((await edit(routeId, ["p2"], supervisor)).status).toBe(403);
    expect((await edit(routeId, ["p2"], promoter)).status).toBe(403);
    expect((await edit(routeId, ["p2"], null)).status).toBe(401);
    const second = addSecondCompany(h);
    const foreign = await h.request(`/api/routes/${routeId}/stops`, { method: "PUT", token: second.token, body: { pdvIds: ["p2"] } });
    expect(foreign.status).toBe(404);
    expect(active(routeId)).toEqual(["p1", "p2"]);
  });
});

describe("histórico de revisões", () => {
  let routeId: string;
  beforeEach(async () => {
    routeId = (await create(today, ["p1", "p2"])).json.id;
    await edit(routeId, ["p2", "p3"]);
  });

  it("Admin lê as revisões em ordem, com autor, origem e o que mudou em nomes de PDV", async () => {
    const response = await history(routeId);
    expect(response.status).toBe(200);
    expect(response.json.route).toMatchObject({ id: routeId, promoterName: "Promotor Um", routeDate: today });
    const [first, second] = response.json.revisions;
    expect(first).toMatchObject({ number: 1, source: "created", sourceLabel: "Rota criada", authorName: admin.username, summary: "Rota com 2 PDVs" });
    expect(second).toMatchObject({ number: 2, source: "manual_edit", added: ["Loja Três"], removed: ["Loja Um"], reordered: false, summary: "Incluiu Loja Três. Retirou Loja Um" });
    expect(second.stops).toEqual([{ pdvId: "p2", pdvName: "Loja Dois" }, { pdvId: "p3", pdvName: "Loja Três" }]);
    expect(response.headers.get("cache-control")).toContain("no-store");
  });

  it("Supervisor lê as Rotas da Região dele e não vê as de outra Região", async () => {
    expect((await history(routeId, supervisor)).status).toBe(200);
    const other = h.addUser({ role: "supervisor", regionId: "r2", username: "Supervisor Dois" });
    expect((await history(routeId, other)).status).toBe(404);
  });

  it("Promotor, Diretoria e anônimo não leem; Admin de outra Empresa recebe 'não encontrada'", async () => {
    const director = h.addUser({ role: "diretoria" });
    expect((await history(routeId, promoter)).status).toBe(403);
    expect((await history(routeId, director)).status).toBe(403);
    expect((await history(routeId, null)).status).toBe(401);
    const second = addSecondCompany(h);
    expect((await h.request(`/api/routes/${routeId}/revisions`, { token: second.token })).status).toBe(404);
    expect((await history("rota-que-nao-existe")).status).toBe(404);
  });

  it("a revisão é só de acréscimo: o banco recusa alterar uma revisão gravada", () => {
    expect(() => h.company.sqlite.exec("UPDATE route_revisions SET source='manual_edit'")).toThrow(/append only/);
  });
});

describe("outras origens de revisão", () => {
  let routeId: string;
  let closedId: string;
  beforeEach(async () => {
    routeId = (await create(localDay(2), ["p1", "p2"])).json.id;
    closedId = (await create(localDay(2), ["p1", "p2"], otherPromoter)).json.id;
    h.company.sqlite.prepare("UPDATE routes SET route_date=? WHERE id=?").run(yesterday, closedId);
  });

  it("desativar o PDV gera revisão nas Rotas de hoje em diante, sem a lista dele, e nenhuma na Rota de dia fechado", async () => {
    expect((await h.request("/api/pdvs/p2", { method: "DELETE", token: admin.token })).status).toBe(200);
    expect(revisions(routeId)).toEqual([{ n: 1, source: "created", stops: ["p1", "p2"] }, { n: 2, source: "pdv_deactivated", stops: ["p1"] }]);
    expect(revisions(closedId)).toHaveLength(1);
    // Desativar de novo não repete revisão.
    await h.request("/api/pdvs/p2", { method: "DELETE", token: admin.token });
    expect(revisions(routeId)).toHaveLength(2);
  });

  it("PATCH do PDV desativa e reativa: cada mudança de lista vira revisão", async () => {
    await h.request("/api/pdvs/p2", { method: "PATCH", token: admin.token, body: { active: false } });
    await h.request("/api/pdvs/p2", { method: "PATCH", token: admin.token, body: { active: true } });
    expect(revisions(routeId).map((item) => [item.n, item.source, item.stops])).toEqual([
      [1, "created", ["p1", "p2"]], [2, "pdv_deactivated", ["p1"]], [3, "pdv_reactivated", ["p1", "p2"]],
    ]);
    // Salvar o PDV sem mudar a situação não gera revisão.
    await h.request("/api/pdvs/p2", { method: "PATCH", token: admin.token, body: { name: "Loja Dois Nova" } });
    expect(revisions(routeId)).toHaveLength(3);
  });

  it("trocar o Promotor de Região, com confirmação, gera revisão 'region_transfer' nas Rotas afetadas", async () => {
    const first = await h.request(`/api/users/${promoter.id}`, { method: "PATCH", token: admin.token, body: { regionId: "r2" } });
    expect(first.status).toBe(409);
    const stopIds = (first.json.routeStops as Array<{ route_stop_id: string }>).map((stop) => stop.route_stop_id);
    const done = await h.request(`/api/users/${promoter.id}`, { method: "PATCH", token: admin.token, body: { regionId: "r2", confirmedRouteStopIds: stopIds } });
    expect(done.status).toBe(200);
    expect(revisions(routeId)).toEqual([{ n: 1, source: "created", stops: ["p1", "p2"] }, { n: 2, source: "region_transfer", stops: [] }]);
  });

  it("trocar o PDV de Região gera revisão 'region_transfer' na Rota que o tinha", async () => {
    const first = await h.request("/api/pdvs/p2", { method: "PATCH", token: admin.token, body: { regionId: "r2" } });
    expect(first.status).toBe(409);
    const stopIds = (first.json.routeStops as Array<{ route_stop_id: string }>).map((stop) => stop.route_stop_id);
    expect((await h.request("/api/pdvs/p2", { method: "PATCH", token: admin.token, body: { regionId: "r2", confirmedRouteStopIds: stopIds } })).status).toBe(200);
    expect(revisions(routeId).map((item) => [item.source, item.stops])).toEqual([["created", ["p1", "p2"]], ["region_transfer", ["p1"]]]);
  });
});

describe("Rotas que já existiam", () => {
  it("o preenchimento da migration dá a revisão 1 'backfill' com a lista de agora, só de PDV ativo", () => {
    // O harness aplica as migrations num banco vazio: simula uma Rota antiga e roda o INSERT de preenchimento do arquivo da migration.
    h.company.sqlite.exec(`INSERT INTO routes(id,company_id,promoter_id,route_date,created_by) VALUES ('old','c1','${promoter.id}','${today}','${admin.id}');
      INSERT INTO route_stops(id,route_id,pdv_id,order_index) VALUES ('s1','old','p3',1),('s2','old','p1',2),('s3','old','p2',3);
      UPDATE pdvs SET active=0 WHERE id='p2';`);
    const sql = readFileSync(new URL("../db/migrations/0041_route_revisions.sql", import.meta.url), "utf8");
    const backfill = sql.match(/INSERT INTO route_revisions[\s\S]*?FROM routes r;/)?.[0];
    expect(backfill).toBeTruthy();
    h.company.sqlite.exec(backfill as string);
    expect(revisions("old")).toEqual([{ n: 1, source: "backfill", stops: ["p3", "p1"] }]);
  });
});
