import { beforeEach, describe, expect, it } from "vitest";
import { createAppHarness, type AppHarness, type TestUser } from "./app-harness";
import { addSecondCompany } from "./import-harness";
import { runRepetitionStep } from "../src/route-repetition-generation";

/**
 * Repetição de Rotas (rotas-nota-e-importacao/02), pelo Worker real: o Admin monta a grade, o servidor cria as Rotas de amanhã a 14 dias à frente
 * e as refaz quando a grade muda, a Rota que o Admin editou à mão vira exceção e "voltar à repetição" a devolve à grade.
 */
let h: AppHarness;
let admin: TestUser;
let supervisor: TestUser;
let otherSupervisor: TestUser;
let promoter: TestUser;
let second: TestUser;
let today: string;

const DAY = 86_400_000;
const localDay = (offset: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(Date.now() + offset * DAY));
const rows = (sql: string, ...params: Array<string | number>) => h.company.sqlite.prepare(sql).all(...params) as Array<Record<string, any>>;
/** A mesma lista de PDVs em todos os dias de todas as semanas: toda data da janela tem Rota. */
const flat = (cycleWeeks: number, pdvIds: string[], startDate = today) => ({ cycleWeeks, startDate, grid: Array.from({ length: cycleWeeks }, () => Array.from({ length: 7 }, () => pdvIds)) });
const put = (promoterId: string, body: unknown, user: TestUser | null = admin) => h.request(`/api/repetitions/${promoterId}`, { method: "PUT", token: user?.token, body });
const read = (promoterId: string, user: TestUser | null = admin) => h.request(`/api/repetitions/${promoterId}`, { token: user?.token });
const back = (routeId: string, user: TestUser | null = admin) => h.request(`/api/routes/${routeId}/back-to-repetition`, { method: "POST", token: user?.token, body: {} });
const routesOf = (promoterId: string) => rows("SELECT id,route_date,created_by,deleted_at FROM routes WHERE promoter_id=? ORDER BY route_date", promoterId);
const routeOn = (promoterId: string, date: string) => rows("SELECT id,created_by,deleted_at FROM routes WHERE promoter_id=? AND route_date=?", promoterId, date)[0];
const stopsOf = (routeId: string) => rows("SELECT pdv_id FROM route_stops WHERE route_id=? AND removed_at IS NULL ORDER BY order_index", routeId).map((row) => row.pdv_id as string);
const revisionsOf = (routeId: string) => rows("SELECT revision_number,source,created_by FROM route_revisions WHERE route_id=? ORDER BY revision_number", routeId);
const sources = (routeId: string) => revisionsOf(routeId).map((row) => row.source as string);
const manualEdit = (routeId: string, pdvIds: string[]) => h.request(`/api/routes/${routeId}/stops`, { method: "PUT", token: admin.token, body: { pdvIds } });

beforeEach(() => {
  h = createAppHarness("c1");
  h.addRegion("r1");
  h.addRegion("r2");
  admin = h.addUser({ role: "admin", username: "Admin Repete" });
  supervisor = h.addUser({ role: "supervisor", regionId: "r1", username: "Supervisor Um" });
  otherSupervisor = h.addUser({ role: "supervisor", regionId: "r2", username: "Supervisor Dois" });
  promoter = h.addUser({ role: "promotor", regionId: "r1", username: "Promotor Repete" });
  second = h.addUser({ role: "promotor", regionId: "r1", username: "Promotor Segundo" });
  h.company.sqlite.exec(`INSERT INTO pdvs(id,company_id,name,clifor,region_id) VALUES
    ('p1','c1','Loja Um','1','r1'),('p2','c1','Loja Dois','2','r1'),('p3','c1','Loja Três','3','r1'),('q1','c1','Loja Outra Região','9','r2')`);
  today = localDay(0);
});

