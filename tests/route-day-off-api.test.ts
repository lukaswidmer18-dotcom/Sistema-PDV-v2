import { beforeEach, describe, expect, it } from "vitest";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";
import { addSecondCompany } from "./import-harness";
import { deliverRevision, snapshotRevision } from "./route-seed";
import { generateForPromoter, runRepetitionStep } from "../src/route-repetition-generation";

/**
 * Dia sem Rota (rotas-nota-e-importacao/03), pelo Worker real: o Admin marca um Promotor ou uma Região por período, vê antes as Rotas que ficam
 * sem entradas e confirma; a Repetição pula as datas; a Cobertura não tem denominador; o Promotor segue abrindo a Jornada e visitando (fora da rota).
 */
let h: AppHarness;
let admin: TestUser;
let supervisor: TestUser;
let otherSupervisor: TestUser;
let promoter: TestUser;
let second: TestUser;
let elsewhere: TestUser;

const DAY = 86_400_000;
const localDay = (offset: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(Date.now() + offset * DAY));
const rows = (sql: string, ...params: Array<string | number>) => h.company.sqlite.prepare(sql).all(...params) as Array<Record<string, any>>;
const flat = (pdvIds: string[]) => ({ cycleWeeks: 1, startDate: localDay(0), grid: [Array.from({ length: 7 }, () => pdvIds)] });
const saveRepetition = (promoterId: string, pdvIds: string[]) => h.request(`/api/repetitions/${promoterId}`, { method: "PUT", token: admin.token, body: flat(pdvIds) });
const routeOn = (promoterId: string, date: string) => rows("SELECT id,deleted_at,created_by FROM routes WHERE promoter_id=? AND route_date=?", promoterId, date)[0];
const stopsOf = (routeId: string) => rows("SELECT pdv_id FROM route_stops WHERE route_id=? AND removed_at IS NULL ORDER BY order_index", routeId).map((row) => row.pdv_id as string);
const revisionsOf = (routeId: string) => rows("SELECT revision_number,source,created_by,note,stops_json FROM route_revisions WHERE route_id=? ORDER BY revision_number", routeId);
const marks = () => rows("SELECT * FROM route_day_offs ORDER BY created_at,id");

const input = (over: Record<string, unknown> = {}) => ({ scope: "promoter", promoterId: promoter.id, startDate: localDay(1), endDate: localDay(3), reason: "Férias", ...over });
const preview = (body: unknown, user: TestUser | null = admin) => h.request("/api/day-offs/preview", { method: "POST", token: user?.token, body });
const mark = (body: Record<string, unknown>, user: TestUser | null = admin) => h.request("/api/day-offs", { method: "POST", token: user?.token, body: { confirm: true, ...body } });
const list = (user: TestUser | null = admin, query: Record<string, string> = { from: localDay(0), to: localDay(30) }) => h.request("/api/day-offs", { token: user?.token, query });
const unmark = (id: string, user: TestUser | null = admin) => h.request(`/api/day-offs/${id}`, { method: "DELETE", token: user?.token });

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
  admin = h.addUser({ role: "admin", username: "Admin Folga" });
  supervisor = h.addUser({ role: "supervisor", regionId: "r1", username: "Supervisor Um" });
  otherSupervisor = h.addUser({ role: "supervisor", regionId: "r2", username: "Supervisor Dois" });
  promoter = h.addUser({ role: "promotor", regionId: "r1", username: "Promotor Folga" });
  second = h.addUser({ role: "promotor", regionId: "r1", username: "Promotor Segundo" });
  elsewhere = h.addUser({ role: "promotor", regionId: "r2", username: "Promotor Outra Região" });
  h.company.sqlite.exec(`INSERT INTO pdvs(id,company_id,name,clifor,region_id) VALUES
    ('p1','c1','Loja Um','1','r1'),('p2','c1','Loja Dois','2','r1'),('q1','c1','Loja Outra Região','9','r2')`);
});

