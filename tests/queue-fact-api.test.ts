import { beforeEach, describe, expect, it } from "vitest";
import { localDateInTimeZone } from "../src/visit-domain";
import app from "../src/index";
import { createWorld, makeJpeg, sha256, type TestWorld } from "./photo-fixture";

/**
 * Jornada e Visita julgadas pelo instante do fato (spec fila-offline, tarefa 06): o início e o fim chegam pelo lote com UUID próprio, o servidor
 * grava o instante corrigido, o bruto e o de recebimento, e o reenvio do mesmo UUID devolve o original.
 */
let world: TestWorld;
const TIME_ZONE = "America/Sao_Paulo";
const MINUTE = 60_000;
const uuid = () => crypto.randomUUID();
const dbTime = (date: Date) => date.toISOString().replace("T", " ").slice(0, 19);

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

/** Meio-dia local (15:00 UTC) de `daysAgo` dias atrás: longe de qualquer virada de dia, em qualquer fuso do teste. */
const noonLocal = (daysAgo: number) => { const date = new Date(); date.setUTCDate(date.getUTCDate() - daysAgo); date.setUTCHours(15, 0, 0, 0); return date; };

type Fact = { rawAt: Date; correctedAt?: Date | null };
type Item = { id: string; kind: string; visitId: string; payload: Record<string, unknown>; at: Fact };
const at = (base: Date, plusMinutes = 0): Fact => ({ rawAt: new Date(base.getTime() + plusMinutes * MINUTE), correctedAt: new Date(base.getTime() + plusMinutes * MINUTE + 1000) });
const item = (kind: string, visitId: string, payload: Record<string, unknown>, fact: Fact, id = uuid()): Item => ({ id, kind, visitId, payload, at: fact });
const wire = (entry: Item) => ({
  id: entry.id, kind: entry.kind, visitId: entry.visitId, payload: entry.payload, formatVersion: 1,
  rawAt: entry.at.rawAt.toISOString(), correctedAt: entry.at.correctedAt ? entry.at.correctedAt.toISOString() : null,
});
type Results = { results: Array<{ id: string; outcome: string; code?: string; message?: string }> };
const send = async (records: Item[], user = "p1") => {
  const response = await world.request(user, "POST", "/queue/batch", { records: records.map(wire) });
  expect(response.status).toBe(200);
  return (await world.json<Results>(response)).results;
};
const row = <T = Record<string, unknown>>(sql: string, ...args: string[]) => world.sqlite.prepare(sql).get(...args) as T;
const count = (sql: string, ...args: string[]) => (world.sqlite.prepare(sql).get(...args) as { n: number }).n;

const journeyStart = (journeyId: string, fact: Fact) => item("journey-start", journeyId, {}, fact);
const journeyFinish = (journeyId: string, fact: Fact) => item("journey-finish", journeyId, {}, fact);
const visitStart = (visitId: string, fact: Fact) => item("visit-start", visitId, { pdvId: world.pdvId, justification: "Visita fora da sequência para teste" }, fact);
const visitFinish = (visitId: string, fact: Fact, noProductsFound = true) => item("finish", visitId, { boxesGenerated: 0, noProductsFound }, fact);
/** Foto da fachada pelo lote: o encerramento só vale com ela, com ou sem checklist. */
const facade = (visitId: string, fact: Fact): Item => {
  const bytes = makeJpeg(4096, 41);
  return item("photo", visitId, { photoKind: "facade", checklistItemId: null, sha256: sha256(bytes), byteSize: bytes.length, capturedAtClient: fact.rawAt.toISOString() }, fact);
};

