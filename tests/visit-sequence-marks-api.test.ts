import { beforeEach, describe, expect, it } from "vitest";
import { closeForgottenVisits } from "../src/scheduled-jobs";
import { createWorld, type TestWorld } from "./photo-fixture";

/**
 * Ordem dos registros e Visita duplicada, julgadas pelo instante do fato (spec fila-offline, tarefa 06): registro anterior à fachada é aceito e a Visita
 * fica marcada; a segunda Visita completa do mesmo Promotor, PDV e dia é recusada e a primeira recebe a marca para o Admin.
 */
let world: TestWorld;
const MINUTE = 60_000;
const uuid = () => crypto.randomUUID();

beforeEach(async () => {
  world = await createWorld();
  world.sqlite.exec(`
    DELETE FROM journeys WHERE promoter_id IN ('p1','p2');
    INSERT INTO consent_terms(id,company_id,version_number,title,body,published_by) VALUES ('term-1','c1',1,'Termo de teste','Texto de teste do termo.','Teste');
    INSERT INTO consent_acceptances(id,company_id,user_id,term_id,version_number) VALUES ('ca-p1','c1','p1','term-1',1),('ca-p2','c1','p2','term-1',1);
  `);
});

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
const row = <T = Record<string, unknown>>(sql: string, ...args: string[]) => world.sqlite.prepare(sql).get(...args) as T;
const count = (sql: string, ...args: string[]) => (world.sqlite.prepare(sql).get(...args) as { n: number }).n;
const flag = (visitId: string, reason: string) => count("SELECT COUNT(*) AS n FROM visit_review_flags WHERE visit_id=? AND reason=? AND active=1", visitId, reason);

const visitStart = (visitId: string, fact: Fact) => item("visit-start", visitId, { pdvId: world.pdvId, justification: "Visita fora da sequência para teste" }, fact);
const finish = (visitId: string, fact: Fact) => item("finish", visitId, { boxesGenerated: 0, noProductsFound: true }, fact);
const facade = (visitId: string, fact: Fact) => {
  const { body, bytes } = world.photoRecordBody({ kind: "facade" });
  return { bytes, record: item("photo", visitId, { photoKind: "facade", sha256: body.sha256, byteSize: body.byteSize, capturedAtClient: fact.rawAt.toISOString() }, fact) };
};

describe("Visita ainda encerrada pelo sistema", () => {
  it("registro e fachada que chegam depois da rotina das 03:00, com a fachada tirada depois do registro, marcam a Visita", async () => {
    world.sqlite.exec(`
      INSERT INTO products(id,company_id,name,brand,sku) VALUES ('prod-1','c1','Leite 1 L','Marca','SKU1');
      INSERT INTO product_pdvs(product_id,pdv_id) VALUES ('prod-1','${world.pdvId}');
    `);
    const day = noonLocal(2);
    const visitId = uuid();
    await send([item("journey-start", uuid(), {}, at(day)), visitStart(visitId, at(day, 5))]);
    expect((await closeForgottenVisits(world.d1, "c1", new Date())).closed).toBe(1);
    const expiration = new Date(Date.now() + 120 * 86_400_000).toISOString().slice(0, 10);
    const validity = item("form-record", visitId, { kind: "validity", productId: "prod-1", expirationDate: expiration, quantity: 3 }, at(day, 10));
    const shot = facade(visitId, at(day, 20));
    expect((await send([validity, shot.record])).map((result) => result.outcome)).toEqual(["accepted", "accepted"]);
    expect(row<{ status: string }>("SELECT status FROM visits WHERE id=?", visitId).status).toBe("INCOMPLETE");
    expect(flag(visitId, "before_facade")).toBe(1);
  });
});