describe("marcar Dia sem Rota", () => {
  it("o Admin marca um Promotor por período, com motivo, e a marca guarda quem e quando", async () => {
    const created = await mark(input());
    expect(created.status).toBe(201);
    expect(created.json).toMatchObject({ ok: true, emptied: 0, failed: 0 });
    expect(marks()).toEqual([expect.objectContaining({
      scope: "promoter", promoter_id: promoter.id, region_id: null, start_date: localDay(1), end_date: localDay(3), reason: "Férias", created_by: admin.id, removed_at: null,
    })]);
    expect(marks()[0].created_at).toBeTruthy();
  });

  it("sem endDate vale um dia só e o motivo é opcional", async () => {
    const created = await mark({ scope: "promoter", promoterId: promoter.id, startDate: localDay(2) });
    expect(created.status).toBe(201);
    expect(marks()[0]).toMatchObject({ start_date: localDay(2), end_date: localDay(2), reason: null });
  });

  it("o Admin marca uma Região inteira", async () => {
    expect((await mark({ scope: "region", regionId: "r1", startDate: localDay(1), endDate: localDay(1), reason: "Feriado municipal" })).status).toBe(201);
    expect(marks()[0]).toMatchObject({ scope: "region", region_id: "r1", promoter_id: null });
  });

  it("sem confirmação nada grava e a resposta traz a lista do que mudaria", async () => {
    const id = seedRoute(promoter, localDay(1), ["p1", "p2"]);
    const refused = await h.request("/api/day-offs", { method: "POST", token: admin.token, body: input() });
    expect(refused.status).toBe(422);
    expect(refused.json.code).toBe("confirmation_required");
    expect(refused.json.routes).toEqual([expect.objectContaining({ routeId: id, pdvCount: 2 })]);
    expect(marks()).toEqual([]);
    expect(stopsOf(id)).toEqual(["p1", "p2"]);
    expect(revisionsOf(id)).toHaveLength(1);
  });

  it("a pré-visualização lista só as Rotas já criadas no período que ficariam sem entradas e não grava nada", async () => {
    const inside = seedRoute(promoter, localDay(2), ["p1", "p2"]);
    seedRoute(promoter, localDay(5), ["p1"]);
    seedRoute(second, localDay(2), ["p1"]);
    const empty = seedRoute(promoter, localDay(3), ["p1"]);
    h.company.sqlite.prepare("UPDATE route_stops SET removed_at=datetime('now'),removed_by=?,removal_reason='manual_edit',removed_order_index=order_index,order_index=-5000 WHERE route_id=?").run(admin.id, empty);
    const shown = await preview(input());
    expect(shown.status).toBe(200);
    expect(shown.json.routes).toEqual([{ routeId: inside, promoterId: promoter.id, promoterName: "Promotor Folga", routeDate: localDay(2), pdvCount: 2, visits: { completed: 0, inProgress: 0 } }]);
    expect(shown.json.coverage).toContain("Cobertura");
    expect(marks()).toEqual([]);
    expect(revisionsOf(inside)).toHaveLength(1);
  });

  it("esvazia as Rotas já criadas: paradas retiradas com a origem Dia sem Rota, Rota mantida e revisão nova com a lista anterior preservada", async () => {
    const id = seedRoute(promoter, localDay(2), ["p1", "p2"]);
    const created = await mark(input());
    expect(created.json).toMatchObject({ emptied: 1, failed: 0 });
    expect(stopsOf(id)).toEqual([]);
    expect(rows("SELECT removal_reason,removed_by FROM route_stops WHERE route_id=?", id)).toEqual([
      { removal_reason: "day_off", removed_by: admin.id }, { removal_reason: "day_off", removed_by: admin.id },
    ]);
    expect(routeOn(promoter.id, localDay(2)).deleted_at).toBeNull();
    const revisions = revisionsOf(id);
    expect(revisions.map((row) => row.source)).toEqual(["created", "day_off"]);
    expect(revisions[0].stops_json).toBe('["p1","p2"]');
    expect(revisions[1]).toMatchObject({ stops_json: "[]", created_by: admin.id, note: "Férias" });
  });

  it("a marca de Região esvazia as Rotas dos Promotores dela e não toca nas de outra Região", async () => {
    const mine = seedRoute(promoter, localDay(1), ["p1"]);
    const mate = seedRoute(second, localDay(1), ["p2"]);
    const far = seedRoute(elsewhere, localDay(1), ["q1"]);
    const created = await mark({ scope: "region", regionId: "r1", startDate: localDay(1), endDate: localDay(1) });
    expect(created.json).toMatchObject({ emptied: 2, failed: 0 });
    expect([stopsOf(mine), stopsOf(mate), stopsOf(far)]).toEqual([[], [], ["q1"]]);
    expect(revisionsOf(far)).toHaveLength(1);
  });

  it("marcar de hoje em diante vale: a Rota de hoje também fica sem entradas", async () => {
    const id = seedRoute(promoter, localDay(0), ["p1"]);
    const created = await mark(input({ startDate: localDay(0), endDate: localDay(0) }));
    expect(created.status).toBe(201);
    expect(stopsOf(id)).toEqual([]);
  });

  it("Rota apagada não entra na lista e a Visita já feita continua valendo", async () => {
    const gone = seedRoute(promoter, localDay(1), ["p1"]);
    h.company.sqlite.prepare("UPDATE routes SET deleted_at=datetime('now'),deleted_by=?,deletion_reason='teste de exclusão' WHERE id=?").run(admin.id, gone);
    const withVisit = seedRoute(promoter, localDay(2), ["p2"]);
    h.company.sqlite.prepare(`INSERT INTO visits(id,company_id,promoter_id,pdv_id,route_stop_id,status,started_at,completed_at,local_date,time_zone)
      VALUES ('v1','c1',?,'p2',?,'COMPLETED',datetime('now'),datetime('now'),?,'America/Sao_Paulo')`).run(promoter.id, `${withVisit}-p2`, localDay(2));
    const shown = await preview(input());
    expect(shown.json.routes).toEqual([expect.objectContaining({ routeId: withVisit, visits: { completed: 1, inProgress: 0 } })]);
    expect((await mark(input())).json.emptied).toBe(1);
    expect(rows("SELECT id,status FROM visits")).toEqual([{ id: "v1", status: "COMPLETED" }]);
  });
});

