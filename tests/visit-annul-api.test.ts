import { beforeEach, describe, expect, it } from "vitest";
import { createAppHarness } from "./app-harness";
import { createWorld, TIME_ZONE, type TestWorld } from "./photo-fixture";
import { localDateInTimeZone } from "../src/visit-domain";

/** Admin anula Visita (spec pendencias-e-paineis, ticket 14): sai das contas, o Promotor vê o motivo e nada que chegue depois entra. */
let world: TestWorld;
const REASON = "Fotos são de outra loja";
const today = () => localDateInTimeZone(new Date(), TIME_ZONE)!;

beforeEach(async () => {
  world = await createWorld();
  world.sqlite.exec(`
    INSERT INTO consent_terms(id,company_id,version_number,title,body,published_by) VALUES ('term-1','c1',1,'Termo de teste','Texto de teste do termo.','Teste');
    INSERT INTO consent_acceptances(id,company_id,user_id,term_id,version_number) VALUES ('ca-p1','c1','p1','term-1',1);
  `);
});

function addVisit(id: string, status = "COMPLETED") {
  world.sqlite.prepare(`INSERT INTO visits(id,company_id,promoter_id,pdv_id,status,started_at,completed_at,local_date,time_zone)
    VALUES (?,?,'p1',?,?,datetime('now','-1 hour'),?,?,?)`)
    .run(id, "c1", world.pdvId, status, status === "IN_PROGRESS" ? null : new Date().toISOString().replace("T", " ").slice(0, 19), today(), TIME_ZONE);
}
const addFlag = (visitId: string, reason: string) => world.sqlite.prepare("INSERT INTO visit_review_flags(id,company_id,visit_id,reason,audience) VALUES (?,'c1',?,?,'BOTH')")
  .run(`f-${visitId}-${reason}`, visitId, reason);
const annul = (visitId: string, actor: string | null = "a1", reason: unknown = REASON) => world.request(actor, "POST", `/visits/${visitId}/annul`, { reason });
const visitRow = (id: string) => world.sqlite.prepare("SELECT status,annulled_at,annulled_by,annulment_reason FROM visits WHERE id=?").get(id) as Record<string, string | null>;
const flagRows = (visitId: string) => world.sqlite.prepare("SELECT reason,active,resolved_by,resolution_note FROM visit_review_flags WHERE visit_id=? ORDER BY reason").all(visitId) as Array<Record<string, unknown>>;
const get = async <T>(actor: string, path: string) => world.json<T>(await world.request(actor, "GET", path));
type Listed = { visits: Array<{ id: string; annulled_at: string | null; annulment_reason: string | null }> };

describe("POST /api/visits/:id/annul", () => {
  it.each(["COMPLETED", "INCOMPLETE"])("anula a Visita %s, com quem e por quê", async (status) => {
    addVisit("v1", status);
    const response = await annul("v1", "a1", `  ${REASON}  `);
    expect(response.status).toBe(200);
    expect(visitRow("v1")).toMatchObject({ status, annulled_by: "a1", annulment_reason: REASON });
    expect(visitRow("v1").annulled_at).toMatch(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/);
  });

  it("decide as pendências abertas e deixa a linha da anulação", async () => {
    addVisit("v1");
    addFlag("v1", "route_deviation");
    await annul("v1");
    const note = `Visita anulada: ${REASON}`;
    expect(flagRows("v1")).toEqual([
      { reason: "annulled", active: 0, resolved_by: "a1", resolution_note: note },
      { reason: "route_deviation", active: 0, resolved_by: "a1", resolution_note: note },
    ]);
  });

  it.each([["s1", 403], ["d1", 403], ["p1", 403], [null, 401]])("recusa %s com %i", async (actor, status) => {
    addVisit("v1");
    expect((await annul("v1", actor)).status).toBe(status);
    expect(visitRow("v1").annulled_at).toBeNull();
  });

  it.each([[""], ["abc"], ["x".repeat(501)], [7]])("exige motivo de 5 a 500 caracteres (%#)", async (reason) => {
    addVisit("v1");
    expect((await annul("v1", "a1", reason)).status).toBe(400);
    expect(visitRow("v1").annulled_at).toBeNull();
  });

  it("recusa outra Empresa, Visita em andamento e a segunda anulação", async () => {
    addVisit("v1");
    expect((await annul("v1", "a2")).status).toBe(404);
    await annul("v1");
    expect((await annul("v1", "a1", "Outro motivo")).status).toBe(409);
    expect(visitRow("v1").annulment_reason).toBe(REASON);
    addVisit("v2", "IN_PROGRESS");
    expect((await annul("v2")).status).toBe(409);
    expect(visitRow("v2").annulled_at).toBeNull();
  });
});

