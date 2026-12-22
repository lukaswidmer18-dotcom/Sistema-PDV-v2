import { beforeEach, describe, expect, it } from "vitest";
import { closeForgottenJourneys, closeForgottenVisits, FORGOTTEN_VISIT_REASON, SYSTEM_CLOSED_FLAG_REASON } from "../src/scheduled-jobs";
import { forgottenAfter } from "../src/scheduled-time";
import { localDateInTimeZone } from "../src/visit-domain";
import { createWorld, makeJpeg, sha256, type TestWorld } from "./photo-fixture";

/**
 * Encerramento das 03:00 julgado pelo instante do fato (spec fila-offline, tarefa 06): o Promotor sem sinal faz registros e o encerramento antes do
 * corte, a rotina encerra a Visita e a Jornada como "esquecidas", e o que chega depois vale se o fato foi até o corte e é recusado (com cópia) se foi depois.
 */
let world: TestWorld;
const TIME_ZONE = "America/Sao_Paulo";
const MINUTE = 60_000;
const uuid = () => crypto.randomUUID();

beforeEach(async () => {
  world = await createWorld();
  world.sqlite.exec(`
    DELETE FROM journeys WHERE promoter_id IN ('p1','p2');
    INSERT INTO consent_terms(id,company_id,version_number,title,body,published_by) VALUES ('term-1','c1',1,'Termo de teste','Texto de teste do termo.','Teste');
    INSERT INTO consent_acceptances(id,company_id,user_id,term_id,version_number) VALUES ('ca-p1','c1','p1','term-1',1),('ca-p2','c1','p2','term-1',1);
    INSERT INTO products(id,company_id,name,brand,sku) VALUES ('prod-1','c1','Leite 1 L','Marca','SKU1');
    INSERT INTO product_pdvs(product_id,pdv_id) VALUES ('prod-1','${world.pdvId}');
  `);
});

/** Meio-dia local (15:00 UTC) de `daysAgo` dias atrás. */
const noonLocal = (daysAgo: number) => { const date = new Date(); date.setUTCDate(date.getUTCDate() - daysAgo); date.setUTCHours(15, 0, 0, 0); return date; };
type Fact = { rawAt: Date; correctedAt: Date };
type Item = { id: string; kind: string; visitId: string; payload: Record<string, unknown>; at: Fact };
const at = (base: Date, plusMinutes = 0): Fact => ({ rawAt: new Date(base.getTime() + plusMinutes * MINUTE), correctedAt: new Date(base.getTime() + plusMinutes * MINUTE) });
const item = (kind: string, visitId: string, payload: Record<string, unknown>, fact: Fact, id = uuid()): Item => ({ id, kind, visitId, payload, at: fact });
const wire = (entry: Item) => ({
  id: entry.id, kind: entry.kind, visitId: entry.visitId, payload: entry.payload, formatVersion: 1,
  rawAt: entry.at.rawAt.toISOString(), correctedAt: entry.at.correctedAt.toISOString(),
});
type Result = { id: string; outcome: string; code?: string; message?: string };
const send = async (records: Item[]): Promise<Result[]> => {
  const response = await world.request("p1", "POST", "/queue/batch", { records: records.map(wire) });
  expect(response.status).toBe(200);
  return (await world.json<{ results: Result[] }>(response)).results;
};
/** Foto da fachada pelo lote: o encerramento só vale com ela, com ou sem checklist. */
const facade = (visitId: string, fact: Fact, seed = 31): Item => {
  const bytes = makeJpeg(4096, seed);
  return item("photo", visitId, { photoKind: "facade", checklistItemId: null, sha256: sha256(bytes), byteSize: bytes.length, capturedAtClient: fact.rawAt.toISOString() }, fact);
};
const row = <T = Record<string, unknown>>(sql: string, ...args: string[]) => world.sqlite.prepare(sql).get(...args) as T;
const count = (sql: string, ...args: string[]) => (world.sqlite.prepare(sql).get(...args) as { n: number }).n;