describe("dia fechado e validação", () => {
  it("dia passado é recusado com explicação, na marca e na pré-visualização, e nada grava", async () => {
    const closed = await mark(input({ startDate: localDay(-1), endDate: localDay(1) }));
    expect(closed.status).toBe(409);
    expect(closed.json.code).toBe("route_day_closed");
    expect(closed.json.error).toContain("Dia fechado");
    expect((await preview(input({ startDate: localDay(-1) }))).status).toBe(409);
    expect(marks()).toEqual([]);
  });

  it("recusa corpo inválido: tipo, datas, ordem, período longo e motivo grande", async () => {
    const bad = async (body: Record<string, unknown>) => (await mark(body)).status;
    expect(await bad(input({ scope: "equipe" }))).toBe(400);
    expect(await bad(input({ promoterId: undefined }))).toBe(400);
    expect(await bad(input({ startDate: "2026-13-40" }))).toBe(400);
    expect(await bad(input({ endDate: "nada" }))).toBe(400);
    expect(await bad(input({ startDate: localDay(5), endDate: localDay(4) }))).toBe(400);
    expect(await bad(input({ endDate: localDay(100) }))).toBe(400);
    expect(await bad(input({ reason: "x".repeat(201) }))).toBe(400);
    expect(await bad(input({ reason: 42 }))).toBe(400);
    expect((await h.request("/api/day-offs", { method: "POST", token: admin.token, rawBody: "{nao" })).status).toBe(400);
    expect(marks()).toEqual([]);
  });

  it("só marca até um ano à frente", async () => {
    const far = await mark(input({ startDate: localDay(400), endDate: localDay(400) }));
    expect(far.status).toBe(422);
    expect(far.json.code).toBe("too_far_ahead");
  });

  it("Promotor ou Região inexistente é não encontrado e Promotor sem Região é recusado", async () => {
    expect((await mark(input({ promoterId: "nao-existe" }))).status).toBe(404);
    expect((await mark({ scope: "region", regionId: "nao-existe", startDate: localDay(1) })).status).toBe(404);
    expect((await mark(input({ promoterId: admin.id }))).status).toBe(404);
    const lost = h.addUser({ role: "promotor", username: "Sem Região" });
    const refused = await mark(input({ promoterId: lost.id }));
    expect(refused.status).toBe(409);
    expect(refused.json.code).toBe("promoter_without_region");
  });

  it("recusa a marca que esvaziaria Rotas demais de uma vez e pede períodos menores", async () => {
    const extra = [second, h.addUser({ role: "promotor", regionId: "r1", username: "Promotor Terceiro" })];
    const insertRoute = h.company.sqlite.prepare("INSERT INTO routes(id,company_id,promoter_id,route_date,created_by) VALUES (?,?,?,?,?)");
    const insertStop = h.company.sqlite.prepare("INSERT INTO route_stops(id,route_id,pdv_id,order_index) VALUES (?,?,'p1',1)");
    for (const owner of [promoter, ...extra]) {
      for (let day = 1; day <= 80; day += 1) {
        const id = `big-${owner.id}-${day}`;
        insertRoute.run(id, "c1", owner.id, localDay(day), admin.id);
        insertStop.run(`${id}-s`, id);
      }
    }
    const refused = await mark({ scope: "region", regionId: "r1", startDate: localDay(1), endDate: localDay(80) });
    expect(refused.status).toBe(422);
    expect(refused.json.code).toBe("too_many_routes");
    expect(marks()).toEqual([]);
  });
});