describe("salvar a Repetição", () => {
  it("cria as Rotas de amanhã até 14 dias à frente, com revisão 1 de origem Repetição, e nunca a de hoje", async () => {
    const saved = await put(promoter.id, flat(1, ["p1", "p2"]));
    expect(saved.status).toBe(201);
    expect(saved.json.generation).toMatchObject({ status: "done", created: 14, updated: 0, exceptions: 0, failed: 0 });
    const routes = routesOf(promoter.id);
    expect(routes.map((route) => route.route_date)).toEqual(Array.from({ length: 14 }, (_, index) => localDay(index + 1)));
    expect(routes.map((route) => route.route_date)).not.toContain(today);
    for (const route of routes) {
      expect(stopsOf(route.id as string)).toEqual(["p1", "p2"]);
      expect(revisionsOf(route.id as string)).toEqual([{ revision_number: 1, source: "repetition", created_by: admin.id }]);
      expect(route.created_by).toBe(admin.id);
    }
  });

  it("segue o ciclo de duas semanas a partir da segunda-feira da semana de início", async () => {
    const body = { cycleWeeks: 2, startDate: today, grid: [Array.from({ length: 7 }, () => ["p1"]), Array.from({ length: 7 }, () => ["p2"])] };
    expect((await put(promoter.id, body)).status).toBe(201);
    const dayNumber = (date: string) => Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))) / DAY;
    const weekday = (date: string) => ((new Date(dayNumber(date) * DAY).getUTCDay() + 6) % 7);
    const firstMonday = dayNumber(today) - weekday(today);
    for (const route of routesOf(promoter.id)) {
      const week = Math.floor((dayNumber(route.route_date as string) - firstMonday) / 7) % 2;
      expect(stopsOf(route.id as string)).toEqual([week === 0 ? "p1" : "p2"]);
    }
  });

  it("não cria Rota antes da data de início do ciclo", async () => {
    const start = localDay(5);
    expect((await put(promoter.id, flat(1, ["p1"], start))).status).toBe(201);
    const dates = routesOf(promoter.id).map((route) => route.route_date as string);
    expect(dates[0]).toBe(start);
    expect(dates).toHaveLength(10);
  });

  it("salvar duas vezes seguidas não duplica Rotas nem revisões", async () => {
    await put(promoter.id, flat(1, ["p1", "p2"]));
    const again = await put(promoter.id, flat(1, ["p1", "p2"]));
    expect(again.status).toBe(200);
    expect(again.json.generation).toMatchObject({ created: 0, updated: 0, unchanged: 14 });
    expect(routesOf(promoter.id)).toHaveLength(14);
    expect(rows("SELECT COUNT(*) AS n FROM route_revisions WHERE source='repetition'")[0].n).toBe(14);
  });

  it("não mexe na Rota de hoje, mesmo quando a grade pede outra lista", async () => {
    const created = await h.request("/api/routes", { method: "POST", token: admin.token, body: { promoterId: promoter.id, routeDate: today, pdvIds: ["p3"] } });
    expect(created.status).toBe(201);
    await put(promoter.id, flat(1, ["p1", "p2"]));
    await put(promoter.id, flat(1, ["p2"]));
    expect(stopsOf(created.json.id as string)).toEqual(["p3"]);
    expect(sources(created.json.id as string)).toEqual(["created"]);
  });

  it("guarda quem e quando a cada salvamento", async () => {
    await put(promoter.id, flat(1, ["p1"]));
    await put(promoter.id, flat(1, ["p1", "p2"]));
    const saves = rows("SELECT saved_by,entry_count,kind FROM route_repetition_saves WHERE promoter_id=? ORDER BY rowid", promoter.id);
    expect(saves).toEqual([{ saved_by: admin.id, entry_count: 7, kind: "save" }, { saved_by: admin.id, entry_count: 14, kind: "save" }]);
    const view = await read(promoter.id);
    expect(view.json.repetition).toMatchObject({ cycleWeeks: 1, startDate: today, updatedByName: "Admin Repete" });
    expect(typeof view.json.repetition.updatedAt).toBe("string");
  });

  it("recusa ciclo, grade e PDV inválidos", async () => {
    expect((await put(promoter.id, { ...flat(1, ["p1"]), cycleWeeks: 5 })).status).toBe(400);
    expect((await put(promoter.id, { ...flat(2, ["p1"]), cycleWeeks: 1 })).status).toBe(400);
    expect((await put(promoter.id, flat(1, ["p1", "p1"]))).status).toBe(400);
    const otherRegion = await put(promoter.id, flat(1, ["q1"]));
    expect(otherRegion.status).toBe(422);
    expect(otherRegion.json.error).toContain("Loja Outra Região");
    expect((await put(promoter.id, flat(1, ["nao-existe"]))).status).toBe(422);
    expect((await put("nao-existe", flat(1, ["p1"]))).status).toBe(404);
    expect(routesOf(promoter.id)).toHaveLength(0);
  });

  it("recusa Promotor inativo ou sem Região, que não recebe Rota automática", async () => {
    const noRegion = h.addUser({ role: "promotor", username: "Sem Região" });
    const refusedNoRegion = await put(noRegion.id, flat(1, ["p1"]));
    expect(refusedNoRegion.status).toBe(422);
    expect(refusedNoRegion.json.code).toBe("promoter_unavailable");
    h.company.sqlite.prepare("UPDATE users SET active=0 WHERE id=?").run(second.id);
    expect((await put(second.id, flat(1, ["p1"]))).status).toBe(422);
    expect(routesOf(noRegion.id)).toHaveLength(0);
    expect(routesOf(second.id)).toHaveLength(0);
  });
});

