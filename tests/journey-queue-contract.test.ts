import { beforeEach, describe, expect, it } from "vitest";
import { buildRecord, type QueueKind, type QueueRecord } from "../src/offline-queue";
import { planResults, readResults, selectForBatch, toWireRecord } from "../src/queue-send-rules";
import { createWorld, makeJpeg, sha256, type TestWorld } from "./photo-fixture";

/**
 * Contrato entre o registro que o app monta e o servidor (ticket 06 da fila offline, parte 4): início e fim da Jornada feitos no aparelho
 * (`buildRecord`, `toWireRecord`) são aceitos pelo lote, reenviar não duplica, e a resposta do servidor leva o app a tirar da fila o que chegou
 * e a guardar com o motivo o que foi recusado.
 */
let world: TestWorld;
beforeEach(async () => {
  world = await createWorld();
  world.sqlite.exec(`
    DELETE FROM journeys WHERE promoter_id IN ('p1','p2');
    INSERT INTO consent_terms(id,company_id,version_number,title,body,published_by) VALUES ('term-1','c1',1,'Termo de teste','Texto de teste do termo.','Teste');
    INSERT INTO consent_acceptances(id,company_id,user_id,term_id,version_number) VALUES ('ca-p1','c1','p1','term-1',1),('ca-p2','c1','p2','term-1',1);
  `);
});

const uuid = () => crypto.randomUUID();
let order = 0;
const made = (kind: QueueKind, journeyId: string, payload: Record<string, unknown>, now = new Date()): QueueRecord => {
  order += 1;
  return buildRecord({ id: uuid(), userId: "p1", visitId: journeyId, kind, label: "Jornada", payload, sequence: order, order, now, offset: null });
};
type Response = { results: Array<{ id: string; outcome: string; code?: string; message?: string }> };
const post = async (records: QueueRecord[]) => {
  const response = await world.request("p1", "POST", "/queue/batch", { records: records.map(toWireRecord) });
  expect(response.status).toBe(200);
  return world.json<Response>(response);
};
const journeyRow = (id: string) => world.sqlite.prepare("SELECT id,local_date,started_latitude,ended_at,ended_record_id FROM journeys WHERE id=?").get(id) as
  { id: string; local_date: string; started_latitude: number | null; ended_at: string | null; ended_record_id: string | null } | undefined;
const journeyCount = () => (world.sqlite.prepare("SELECT COUNT(*) AS n FROM journeys WHERE promoter_id='p1'").get() as { n: number }).n;