describe("a Repetição e o Dia sem Rota", () => {
  it("não cria Rota nas datas marcadas e cria nas outras", async () => {
    expect((await mark(input({ startDate: localDay(3), endDate: localDay(5), reason: null }))).status).toBe(201);
    const saved = await saveRepetition(promoter.id, ["p1", "p2"]);
    expect(saved.json.generation).toMatchObject({ status: "done", created: 11, failed: 0 });
    const dates = rows("SELECT route_date FROM routes WHERE promoter_id=? ORDER BY route_date", promoter.id).map((row) => row.route_date);
    expect(dates).not.toContain(localDay(3));
    expect(dates).not.toContain(localDay(4));
    expect(dates).not.toContain(localDay(5));
    expect(dates).toContain(localDay(2));
    expect(dates).toContain(localDay(6));
  });

  it("a Rota criada pela Repetição que cai num Dia sem Rota nasce marcada e fica vazia mesmo depois de salvar de novo e da rotina diária", async () => {
    await saveRepetition(promoter.id, ["p1"]);
    const id = routeOn(promoter.id, localDay(2)).id as string;
    expect((await mark(input({ startDate: localDay(2), endDate: localDay(2) }))).json.emptied).toBe(1);
    expect(stopsOf(id)).toEqual([]);
    await saveRepetition(promoter.id, ["p1", "p2"]);
    await runRepetitionStep(h.company.d1, "c1", new Date());
    expect(stopsOf(id)).toEqual([]);
    expect(rows("SELECT source FROM route_revisions WHERE route_id=? ORDER BY revision_number", id).map((row) => row.source)).toEqual(["repetition", "day_off"]);
  });

  it("remover a marca devolve as Rotas de amanhã em diante à Repetição e mantém o dia de hoje como está", async () => {
    await saveRepetition(promoter.id, ["p1"]);
    const todayRoute = seedRoute(promoter, localDay(0), ["p1"]);
    const created = await mark(input({ startDate: localDay(0), endDate: localDay(4) }));
    expect(created.json.emptied).toBe(5);
    expect(stopsOf(todayRoute)).toEqual([]);
    expect(stopsOf(routeOn(promoter.id, localDay(2)).id as string)).toEqual([]);
    const removed = await unmark(created.json.id);
    expect(removed.status).toBe(200);
    expect(removed.json.removedFrom).toBe(localDay(0));
    expect(removed.json.regeneration).toMatchObject({ promoters: 1, updated: 4, deferred: 0, failed: 0 });
    for (const offset of [1, 2, 3, 4]) expect(stopsOf(routeOn(promoter.id, localDay(offset)).id as string)).toEqual(["p1"]);
    expect(stopsOf(todayRoute)).toEqual([]);
    expect(marks()[0]).toMatchObject({ removed_by: admin.id, removed_from: localDay(0) });
    expect(marks()[0].removed_at).toBeTruthy();
  });

  it("remover a marca cria as Rotas que a Repetição não tinha criado por causa dela", async () => {
    const created = await mark(input({ startDate: localDay(3), endDate: localDay(5) }));
    await saveRepetition(promoter.id, ["p1"]);
    expect(routeOn(promoter.id, localDay(4))).toBeUndefined();
    const removed = await unmark(created.json.id);
    expect(removed.json.regeneration.created).toBe(3);
    expect(stopsOf(routeOn(promoter.id, localDay(4)).id as string)).toEqual(["p1"]);
  });

  it("remover só a parte futura: o período já passado continua marcado", async () => {
    const created = await mark(input({ startDate: localDay(0), endDate: localDay(6) }));
    h.company.sqlite.prepare("UPDATE route_day_offs SET start_date=? WHERE id=?").run(localDay(-3), created.json.id);
    expect((await unmark(created.json.id)).status).toBe(200);
    expect(marks()[0]).toMatchObject({ start_date: localDay(-3), removed_from: localDay(0) });
    const shown = await list(admin, { from: localDay(-5), to: localDay(10) });
    expect(shown.json.dayOffs).toEqual([expect.objectContaining({ startDate: localDay(-3), endDate: localDay(-1), partiallyRemoved: true })]);
    expect((await list(admin, { from: localDay(0), to: localDay(10) })).json.dayOffs).toEqual([]);
  });

  it("Rota que o Admin tinha editado à mão (exceção) também é esvaziada com a marca, e continua exceção ao remover", async () => {
    await saveRepetition(promoter.id, ["p1"]);
    const id = routeOn(promoter.id, localDay(2)).id as string;
    expect((await h.request(`/api/routes/${id}/stops`, { method: "PUT", token: admin.token, body: { pdvIds: ["p2"] } })).status).toBe(200);
    const created = await mark(input({ startDate: localDay(2), endDate: localDay(2) }));
    expect(created.json.emptied).toBe(1);
    expect(stopsOf(id)).toEqual([]);
    await unmark(created.json.id);
    expect(stopsOf(id)).toEqual([]);
    const states = await h.request(`/api/repetition-route-states?from=${localDay(2)}&to=${localDay(2)}`, { token: admin.token });
    expect(states.json.states[id]).toBe("exception");
  });

  it("o Admin monta uma Rota à mão num Dia sem Rota: ela vira exceção e não é esvaziada de novo sozinha", async () => {
    await saveRepetition(promoter.id, ["p1"]);
    const id = routeOn(promoter.id, localDay(2)).id as string;
    await mark(input({ startDate: localDay(2), endDate: localDay(2) }));
    const edited = await h.request(`/api/routes/${id}/stops`, { method: "PUT", token: admin.token, body: { pdvIds: ["p2"] } });
    expect(edited.status).toBe(200);
    expect(stopsOf(id)).toEqual(["p2"]);
    await saveRepetition(promoter.id, ["p1"]);
    await runRepetitionStep(h.company.d1, "c1", new Date());
    expect(stopsOf(id)).toEqual(["p2"]);
    expect(rows("SELECT source FROM route_revisions WHERE route_id=? ORDER BY revision_number", id).map((row) => row.source)).toEqual(["repetition", "day_off", "manual_edit"]);
    const states = await h.request(`/api/repetition-route-states?from=${localDay(2)}&to=${localDay(2)}`, { token: admin.token });
    expect(states.json.states[id]).toBe("exception");
  });

  it("criar uma Rota nova pela tela de Rotas num Dia sem Rota também funciona", async () => {
    await mark(input({ startDate: localDay(2), endDate: localDay(2) }));
    const created = await h.request("/api/routes", { method: "POST", token: admin.token, body: { promoterId: promoter.id, routeDate: localDay(2), pdvIds: ["p1"] } });
    expect(created.status).toBe(201);
    expect(stopsOf(routeOn(promoter.id, localDay(2)).id as string)).toEqual(["p1"]);
  });

  it("voltar à repetição num Dia sem Rota é recusado com o motivo, e a tela da Repetição marca o dia", async () => {
    await saveRepetition(promoter.id, ["p1"]);
    const id = routeOn(promoter.id, localDay(3)).id as string;
    await h.request(`/api/routes/${id}/stops`, { method: "PUT", token: admin.token, body: { pdvIds: ["p2"] } });
    await mark(input({ startDate: localDay(3), endDate: localDay(3) }));
    const refused = await h.request(`/api/routes/${id}/back-to-repetition`, { method: "POST", token: admin.token, body: {} });
    expect(refused.status).toBe(409);
    expect(refused.json.code).toBe("day_off");
    const view = await h.request(`/api/repetitions/${promoter.id}`, { token: admin.token });
    const upcoming = view.json.upcoming as Array<{ date: string; dayOff: boolean }>;
    expect(upcoming.find((day) => day.date === localDay(3))?.dayOff).toBe(true);
    expect(upcoming.find((day) => day.date === localDay(2))?.dayOff).toBe(false);
  });

  it("a marca da Região vale para quem é da Região na hora de gerar", async () => {
    await mark({ scope: "region", regionId: "r1", startDate: localDay(2), endDate: localDay(2) });
    await saveRepetition(second.id, ["p1"]);
    expect(routeOn(second.id, localDay(2))).toBeUndefined();
    expect(routeOn(second.id, localDay(3))).toBeDefined();
  });

  it("Promotor que entra numa Região já marcada tem a Rota cheia esvaziada pela Repetição com a origem Dia sem Rota, não Repetição", async () => {
    await mark({ scope: "region", regionId: "r1", startDate: localDay(2), endDate: localDay(2) });
    await saveRepetition(elsewhere.id, ["q1"]);
    const id = routeOn(elsewhere.id, localDay(2)).id as string;
    expect(stopsOf(id)).toEqual(["q1"]);
    h.company.sqlite.prepare("UPDATE users SET region_id='r1' WHERE id=?").run(elsewhere.id);
    const outcome = await generateForPromoter(h.company.d1, "c1", elsewhere.id, { actorId: admin.id, now: new Date() });
    expect(outcome.failed).toBe(0);
    expect(stopsOf(id)).toEqual([]);
    expect(rows("SELECT source FROM route_revisions WHERE route_id=? ORDER BY revision_number", id).map((row) => row.source)).toEqual(["repetition", "day_off"]);
  });
});