describe("editar a Repetição", () => {
  it("refaz as Rotas não editadas à mão, cada uma com revisão nova, e não sobrescreve a exceção", async () => {
    await put(promoter.id, flat(1, ["p1", "p2"]));
    const exceptionDay = localDay(3);
    const exception = routeOn(promoter.id, exceptionDay).id as string;
    expect((await manualEdit(exception, ["p3"])).status).toBe(200);

    const edited = await put(promoter.id, flat(1, ["p2", "p3"]));
    expect(edited.json.generation).toMatchObject({ created: 0, updated: 13, exceptions: 1 });
    for (const route of routesOf(promoter.id)) {
      if (route.id === exception) {
        expect(stopsOf(route.id)).toEqual(["p3"]);
        expect(sources(route.id)).toEqual(["repetition", "manual_edit"]);
      } else {
        expect(stopsOf(route.id as string)).toEqual(["p2", "p3"]);
        expect(sources(route.id as string)).toEqual(["repetition", "repetition"]);
      }
    }
  });

  it("a ordem aplicada pelo Planejador (origem 'planner') é intenção do Admin: vira exceção e a Repetição não a desfaz", async () => {
    await put(promoter.id, flat(1, ["p1", "p2", "p3"]));
    const routeId = routeOn(promoter.id, localDay(3)).id as string;
    const applied = await h.request(`/api/routes/${routeId}/stops`, { method: "PUT", token: admin.token, body: { pdvIds: ["p3", "p1", "p2"], origin: "planner" } });
    expect(applied.status).toBe(200);

    const edited = await put(promoter.id, flat(1, ["p2", "p1"]));
    expect(edited.json.generation).toMatchObject({ exceptions: 1 });
    expect(stopsOf(routeId)).toEqual(["p3", "p1", "p2"]);
    expect(sources(routeId)).toEqual(["repetition", "planner"]);
  });

  it("a Rota criada à mão antes da Repetição é exceção e não é tocada", async () => {
    const manual = await h.request("/api/routes", { method: "POST", token: admin.token, body: { promoterId: promoter.id, routeDate: localDay(2), pdvIds: ["p3"] } });
    const saved = await put(promoter.id, flat(1, ["p1"]));
    expect(saved.json.generation).toMatchObject({ created: 13, exceptions: 1 });
    expect(stopsOf(manual.json.id as string)).toEqual(["p3"]);
    expect(sources(manual.json.id as string)).toEqual(["created"]);
  });

  it("a grade vazia de um dia deixa a Rota da Repetição sem paradas, com revisão", async () => {
    await put(promoter.id, flat(1, ["p1"]));
    const grid = flat(1, ["p1"]);
    grid.grid[0] = grid.grid[0].map(() => []);
    await put(promoter.id, grid);
    for (const route of routesOf(promoter.id)) expect(stopsOf(route.id as string)).toEqual([]);
  });

  it("mostra a situação de cada dia: da Repetição, exceção e apagada", async () => {
    await put(promoter.id, flat(1, ["p1", "p2"]));
    const exception = routeOn(promoter.id, localDay(2)).id as string;
    await manualEdit(exception, ["p3"]);
    const deleted = routeOn(promoter.id, localDay(4)).id as string;
    expect((await h.request(`/api/routes/${deleted}`, { method: "DELETE", token: admin.token, body: { confirm: true, reason: "Promotor de folga nesse dia" } })).status).toBe(200);
    const view = await read(promoter.id);
    expect(view.status).toBe(200);
    const states = (view.json.upcoming as Array<{ date: string; state: string }>);
    expect(states).toHaveLength(14);
    expect(states.find((day) => day.date === localDay(2))?.state).toBe("exception");
    expect(states.find((day) => day.date === localDay(4))?.state).toBe("deleted");
    expect(states.filter((day) => day.state === "generated")).toHaveLength(12);
    expect(view.json.horizonDays).toBe(14);
    expect(view.json.note).toContain("rotina agendada");

    const marks = await h.request(`/api/repetition-route-states?from=${localDay(1)}&to=${localDay(14)}`, { token: admin.token });
    expect(marks.status).toBe(200);
    expect(marks.json.states[exception]).toBe("exception");
    expect(marks.json.states[deleted]).toBeUndefined();
    expect(Object.values(marks.json.states).filter((state) => state === "generated")).toHaveLength(12);
  });
});