describe("Visita duplicada", () => {
  /**
   * A primeira Visita (A) ficou aberta e a rotina das 03:00 a encerrou como esquecida; a segunda (B) do mesmo PDV e dia foi iniciada e completada;
   * só então chega o encerramento de A, feito antes do corte. Duas Visitas completas do mesmo dia não podem coexistir.
   */
  async function secondCompletedBeforeFirstArrives() {
    const day = noonLocal(2);
    const a = uuid();
    const b = uuid();
    await send([item("journey-start", uuid(), {}, at(day)), visitStart(a, at(day, 5))]);
    expect((await closeForgottenVisits(world.d1, "c1", new Date())).closed).toBe(1);
    // As duas Visitas têm fachada: sem ela o encerramento é recusado antes de chegar à conferência de duplicada.
    expect((await send([facade(a, at(day, 6)).record])).map((result) => result.outcome)).toEqual(["accepted"]);
    const completed = await send([visitStart(b, at(day, 60)), facade(b, at(day, 61)).record, finish(b, at(day, 90))]);
    expect(completed.map((result) => result.outcome)).toEqual(["accepted", "accepted", "accepted"]);
    return { day, a, b };
  }

  it("o encerramento da segunda Visita completa do dia é recusado, com cópia, e a que ficou recebe a marca para o Admin", async () => {
    const { day, a, b } = await secondCompletedBeforeFirstArrives();
    const closing = finish(a, at(day, 30));
    const [refused] = await send([closing]);
    expect(refused).toMatchObject({ id: closing.id, outcome: "refused", code: "duplicate_visit" });
    expect(row<{ status: string }>("SELECT status FROM visits WHERE id=?", a).status).toBe("INCOMPLETE");
    expect(row<{ status: string }>("SELECT status FROM visits WHERE id=?", b).status).toBe("COMPLETED");
    expect(count("SELECT COUNT(*) AS n FROM queue_refusals WHERE id=?", closing.id)).toBe(1);
    expect(flag(b, "duplicate_visit")).toBe(1);
    expect(row<{ audience: string }>("SELECT audience FROM visit_review_flags WHERE visit_id=? AND reason='duplicate_visit'", b).audience).toBe("ADMIN");
  });

  it("outra tentativa não duplica a marca e a Visita que ficou não muda", async () => {
    const { day, a, b } = await secondCompletedBeforeFirstArrives();
    const before = row("SELECT status,completed_at,closing_record_id FROM visits WHERE id=?", b);
    await send([finish(a, at(day, 30))]);
    await send([finish(a, at(day, 35))]);
    expect(flag(b, "duplicate_visit")).toBe(1);
    expect(row("SELECT status,completed_at,closing_record_id FROM visits WHERE id=?", b)).toEqual(before);
  });

  it("o início de uma segunda Visita do mesmo PDV no dia já é recusado quando a primeira está completa", async () => {
    const day = noonLocal(2);
    const first = uuid();
    const second = uuid();
    const results = await send([item("journey-start", uuid(), {}, at(day)), visitStart(first, at(day, 5)), facade(first, at(day, 6)).record, finish(first, at(day, 30)), visitStart(second, at(day, 60))]);
    expect(results[4]).toMatchObject({ outcome: "refused", message: "Esse PDV já foi concluído hoje" });
  });

  it("o mesmo PDV em outro dia não é duplicada", async () => {
    const dayOne = noonLocal(3);
    const dayTwo = noonLocal(2);
    const journeyOne = uuid();
    const first = uuid();
    const second = uuid();
    const results = await send([
      item("journey-start", journeyOne, {}, at(dayOne)), visitStart(first, at(dayOne, 5)), facade(first, at(dayOne, 6)).record, finish(first, at(dayOne, 30)), item("journey-finish", journeyOne, {}, at(dayOne, 600)),
      item("journey-start", uuid(), {}, at(dayTwo)), visitStart(second, at(dayTwo, 5)), facade(second, at(dayTwo, 6)).record, finish(second, at(dayTwo, 30)),
    ]);
    expect(results.map((result) => result.outcome)).toEqual(Array(9).fill("accepted"));
    expect(count("SELECT COUNT(*) AS n FROM visits WHERE promoter_id='p1' AND status='COMPLETED'")).toBe(2);
    expect(flag(first, "duplicate_visit")).toBe(0);
  });
});

