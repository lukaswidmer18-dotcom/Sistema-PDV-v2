import { beforeEach, describe, expect, it } from "vitest";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";
import { addSecondCompany } from "./import-harness";
import { snapshotRevision } from "./route-seed";

/**
 * Copiar Rota (rotas-nota-e-importacao/04), pelo Worker real: o Admin copia um dia ou uma semana de um Promotor para outras datas e/ou outro
 * Promotor numa operação só e recebe o resumo do que foi criado, pulado e do que ficou de fora.
 */
let h: AppHarness;
let admin: TestUser;
let supervisor: TestUser;
let ana: TestUser;
let bruno: TestUser;
let carla: TestUser;

const DAY = 86_400_000;
const localDay = (offset: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(Date.now() + offset * DAY));
const rows = (sql: string, ...params: Array<string | number>) => h.company.sqlite.prepare(sql).all(...params) as Array<Record<string, any>>;
const routeOn = (promoterId: string, date: string) => rows("SELECT id,deleted_at,created_by FROM routes WHERE promoter_id=? AND route_date=?", promoterId, date)[0];
const stopsOf = (routeId: string) => rows("SELECT pdv_id FROM route_stops WHERE route_id=? AND removed_at IS NULL ORDER BY order_index", routeId).map((row) => row.pdv_id as string);
const revisionsOf = (routeId: string) => rows("SELECT revision_number,source,created_by,note,stops_json FROM route_revisions WHERE route_id=? ORDER BY revision_number", routeId);
const copy = (body: Record<string, unknown>, user: TestUser | null = admin) => h.request("/api/routes/copy", { method: "POST", token: user?.token, body });
const codes = (items: Array<{ code: string }>) => items.map((item) => item.code);

/** Rota já criada, com revisão 1, como a de um Admin que a montou à mão. */
function seedRoute(owner: TestUser, date: string, pdvIds: string[]): string {
  const id = `rt-${owner.id}-${date}`;
  h.company.sqlite.prepare("INSERT INTO routes(id,company_id,promoter_id,route_date,created_by) VALUES (?,?,?,?,?)").run(id, "c1", owner.id, date, admin.id);
  pdvIds.forEach((pdvId, index) => h.company.sqlite.prepare("INSERT INTO route_stops(id,route_id,pdv_id,order_index) VALUES (?,?,?,?)").run(`${id}-${pdvId}`, id, pdvId, index + 1));
  snapshotRevision(h.company.sqlite, id);
  return id;
}

beforeEach(() => {
  h = createAppHarness("c1");
  h.addRegion("r1");
  h.addRegion("r2");
  admin = h.addUser({ role: "admin", username: "Admin Cópia" });
  supervisor = h.addUser({ role: "supervisor", regionId: "r1", username: "Supervisor Cópia" });
  ana = h.addUser({ role: "promotor", regionId: "r1", username: "Ana Origem" });
  bruno = h.addUser({ role: "promotor", regionId: "r1", username: "Bruno Destino" });
  carla = h.addUser({ role: "promotor", regionId: "r2", username: "Carla Outra Região" });
  h.company.sqlite.exec(`INSERT INTO pdvs(id,company_id,name,clifor,region_id) VALUES
    ('p1','c1','Loja Um','1','r1'),('p2','c1','Loja Dois','2','r1'),('p3','c1','Loja Três','3','r1'),('q1','c1','Loja Outra Região','9','r2')`);
});