describe("remover marca de Região grande", () => {
  it("refaz 20 Promotores na hora e avisa o número exato dos que ficam para a rotina diária", async () => {
    const crowd = Array.from({ length: 21 }, (_, index) => h.addUser({ role: "promotor", regionId: "r1", username: `Promotor Fila ${index}` }));
    for (const user of [promoter, ...crowd]) expect([200, 201]).toContain((await saveRepetition(user.id, ["p1"])).status);
    const created = await mark({ scope: "region", regionId: "r1", startDate: localDay(2), endDate: localDay(2) });
    expect(created.json.emptied).toBe(22);
    const removed = await unmark(created.json.id);
    expect(removed.status).toBe(200);
    expect(removed.json.regeneration).toMatchObject({ promoters: 20, deferred: 2, failed: 0 });
  });
});

describe("remover a marca: regras", () => {
  it("marca desconhecida, já removida ou de outra Empresa é não encontrada", async () => {
    const created = await mark(input());
    expect((await unmark("nao-existe")).status).toBe(404);
    const foreign = addSecondCompany(h);
    expect((await h.request(`/api/day-offs/${created.json.id}`, { method: "DELETE", token: foreign.token })).status).toBe(404);
    expect((await unmark(created.json.id)).status).toBe(200);
    expect((await unmark(created.json.id)).status).toBe(404);
  });

  it("marca que já terminou não se remove: o passado não muda", async () => {
    h.company.sqlite.prepare("INSERT INTO route_day_offs(id,company_id,scope,promoter_id,start_date,end_date,created_by) VALUES ('old','c1','promoter',?,?,?,?)")
      .run(promoter.id, localDay(-10), localDay(-5), admin.id);
    const refused = await unmark("old");
    expect(refused.status).toBe(409);
    expect(refused.json.code).toBe("day_off_closed");
    expect(marks()[0].removed_at).toBeNull();
  });
});

