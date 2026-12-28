import { beforeEach, describe, expect, it } from "vitest";
import { closeForgottenJourneys } from "../src/scheduled-jobs";
import { toDbTimestamp } from "../src/scheduled-time";
import { forceCloseVisit } from "../src/visit-force-close";
import { createAppHarness } from "./app-harness";
import { createWorld, makeJpeg, sha256, TIME_ZONE, type TestWorld } from "./photo-fixture";

/**
 * Admin encerra Visita esquecida (spec pendencias-e-paineis, ticket 13; tickets v2/08 item 5 e v2/09 item 1): a Visita fica incompleta,
 * e o servidor julga o que chega depois pelo instante do fato.
 */
let world: TestWorld;
const MINUTE = 60_000;
const REASON = "Promotor foi embora sem encerrar";
const uuid = () => crypto.randomUUID();

beforeEach(async () => {
  world = await createWorld();
  world.sqlite.exec(`
    DELETE FROM journeys WHERE promoter_id IN ('p1','p2');
    INSERT INTO consent_terms(id,company_id,version_number,title,body,published_by) VALUES ('term-1','c1',1,'Termo de teste','Texto de teste do termo.','Teste');
    INSERT INTO consent_acceptances(id,company_id,user_id,term_id,version_number) VALUES ('ca-p1','c1','p1','term-1',1);
    INSERT INTO products(id,company_id,name,brand,sku) VALUES ('prod-1','c1','Leite 1 L','Marca','SKU1');
    INSERT INTO product_pdvs(product_id,pdv_id) VALUES ('prod-1','${world.pdvId}');
  `);
});

type Item = { id: string; kind: string; visitId: string; payload: Record<string, unknown>; at: Date };
const plus = (base: Date, minutes: number) => new Date(base.getTime() + minutes * MINUTE);
const item = (kind: string, visitId: string, payload: Record<string, unknown>, at: Date): Item => ({ id: uuid(), kind, visitId, payload, at });
const wire = ({ at, ...entry }: Item) => ({ ...entry, formatVersion: 1, rawAt: at.toISOString(), correctedAt: at.toISOString() });
type Result = { id: string; outcome: string; code?: string };
const send = async (records: Item[]): Promise<Result[]> => {
  const response = await world.request("p1", "POST", "/queue/batch", { records: records.map(wire) });
  expect(response.status).toBe(200);
  return (await world.json<{ results: Result[] }>(response)).results;
};
const facade = (visitId: string, at: Date): Item => {
  const bytes = makeJpeg(4096, 31);
  return item("photo", visitId, { photoKind: "facade", checklistItemId: null, sha256: sha256(bytes), byteSize: bytes.length, capturedAtClient: at.toISOString() }, at);
};
const expiration = new Date(Date.now() + 120 * 86_400_000).toISOString().slice(0, 10);
const validity = (visitId: string, at: Date) => item("form-record", visitId, { kind: "validity", productId: "prod-1", expirationDate: expiration, quantity: 3 }, at);

/**
 * Meio-dia de ontem (15:00 UTC) no calendário de São Paulo, o fuso da Região. Pelo calendário UTC, entre 21h e meia-noite
 * em São Paulo o "ontem" ainda é o dia de hoje da Região.
 */
function yesterdayNoon() {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(new Date());
  return new Date(Date.parse(`${today}T15:00:00Z`) - 86_400_000);
}

/** Jornada e Visita começam ontem pela fila, e a Visita fica aberta. */
async function openVisit() {
  const day = yesterdayNoon();
  const visitId = uuid();
  const started = await send([
    item("journey-start", uuid(), {}, day),
    item("visit-start", visitId, { pdvId: world.pdvId, justification: "Visita fora da sequência para teste" }, plus(day, 5)),
  ]);
  expect(started.map((result) => result.outcome)).toEqual(["accepted", "accepted"]);
  return { visitId, day };
}