describe("registro anterior à fachada", () => {
  async function checklistVisit(day: Date) {
    expect((await world.request("a1", "PUT", "/checklist/draft", { items: [{ label: "Observação sobre a gôndola", required: true, active: true, answerType: "text" }] })).status).toBe(200);
    expect((await world.request("a1", "PATCH", "/checklist/draft/publish", {})).status).toBe(200);
    const visitId = uuid();
    await send([item("journey-start", uuid(), {}, at(day)), visitStart(visitId, at(day, 1))]);
    const [itemId] = await world.itemIds(visitId);
    return { visitId, itemId: itemId as string };
  }

  it("a resposta feita antes da fachada é aceita e a Visita encerrada fica marcada", async () => {
    const day = noonLocal(2);
    const { visitId, itemId } = await checklistVisit(day);
    const photo = facade(visitId, at(day, 20));
    const answer = item("checklist-answer", visitId, { itemId, answer: "Gôndola cheia" }, at(day, 10));
    const results = await send([answer, photo.record, finish(visitId, at(day, 40))]);
    expect(results.map((result) => result.outcome)).toEqual(["accepted", "accepted", "accepted"]);
    expect(row<{ status: string }>("SELECT status FROM visits WHERE id=?", visitId).status).toBe("COMPLETED");
    expect(flag(visitId, "before_facade")).toBe(1);
  });

  it("com a fachada primeiro, a Visita não é marcada", async () => {
    const day = noonLocal(2);
    const { visitId, itemId } = await checklistVisit(day);
    const photo = facade(visitId, at(day, 5));
    const results = await send([photo.record, item("checklist-answer", visitId, { itemId, answer: "Gôndola cheia" }, at(day, 10)), finish(visitId, at(day, 40))]);
    expect(results.map((result) => result.outcome)).toEqual(["accepted", "accepted", "accepted"]);
    expect(flag(visitId, "before_facade")).toBe(0);
  });

  it("a resposta removida antes de a Visita encerrar não marca a Visita", async () => {
    const day = noonLocal(2);
    const { visitId, itemId } = await checklistVisit(day);
    const answer = item("checklist-answer", visitId, { itemId, answer: "Gôndola cheia" }, at(day, 10));
    const photo = facade(visitId, at(day, 20));
    // Refazer a resposta depois da fachada troca a anterior (que sai com `record_removed`): só a nova, posterior à fachada, vale.
    const redo = item("checklist-answer", visitId, { itemId, answer: "Gôndola refeita" }, at(day, 25));
    await send([answer, photo.record, redo, finish(visitId, at(day, 40))]);
    expect(flag(visitId, "before_facade")).toBe(0);
  });

  it("a foto de um item feita antes da fachada entra pelo lote, mas o envio direto continua exigindo a fachada primeiro", async () => {
    const day = noonLocal(2);
    await world.publishChecklist([{ label: "Exposição", required: true, minPhotos: 1, maxPhotos: 1 }]);
    const visitId = uuid();
    await send([item("journey-start", uuid(), {}, at(day)), visitStart(visitId, at(day, 1))]);
    const [itemId] = await world.itemIds(visitId);
    const { body } = world.photoRecordBody({ kind: "checklist", checklistItemId: itemId as string });
    const record = item("photo", visitId, { photoKind: "checklist", checklistItemId: itemId, sha256: body.sha256, byteSize: body.byteSize, capturedAtClient: at(day, 10).rawAt.toISOString() }, at(day, 10));
    expect(await send([record])).toEqual([{ id: record.id, outcome: "accepted" }]);
    const direct = await world.upload("p1", visitId, { kind: "checklist", checklistItemId: itemId as string });
    expect(direct.status).toBe(409);
    expect((await world.json<{ code: string }>(direct)).code).toBe("facade_required");
  });
});
