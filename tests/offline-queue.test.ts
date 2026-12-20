import { describe, expect, it } from "vitest";
import {
  QUEUE_FORMAT_VERSION, buildRecord, countToSend, discardRecord, orderQueue, placeRecord, readRecords, stampInstant,
  type ClockOffset, type QueueRecord,
} from "../src/offline-queue";

const NOW = new Date("2026-12-19T12:00:00.000Z");
const NO_OFFSET: ClockOffset | null = null;

let counter = 0;
const make = (overrides: Partial<Parameters<typeof buildRecord>[0]> = {}): QueueRecord => {
  counter += 1;
  return buildRecord({
    id: `00000000-0000-4000-8000-${String(counter).padStart(12, "0")}`, userId: "u1", visitId: "v1", kind: "form-record",
    label: "Validade · Leite 1 L", payload: { kind: "validity" }, sequence: counter, order: counter, now: NOW, offset: NO_OFFSET, ...overrides,
  });
};

describe("stampInstant (instante corrigido e bruto)", () => {
  it("sem contato com o servidor guarda só o bruto e marca que não há correção", () => {
    expect(stampInstant(NOW, null)).toEqual({ rawAt: "2026-12-19T12:00:00.000Z", correctedAt: null });
  });

  it("aplica a diferença medida no último contato ao instante bruto", () => {
    const offset: ClockOffset = { offsetMs: -3 * 60_000, measuredAt: "2026-12-19T11:00:00.000Z" };
    expect(stampInstant(NOW, offset)).toEqual({ rawAt: "2026-12-19T12:00:00.000Z", correctedAt: "2026-12-19T11:57:00.000Z" });
  });

  it("aceita diferença positiva (relógio do aparelho atrasado)", () => {
    const offset: ClockOffset = { offsetMs: 90_000, measuredAt: "2026-12-19T11:00:00.000Z" };
    expect(stampInstant(NOW, offset).correctedAt).toBe("2026-12-19T12:01:30.000Z");
  });
});

describe("buildRecord", () => {
  it("cria o registro no estado salvo no aparelho, com versão do formato, Visita, sequência e os dois instantes", () => {
    const record = make({ sequence: 3, order: 41 });
    expect(record).toMatchObject({ userId: "u1", visitId: "v1", kind: "form-record", state: "saved", sequence: 3, order: 41, formatVersion: QUEUE_FORMAT_VERSION, attempts: 0, rawAt: NOW.toISOString(), correctedAt: null });
  });

  it("o conteúdo do registro é uma cópia: mudar o original depois não muda a fila", () => {
    const payload = { kind: "validity", quantity: 2 };
    const record = make({ payload });
    payload.quantity = 99;
    expect(record.payload.quantity).toBe(2);
  });
});

describe("placeRecord", () => {
  it("coloca o registro novo ao final sem mexer nos outros", () => {
    const first = make();
    const { records, dropped } = placeRecord([first], make());
    expect(records).toHaveLength(2);
    expect(dropped).toEqual([]);
  });

  it("repetir o mesmo UUID troca o registro em vez de duplicar", () => {
    const first = make({ payload: { quantity: 1 } });
    const again = { ...first, payload: { quantity: 2 } };
    const { records } = placeRecord([first], again);
    expect(records).toHaveLength(1);
    expect(records[0].payload.quantity).toBe(2);
  });

  it("responder de novo o mesmo item do Checklist antes de enviar troca a resposta guardada", () => {
    const older = make({ kind: "checklist-answer", payload: { itemId: "i1", answer: true } });
    const other = make({ kind: "checklist-answer", payload: { itemId: "i2", answer: false } });
    const newer = make({ kind: "checklist-answer", payload: { itemId: "i1", answer: false } });
    const { records, dropped } = placeRecord([older, other], newer);
    expect(records.map((record) => record.id)).toEqual([other.id, newer.id]);
    expect(dropped).toEqual([older.id]);
  });

  it("encerrar e 'não consegui concluir' são exclusivos por Visita; outra Visita não é afetada", () => {
    const finish = make({ kind: "finish", payload: {} });
    const otherVisit = make({ kind: "finish", visitId: "v2", payload: {} });
    const incomplete = make({ kind: "incomplete", payload: { reason: "Loja fechada" } });
    const { records, dropped } = placeRecord([finish, otherVisit], incomplete);
    expect(records.map((record) => record.id).sort()).toEqual([otherVisit.id, incomplete.id].sort());
    expect(dropped).toEqual([finish.id]);
  });

  it("respostas sem identificador de item não se trocam entre si", () => {
    const first = make({ kind: "checklist-answer", payload: { answer: true } });
    const second = make({ kind: "checklist-answer", payload: { answer: false } });
    const { records, dropped } = placeRecord([first], second);
    expect(records).toHaveLength(2);
    expect(dropped).toEqual([]);
  });

  it("não troca um registro que já está sendo enviado", () => {
    const sending = { ...make({ kind: "checklist-answer", payload: { itemId: "i1", answer: true } }), state: "sending" as const };
    const newer = make({ kind: "checklist-answer", payload: { itemId: "i1", answer: false } });
    const { records, dropped } = placeRecord([sending], newer);
    expect(records).toHaveLength(2);
    expect(dropped).toEqual([]);
  });
});