describe("Visita e Jornada num Dia sem Rota", () => {
  it("o Promotor abre a Jornada, e a Visita feita nesse dia é fora da rota e nasce a revisar", async () => {
    const position = { latitude: -23.56, longitude: -46.64, accuracy: 20 };
    const opened = await h.request("/api/journeys", { method: "POST", token: promoter.token, body: position });
    expect(opened.status).toBe(201);
    const today = rows("SELECT local_date FROM journeys WHERE id=?", opened.json.journey.id)[0].local_date as string;
    const id = `rt-${promoter.id}-${today}`;
    h.company.sqlite.prepare("INSERT INTO routes(id,company_id,promoter_id,route_date,created_by) VALUES (?,?,?,?,?)").run(id, "c1", promoter.id, today, admin.id);
    h.company.sqlite.prepare("INSERT INTO route_stops(id,route_id,pdv_id,order_index) VALUES (?,?,'p1',1)").run(`${id}-p1`, id);
    snapshotRevision(h.company.sqlite, id);
    expect((await mark(input({ startDate: today, endDate: today }))).json.emptied).toBe(1);

    const refused = await h.request("/api/visits", { method: "POST", token: promoter.token, body: { pdvId: "p1" } });
    expect(refused.status).toBe(422);
    expect(refused.json.code).toBe("off_route");
    const started = await h.request("/api/visits", { method: "POST", token: promoter.token, body: { pdvId: "p1", justification: "Cliente pediu reposição em dia de folga" } });
    expect(started.status).toBe(201);
    expect(rows("SELECT reason,active FROM visit_review_flags")).toEqual([{ reason: "route_deviation", active: 1 }]);
  });
});