describe("depois de anulada", () => {
  it("sai do Resumo e da lista do Admin, que só a mostra com o filtro Anulada", async () => {
    addVisit("v1");
    await annul("v1");
    expect((await get<{ visitsToday: number }>("a1", `/summary?date=${today()}`)).visitsToday).toBe(0);
    expect((await get<Listed>("a1", "/visits")).visits).toEqual([]);
    expect((await get<Listed>("a1", "/visits?status=COMPLETED")).visits).toEqual([]);
    expect((await get<Listed>("a1", "/visits?status=ANNULLED")).visits).toMatchObject([{ id: "v1", annulment_reason: REASON }]);
  });

  it("o Promotor continua vendo, com o motivo, na lista e no pacote de campo", async () => {
    addVisit("v1");
    await annul("v1");
    expect((await get<Listed>("p1", "/visits")).visits).toMatchObject([{ id: "v1", annulment_reason: REASON }]);
    const pack = await get<Listed>("p1", "/field/package");
    expect(pack.visits).toMatchObject([{ id: "v1", annulment_reason: REASON }]);
    expect(pack.visits[0].annulled_at).toBeTruthy();
  });

  it("o Promotor pode visitar o mesmo PDV de novo no mesmo dia", async () => {
    addVisit("v1");
    await annul("v1");
    const response = await world.request("p1", "POST", "/visits", { pdvId: world.pdvId, justification: "Refazendo a Visita anulada" });
    expect(response.status, await response.clone().text()).toBe(201);
  });

  it("não aceita registro de antes, mesmo que o Admin tivesse encerrado à força", async () => {
    addVisit("v1", "IN_PROGRESS");
    await world.request("a1", "POST", "/visits/v1/force-close", { reason: "Promotor foi embora" });
    await annul("v1");
    const earlier = new Date(Date.now() - 30 * 60_000).toISOString();
    const response = await world.request("p1", "POST", "/queue/batch", { records: [{ id: crypto.randomUUID(), kind: "incomplete", visitId: "v1", payload: { reason: "Loja fechada" }, formatVersion: 1, rawAt: earlier, correctedAt: earlier }] });
    expect((await world.json<{ results: Array<{ outcome: string; code?: string }> }>(response)).results[0]).toMatchObject({ outcome: "refused", code: "visit_closed" });
    expect(flagRows("v1").every((flag) => flag.active === 0)).toBe(true);
  });
});