describe("copiar um dia", () => {
  it("copia entradas e ordem para outra data, com revisão 1 de origem cópia e o autor", async () => {
    seedRoute(ana, localDay(1), ["p2", "p1", "p3"]);
    const done = await copy({ promoterId: ana.id, startDate: localDay(1), targetStartDates: [localDay(8)] });
    expect(done.status).toBe(200);
    expect(done.json.created).toHaveLength(1);
    expect(done.json.created[0]).toMatchObject({ routeDate: localDay(8), sourceDate: localDay(1), pdvCount: 3 });
    const route = routeOn(ana.id, localDay(8));
    expect(stopsOf(route.id)).toEqual(["p2", "p1", "p3"]);
    expect(route.created_by).toBe(admin.id);
    const revisions = revisionsOf(route.id);
    expect(revisions).toHaveLength(1);
    expect(revisions[0]).toMatchObject({ revision_number: 1, source: "copy", created_by: admin.id });
    expect(revisions[0].note).toContain("Ana Origem");
    expect(JSON.parse(revisions[0].stops_json as string)).toEqual(["p2", "p1", "p3"]);
  });

  it("copia o mesmo dia para várias datas e não mexe na Rota de origem", async () => {
    const source = seedRoute(ana, localDay(1), ["p1", "p2"]);
    const done = await copy({ promoterId: ana.id, startDate: localDay(1), targetStartDates: [localDay(3), localDay(5), localDay(9)] });
    expect(done.json.created.map((item: { routeDate: string }) => item.routeDate)).toEqual([localDay(3), localDay(5), localDay(9)]);
    for (const offset of [3, 5, 9]) expect(stopsOf(routeOn(ana.id, localDay(offset)).id)).toEqual(["p1", "p2"]);
    expect(stopsOf(source)).toEqual(["p1", "p2"]);
    expect(revisionsOf(source)).toHaveLength(1);
  });

  it("copia de um dia que já passou (a origem não precisa ser de hoje em diante)", async () => {
    seedRoute(ana, localDay(-3), ["p1"]);
    const done = await copy({ promoterId: ana.id, startDate: localDay(-3), targetStartDates: [localDay(2)] });
    expect(done.json.created).toHaveLength(1);
    expect(stopsOf(routeOn(ana.id, localDay(2)).id)).toEqual(["p1"]);
  });
});

describe("copiar uma semana", () => {
  it("copia cada dia mantendo a distância e avisa dos dias da origem sem Rota", async () => {
    seedRoute(ana, localDay(1), ["p1"]);
    seedRoute(ana, localDay(3), ["p2", "p3"]);
    const done = await copy({ promoterId: ana.id, startDate: localDay(1), endDate: localDay(7), targetStartDates: [localDay(8)] });
    expect(done.json.created.map((item: { routeDate: string }) => item.routeDate)).toEqual([localDay(8), localDay(10)]);
    expect(stopsOf(routeOn(ana.id, localDay(8)).id)).toEqual(["p1"]);
    expect(stopsOf(routeOn(ana.id, localDay(10)).id)).toEqual(["p2", "p3"]);
    expect(codes(done.json.skipped).filter((code) => code === "source_empty")).toHaveLength(5);
  });

  it("copia a semana para várias semanas", async () => {
    seedRoute(ana, localDay(1), ["p1"]);
    seedRoute(ana, localDay(2), ["p2"]);
    const done = await copy({ promoterId: ana.id, startDate: localDay(1), endDate: localDay(7), targetStartDates: [localDay(8), localDay(15), localDay(22)] });
    expect(done.json.created).toHaveLength(6);
    for (const base of [8, 15, 22]) {
      expect(stopsOf(routeOn(ana.id, localDay(base)).id)).toEqual(["p1"]);
      expect(stopsOf(routeOn(ana.id, localDay(base + 1)).id)).toEqual(["p2"]);
    }
  });

  it("duas semanas de destino que se sobrepõem: a segunda cópia na mesma data é pulada e dita", async () => {
    seedRoute(ana, localDay(1), ["p1"]);
    seedRoute(ana, localDay(2), ["p2"]);
    const done = await copy({ promoterId: ana.id, startDate: localDay(1), endDate: localDay(2), targetStartDates: [localDay(8), localDay(9)] });
    expect(done.json.created.map((item: { routeDate: string }) => item.routeDate)).toEqual([localDay(8), localDay(9), localDay(10)]);
    expect(stopsOf(routeOn(ana.id, localDay(9)).id)).toEqual(["p2"]);
    expect(done.json.skipped.find((item: { code: string }) => item.code === "duplicate_target")).toMatchObject({ routeDate: localDay(9) });
  });
});