describe("início de Jornada pelo lote", () => {
  it("grava a Jornada com o UUID do aparelho e o instante do fato, não o da chegada", async () => {
    const day = noonLocal(1);
    const journeyId = uuid();
    const start = journeyStart(journeyId, at(day));
    expect(await send([start])).toEqual([{ id: start.id, outcome: "accepted" }]);
    const saved = row("SELECT id,promoter_id,local_date,time_zone,started_at,started_raw_at,started_received_at,start_clock_marks FROM journeys WHERE id=?", journeyId);
    expect(saved).toMatchObject({ id: journeyId, promoter_id: "p1", local_date: localDateInTimeZone(day, TIME_ZONE), time_zone: TIME_ZONE });
    expect(saved).toMatchObject({ started_at: dbTime(new Date(day.getTime() + 1000)), started_raw_at: dbTime(day), start_clock_marks: null });
    expect(Math.abs(Date.parse(`${(saved as { started_received_at: string }).started_received_at}Z`) - Date.now())).toBeLessThan(MINUTE);
  });

  it("reenviar o mesmo UUID devolve duplicado e não cria outra Jornada", async () => {
    const journeyId = uuid();
    const start = journeyStart(journeyId, at(noonLocal(1)));
    await send([start]);
    expect(await send([start])).toEqual([{ id: start.id, outcome: "duplicate" }]);
    expect(count("SELECT COUNT(*) AS n FROM journeys WHERE promoter_id='p1'")).toBe(1);
  });

  it("o reenvio continua duplicado depois de a Jornada ter sido encerrada", async () => {
    const day = noonLocal(1);
    const journeyId = uuid();
    const start = journeyStart(journeyId, at(day));
    await send([start, journeyFinish(journeyId, at(day, 480))]);
    expect(await send([start])).toEqual([{ id: start.id, outcome: "duplicate" }]);
    expect(count("SELECT COUNT(*) AS n FROM journeys WHERE promoter_id='p1'")).toBe(1);
  });

  it("outra Jornada aberta, de outro UUID, recusa o início com o motivo, sem trocar nem apagar a aberta", async () => {
    const open = uuid();
    await send([journeyStart(open, at(noonLocal(1)))]);
    const other = journeyStart(uuid(), at(noonLocal(0)));
    const [result] = await send([other]);
    expect(result).toMatchObject({ id: other.id, outcome: "refused", code: "journey_already_open" });
    expect(count("SELECT COUNT(*) AS n FROM journeys WHERE promoter_id='p1'")).toBe(1);
    expect(row<{ id: string }>("SELECT id FROM journeys WHERE promoter_id='p1'").id).toBe(open);
  });

  it("um UUID que já é de outro Promotor é recusado e a Jornada dele não muda", async () => {
    const journeyId = uuid();
    await send([journeyStart(journeyId, at(noonLocal(1)))], "p1");
    const [result] = await send([journeyStart(journeyId, at(noonLocal(1)))], "p2");
    expect(result).toMatchObject({ outcome: "refused" });
    expect(count("SELECT COUNT(*) AS n FROM journeys WHERE id=? AND promoter_id='p1'", journeyId)).toBe(1);
    expect(count("SELECT COUNT(*) AS n FROM journeys WHERE promoter_id='p2'")).toBe(0);
  });
});

describe("dia local pelo fuso da Região", () => {
  it("23:30 e 00:10 locais, que cruzam a meia-noite UTC, caem no dia local certo", async () => {
    const noon = noonLocal(2);
    const lateNight = new Date(noon.getTime() + 11.5 * 60 * MINUTE); // 23:30 local, já no dia seguinte em UTC
    const justAfter = new Date(noon.getTime() + (12 * 60 + 10) * MINUTE); // 00:10 local do dia seguinte
    const first = uuid();
    await send([journeyStart(first, { rawAt: lateNight, correctedAt: lateNight }), journeyFinish(first, { rawAt: lateNight, correctedAt: lateNight })]);
    expect(row<{ local_date: string }>("SELECT local_date FROM journeys WHERE id=?", first).local_date).toBe(localDateInTimeZone(noon, TIME_ZONE));
    expect(localDateInTimeZone(noon, TIME_ZONE)).not.toBe(lateNight.toISOString().slice(0, 10));
    const second = uuid();
    await send([journeyStart(second, { rawAt: justAfter, correctedAt: justAfter })]);
    expect(row<{ local_date: string }>("SELECT local_date FROM journeys WHERE id=?", second).local_date).toBe(localDateInTimeZone(justAfter, TIME_ZONE));
    expect(localDateInTimeZone(justAfter, TIME_ZONE)).not.toBe(localDateInTimeZone(noon, TIME_ZONE));
  });
});