const expiration = new Date(Date.now() + 120 * 86_400_000).toISOString().slice(0, 10);
const validity = (visitId: string, fact: Fact, id = uuid()) => item("form-record", visitId, { kind: "validity", productId: "prod-1", expirationDate: expiration, quantity: 3 }, fact, id);

/** O dia offline: Jornada e Visita começam com sinal, o Promotor fica sem rede e a rotina das 03:00 encerra os dois como "esquecidos". */
async function systemClosedDay(daysAgo = 3) {
  const day = noonLocal(daysAgo);
  const journeyId = uuid();
  const visitId = uuid();
  const started = await send([
    item("journey-start", journeyId, {}, at(day)),
    item("visit-start", visitId, { pdvId: world.pdvId, justification: "Visita fora da sequência para teste" }, at(day, 5)),
  ]);
  expect(started.map((result) => result.outcome)).toEqual(["accepted", "accepted"]);
  const now = new Date();
  expect((await closeForgottenVisits(world.d1, "c1", now)).closed).toBe(1);
  expect((await closeForgottenJourneys(world.d1, "c1", now)).closed).toBe(1);
  const cutoff = forgottenAfter(localDateInTimeZone(day, TIME_ZONE)!, TIME_ZONE)!;
  return { day, journeyId, visitId, cutoff, before: (minutes: number) => at(day, minutes), after: (minutes = 120) => at(cutoff, minutes) };
}
const visitRow = (id: string) => row<{ status: string; incomplete_reason: string | null; completed_at: string | null; closing_record_id: string | null }>(
  "SELECT status,incomplete_reason,completed_at,closing_record_id FROM visits WHERE id=?", id);
const flags = (visitId: string) => count("SELECT COUNT(*) AS n FROM visit_review_flags WHERE visit_id=? AND reason=?", visitId, SYSTEM_CLOSED_FLAG_REASON);

describe("registro feito antes do corte e enviado depois", () => {
  it("o sistema deixa a Visita como esquecida, e o registro de antes do corte entra com o horário do fato", async () => {
    const day = await systemClosedDay();
    expect(visitRow(day.visitId)).toMatchObject({ status: "INCOMPLETE", incomplete_reason: FORGOTTEN_VISIT_REASON });
    expect(flags(day.visitId)).toBe(1);
    const record = validity(day.visitId, day.before(30));
    expect(await send([record])).toEqual([{ id: record.id, outcome: "accepted" }]);
    expect(row<{ happened_at: string }>("SELECT happened_at FROM visit_events WHERE visit_id=? AND event_type='validity_recorded'", day.visitId).happened_at)
      .toBe(day.before(30).correctedAt.toISOString());
    expect(visitRow(day.visitId).status).toBe("INCOMPLETE");
  });

  it("o registro feito depois do corte é recusado e a cópia fica guardada para o Admin", async () => {
    const day = await systemClosedDay();
    const record = validity(day.visitId, day.after());
    const [result] = await send([record]);
    expect(result).toMatchObject({ id: record.id, outcome: "refused", code: "visit_closed" });
    expect(count("SELECT COUNT(*) AS n FROM visit_validities WHERE visit_id=?", day.visitId)).toBe(0);
    expect(count("SELECT COUNT(*) AS n FROM queue_refusals WHERE id=?", record.id)).toBe(1);
  });

  it("remover um registro feito antes do corte também vale", async () => {
    const day = await systemClosedDay();
    const record = validity(day.visitId, day.before(10));
    await send([record]);
    const removal = item("remove", day.visitId, { targetId: record.id, targetKind: "form-record" }, day.before(20));
    expect(await send([removal])).toEqual([{ id: removal.id, outcome: "accepted" }]);
    expect(count("SELECT COUNT(*) AS n FROM visit_validities WHERE visit_id=?", day.visitId)).toBe(0);
  });

  it("uma Visita que o próprio Promotor encerrou continua recusando registro, mesmo de antes do encerramento", async () => {
    const day = noonLocal(2);
    const journeyId = uuid();
    const visitId = uuid();
    await send([
      item("journey-start", journeyId, {}, at(day)),
      item("visit-start", visitId, { pdvId: world.pdvId, justification: "Visita fora da sequência para teste" }, at(day, 5)),
      facade(visitId, at(day, 10)),
      item("finish", visitId, { boxesGenerated: 0, noProductsFound: true }, at(day, 40)),
    ]);
    expect(visitRow(visitId).status).toBe("COMPLETED");
    const [result] = await send([validity(visitId, at(day, 20))]);
    expect(result).toMatchObject({ outcome: "refused", code: "visit_closed" });
  });

  it("o mesmo texto de motivo, sem a marca do sistema, não reabre a Visita", async () => {
    const day = noonLocal(2);
    const visitId = uuid();
    await send([
      item("journey-start", uuid(), {}, at(day)),
      item("visit-start", visitId, { pdvId: world.pdvId, justification: "Visita fora da sequência para teste" }, at(day, 5)),
      item("incomplete", visitId, { reason: FORGOTTEN_VISIT_REASON }, at(day, 30)),
    ]);
    expect(visitRow(visitId)).toMatchObject({ status: "INCOMPLETE", incomplete_reason: FORGOTTEN_VISIT_REASON });
    expect(flags(visitId)).toBe(0);
    const [result] = await send([validity(visitId, at(day, 20))]);
    expect(result).toMatchObject({ outcome: "refused", code: "visit_closed" });
  });
});