describe("voltar à repetição", () => {
  it("refaz a exceção conforme a grade e ela volta a seguir as edições da Repetição", async () => {
    await put(promoter.id, flat(1, ["p1", "p2"]));
    const exception = routeOn(promoter.id, localDay(3)).id as string;
    await manualEdit(exception, ["p3"]);
    const restored = await back(exception);
    expect(restored.status).toBe(200);
    expect(restored.json).toMatchObject({ ok: true, routeId: exception, pdvCount: 2 });
    expect(stopsOf(exception)).toEqual(["p1", "p2"]);
    expect(sources(exception)).toEqual(["repetition", "manual_edit", "repetition"]);
    await put(promoter.id, flat(1, ["p3"]));
    expect(stopsOf(exception)).toEqual(["p3"]);
  });

  it("a Rota apagada não é recriada pela geração e volta à grade pelo botão", async () => {
    await put(promoter.id, flat(1, ["p1", "p2"]));
    const day = localDay(2);
    const id = routeOn(promoter.id, day).id as string;
    await h.request(`/api/routes/${id}`, { method: "DELETE", token: admin.token, body: { confirm: true, reason: "Promotor de atestado nesse dia" } });
    const again = await put(promoter.id, flat(1, ["p1", "p2"]));
    expect(again.json.generation).toMatchObject({ created: 0, exceptions: 1 });
    expect(routeOn(promoter.id, day).deleted_at).not.toBeNull();
    expect(stopsOf(id)).toEqual([]);

    expect((await back(id)).status).toBe(200);
    expect(routeOn(promoter.id, day).deleted_at).toBeNull();
    expect(stopsOf(id)).toEqual(["p1", "p2"]);
    expect(sources(id)).toEqual(["repetition", "route_deleted", "repetition"]);
  });

  it("recusa a Rota de hoje, a de dia passado, a sem Repetição e o dia sem PDV na grade", async () => {
    await put(promoter.id, flat(1, ["p1"]));
    const todayRoute = await h.request("/api/routes", { method: "POST", token: admin.token, body: { promoterId: promoter.id, routeDate: today, pdvIds: ["p3"] } });
    const refusedToday = await back(todayRoute.json.id as string);
    expect(refusedToday.status).toBe(409);
    expect(refusedToday.json.code).toBe("route_day_closed");

    const noRepetition = await h.request("/api/routes", { method: "POST", token: admin.token, body: { promoterId: second.id, routeDate: localDay(2), pdvIds: ["p1"] } });
    const refusedNone = await back(noRepetition.json.id as string);
    expect(refusedNone.status).toBe(409);
    expect(refusedNone.json.code).toBe("no_repetition");

    const manual = routeOn(promoter.id, localDay(3)).id as string;
    const emptyGrid = flat(1, ["p1"]);
    emptyGrid.grid[0] = emptyGrid.grid[0].map(() => []);
    await put(promoter.id, emptyGrid);
    const refusedEmpty = await back(manual);
    expect(refusedEmpty.status).toBe(422);
    expect(refusedEmpty.json.code).toBe("repetition_empty_for_day");

    expect((await back("nao-existe")).status).toBe(404);
  });

  it("só o Admin da Empresa devolve a Rota à grade", async () => {
    await put(promoter.id, flat(1, ["p1"]));
    const id = routeOn(promoter.id, localDay(2)).id as string;
    expect((await back(id, supervisor)).status).toBe(403);
    expect((await back(id, promoter)).status).toBe(403);
    expect((await back(id, null)).status).toBe(401);
    const other = addSecondCompany(h);
    const foreign = await h.request(`/api/routes/${id}/back-to-repetition`, { method: "POST", token: other.token, body: {} });
    expect(foreign.status).toBe(404);
  });
});