describe("reenvio e envios simultâneos do mesmo registro", () => {
  it("o reenvio de um início já aceito é duplicado mesmo que um termo novo tenha sido publicado ou a Região desativada depois", async () => {
    const start = journeyStart(uuid(), at(noonLocal(1)));
    await send([start]);
    // Termo novo publicado (o Promotor ainda não aceitou) e Região desativada: um início novo seria recusado, o reenvio do aceito não.
    world.sqlite.exec("INSERT INTO consent_terms(id,company_id,version_number,title,body,published_by) VALUES ('term-2','c1',2,'Termo novo','Texto novo do termo.','Teste'); UPDATE regions SET active=0;");
    expect(await send([start])).toEqual([{ id: start.id, outcome: "duplicate" }]);
  });

  it("dois envios simultâneos do mesmo início de Jornada nunca viram recusa", async () => {
    const start = journeyStart(uuid(), at(noonLocal(1)));
    const [a, b] = await Promise.all([send([start]), send([start])]);
    expect([a[0].outcome, b[0].outcome].every((outcome) => outcome === "accepted" || outcome === "duplicate")).toBe(true);
    expect(count("SELECT COUNT(*) AS n FROM journeys WHERE promoter_id='p1'")).toBe(1);
  });

  it("dois envios simultâneos do mesmo início de Visita e do mesmo encerramento de Jornada nunca viram recusa", async () => {
    const day = noonLocal(1);
    const journeyId = uuid(), visitId = uuid();
    const start = visitStart(visitId, at(day, 10));
    await send([journeyStart(journeyId, at(day))]);
    const [a, b] = await Promise.all([send([start]), send([start])]);
    expect([a[0].outcome, b[0].outcome].every((outcome) => outcome === "accepted" || outcome === "duplicate")).toBe(true);
    expect(count("SELECT COUNT(*) AS n FROM visits WHERE promoter_id='p1'")).toBe(1);
    await send([facade(visitId, at(day, 20)), visitFinish(visitId, at(day, 30))]);
    const finish = journeyFinish(journeyId, at(day, 40));
    const [c, d] = await Promise.all([send([finish]), send([finish])]);
    expect([c[0].outcome, d[0].outcome].every((outcome) => outcome === "accepted" || outcome === "duplicate")).toBe(true);
  });
});