describe("marca de encerrada pelo sistema já resolvida pelo Admin", () => {
  it("o Promotor que reencerra com o texto da rotina não faz a Visita voltar a parecer do sistema", async () => {
    const day = await systemClosedDay();
    world.sqlite.prepare("UPDATE visit_review_flags SET active=0,resolved_at=datetime('now'),resolved_by='a1',resolution_note='Conferido pelo Admin' WHERE visit_id=? AND reason=?")
      .run(day.visitId, SYSTEM_CLOSED_FLAG_REASON);
    const incomplete = item("incomplete", day.visitId, { reason: FORGOTTEN_VISIT_REASON }, day.before(45));
    expect(await send([incomplete])).toEqual([{ id: incomplete.id, outcome: "accepted" }]);
    const record = validity(day.visitId, day.before(20));
    expect((await send([record]))[0]).toMatchObject({ outcome: "refused", code: "visit_closed" });
    const finish = item("finish", day.visitId, { boxesGenerated: 0, noProductsFound: true }, day.before(50));
    expect((await send([finish]))[0]).toMatchObject({ outcome: "refused", code: "visit_closed" });
    expect(visitRow(day.visitId).status).toBe("INCOMPLETE");
  });
});

describe("encerramento da Visita feito antes do corte", () => {
  it("vale com o horário original e tira a marca de encerrada pelo sistema", async () => {
    const day = await systemClosedDay();
    const record = validity(day.visitId, day.before(30));
    const photo = facade(day.visitId, day.before(20));
    const finish = item("finish", day.visitId, { boxesGenerated: 2, noProductsFound: false }, day.before(90));
    expect(await send([photo, record, finish])).toEqual([{ id: photo.id, outcome: "accepted" }, { id: record.id, outcome: "accepted" }, { id: finish.id, outcome: "accepted" }]);
    const closed = visitRow(day.visitId);
    expect(closed).toMatchObject({ status: "COMPLETED", incomplete_reason: null, closing_record_id: finish.id });
    expect(closed.completed_at).toBe(day.before(90).correctedAt.toISOString().replace("T", " ").slice(0, 19));
    expect(flags(day.visitId)).toBe(0);
  });

  it("reenviar o mesmo encerramento devolve repetição", async () => {
    const day = await systemClosedDay();
    const finish = item("finish", day.visitId, { boxesGenerated: 0, noProductsFound: true }, day.before(60));
    await send([facade(day.visitId, day.before(30)), finish]);
    expect(await send([finish])).toEqual([{ id: finish.id, outcome: "duplicate" }]);
  });

  it("feito depois do corte é recusado e a Visita segue como esquecida", async () => {
    const day = await systemClosedDay();
    const finish = item("finish", day.visitId, { boxesGenerated: 0, noProductsFound: true }, day.after());
    const [result] = await send([finish]);
    expect(result).toMatchObject({ id: finish.id, outcome: "refused", code: "visit_closed" });
    expect(visitRow(day.visitId)).toMatchObject({ status: "INCOMPLETE", incomplete_reason: FORGOTTEN_VISIT_REASON });
    expect(flags(day.visitId)).toBe(1);
    expect(count("SELECT COUNT(*) AS n FROM queue_refusals WHERE id=?", finish.id)).toBe(1);
  });

  it("encerrar como incompleta, antes do corte, também substitui o encerramento do sistema", async () => {
    const day = await systemClosedDay();
    const incomplete = item("incomplete", day.visitId, { reason: "Loja fechada no horário da visita" }, day.before(45));
    expect(await send([incomplete])).toEqual([{ id: incomplete.id, outcome: "accepted" }]);
    expect(visitRow(day.visitId)).toMatchObject({ status: "INCOMPLETE", incomplete_reason: "Loja fechada no horário da visita", closing_record_id: incomplete.id });
    expect(flags(day.visitId)).toBe(0);
  });
});