describe("entradas suspensas", () => {
  it("PDV desativado fica suspenso na grade e volta ao reativar, sem a Rota virar exceção", async () => {
    await put(promoter.id, flat(1, ["p1", "p2"]));
    expect((await h.request("/api/pdvs/p2", { method: "PATCH", token: admin.token, body: { active: false } })).status).toBe(200);
    const view = await read(promoter.id);
    expect(view.json.repetition.suspendedCount).toBe(7);
    expect(view.json.repetition.grid[0][0]).toEqual([
      { pdvId: "p1", name: "Loja Um", clifor: "1", suspended: null },
      { pdvId: "p2", name: "Loja Dois", clifor: "2", suspended: { reason: "pdv_inactive", label: "PDV desativado" } },
    ]);
    const routeId = routeOn(promoter.id, localDay(2)).id as string;
    expect((view.json.upcoming as Array<{ date: string; state: string }>).find((day) => day.date === localDay(2))?.state).toBe("generated");
    expect(rows("SELECT COUNT(*) AS n FROM route_repetition_entries")[0].n).toBe(14);

    await h.request("/api/pdvs/p2", { method: "PATCH", token: admin.token, body: { active: true } });
    expect(stopsOf(routeId)).toEqual(["p1", "p2"]);
    expect(rows("SELECT COUNT(*) AS n FROM route_repetition_entries")[0].n).toBe(14);
  });

  it("a Repetição pode ser salva de novo com a entrada suspensa e a geração continua a pulá-la", async () => {
    await put(promoter.id, flat(1, ["p1", "p2"]));
    await h.request("/api/pdvs/p2", { method: "PATCH", token: admin.token, body: { active: false } });
    const resaved = await put(promoter.id, flat(1, ["p2", "p1", "p3"]));
    expect(resaved.status).toBe(200);
    expect(stopsOf(routeOn(promoter.id, localDay(2)).id as string)).toEqual(["p1", "p3"]);
    const another = await put(second.id, flat(1, ["p2"]));
    expect(another.status).toBe(422);
  });

  it("troca de Região suspende a grade sem apagá-la; ao voltar, só as Rotas da Repetição voltam a incluir os PDVs", async () => {
    await put(promoter.id, flat(1, ["p1", "p2"]));
    const exception = routeOn(promoter.id, localDay(3)).id as string;
    const normal = routeOn(promoter.id, localDay(4)).id as string;
    await manualEdit(exception, ["p1", "p3"]);

    const asked = await h.request(`/api/users/${promoter.id}`, { method: "PATCH", token: admin.token, body: { regionId: "r2" } });
    expect(asked.status).toBe(409);
    const confirmedRouteStopIds = (asked.json.routeStops as Array<{ route_stop_id: string }>).map((stop) => stop.route_stop_id);
    expect((await h.request(`/api/users/${promoter.id}`, { method: "PATCH", token: admin.token, body: { regionId: "r2", confirmedRouteStopIds } })).status).toBe(200);

    const away = await read(promoter.id);
    expect(away.json.repetition.grid[0][0].map((entry: { suspended: { reason: string } | null }) => entry.suspended?.reason)).toEqual(["pdv_other_region", "pdv_other_region"]);
    expect(rows("SELECT COUNT(*) AS n FROM route_repetition_entries")[0].n).toBe(14);
    expect(stopsOf(normal)).toEqual([]);
    // A retirada do sistema não transformou a Rota em exceção.
    expect((away.json.upcoming as Array<{ date: string; state: string }>).find((day) => day.date === localDay(4))?.state).toBe("generated");

    expect((await h.request(`/api/users/${promoter.id}`, { method: "PATCH", token: admin.token, body: { regionId: "r1" } })).status).toBe(200);
    expect(stopsOf(normal)).toEqual(["p1", "p2"]);
    expect(sources(normal)).toContain("region_transfer");
    expect(sources(normal).at(-1)).toBe("repetition");
    // A exceção continua como o Admin deixou: a troca de Região a esvaziou e a Repetição não a refez.
    expect(stopsOf(exception)).toEqual([]);
    expect(sources(exception).at(-1)).toBe("region_transfer");
  });
});