describe("outro Promotor", () => {
  it("copia para um colega da mesma Região, que passa a ser o dono da Rota nova", async () => {
    seedRoute(ana, localDay(1), ["p1", "p2"]);
    const done = await copy({ promoterId: ana.id, startDate: localDay(1), targetPromoterId: bruno.id, targetStartDates: [localDay(1)] });
    expect(done.json).toMatchObject({ sourcePromoterName: "Ana Origem", targetPromoterName: "Bruno Destino" });
    expect(stopsOf(routeOn(bruno.id, localDay(1)).id)).toEqual(["p1", "p2"]);
    expect(stopsOf(routeOn(ana.id, localDay(1)).id)).toEqual(["p1", "p2"]);
  });

  it("PDV de outra Região fica de fora com aviso e os que valem entram", async () => {
    seedRoute(ana, localDay(1), ["p1", "p3", "p2"]);
    // O PDV mudou de Região depois de entrar na Rota (a Rota antiga ainda o lista).
    h.company.sqlite.prepare("UPDATE pdvs SET region_id='r2' WHERE id='p3'").run();
    const done = await copy({ promoterId: ana.id, startDate: localDay(1), targetStartDates: [localDay(2)] });
    expect(stopsOf(routeOn(ana.id, localDay(2)).id)).toEqual(["p1", "p2"]);
    expect(done.json.warnings).toHaveLength(1);
    expect(done.json.warnings[0]).toMatchObject({ code: "pdv_other_region", pdvName: "Loja Três" });
  });

  it("para um Promotor de outra Região só entram os PDVs da Região dele", async () => {
    seedRoute(ana, localDay(1), ["p1", "p2"]);
    h.company.sqlite.prepare("UPDATE pdvs SET region_id='r2' WHERE id='p2'").run();
    const done = await copy({ promoterId: ana.id, startDate: localDay(1), targetPromoterId: carla.id, targetStartDates: [localDay(2)] });
    expect(stopsOf(routeOn(carla.id, localDay(2)).id)).toEqual(["p2"]);
    expect(done.json.warnings.map((item: { pdvName: string }) => item.pdvName)).toEqual(["Loja Um"]);
  });

  it("PDV desativado fica de fora com aviso", async () => {
    seedRoute(ana, localDay(1), ["p1", "p2"]);
    h.company.sqlite.prepare("UPDATE pdvs SET active=0 WHERE id='p2'").run();
    const done = await copy({ promoterId: ana.id, startDate: localDay(1), targetStartDates: [localDay(2)] });
    expect(stopsOf(routeOn(ana.id, localDay(2)).id)).toEqual(["p1"]);
    expect(done.json.warnings[0]).toMatchObject({ code: "pdv_inactive", pdvName: "Loja Dois" });
  });

  it("nenhum PDV válido: a Rota não é criada e o motivo vem no resumo", async () => {
    seedRoute(ana, localDay(1), ["p1", "p2"]);
    const done = await copy({ promoterId: ana.id, startDate: localDay(1), targetPromoterId: carla.id, targetStartDates: [localDay(2)] });
    expect(done.json.created).toEqual([]);
    expect(codes(done.json.skipped)).toEqual(["no_valid_pdv"]);
    expect(codes(done.json.warnings)).toEqual(["pdv_other_region", "pdv_other_region"]);
    expect(routeOn(carla.id, localDay(2))).toBeUndefined();
  });

  it("o mesmo PDV na Rota de outro Promotor no mesmo dia é permitido, com aviso", async () => {
    seedRoute(ana, localDay(1), ["p1"]);
    seedRoute(bruno, localDay(2), ["p1", "p3"]);
    const done = await copy({ promoterId: ana.id, startDate: localDay(1), targetStartDates: [localDay(2)] });
    expect(done.json.created).toHaveLength(1);
    expect(done.json.warnings).toHaveLength(1);
    expect(done.json.warnings[0]).toMatchObject({ code: "pdv_in_other_route", pdvName: "Loja Um" });
    expect(done.json.warnings[0].message).toContain("Bruno Destino");
  });
});

