import { describe, expect, it } from "vitest";
import { buildRecord, countToSend, type QueueRecord } from "../src/offline-queue";
import { finishedMessage, hasFactsToSendBeforeFinish, pendingItems, pendingPhotos, pendingRemovals, photosArriving, toAddInput, toPendingItem } from "../src/offline-queue-view";
import type { PendingItem } from "../src/promoter-drafts";

let n = 0;
const rec = (overrides: Partial<Parameters<typeof buildRecord>[0]> & { state?: QueueRecord["state"] } = {}): QueueRecord => {
  n += 1;
  return buildRecord({
    id: `r${n}`, userId: "u1", visitId: "v1", kind: "form-record", label: "Validade · Leite", payload: { kind: "validity" }, sequence: n, order: n,
    now: new Date("2026-12-19T12:00:00.000Z"), offset: null, ...overrides,
  });
};

describe("toPendingItem / pendingItems", () => {
  it("traduz o registro da fila para o item que as telas e o envio atual conhecem", () => {
    const record = rec({ kind: "checklist-answer", payload: { itemId: "i1", answer: true }, attempts: 2, error: "Sem conexão" });
    expect(toPendingItem(record)).toEqual({
      id: record.id, kind: "checklist-answer", visitId: "v1", createdAt: "2026-12-19T12:00:00.000Z", label: "Validade · Leite",
      payload: { itemId: "i1", answer: true }, attempts: 2, error: "Sem conexão",
    });
  });

  it("a Justificativa de PDV não visitado aparece na lista de envios como item de texto", () => {
    const record = rec({ kind: "stop-justification", visitId: "j1", label: "Justificativa · Loja 1", payload: { pdvId: "p1", routeDate: "2026-12-21", text: "Loja fechada hoje" } });
    expect(toPendingItem(record)).toMatchObject({ id: record.id, kind: "stop-justification", visitId: "j1", label: "Justificativa · Loja 1" });
    expect(pendingItems([record])).toHaveLength(1);
  });

  it("registro recusado vira item 'rejected', que a pessoa decide descartar", () => {
    expect(toPendingItem(rec({ state: "rejected", error: "Visita encerrada" }))).toMatchObject({ rejected: true, error: "Visita encerrada" });
  });

  it("registro com problema vira item 'problem', fora do caminho da fila mas visível para descartar", () => {
    const item = toPendingItem(rec({ state: "problem", attempts: 10, error: "O servidor teve um problema." }));
    expect(item).toMatchObject({ problem: true, error: "O servidor teve um problema.", attempts: 10 });
    expect(item).not.toHaveProperty("rejected");
  });

  it("foto 'com problema' leva a marca, para a tela Envios oferecer tentar de novo e descartar", () => {
    expect(pendingPhotos([rec({ kind: "photo", state: "problem", error: "O servidor teve um problema." })])[0]).toMatchObject({ problem: true, rejected: false, error: "O servidor teve um problema." });
    expect(pendingPhotos([rec({ kind: "photo", state: "saved" })])[0]).toMatchObject({ problem: false, rejected: false });
  });

  it("o pedido de remoção ainda não confirmado entra na lista, para o chip e a tela baterem", () => {
    const records = [rec({ id: "a", kind: "remove", order: 2, label: "Foto · Fachada" }), rec({ id: "b", kind: "remove", state: "rejected", order: 1, error: "Visita encerrada" }), rec({ id: "c", kind: "remove", state: "confirmed", order: 3 }), rec({ id: "d", kind: "photo", order: 4 })];
    expect(pendingRemovals(records)).toEqual([
      { id: "b", visitId: "v1", label: "Validade · Leite", rejected: true, problem: false, error: "Visita encerrada" },
      { id: "a", visitId: "v1", label: "Foto · Fachada", rejected: false, problem: false },
    ]);
    expect(pendingRemovals(records).length + pendingItems(records).length + pendingPhotos(records).length).toBe(countToSend(records));
  });

  it("início e fim da Jornada e início da Visita são itens da fila: aparecem em Envios e contam no chip", () => {
    const records = [rec({ kind: "journey-start", visitId: "j1", order: 1, label: "Início da Jornada" }), rec({ kind: "visit-start", visitId: "v9", order: 2, label: "Início da Visita" }), rec({ kind: "journey-finish", visitId: "j1", order: 3, label: "Fim da Jornada" })];
    expect(pendingItems(records).map((item) => [item.kind, item.visitId])).toEqual([["journey-start", "j1"], ["visit-start", "v9"], ["journey-finish", "j1"]]);
    expect(pendingItems(records).length + pendingPhotos(records).length + pendingRemovals(records).length).toBe(countToSend(records));
  });

  it("foto e remoção não são itens de texto: ficam fora dessa visão", () => {
    expect(toPendingItem(rec({ kind: "photo" }))).toBeNull();
    expect(toPendingItem(rec({ kind: "remove" }))).toBeNull();
  });

  it("lista só o que ainda não foi confirmado, na ordem da fila", () => {
    const late = rec({ order: 9 });
    const early = rec({ order: 3 });
    const done = rec({ state: "confirmed", order: 1 });
    expect(pendingItems([late, done, early]).map((item) => item.id)).toEqual([early.id, late.id]);
  });
});