describe("Cobertura", () => {
  const period = { from: "2026-01-05", to: "2026-01-07" };

  function pastRoute(id: string, promoterUser: TestUser, date: string, stopId: string) {
    h.company.sqlite.prepare("INSERT INTO routes(id,company_id,promoter_id,route_date,created_by) VALUES (?,?,?,?,?)").run(id, "c1", promoterUser.id, date, admin.id);
    h.company.sqlite.prepare("INSERT INTO route_stops(id,route_id,pdv_id,order_index) VALUES (?,?,'p1',1)").run(stopId, id);
    snapshotRevision(h.company.sqlite, id, "created", `${date} 00:00:00`);
    deliverRevision(h.company.sqlite, id, 1);
  }
  const emptyForDayOff = (id: string) => {
    h.company.sqlite.prepare("UPDATE route_stops SET removed_at=datetime('now'),removed_by=?,removal_reason='day_off',removed_order_index=order_index,order_index=-9000 WHERE route_id=?").run(admin.id, id);
    snapshotRevision(h.company.sqlite, id, "day_off");
  };
  const planned = async () => (await h.request("/api/performance", { token: admin.token, query: period })).json.totals.planned as number;

  it("Rota esvaziada por Dia sem Rota não tem denominador, mesmo com a lista já entregue ao Promotor", async () => {
    pastRoute("keep", promoter, "2026-01-05", "s-keep");
    pastRoute("off", second, "2026-01-05", "s-off");
    expect(await planned()).toBe(2);
    emptyForDayOff("off");
    expect(await planned()).toBe(1);
  });

  it("se o Admin monta a Rota à mão depois do Dia sem Rota, ela volta a contar como qualquer outra", async () => {
    pastRoute("off", second, "2026-01-05", "s-off");
    emptyForDayOff("off");
    expect(await planned()).toBe(0);
    h.company.sqlite.prepare("UPDATE route_stops SET removed_at=NULL,removed_by=NULL,removal_reason=NULL,removed_order_index=NULL,order_index=1 WHERE route_id='off'").run();
    snapshotRevision(h.company.sqlite, "off", "manual_edit");
    expect(await planned()).toBe(1);
  });
});