describe("um dia inteiro feito sem sinal e enviado depois", () => {
  it("Jornada, Visita, registro e encerramentos chegam com os horários de ontem", async () => {
    const day = noonLocal(1);
    const journeyId = uuid(), visitId = uuid();
    const form = item("form-record", visitId, { kind: "validity", productId: "prod-1", expirationDate: "2027-01-10", quantity: 3, extras: {} }, at(day, 20));
    const results = await send([
      journeyStart(journeyId, at(day)), visitStart(visitId, at(day, 10)), facade(visitId, at(day, 15)), form, visitFinish(visitId, at(day, 30), false), journeyFinish(journeyId, at(day, 40)),
    ]);
    expect(results.map((result) => result.outcome)).toEqual(["accepted", "accepted", "accepted", "accepted", "accepted", "accepted"]);

    const plus = (minutes: number) => dbTime(new Date(day.getTime() + minutes * MINUTE + 1000));
    const localDate = localDateInTimeZone(day, TIME_ZONE);
    expect(row("SELECT started_at,ended_at,local_date FROM journeys WHERE id=?", journeyId)).toEqual({ started_at: plus(0), ended_at: plus(40), local_date: localDate });
    expect(row("SELECT id,journey_id,pdv_id,status,started_at,completed_at,local_date,time_zone FROM visits WHERE id=?", visitId))
      .toEqual({ id: visitId, journey_id: journeyId, pdv_id: world.pdvId, status: "COMPLETED", started_at: plus(10), completed_at: plus(30), local_date: localDate, time_zone: TIME_ZONE });
    expect(row<{ happened_at: string }>("SELECT happened_at FROM visit_events WHERE visit_id=? AND event_type='validity_recorded'", visitId).happened_at)
      .toBe(new Date(day.getTime() + 20 * MINUTE + 1000).toISOString());
    expect(row("SELECT completed_raw_at,end_clock_marks FROM visits WHERE id=?", visitId)).toEqual({ completed_raw_at: dbTime(new Date(day.getTime() + 30 * MINUTE)), end_clock_marks: null });
  });

  it("reenviar o dia inteiro não duplica nada", async () => {
    const day = noonLocal(1);
    const journeyId = uuid(), visitId = uuid();
    const records = [journeyStart(journeyId, at(day)), visitStart(visitId, at(day, 10)), facade(visitId, at(day, 20)), visitFinish(visitId, at(day, 30)), journeyFinish(journeyId, at(day, 40))];
    await send(records);
    expect((await send(records)).map((result) => result.outcome)).toEqual(["duplicate", "duplicate", "duplicate", "duplicate", "duplicate"]);
    expect(count("SELECT COUNT(*) AS n FROM journeys WHERE promoter_id='p1'")).toBe(1);
    expect(count("SELECT COUNT(*) AS n FROM visits WHERE promoter_id='p1'")).toBe(1);
  });

  it("encerrar de novo com outro UUID uma Jornada já encerrada é recusado e o fim original fica", async () => {
    const day = noonLocal(1);
    const journeyId = uuid();
    await send([journeyStart(journeyId, at(day)), journeyFinish(journeyId, at(day, 40))]);
    const [result] = await send([journeyFinish(journeyId, at(day, 90))]);
    expect(result).toMatchObject({ outcome: "refused" });
    expect(row<{ ended_at: string }>("SELECT ended_at FROM journeys WHERE id=?", journeyId).ended_at).toBe(dbTime(new Date(day.getTime() + 40 * MINUTE + 1000)));
  });

  it("a Visita iniciada no instante de ontem vale mesmo que hoje seja outro dia local", async () => {
    const day = noonLocal(1);
    const journeyId = uuid(), visitId = uuid();
    const [, visit] = await send([journeyStart(journeyId, at(day)), visitStart(visitId, at(day, 10))]);
    expect(visit).toEqual({ id: expect.any(String), outcome: "accepted" });
    expect(row<{ status: string }>("SELECT status FROM visits WHERE id=?", visitId).status).toBe("IN_PROGRESS");
  });

  it("reenviar o início da Visita devolve duplicado; UUID de Visita de outro Promotor é recusado", async () => {
    const day = noonLocal(1);
    const journeyId = uuid(), visitId = uuid();
    const start = visitStart(visitId, at(day, 10));
    await send([journeyStart(journeyId, at(day)), start]);
    expect(await send([start])).toEqual([{ id: start.id, outcome: "duplicate" }]);
    expect(count("SELECT COUNT(*) AS n FROM visits WHERE id=?", visitId)).toBe(1);
    await send([journeyStart(uuid(), at(day))], "p2");
    const [taken] = await send([visitStart(visitId, at(day, 11))], "p2");
    expect(taken).toMatchObject({ outcome: "refused" });
    expect(count("SELECT COUNT(*) AS n FROM visits WHERE id=? AND promoter_id='p1'", visitId)).toBe(1);
  });
});