describe("toAddInput", () => {
  it("usa o identificador do envio como UUID do fato quando o item o traz", () => {
    expect(toAddInput({ id: "c1", kind: "form-record", visitId: "v1", label: "Validade", payload: { clientId: "c1" } })).toMatchObject({ id: "c1", kind: "form-record", visitId: "v1" });
  });

  it("deixa a fila gerar o UUID quando não vem identificador (encerramento)", () => {
    expect(toAddInput({ kind: "finish", visitId: "v1", label: "Encerramento", payload: {} })).not.toHaveProperty("id");
  });

  it("leva o último erro quando o item já nasce de uma falha", () => {
    expect(toAddInput({ kind: "finish", visitId: "v1", label: "Encerramento", payload: {}, error: "Sem conexão" })).toMatchObject({ error: "Sem conexão" });
  });
});

describe("pendingPhotos", () => {
  it("lista as fotos ainda não confirmadas, na ordem da fila, marcando as recusadas", () => {
    const waiting = rec({ kind: "photo", label: "Foto · Fachada", order: 4 });
    const rejected = rec({ kind: "photo", label: "Foto · Checklist", order: 2, state: "rejected", error: "Este item aceita no máximo 1 foto." });
    const done = rec({ kind: "photo", state: "confirmed", order: 1 });
    const text = rec({ order: 3 });
    expect(pendingPhotos([waiting, rejected, done, text])).toEqual([
      { id: rejected.id, visitId: "v1", label: "Foto · Checklist", rejected: true, registered: false, problem: false, error: "Este item aceita no máximo 1 foto." },
      { id: waiting.id, visitId: "v1", label: "Foto · Fachada", rejected: false, registered: false, problem: false },
    ]);
  });

  it("diz se o servidor já registrou a foto (faltam só os bytes)", () => {
    const registered = { ...rec({ kind: "photo" }), registered: true };
    expect(pendingPhotos([registered])).toEqual([expect.objectContaining({ id: registered.id, registered: true })]);
  });
});

describe("fotos a chegar e o encerramento da Visita", () => {
  const photo = (extra: Partial<QueueRecord> = {}) => ({ ...rec({ kind: "photo" }), ...extra });
  const queued = (records: QueueRecord[]) => pendingPhotos(records);
  const item = (overrides: Partial<PendingItem> = {}): PendingItem => ({ id: "i", kind: "checklist-answer", visitId: "v1", createdAt: "2026-12-19T12:00:00.000Z", label: "Resposta", payload: {}, attempts: 0, ...overrides });

  it("conta as fotos da Visita que ainda vão ao servidor, sem a recusada nem a de outra Visita", () => {
    const photos = queued([photo(), photo({ registered: true }), photo({ state: "rejected" }), photo({ visitId: "v2" })]);
    expect(photosArriving(photos, "v1")).toBe(2);
    expect(photosArriving(photos, "v3")).toBe(0);
  });

  it("antes de encerrar direto pela rede, o servidor precisa já ter as respostas do Checklist e os registros das fotos", () => {
    expect(hasFactsToSendBeforeFinish([], [], "v1")).toBe(false);
    expect(hasFactsToSendBeforeFinish([item()], [], "v1")).toBe(true);
    expect(hasFactsToSendBeforeFinish([item({ rejected: true }), item({ problem: true }), item({ visitId: "v2" }), item({ kind: "form-record" })], [], "v1")).toBe(false);
    expect(hasFactsToSendBeforeFinish([], queued([photo()]), "v1")).toBe(true);
  });

  it("foto já registrada (só faltam os bytes), recusada ou de outra Visita não pede envio antes de encerrar", () => {
    expect(hasFactsToSendBeforeFinish([], queued([photo({ registered: true }), photo({ state: "rejected" }), photo({ visitId: "v2" })]), "v1")).toBe(false);
  });

  it("a mensagem de Visita encerrada avisa quantas fotos ainda vão chegar", () => {
    expect(finishedMessage(0)).toBe("Visita finalizada.");
    expect(finishedMessage(1)).toBe("Visita finalizada, com 1 foto a chegar ao servidor.");
    expect(finishedMessage(3)).toBe("Visita finalizada, com 3 fotos a chegar ao servidor.");
    expect(finishedMessage(2, "Visita encerrada como incompleta")).toBe("Visita encerrada como incompleta, com 2 fotos a chegar ao servidor.");
    expect(finishedMessage(0, "Visita encerrada como incompleta")).toBe("Visita encerrada como incompleta.");
  });
});