describe("permissões e leitura", () => {
  it("Supervisor lê as marcas da Região dele (da Região e de Promotor dela) e não as de outra Região", async () => {
    await mark(input({ reason: "Férias do Promotor" }));
    await mark({ scope: "region", regionId: "r1", startDate: localDay(6), endDate: localDay(6), reason: "Feriado" });
    await mark({ scope: "region", regionId: "r2", startDate: localDay(7), endDate: localDay(7) });
    await mark({ scope: "promoter", promoterId: elsewhere.id, startDate: localDay(8) });
    const own = await list(supervisor);
    expect(own.status).toBe(200);
    expect(own.json.dayOffs.map((row: { reason: string | null }) => row.reason)).toEqual(["Férias do Promotor", "Feriado"]);
    expect(own.json.dayOffs[0]).toMatchObject({ scope: "promoter", targetId: promoter.id, targetName: "Promotor Folga", regionId: "r1", startDate: localDay(1), endDate: localDay(3), createdByName: "Admin Folga" });
    expect((await list(otherSupervisor)).json.dayOffs).toHaveLength(2);
    expect((await list(admin)).json.dayOffs).toHaveLength(4);
  });

  it("Supervisor, Promotor e Diretoria não marcam nem removem; sem sessão é 401", async () => {
    const created = await mark(input());
    const director = h.addUser({ role: "diretoria", username: "Diretoria" });
    for (const user of [supervisor, promoter, director]) {
      expect((await mark(input(), user)).status).toBe(403);
      expect((await preview(input(), user)).status).toBe(403);
      expect((await unmark(created.json.id, user)).status).toBe(403);
    }
    expect((await mark(input(), null)).status).toBe(401);
    expect((await preview(input(), null)).status).toBe(401);
    expect((await unmark(created.json.id, null)).status).toBe(401);
    expect(marks()[0].removed_at).toBeNull();
  });

  it("Promotor e Diretoria não leem as marcas", async () => {
    const director = h.addUser({ role: "diretoria", username: "Diretoria Dois" });
    expect((await list(promoter)).status).toBe(403);
    expect((await list(director)).status).toBe(403);
    expect((await list(null)).status).toBe(401);
  });

  it("Admin de outra Empresa não vê as marcas nem marca Promotor ou Região desta", async () => {
    await mark(input());
    const foreign = addSecondCompany(h);
    const foreignAdmin = { token: foreign.token } as TestUser;
    expect((await list(foreignAdmin)).json.dayOffs).toEqual([]);
    expect((await mark(input(), foreignAdmin)).status).toBe(404);
    expect((await mark({ scope: "region", regionId: "r1", startDate: localDay(1) }, foreignAdmin)).status).toBe(404);
    expect(marks()).toHaveLength(1);
  });

  it("valida o período da lista", async () => {
    expect((await list(admin, { from: "nada", to: localDay(3) })).status).toBe(400);
    expect((await list(admin, { from: localDay(5), to: localDay(1) })).status).toBe(400);
    expect((await list(admin, { from: localDay(0), to: localDay(200) })).status).toBe(400);
    expect((await h.request("/api/day-offs", { token: admin.token })).status).toBe(200);
  });
});