describe("encerramento da Jornada feito antes do corte", () => {
  it("vale com o horário original, mesmo depois de o sistema ter encerrado a Jornada", async () => {
    const day = await systemClosedDay();
    expect(row<{ ended_by_system: number }>("SELECT ended_by_system FROM journeys WHERE id=?", day.journeyId).ended_by_system).toBe(1);
    const finish = item("journey-finish", day.journeyId, {}, day.before(480));
    expect(await send([finish])).toEqual([{ id: finish.id, outcome: "accepted" }]);
    expect(row("SELECT ended_by_system,end_reason,ended_record_id,ended_at FROM journeys WHERE id=?", day.journeyId))
      .toEqual({ ended_by_system: 0, end_reason: null, ended_record_id: finish.id, ended_at: day.before(480).correctedAt.toISOString().replace("T", " ").slice(0, 19) });
  });

  it("feito depois do corte é recusado e a Jornada segue encerrada pelo sistema", async () => {
    const day = await systemClosedDay();
    const finish = item("journey-finish", day.journeyId, {}, day.after());
    const [result] = await send([finish]);
    expect(result).toMatchObject({ outcome: "refused", code: "journey_closed" });
    expect(row<{ ended_by_system: number }>("SELECT ended_by_system FROM journeys WHERE id=?", day.journeyId).ended_by_system).toBe(1);
  });

  it("vale mesmo com a Visita de hoje já em andamento em outra Jornada", async () => {
    const day = await systemClosedDay();
    const todayStart = at(new Date(Date.now() - 20 * MINUTE));
    const todayVisit = uuid();
    const started = await send([
      item("journey-start", uuid(), {}, todayStart),
      item("visit-start", todayVisit, { pdvId: world.pdvId, justification: "Visita fora da sequência para teste" }, at(new Date(Date.now() - 15 * MINUTE))),
    ]);
    expect(started.map((result) => result.outcome)).toEqual(["accepted", "accepted"]);
    expect(visitRow(todayVisit).status).toBe("IN_PROGRESS");
    const finish = item("journey-finish", day.journeyId, {}, day.before(480));
    expect(await send([finish])).toEqual([{ id: finish.id, outcome: "accepted" }]);
  });

  it("uma Jornada que o Promotor encerrou não é substituída por outro encerramento", async () => {
    const day = noonLocal(2);
    const journeyId = uuid();
    await send([item("journey-start", journeyId, {}, at(day)), item("journey-finish", journeyId, {}, at(day, 200))]);
    const other = item("journey-finish", journeyId, {}, at(day, 100));
    expect((await send([other]))[0]).toMatchObject({ outcome: "refused", code: "journey_closed" });
  });
});