describe("início e fim da Jornada pela fila", () => {
  it("o início feito no aparelho cria a Jornada com o UUID do aparelho e a posição lida; reenviar devolve a mesma", async () => {
    const journeyId = uuid();
    const start = made("journey-start", journeyId, { latitude: -22.9, longitude: -47.06, accuracy: 20 });
    expect((await post([start])).results).toEqual([{ id: start.id, outcome: "accepted" }]);
    expect(journeyRow(journeyId)).toMatchObject({ id: journeyId, started_latitude: -22.9, ended_at: null });

    expect((await post([start])).results).toEqual([{ id: start.id, outcome: "duplicate" }]);
    // Outro registro com o mesmo UUID de Jornada (o app repetiu o fato): a Jornada continua uma só.
    const again = made("journey-start", journeyId, {});
    expect((await post([again])).results[0].outcome).toBe("duplicate");
    expect(journeyCount()).toBe(1);
  });

  it("início sem posição (sem permissão de localização) abre a Jornada sem coordenadas", async () => {
    const journeyId = uuid();
    const start = made("journey-start", journeyId, {});
    expect((await post([start])).results[0].outcome).toBe("accepted");
    expect(journeyRow(journeyId)?.started_latitude).toBeNull();
  });

  it("início e fim no mesmo lote, na ordem da fila: a Jornada abre e fecha com o instante do fato", async () => {
    const journeyId = uuid();
    const day = new Date(Date.now() - 2 * 3_600_000);
    const start = made("journey-start", journeyId, {}, day);
    const finish = made("journey-finish", journeyId, { latitude: -22.9, longitude: -47.06, accuracy: 15 }, new Date(day.getTime() + 600_000));
    expect((await post([start, finish])).results.map((result) => result.outcome)).toEqual(["accepted", "accepted"]);
    expect(journeyRow(journeyId)).toMatchObject({ ended_record_id: finish.id });
    expect(journeyRow(journeyId)?.ended_at).not.toBeNull();
    // Reenviar o fim devolve duplicado, não "Jornada já encerrada".
    expect((await post([finish])).results).toEqual([{ id: finish.id, outcome: "duplicate" }]);
  });

  it("a resposta do servidor faz o app tirar da fila o que chegou (aceito ou duplicado)", async () => {
    const journeyId = uuid();
    const start = made("journey-start", journeyId, {});
    const finish = made("journey-finish", journeyId, {});
    const chunk = selectForBatch([finish, start], new Set()).batch;
    expect(chunk.map((record) => record.kind)).toEqual(["journey-start", "journey-finish"]);
    const plan = planResults(chunk, readResults(await post(chunk)), { now: new Date() });
    expect(plan.changes).toEqual([{ id: start.id, remove: true }, { id: finish.id, remove: true }]);
    expect(plan.stop).toBeNull();
    const replay = planResults(chunk, readResults(await post(chunk)), { now: new Date() });
    expect(replay.already).toBe(2);
    expect(replay.changes.every((change) => "remove" in change)).toBe(true);
  });

  it("início recusado (outra Jornada aberta) fica na fila como recusado, com o motivo, e não some", async () => {
    const first = made("journey-start", uuid(), {});
    expect((await post([first])).results[0].outcome).toBe("accepted");
    const second = made("journey-start", uuid(), {});
    const response = await post([second]);
    expect(response.results[0]).toMatchObject({ id: second.id, outcome: "refused", code: "journey_already_open" });
    const plan = planResults([second], readResults(response), { now: new Date() });
    expect(plan.changes).toEqual([{ id: second.id, patch: { state: "rejected", error: expect.stringContaining("outra Jornada aberta") } }]);
    expect(plan.rejected).toBe(1);
  });

  it("fim feito direto (resposta perdida) e depois guardado com o mesmo id de registro: o reenvio é duplicado, não recusado", async () => {
    const journeyId = uuid();
    expect((await post([made("journey-start", journeyId, {})])).results[0].outcome).toBe("accepted");
    const recordId = uuid();
    const direct = await world.request("p1", "PATCH", `/journeys/${journeyId}/finish`, {}, { "x-queue-record-id": recordId });
    expect(direct.status).toBe(200);
    const queued = buildRecord({ id: recordId, userId: "p1", visitId: journeyId, kind: "journey-finish", label: "Fim da Jornada", payload: {}, sequence: 99, order: 99, now: new Date(), offset: null });
    expect((await post([queued])).results).toEqual([{ id: recordId, outcome: "duplicate" }]);
  });

  it("dia inteiro feito no aparelho: início da Jornada, Visita com justificativa e encerramento no mesmo lote, na ordem da fila", async () => {
    const journeyId = uuid();
    const visitId = uuid();
    const day = new Date(Date.now() - 3_600_000);
    const at = (minutes: number) => new Date(day.getTime() + minutes * 60_000);
    const bytes = makeJpeg(4096, 51);
    const records = [
      made("journey-start", journeyId, {}, day),
      made("visit-start", visitId, { pdvId: world.pdvId, justification: "PDV fora da Rota, pedido da coordenação.", packageId: null }, at(5)),
      // A fachada abre e fecha a Visita: sem ela o encerramento é recusado.
      made("photo", visitId, { photoKind: "facade", checklistItemId: null, sha256: sha256(bytes), byteSize: bytes.length, capturedAtClient: at(10).toISOString() }, at(10)),
      made("finish", visitId, { boxesGenerated: 2, noProductsFound: true, allAvailable: false }, at(30)),
    ];
    expect((await post(records)).results.map((result) => result.outcome)).toEqual(["accepted", "accepted", "accepted", "accepted"]);
    const row = world.sqlite.prepare("SELECT status,journey_id,sequence_justification,boxes_generated FROM visits WHERE id=?").get(visitId) as { status: string; journey_id: string; sequence_justification: string; boxes_generated: number };
    expect(row).toMatchObject({ status: "COMPLETED", journey_id: journeyId, boxes_generated: 2 });
    expect(row.sequence_justification).toContain("pedido da coordenação");
    // O reenvio do lote inteiro não cria Visita nova nem encerra de novo.
    expect((await post(records)).results.map((result) => result.outcome)).toEqual(["duplicate", "duplicate", "duplicate", "duplicate"]);
    expect((world.sqlite.prepare("SELECT COUNT(*) AS n FROM visits WHERE promoter_id='p1'").get() as { n: number }).n).toBe(1);
  });

  it("segunda Visita aberta ao mesmo tempo é recusada: por isso o app guarda a próxima na fila, atrás do encerramento da anterior", async () => {
    await post([made("journey-start", uuid(), {})]);
    const justification = "PDV fora da Rota, pedido da coordenação.";
    const first = made("visit-start", uuid(), { pdvId: world.pdvId, justification, packageId: null });
    expect((await post([first])).results[0].outcome).toBe("accepted");
    const second = made("visit-start", uuid(), { pdvId: world.pdvId, justification, packageId: null });
    expect((await post([second])).results[0]).toMatchObject({ outcome: "refused", message: expect.stringContaining("visita em andamento") });
  });

  it("Visita fora da rota sem justificativa é recusada com o motivo, e o app a guarda como recusada (o aparelho decide antes, mas o servidor confere)", async () => {
    await post([made("journey-start", uuid(), {})]);
    const start = made("visit-start", uuid(), { pdvId: world.pdvId, justification: "", packageId: null });
    const response = await post([start]);
    expect(response.results[0]).toMatchObject({ id: start.id, outcome: "refused", code: "off_route" });
    const plan = planResults([start], readResults(response), { now: new Date() });
    expect(plan.changes).toEqual([{ id: start.id, patch: { state: "rejected", error: expect.stringContaining("justificativa") } }]);
  });

  it("fim de uma Jornada que o servidor não conhece é recusado com cópia, e o app guarda o motivo", async () => {
    const finish = made("journey-finish", uuid(), {});
    const response = await post([finish]);
    expect(response.results[0]).toMatchObject({ outcome: "refused", code: "journey_closed" });
    const plan = planResults([finish], readResults(response), { now: new Date() });
    expect(plan.changes[0]).toMatchObject({ id: finish.id, patch: { state: "rejected" } });
  });
});