describe("marcas do relógio: aceitas, nunca recusadas", () => {
  it("envio com mais de dois dias de atraso é aceito e marcado como atrasado", async () => {
    const day = noonLocal(3);
    const journeyId = uuid(), visitId = uuid();
    const results = await send([journeyStart(journeyId, at(day)), visitStart(visitId, at(day, 10)), facade(visitId, at(day, 20)), visitFinish(visitId, at(day, 30))]);
    expect(results.map((result) => result.outcome)).toEqual(["accepted", "accepted", "accepted", "accepted"]);
    expect(row<{ start_clock_marks: string }>("SELECT start_clock_marks FROM journeys WHERE id=?", journeyId).start_clock_marks).toBe('["late"]');
    expect(row("SELECT start_clock_marks,end_clock_marks FROM visits WHERE id=?", visitId)).toEqual({ start_clock_marks: '["late"]', end_clock_marks: '["late"]' });
  });

  it("instante no futuro é aceito e marcado", async () => {
    const future = new Date(Date.now() + 3 * 3_600_000);
    const journeyId = uuid();
    const [result] = await send([journeyStart(journeyId, { rawAt: future, correctedAt: future })]);
    expect(result).toMatchObject({ outcome: "accepted" });
    expect(row<{ start_clock_marks: string }>("SELECT start_clock_marks FROM journeys WHERE id=?", journeyId).start_clock_marks).toBe('["future"]');
    // O fato no futuro é contido na chegada: o dia da Jornada não vira amanhã, e o bruto fica como veio.
    const saved = row<{ started_at: string; started_raw_at: string; local_date: string }>("SELECT started_at,started_raw_at,local_date FROM journeys WHERE id=?", journeyId);
    expect(Math.abs(Date.parse(`${saved.started_at}Z`) - Date.now())).toBeLessThan(MINUTE);
    expect(saved.started_raw_at).toBe(dbTime(future));
    expect(saved.local_date).toBe(localDateInTimeZone(new Date(), TIME_ZONE));
  });

  it("instante fora de 2020 a 2100 é recusado como registro inválido, sem criar nada", async () => {
    const absurd = journeyStart(uuid(), { rawAt: new Date("9999-12-31T23:59:59.000Z") });
    expect((await send([absurd]))[0]).toMatchObject({ id: absurd.id, outcome: "refused" });
    const old = journeyStart(uuid(), { rawAt: new Date("1999-01-01T00:00:00.000Z") });
    expect((await send([old]))[0]).toMatchObject({ id: old.id, outcome: "refused" });
    expect(count("SELECT COUNT(*) AS n FROM journeys WHERE promoter_id='p1'")).toBe(0);
  });

  it("relógio do aparelho muito errado (corrigido longe do bruto) é aceito e marcado", async () => {
    const day = noonLocal(1);
    const journeyId = uuid();
    const [result] = await send([journeyStart(journeyId, { rawAt: day, correctedAt: new Date(day.getTime() + 3_600_000) })]);
    expect(result).toMatchObject({ outcome: "accepted" });
    expect(row<{ start_clock_marks: string }>("SELECT start_clock_marks FROM journeys WHERE id=?", journeyId).start_clock_marks).toBe('["divergent"]');
  });

  it("encerramento com instante antes do início fica no início, sem duração negativa", async () => {
    const day = noonLocal(1);
    const journeyId = uuid(), visitId = uuid();
    await send([journeyStart(journeyId, at(day)), visitStart(visitId, at(day, 10)), facade(visitId, at(day, 11)), visitFinish(visitId, at(day, 5))]);
    const saved = row<{ started_at: string; completed_at: string }>("SELECT started_at,completed_at FROM visits WHERE id=?", visitId);
    expect(saved.completed_at).toBe(saved.started_at);
  });
});

describe("pedido direto não escolhe o próprio horário", () => {
  it("cabeçalhos de instante do fato mandados por fora são ignorados: vale a chegada", async () => {
    const forged = noonLocal(5).toISOString();
    const response = await app.request("http://localhost/api/journeys", {
      method: "POST",
      headers: { cookie: "session=token-p1", "content-type": "application/json", "x-fact-secret": "palpite", "x-fact-raw-at": forged, "x-fact-corrected-at": forged },
      body: JSON.stringify({}),
    }, world.env);
    expect(response.status).toBe(201);
    const saved = row<{ started_at: string; start_clock_marks: string | null }>("SELECT started_at,start_clock_marks FROM journeys WHERE promoter_id='p1'");
    expect(Math.abs(Date.parse(`${saved.started_at}Z`) - Date.now())).toBeLessThan(MINUTE);
    expect(saved.start_clock_marks).toBeNull();
  });

  it("os cabeçalhos mandados no próprio pedido do lote também não valem: quem decide é o registro", async () => {
    const day = noonLocal(1);
    const forged = noonLocal(9).toISOString();
    const journeyId = uuid();
    const entry = journeyStart(journeyId, at(day));
    const response = await app.request("http://localhost/api/queue/batch", {
      method: "POST",
      headers: { cookie: "session=token-p1", "content-type": "application/json", "x-fact-raw-at": forged, "x-fact-corrected-at": forged },
      body: JSON.stringify({ records: [wire(entry)] }),
    }, world.env);
    expect(response.status).toBe(200);
    expect(row<{ started_at: string }>("SELECT started_at FROM journeys WHERE id=?", journeyId).started_at).toBe(dbTime(new Date(day.getTime() + 1000)));
  });
});