describe("rotina diária", () => {
  it("cria o dia que entrou na janela, nunca a Rota de hoje, e rodar de novo não muda nada", async () => {
    await put(promoter.id, flat(1, ["p1"]));
    const tomorrow = new Date(Date.now() + DAY);
    const first = await runRepetitionStep(h.company.d1, "c1", tomorrow);
    expect(first).toMatchObject({ promoters: 1, created: 1, updated: 0, failed: 0, more: false });
    expect(routesOf(promoter.id)).toHaveLength(15);
    expect(routeOn(promoter.id, localDay(15))).toBeDefined();
    expect(routeOn(promoter.id, today)).toBeUndefined();
    const second = await runRepetitionStep(h.company.d1, "c1", tomorrow);
    expect(second).toMatchObject({ created: 0, updated: 0 });
    expect(routesOf(promoter.id)).toHaveLength(15);
    expect(rows("SELECT COUNT(*) AS n FROM route_revisions WHERE source='repetition'")[0].n).toBe(15);
  });

  it("a Rota criada pela rotina fica sem autor na revisão e em nome do último Admin que salvou", async () => {
    await put(promoter.id, flat(1, ["p1"]));
    await runRepetitionStep(h.company.d1, "c1", new Date(Date.now() + DAY));
    const route = routeOn(promoter.id, localDay(15));
    expect(revisionsOf(route.id as string)).toEqual([{ revision_number: 1, source: "repetition", created_by: null }]);
    expect(route.created_by).toBe(admin.id);
    const history = await h.request(`/api/routes/${route.id}/revisions`, { token: admin.token });
    expect(history.json.revisions[0]).toMatchObject({ sourceLabel: "Repetição", authorName: null });
  });

  it("não cria Rota para Promotor inativo, sem Repetição ou sem Região", async () => {
    await put(promoter.id, flat(1, ["p1"]));
    await put(second.id, flat(1, ["p1"]));
    h.company.sqlite.prepare("UPDATE users SET active=0 WHERE id=?").run(promoter.id);
    h.company.sqlite.prepare("UPDATE users SET region_id=NULL WHERE id=?").run(second.id);
    const third = h.addUser({ role: "promotor", regionId: "r1", username: "Sem Repetição" });
    const result = await runRepetitionStep(h.company.d1, "c1", new Date(Date.now() + DAY));
    expect(result).toMatchObject({ promoters: 0, created: 0 });
    expect(routesOf(third.id)).toHaveLength(0);
    expect(routesOf(promoter.id)).toHaveLength(14);
    expect(routesOf(second.id)).toHaveLength(14);
  });

  it("respeita o limite por execução e avisa que sobraram Promotores", async () => {
    await put(promoter.id, flat(1, ["p1"]));
    await put(second.id, flat(1, ["p1"]));
    const result = await runRepetitionStep(h.company.d1, "c1", new Date(Date.now() + DAY), { limit: 1 });
    expect(result).toMatchObject({ promoters: 1, more: true });
  });

  it("no Cron cada Promotor é conferido uma vez por dia, na hora da fatia dele; o disparo manual confere todos", async () => {
    await put(promoter.id, flat(1, ["p1"]));
    await put(second.id, flat(1, ["p1"]));
    const slices = rows("SELECT rowid % 24 AS slice FROM route_repetitions ORDER BY promoter_id").map((row) => row.slice as number);
    const tomorrow = new Date(Date.now() + DAY);
    let created = 0;
    for (let hour = 0; hour < 24; hour += 1) {
      const result = await runRepetitionStep(h.company.d1, "c1", tomorrow, { hourSlice: hour });
      expect(result.promoters).toBe(slices.filter((slice) => slice === hour).length);
      created += result.created;
    }
    expect(created).toBe(2);
    expect((await runRepetitionStep(h.company.d1, "c1", tomorrow, { hourSlice: null })).promoters).toBe(2);
  });

  it("PDV desativado direto no cadastro não quebra a rotina nem cria revisão à toa", async () => {
    await put(promoter.id, flat(1, ["p1"]));
    h.company.sqlite.prepare("UPDATE pdvs SET active=0 WHERE id='p1'").run();
    const result = await runRepetitionStep(h.company.d1, "c1", new Date(Date.now() + DAY));
    expect(result.failed).toBe(0);
  });
});