describe("destino ocupado, dia fechado e Dia sem Rota", () => {
  it("destino com entradas ativas é pulado e nunca sobrescrito", async () => {
    seedRoute(ana, localDay(1), ["p1", "p2"]);
    const busy = seedRoute(ana, localDay(2), ["p3"]);
    const done = await copy({ promoterId: ana.id, startDate: localDay(1), targetStartDates: [localDay(2)] });
    expect(done.json.created).toEqual([]);
    expect(codes(done.json.skipped)).toEqual(["destination_busy"]);
    expect(stopsOf(busy)).toEqual(["p3"]);
    expect(revisionsOf(busy)).toHaveLength(1);
  });

  it("data de dia fechado é pulada com aviso; hoje ainda vale", async () => {
    seedRoute(ana, localDay(1), ["p1"]);
    const done = await copy({ promoterId: ana.id, startDate: localDay(1), targetStartDates: [localDay(-2), localDay(0)] });
    expect(done.json.created.map((item: { routeDate: string }) => item.routeDate)).toEqual([localDay(0)]);
    expect(done.json.skipped.map((item: { code: string; routeDate: string }) => [item.code, item.routeDate])).toEqual([["route_day_closed", localDay(-2)]]);
    expect(routeOn(ana.id, localDay(-2))).toBeUndefined();
  });

  it("mais de um ano à frente é pulado", async () => {
    seedRoute(ana, localDay(1), ["p1"]);
    const done = await copy({ promoterId: ana.id, startDate: localDay(1), targetStartDates: [localDay(400)] });
    expect(codes(done.json.skipped)).toEqual(["too_far_ahead"]);
  });

  it("Rota apagada ou esvaziada no destino volta pela mesma linha, com a trilha continuando", async () => {
    seedRoute(ana, localDay(1), ["p1", "p2"]);
    const old = seedRoute(ana, localDay(3), ["p3"]);
    h.company.sqlite.prepare("UPDATE route_stops SET removed_at=datetime('now'),removed_by=?,removal_reason='manual_edit',removed_order_index=order_index,order_index=-1 WHERE route_id=?").run(admin.id, old);
    h.company.sqlite.prepare("UPDATE routes SET deleted_at=datetime('now'),deleted_by=? WHERE id=?").run(admin.id, old);
    const done = await copy({ promoterId: ana.id, startDate: localDay(1), targetStartDates: [localDay(3)] });
    expect(done.json.created).toHaveLength(1);
    expect(done.json.created[0].routeId).toBe(old);
    expect(routeOn(ana.id, localDay(3)).deleted_at).toBeNull();
    expect(stopsOf(old)).toEqual(["p1", "p2"]);
    expect(revisionsOf(old).at(-1)).toMatchObject({ source: "copy", revision_number: 2 });
  });

  it("data em Dia sem Rota do destino é pulada", async () => {
    seedRoute(ana, localDay(1), ["p1"]);
    const mark = await h.request("/api/day-offs", { method: "POST", token: admin.token, body: { scope: "promoter", promoterId: bruno.id, startDate: localDay(2), endDate: localDay(2), confirm: true } });
    expect(mark.status).toBe(201);
    const done = await copy({ promoterId: ana.id, startDate: localDay(1), targetPromoterId: bruno.id, targetStartDates: [localDay(2), localDay(3)] });
    expect(done.json.created.map((item: { routeDate: string }) => item.routeDate)).toEqual([localDay(3)]);
    expect(codes(done.json.skipped)).toEqual(["day_off"]);
  });
});

describe("regras de destino e do pedido", () => {
  it("destino só com paradas de PDV desativado não conta como ocupado: a cópia entra e a trilha continua", async () => {
    seedRoute(ana, localDay(1), ["p1"]);
    const stale = seedRoute(bruno, localDay(3), ["p3"]);
    h.company.sqlite.prepare("UPDATE pdvs SET active=0 WHERE id='p3'").run();
    const done = await copy({ promoterId: ana.id, startDate: localDay(1), targetPromoterId: bruno.id, targetStartDates: [localDay(3)] });
    expect(done.json.created).toHaveLength(1);
    expect(done.json.created[0].routeId).toBe(stale);
    expect(stopsOf(stale)).toEqual(["p1"]);
    expect(revisionsOf(stale).at(-1)).toMatchObject({ source: "copy" });
  });

  it("datas absurdas são recusadas no pedido, sem varrer o banco", async () => {
    seedRoute(ana, localDay(1), ["p1"]);
    expect((await copy({ promoterId: ana.id, startDate: localDay(1), targetStartDates: ["0100-01-01", "9999-12-01"] })).status).toBe(400);
  });

  it("data que a primeira cópia do pedido já tratou (mesmo sem criar Rota) não é reaproveitada por outro dia da origem", async () => {
    seedRoute(ana, localDay(1), ["p1"]);
    seedRoute(ana, localDay(2), ["p2"]);
    h.company.sqlite.prepare("UPDATE pdvs SET active=0 WHERE id='p2'").run();
    const done = await copy({ promoterId: ana.id, startDate: localDay(1), endDate: localDay(2), targetStartDates: [localDay(8), localDay(9)] });
    expect(done.json.created.map((item: { routeDate: string }) => item.routeDate)).toEqual([localDay(8)]);
    expect(routeOn(ana.id, localDay(9))).toBeUndefined();
    expect(codes(done.json.skipped)).toEqual(expect.arrayContaining(["no_valid_pdv", "duplicate_target"]));
  });
});