describe("discardRecord (apagar e refazer)", () => {
  const removal = (target: QueueRecord) => make({ kind: "remove", visitId: target.visitId, payload: { targetId: target.id, targetKind: target.kind } });

  it("item ainda na fila (salvo no aparelho) sai antes do envio, sem registro de remoção", () => {
    const item = make();
    const { records, dropped } = discardRecord([item], item.id, removal);
    expect(records).toEqual([]);
    expect(dropped).toEqual([item.id]);
  });

  it("item recusado também sai sem registro de remoção, porque o servidor nunca o aceitou", () => {
    const item = { ...make(), state: "rejected" as const };
    expect(discardRecord([item], item.id, removal).records).toEqual([]);
  });

  it("item que já foi enviado fica e a fila cria um registro de remoção", () => {
    const sent = { ...make(), state: "confirmed" as const };
    const { records, dropped } = discardRecord([sent], sent.id, removal);
    expect(dropped).toEqual([]);
    expect(records).toHaveLength(2);
    expect(records[1]).toMatchObject({ kind: "remove", state: "saved", payload: { targetId: sent.id, targetKind: "form-record" } });
  });

  it("item em envio também ganha remoção, pois pode já ter chegado ao servidor", () => {
    const sending = { ...make(), state: "sending" as const };
    expect(discardRecord([sending], sending.id, removal).records.map((record) => record.kind)).toEqual(["form-record", "remove"]);
  });

  it("UUID desconhecido não altera nada", () => {
    const item = make();
    const result = discardRecord([item], "nao-existe", removal);
    expect(result.records).toEqual([item]);
    expect(result.dropped).toEqual([]);
  });
});

describe("orderQueue e countToSend", () => {
  it("ordena pela ordem de criação no aparelho, não pelo relógio", () => {
    const late = make({ order: 5, now: new Date("2026-12-19T08:00:00.000Z") });
    const early = make({ order: 2, now: new Date("2026-12-19T18:00:00.000Z") });
    expect(orderQueue([late, early]).map((record) => record.order)).toEqual([2, 5]);
  });

  it("conta tudo o que ainda não foi confirmado, inclusive o recusado", () => {
    const records: QueueRecord[] = [make(), { ...make(), state: "sending" }, { ...make(), state: "rejected" }, { ...make(), state: "confirmed" }];
    expect(countToSend(records)).toBe(3);
  });
});

describe("readRecords (leitura corrompida)", () => {
  it("ignora o item inválido, reporta o motivo e mantém os outros", () => {
    const good = make();
    const result = readRecords([good, { id: "x" }, null, "texto", { ...make(), kind: "inventado" }, { ...make(), payload: "nao-objeto" }]);
    expect(result.records).toEqual([good]);
    expect(result.corrupt).toHaveLength(5);
    expect(result.corrupt.every((entry) => typeof entry.reason === "string" && entry.reason.length > 0)).toBe(true);
  });

  it("completa campos opcionais ausentes sem perder o item", () => {
    const { label: _label, attempts: _attempts, ...bare } = make();
    const result = readRecords([bare]);
    expect(result.corrupt).toEqual([]);
    expect(result.records[0]).toMatchObject({ attempts: 0, label: "Envio guardado" });
  });

  it("devolve o identificador do item corrompido quando ele existe, para o app poder avisar", () => {
    const result = readRecords([{ ...make(), state: "voando", id: "abc" }]);
    expect(result.corrupt[0].id).toBe("abc");
  });
});

describe("estado 'com problema' e primeira falha (fila-offline/02)", () => {
  it("lê o item com problema e o instante da primeira falha", () => {
    const stuck = { ...make(), state: "problem", attempts: 10, firstFailedAt: "2026-12-18T09:00:00.000Z", error: "O servidor teve um problema." };
    const result = readRecords([stuck]);
    expect(result.corrupt).toEqual([]);
    expect(result.records[0]).toMatchObject({ state: "problem", attempts: 10, firstFailedAt: "2026-12-18T09:00:00.000Z" });
  });

  it("ignora um instante de primeira falha inválido em vez de perder o item", () => {
    const result = readRecords([{ ...make(), firstFailedAt: "ontem" }]);
    expect(result.corrupt).toEqual([]);
    expect(result.records[0]).not.toHaveProperty("firstFailedAt");
  });

  it("o item com problema continua no chip 'N a enviar' e pode ser descartado sem remoção no servidor", () => {
    const stuck: QueueRecord = { ...make(), state: "problem" };
    expect(countToSend([stuck])).toBe(1);
    expect(discardRecord([stuck], stuck.id, () => { throw new Error("não deve criar remoção"); })).toEqual({ records: [], dropped: [stuck.id] });
  });
});