describe("copiar a Repetição", () => {
  const copy = (from: string, body: unknown, user: TestUser | null = admin) => h.request(`/api/repetitions/${from}/copy`, { method: "POST", token: user?.token, body });

  it("copia ciclo, início e grade para outro Promotor e cria as Rotas dele", async () => {
    await put(promoter.id, flat(2, ["p1", "p2"]));
    const copied = await copy(promoter.id, { toPromoterId: second.id });
    expect(copied.status).toBe(200);
    expect(copied.json).toMatchObject({ ok: true, dropped: 0, generation: { created: 14 } });
    const view = await read(second.id);
    expect(view.json.repetition).toMatchObject({ cycleWeeks: 2, startDate: today });
    expect(stopsOf(routeOn(second.id, localDay(2)).id as string)).toEqual(["p1", "p2"]);
    expect(rows("SELECT kind FROM route_repetition_saves WHERE promoter_id=?", second.id)).toEqual([{ kind: "copy" }]);
  });

  it("deixa de fora o que não vale no destino e informa quantas entradas ficaram", async () => {
    await put(promoter.id, flat(1, ["p1", "p2"]));
    await h.request("/api/pdvs/p2", { method: "PATCH", token: admin.token, body: { active: false } });
    const partial = await copy(promoter.id, { toPromoterId: second.id });
    expect(partial.json.dropped).toBe(7);
    expect(stopsOf(routeOn(second.id, localDay(2)).id as string)).toEqual(["p1"]);

    const regionTwo = h.addUser({ role: "promotor", regionId: "r2", username: "Promotor Região Dois" });
    const crossed = await copy(promoter.id, { toPromoterId: regionTwo.id });
    expect(crossed.status).toBe(200);
    expect(crossed.json).toMatchObject({ dropped: 14, generation: { created: 0 } });
    expect(routesOf(regionTwo.id)).toHaveLength(0);
  });

  it("pede confirmação quando o destino já tem Repetição", async () => {
    await put(promoter.id, flat(1, ["p1"]));
    await put(second.id, flat(1, ["p3"]));
    const asked = await copy(promoter.id, { toPromoterId: second.id });
    expect(asked.status).toBe(409);
    expect(asked.json.code).toBe("destination_has_repetition");
    expect(stopsOf(routeOn(second.id, localDay(2)).id as string)).toEqual(["p3"]);
    const confirmed = await copy(promoter.id, { toPromoterId: second.id, confirmReplace: true });
    expect(confirmed.status).toBe(200);
    expect(stopsOf(routeOn(second.id, localDay(2)).id as string)).toEqual(["p1"]);
    expect(rows("SELECT COUNT(*) AS n FROM route_repetitions WHERE promoter_id=?", second.id)[0].n).toBe(1);
  });

  it("recusa destino igual, inexistente, inativo e origem sem Repetição", async () => {
    await put(promoter.id, flat(1, ["p1"]));
    expect((await copy(promoter.id, { toPromoterId: promoter.id })).status).toBe(400);
    expect((await copy(promoter.id, {})).status).toBe(400);
    expect((await copy(promoter.id, { toPromoterId: "nao-existe" })).status).toBe(404);
    h.company.sqlite.prepare("UPDATE users SET active=0 WHERE id=?").run(second.id);
    expect((await copy(promoter.id, { toPromoterId: second.id })).status).toBe(422);
    expect((await copy(second.id, { toPromoterId: promoter.id })).status).toBe(404);
  });

  it("só o Admin copia", async () => {
    await put(promoter.id, flat(1, ["p1"]));
    expect((await copy(promoter.id, { toPromoterId: second.id }, supervisor)).status).toBe(403);
    expect((await copy(promoter.id, { toPromoterId: second.id }, promoter)).status).toBe(403);
    expect((await copy(promoter.id, { toPromoterId: second.id }, null)).status).toBe(401);
  });
});