const forceClose = (visitId: string, actor: string | null = "a1", reason: unknown = REASON) =>
  world.request(actor, "POST", `/visits/${visitId}/force-close`, { reason });

const row = <T = Record<string, unknown>>(sql: string, ...args: string[]) => world.sqlite.prepare(sql).get(...args) as T;
const rows = (sql: string, ...args: string[]) => world.sqlite.prepare(sql).all(...args) as Array<Record<string, unknown>>;
const visitRow = (id: string) => row<{ status: string; incomplete_reason: string | null; completed_at: string | null }>(
  "SELECT status,incomplete_reason,completed_at FROM visits WHERE id=?", id);
const flags = (visitId: string) => rows("SELECT audience,active FROM visit_review_flags WHERE visit_id=? AND reason='closed_by_admin'", visitId);
const closingEvents = (visitId: string) => rows("SELECT payload_json FROM visit_events WHERE visit_id=? AND event_type='visit_incomplete'", visitId)
  .map((event) => JSON.parse(event.payload_json as string) as Record<string, unknown>);

describe("POST /api/visits/:id/force-close", () => {
  it("encerra como incompleta, com o motivo, a pendência do Admin e o registro de quem encerrou", async () => {
    const { visitId } = await openVisit();
    const response = await forceClose(visitId, "a1", `  ${REASON}  `);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, status: "INCOMPLETE" });
    expect(visitRow(visitId)).toMatchObject({ status: "INCOMPLETE", incomplete_reason: `Encerrada pelo Admin: ${REASON}` });
    expect(visitRow(visitId).completed_at).toMatch(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/);
    expect(flags(visitId)).toEqual([{ audience: "ADMIN", active: 1 }]);
    expect(closingEvents(visitId)).toEqual([{ source: "admin_force_close", actorId: "a1", reason: REASON }]);
  });

  it.each([["s1", 403], ["d1", 403], ["p1", 403], [null, 401]])("recusa %s com %i e não muda a Visita", async (actor, status) => {
    const { visitId } = await openVisit();
    expect((await forceClose(visitId, actor)).status).toBe(status);
    expect(visitRow(visitId).status).toBe("IN_PROGRESS");
  });

  it.each([[""], ["    "], ["abc"], ["x".repeat(501)], [42]])("exige motivo de 5 a 500 caracteres (%#)", async (reason) => {
    const { visitId } = await openVisit();
    expect((await forceClose(visitId, "a1", reason)).status).toBe(400);
    expect(visitRow(visitId).status).toBe("IN_PROGRESS");
  });

  it("Admin de outra Empresa não enxerga a Visita", async () => {
    const { visitId } = await openVisit();
    expect((await forceClose(visitId, "a2")).status).toBe(404);
    expect(visitRow(visitId).status).toBe("IN_PROGRESS");
  });

  it("a segunda tentativa é recusada sem mudar o motivo nem duplicar o registro", async () => {
    const { visitId } = await openVisit();
    await forceClose(visitId);
    const again = await forceClose(visitId, "a1", "Outro motivo qualquer");
    expect(again.status).toBe(409);
    expect(visitRow(visitId).incomplete_reason).toBe(`Encerrada pelo Admin: ${REASON}`);
    expect(closingEvents(visitId)).toHaveLength(1);
  });

  it("libera o Promotor para começar outra Visita", async () => {
    const { visitId } = await openVisit();
    await forceClose(visitId);
    const yesterday = row<{ id: string }>("SELECT id FROM journeys WHERE promoter_id='p1' AND ended_at IS NULL").id;
    const results = await send([
      item("journey-finish", yesterday, {}, new Date()),
      item("journey-start", uuid(), {}, new Date()),
      item("visit-start", uuid(), { pdvId: world.pdvId, justification: "Voltei ao PDV no dia seguinte" }, new Date()),
    ]);
    expect(results).toMatchObject([{ outcome: "accepted" }, { outcome: "accepted" }, { outcome: "accepted" }]);
  });
});