describe("detalhe e sessão de suporte", () => {
  const setup = () => {
    const h = createAppHarness();
    h.addRegion("r1", "Campinas");
    const admin = h.addUser({ role: "admin", username: "Admin" });
    const supervisor = h.addUser({ role: "supervisor", regionId: "r1", username: "Sup" });
    const ana = h.addUser({ role: "promotor", regionId: "r1", username: "Ana" });
    h.company.sqlite.prepare("INSERT INTO pdvs(id,company_id,name,clifor,region_id) VALUES ('p1',?,'Mercado Central','CL-1','r1')").run(h.companyId);
    h.company.sqlite.prepare(`INSERT INTO visits(id,company_id,promoter_id,pdv_id,status,started_at,completed_at,local_date,time_zone)
      VALUES ('v1',?,?,'p1','COMPLETED','2026-12-10 12:00:00','2026-12-10 12:40:00','2026-12-10','America/Sao_Paulo')`).run(h.companyId, ana.id);
    return { h, admin, supervisor };
  };

  it("o detalhe só oferece anular ao Admin e mostra quem anulou e por quê", async () => {
    const { h, admin, supervisor } = setup();
    expect((await h.request("/api/visits/v1", { token: admin.token })).json.visit).toMatchObject({ can_annul: true, annulment_reason: null, annulled_by_name: null });
    expect((await h.request("/api/visits/v1", { token: supervisor.token })).json.visit.can_annul).toBe(false);
    await h.request("/api/visits/v1/annul", { method: "POST", token: admin.token, body: { reason: REASON } });
    expect((await h.request("/api/visits/v1", { token: supervisor.token })).json.visit).toMatchObject({ can_annul: false, annulment_reason: REASON, annulled_by_name: "Admin" });
  });

  it("anulação feita pelo suporte aparece como Suporte Primor", async () => {
    const { h, admin } = setup();
    const support = h.startSupportSession();
    const response = await h.request("/api/visits/v1/annul", { method: "POST", supportToken: support.token, body: { reason: REASON } });
    expect(response.status, response.text).toBe(200);
    expect((await h.request("/api/visits/v1", { token: admin.token })).json.visit.annulled_by_name).toBe("Suporte Primor");
  });
});

describe("o que ficou para trás", () => {
  it("o Promotor lê a anulação recente de uma Visita antiga, e só enquanto ela é recente", async () => {
    addVisit("v1");
    world.sqlite.exec(`UPDATE visits SET started_at=datetime('now','-30 days'),local_date=date('now','-30 days') WHERE id='v1'`);
    expect((await get<Listed>("p1", "/field/package")).visits).toEqual([]);
    await annul("v1");
    expect((await get<Listed>("p1", "/field/package")).visits).toMatchObject([{ id: "v1", annulment_reason: REASON }]);
    world.sqlite.exec(`UPDATE visits SET annulled_at=datetime('now','-8 days') WHERE id='v1'`);
    expect((await get<Listed>("p1", "/field/package")).visits).toEqual([]);
  });

  it("não guarda os bytes de uma foto depois de a Visita ser anulada", async () => {
    const visit = await world.startVisit("p1");
    const { bytes, clientId } = await world.registerPhoto("p1", visit.id, { kind: "facade" });
    await world.request("p1", "PATCH", `/visits/${visit.id}/incomplete`, { reason: "Loja fechada" });
    await annul(visit.id);
    const response = await world.putBytes("p1", visit.id, clientId, bytes);
    expect(response.status).toBe(409);
    expect((await world.json<{ code: string }>(response)).code).toBe("visit_closed");
    expect(world.sqlite.prepare("SELECT upload_state FROM visit_photos WHERE client_id=?").get(clientId)).toMatchObject({ upload_state: "WAITING" });
  });

  it("não deixa pendência aberta se a anulação passar na frente do Promotor", async () => {
    const visit = await world.startVisit("p1");
    const batch = world.d1.batch.bind(world.d1);
    let annulled = false;
    world.d1.batch = (async (statements: D1PreparedStatement[]) => {
      if (!annulled) {
        annulled = true;
        world.sqlite.prepare("UPDATE visits SET status='INCOMPLETE',annulled_at=datetime('now') WHERE id=?").run(visit.id);
      }
      return batch(statements);
    }) as D1Database["batch"];
    await world.request("p1", "PATCH", `/visits/${visit.id}/incomplete`, { reason: "Loja fechada" });
    expect(flagRows(visit.id).filter((flag) => flag.reason === "incomplete_without_facade")).toEqual([]);
  });
});