describe("quem vê a Repetição", () => {
  it("o Admin lê qualquer Promotor, mesmo sem Repetição", async () => {
    const empty = await read(second.id);
    expect(empty.status).toBe(200);
    expect(empty.json).toMatchObject({ repetition: null, upcoming: [], canEdit: true, promoter: { id: second.id, name: "Promotor Segundo", active: true } });
  });

  it("o Supervisor lê a Repetição dos Promotores da Região dele e não edita", async () => {
    await put(promoter.id, flat(1, ["p1"]));
    const own = await read(promoter.id, supervisor);
    expect(own.status).toBe(200);
    expect(own.json.canEdit).toBe(false);
    expect(own.json.repetition.cycleWeeks).toBe(1);
    expect((await read(promoter.id, otherSupervisor)).status).toBe(404);
    expect((await put(promoter.id, flat(1, ["p2"]), supervisor)).status).toBe(403);
    expect((await h.request(`/api/repetition-route-states?from=${localDay(1)}&to=${localDay(3)}`, { token: supervisor.token })).status).toBe(403);
  });

  it("Promotor, Diretoria e visitante não veem nem editam", async () => {
    await put(promoter.id, flat(1, ["p1"]));
    const director = h.addUser({ role: "diretoria", username: "Diretoria Um" });
    for (const user of [promoter, director]) {
      expect((await read(promoter.id, user)).status).toBe(403);
      expect((await put(promoter.id, flat(1, ["p2"]), user)).status).toBe(403);
    }
    expect((await read(promoter.id, null)).status).toBe(401);
    expect((await put(promoter.id, flat(1, ["p2"]), null)).status).toBe(401);
  });

  it("o Admin de outra Empresa recebe não encontrado", async () => {
    await put(promoter.id, flat(1, ["p1"]));
    const other = addSecondCompany(h);
    const request = (method: string, body?: unknown) => h.request(`/api/repetitions/${promoter.id}`, { method, token: other.token, body });
    expect((await request("GET")).status).toBe(404);
    expect((await request("PUT", flat(1, ["p1"]))).status).toBe(404);
    expect((await h.request(`/api/repetitions/${promoter.id}/copy`, { method: "POST", token: other.token, body: { toPromoterId: second.id } })).status).toBe(404);
  });

  it("valida o período do mapa de situação", async () => {
    expect((await h.request("/api/repetition-route-states?from=2026-12-01", { token: admin.token })).status).toBe(400);
    expect((await h.request("/api/repetition-route-states?from=2026-12-10&to=2026-12-01", { token: admin.token })).status).toBe(400);
    expect((await h.request("/api/repetition-route-states?from=2026-01-01&to=2026-12-01", { token: admin.token })).status).toBe(400);
  });
});