describe("o que chega depois do encerramento pelo Admin", () => {
  it("aceita o registro feito antes e recusa, com cópia, o feito depois", async () => {
    const { visitId, day } = await openVisit();
    await forceClose(visitId);
    const before = validity(visitId, plus(day, 30));
    const after = validity(visitId, plus(new Date(), 1));
    const [accepted, refused] = await send([before, after]);
    expect(accepted).toMatchObject({ id: before.id, outcome: "accepted" });
    expect(refused).toMatchObject({ id: after.id, outcome: "refused", code: "visit_closed" });
    expect(rows("SELECT id FROM visit_validities WHERE visit_id=?", visitId)).toHaveLength(1);
    expect(rows("SELECT id FROM queue_refusals WHERE id=?", after.id)).toHaveLength(1);
  });

  it("o encerramento que o Promotor fez antes passa a valer e a pendência sai", async () => {
    const { visitId, day } = await openVisit();
    await forceClose(visitId);
    const results = await send([facade(visitId, plus(day, 10)), item("finish", visitId, { boxesGenerated: 2, noProductsFound: true }, plus(day, 40))]);
    expect(results).toMatchObject([{ outcome: "accepted" }, { outcome: "accepted" }]);
    expect(visitRow(visitId)).toMatchObject({ status: "COMPLETED", incomplete_reason: null });
    expect(flags(visitId)).toEqual([]);
  });

  it("o encerramento feito depois é recusado", async () => {
    const { visitId, day } = await openVisit();
    await forceClose(visitId);
    await send([facade(visitId, plus(day, 10))]);
    const [result] = await send([item("finish", visitId, { boxesGenerated: 0, noProductsFound: true }, plus(new Date(), 1))]);
    expect(result).toMatchObject({ outcome: "refused", code: "visit_closed" });
    expect(visitRow(visitId).status).toBe("INCOMPLETE");
  });

  it("uma Visita que o próprio Promotor encerrou não é reaberta", async () => {
    const { visitId, day } = await openVisit();
    await send([item("incomplete", visitId, { reason: "Loja fechada no horário" }, plus(day, 20))]);
    expect((await forceClose(visitId)).status).toBe(409);
    const [result] = await send([validity(visitId, plus(day, 10))]);
    expect(result).toMatchObject({ outcome: "refused", code: "visit_closed" });
  });
});