describe("Checklist e foto feitos antes do corte", () => {
  async function checklistDay() {
    expect((await world.request("a1", "PUT", "/checklist/draft", { items: [
      { label: "Observação sobre a gôndola", required: true, active: true, answerType: "text" },
    ] })).status).toBe(200);
    expect((await world.request("a1", "PATCH", "/checklist/draft/publish", {})).status).toBe(200);
    return systemClosedDay();
  }

  it("a resposta do Checklist feita antes do corte entra com o horário do fato; depois do corte é recusada", async () => {
    const day = await checklistDay();
    const [itemId] = await world.itemIds(day.visitId);
    const before = item("checklist-answer", day.visitId, { itemId, answer: "Gôndola cheia" }, day.before(25));
    expect(await send([before])).toEqual([{ id: before.id, outcome: "accepted" }]);
    expect(row<{ happened_at: string; raw_at: string | null }>("SELECT happened_at,raw_at FROM visit_events WHERE id=?", before.id))
      .toEqual({ happened_at: day.before(25).correctedAt.toISOString(), raw_at: day.before(25).rawAt.toISOString() });
    const after = item("checklist-answer", day.visitId, { itemId, answer: "Outra resposta" }, day.after());
    expect((await send([after]))[0]).toMatchObject({ outcome: "refused", code: "visit_closed" });
    expect(count("SELECT COUNT(*) AS n FROM visit_checklist_answers WHERE visit_id=?", day.visitId)).toBe(1);
  });

  it("o registro da foto feita antes do corte guarda o instante do fato, e depois do corte é recusado", async () => {
    const day = await systemClosedDay();
    const { body } = world.photoRecordBody({ kind: "facade" });
    const payload = { photoKind: "facade", sha256: body.sha256, byteSize: body.byteSize, capturedAtClient: day.before(15).rawAt.toISOString() };
    const before = item("photo", day.visitId, payload, day.before(15));
    expect(await send([before])).toEqual([{ id: before.id, outcome: "accepted" }]);
    expect(row<{ captured_at: string }>("SELECT captured_at FROM visit_photos WHERE client_id=?", before.id).captured_at).toBe(day.before(15).correctedAt.toISOString());
    const other = world.photoRecordBody({ kind: "facade" }).body;
    const after = item("photo", day.visitId, { photoKind: "facade", sha256: other.sha256, byteSize: other.byteSize, capturedAtClient: day.after().rawAt.toISOString() }, day.after());
    expect((await send([after]))[0]).toMatchObject({ outcome: "refused", code: "visit_closed" });
  });

  it("remover a foto antes do corte guarda o instante do fato na remoção", async () => {
    const day = await systemClosedDay();
    const registered = world.photoRecordBody({ kind: "facade" });
    const record = item("photo", day.visitId, { photoKind: "facade", sha256: registered.body.sha256, byteSize: registered.body.byteSize, capturedAtClient: day.before(15).rawAt.toISOString() }, day.before(15));
    await send([record]);
    const removal = item("remove", day.visitId, { targetId: record.id, targetKind: "photo" }, day.before(25));
    expect(await send([removal])).toEqual([{ id: removal.id, outcome: "accepted" }]);
    const removed = row<{ happened_at: string }>("SELECT happened_at FROM visit_events WHERE visit_id=? AND event_type='record_removed'", day.visitId);
    expect(removed.happened_at).toBe(day.before(25).correctedAt.toISOString());
    expect(row<{ removed_at: string }>("SELECT removed_at FROM visit_photos WHERE client_id=?", record.id).removed_at).toBe(day.before(25).correctedAt.toISOString());
  });

  it("os bytes da foto registrada antes do corte sobem depois, com a Visita já encerrada", async () => {
    const day = await systemClosedDay();
    const registered = world.photoRecordBody({ kind: "facade" });
    const record = item("photo", day.visitId, { photoKind: "facade", sha256: registered.body.sha256, byteSize: registered.body.byteSize, capturedAtClient: day.before(15).rawAt.toISOString() }, day.before(15));
    await send([record]);
    const upload = await world.putBytes("p1", day.visitId, record.id, registered.bytes);
    expect(upload.status).toBe(200);
    expect(row<{ upload_state: string }>("SELECT upload_state FROM visit_photos WHERE client_id=?", record.id).upload_state).toBe("RECEIVED");
  });
});