describe("Repetição", () => {
  const save = (promoterId: string, pdvIds: string[]) => h.request(`/api/repetitions/${promoterId}`, { method: "PUT", token: admin.token, body: { cycleWeeks: 1, startDate: localDay(0), grid: [Array.from({ length: 7 }, () => pdvIds)] } });

  it("a Rota copiada para um dia que a Repetição tinha gerado e o Admin apagou é exceção: salvar a grade de novo não a sobrescreve", async () => {
    expect([200, 201]).toContain((await save(bruno.id, ["p2"])).status);
    const generated = routeOn(bruno.id, localDay(3)).id as string;
    expect(stopsOf(generated)).toEqual(["p2"]);
    const removed = await h.request(`/api/routes/${generated}`, { method: "DELETE", token: admin.token, body: { confirm: true, reason: "Rota refeita pela cópia" } });
    expect(removed.status).toBe(200);
    seedRoute(ana, localDay(1), ["p1"]);
    const done = await copy({ promoterId: ana.id, startDate: localDay(1), targetPromoterId: bruno.id, targetStartDates: [localDay(3)] });
    expect(done.json.created).toHaveLength(1);
    expect(done.json.created[0].routeId).toBe(generated);
    expect([200, 201]).toContain((await save(bruno.id, ["p2", "p3"])).status);
    expect(stopsOf(generated)).toEqual(["p1"]);
    expect(stopsOf(routeOn(bruno.id, localDay(4)).id)).toEqual(["p2", "p3"]);
  });
});

describe("permissões e pedido", () => {
  it("só o Admin copia; sem sessão é 401", async () => {
    seedRoute(ana, localDay(1), ["p1"]);
    const body = { promoterId: ana.id, startDate: localDay(1), targetStartDates: [localDay(2)] };
    expect((await copy(body, supervisor)).status).toBe(403);
    expect((await copy(body, ana)).status).toBe(403);
    expect((await copy(body, null)).status).toBe(401);
    expect(routeOn(ana.id, localDay(2))).toBeUndefined();
  });

  it("Promotor de outra Empresa, na origem ou no destino, é não encontrado", async () => {
    seedRoute(ana, localDay(1), ["p1"]);
    const foreign = addSecondCompany(h);
    expect((await copy({ promoterId: foreign.userId, startDate: localDay(1), targetStartDates: [localDay(2)] })).status).toBe(404);
    expect((await copy({ promoterId: ana.id, startDate: localDay(1), targetPromoterId: foreign.userId, targetStartDates: [localDay(2)] })).status).toBe(404);
    expect((await copy({ promoterId: "nao-existe", startDate: localDay(1), targetStartDates: [localDay(2)] })).status).toBe(404);
  });

  it("Admin de outra Empresa não copia as Rotas desta", async () => {
    seedRoute(ana, localDay(1), ["p1"]);
    const foreign = addSecondCompany(h);
    const refused = await h.request("/api/routes/copy", { method: "POST", token: foreign.token, body: { promoterId: ana.id, startDate: localDay(1), targetStartDates: [localDay(2)] } });
    expect(refused.status).toBe(404);
    expect(routeOn(ana.id, localDay(2))).toBeUndefined();
  });

  it("destino sem Região é recusado, e corpo inválido é 400", async () => {
    seedRoute(ana, localDay(1), ["p1"]);
    const lost = h.addUser({ role: "promotor", username: "Sem Região" });
    const noRegion = await copy({ promoterId: ana.id, startDate: localDay(1), targetPromoterId: lost.id, targetStartDates: [localDay(2)] });
    expect(noRegion.status).toBe(409);
    expect(noRegion.json.code).toBe("promoter_without_region");
    expect((await copy({ promoterId: ana.id, startDate: "ontem", targetStartDates: [localDay(2)] })).status).toBe(400);
    expect((await copy({ promoterId: ana.id, startDate: localDay(1), targetStartDates: [] })).status).toBe(400);
    expect((await h.request("/api/routes/copy", { method: "POST", token: admin.token, rawBody: "não é json" })).status).toBe(400);
  });
});