describe("corridas e Jornada", () => {
  it("a Jornada encerrada depois pelo sistema termina no último registro do Promotor, não no clique do Admin", async () => {
    const { visitId, day } = await openVisit();
    await send([validity(visitId, plus(day, 30))]);
    await forceClose(visitId);
    expect((await closeForgottenJourneys(world.d1, "c1", new Date())).closed).toBe(1);
    expect(row("SELECT ended_at FROM journeys WHERE promoter_id='p1'")).toEqual({ ended_at: toDbTimestamp(plus(day, 30)) });
  });

  it("o mesmo vale quando o encerramento do Promotor substituiu o do Admin", async () => {
    const { visitId, day } = await openVisit();
    await forceClose(visitId);
    await send([item("incomplete", visitId, { reason: "Loja fechada no horário" }, plus(day, 20))]);
    expect((await closeForgottenJourneys(world.d1, "c1", new Date())).closed).toBe(1);
    expect(row("SELECT ended_at FROM journeys WHERE promoter_id='p1'")).toEqual({ ended_at: toDbTimestamp(plus(day, 20)) });
  });

  it("Admin encerrando no meio do encerramento do Promotor não deixa pendência sobrando", async () => {
    const { visitId } = await openVisit();
    const prepare = world.d1.prepare.bind(world.d1);
    let interrupted = false;
    // Entre a leitura da Visita e a gravação, o encerramento do Admin passa na frente.
    world.d1.prepare = (sql: string) => {
      if (!interrupted && sql.includes("photo_type='facade'")) {
        interrupted = true;
        world.sqlite.exec(`UPDATE visits SET status='INCOMPLETE',completed_at=datetime('now'),incomplete_reason='Encerrada pelo Admin: teste' WHERE id='${visitId}';
          INSERT INTO visit_review_flags(id,company_id,visit_id,reason,audience) VALUES ('race-flag','c1','${visitId}','closed_by_admin','ADMIN')`);
      }
      return prepare(sql);
    };
    const response = await world.request("p1", "PATCH", `/visits/${visitId}/incomplete`, { reason: "Loja fechada no horário" });
    expect(response.status).toBe(200);
    expect(interrupted).toBe(true);
    expect(visitRow(visitId).incomplete_reason).toBe("Loja fechada no horário");
    expect(flags(visitId)).toEqual([]);
  });

  it("dois encerramentos simultâneos gravam um registro só", async () => {
    const { visitId } = await openVisit();
    const stale = row("SELECT status,started_at,local_date,time_zone AS zone FROM visits WHERE id=?", visitId);
    const now = new Date();
    const input = { visitId, actor: { id: "a1", companyId: "c1" }, reason: REASON, now };
    expect((await forceCloseVisit(world.d1, input)).ok).toBe(true);
    // O segundo pedido leu a Visita antes de o primeiro gravar: ainda a vê em andamento, no mesmo segundo e com o mesmo motivo.
    const lateReader = {
      prepare: (sql: string) => (sql.startsWith("SELECT v.status") ? { bind: () => ({ first: async () => stale }) } : world.d1.prepare(sql)),
      batch: world.d1.batch.bind(world.d1),
    } as unknown as D1Database;
    expect(await forceCloseVisit(lateReader, input)).toMatchObject({ ok: false, status: 409 });
    expect(closingEvents(visitId)).toHaveLength(1);
  });
});

describe("sessão de suporte e detalhe", () => {
  const setup = () => {
    const h = createAppHarness();
    h.addRegion("r1", "Campinas");
    const admin = h.addUser({ role: "admin", username: "Admin" });
    const supervisor = h.addUser({ role: "supervisor", regionId: "r1", username: "Sup" });
    const ana = h.addUser({ role: "promotor", regionId: "r1", username: "Ana" });
    h.company.sqlite.prepare("INSERT INTO pdvs(id,company_id,name,clifor,region_id) VALUES ('p1',?,'Mercado Central','CL-1','r1')").run(h.companyId);
    h.company.sqlite.prepare(`INSERT INTO visits(id,company_id,promoter_id,pdv_id,status,started_at,local_date,time_zone)
      VALUES ('v1',?,?,'p1','IN_PROGRESS','2026-12-10 12:00:00','2026-12-10','America/Sao_Paulo')`).run(h.companyId, ana.id);
    return { h, admin, supervisor };
  };

  it("o detalhe só oferece encerrar ao Admin e com a Visita em andamento", async () => {
    const { h, admin, supervisor } = setup();
    expect((await h.request("/api/visits/v1", { token: admin.token })).json.visit.can_force_close).toBe(true);
    expect((await h.request("/api/visits/v1", { token: supervisor.token })).json.visit.can_force_close).toBe(false);
    await h.request("/api/visits/v1/force-close", { method: "POST", token: admin.token, body: { reason: REASON } });
    expect((await h.request("/api/visits/v1", { token: admin.token })).json.visit.can_force_close).toBe(false);
  });

  it("numa sessão de suporte o registro identifica o Master", async () => {
    const { h } = setup();
    const support = h.startSupportSession();
    const response = await h.request("/api/visits/v1/force-close", { method: "POST", supportToken: support.token, body: { reason: REASON } });
    expect(response.status, response.text).toBe(200);
    const event = h.company.sqlite.prepare("SELECT payload_json FROM visit_events WHERE visit_id='v1'").get() as { payload_json: string };
    expect(JSON.parse(event.payload_json)).toMatchObject({ source: "admin_force_close", supportMasterId: "m1" });
  });
});
