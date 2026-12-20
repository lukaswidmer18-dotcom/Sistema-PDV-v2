import { describe, expect, it } from "vitest";
import { buildRecord, type QueueRecord } from "../src/offline-queue";
import { pendingItems, pendingPhotos, toAddInput, toPendingItem } from "../src/offline-queue-view";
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

  it("registro recusado vira item 'rejected', que a pessoa decide descartar", () => {
    expect(toPendingItem(rec({ state: "rejected", error: "Visita encerrada" }))).toMatchObject({ rejected: true, error: "Visita encerrada" });
  });

  it("registro com problema vira item 'problem', fora do caminho da fila mas visível para descartar", () => {
    const item = toPendingItem(rec({ state: "problem", attempts: 10, error: "O servidor teve um problema." }));
    expect(item).toMatchObject({ problem: true, error: "O servidor teve um problema.", attempts: 10 });
    expect(item).not.toHaveProperty("rejected");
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
      { id: rejected.id, visitId: "v1", label: "Foto · Checklist", rejected: true, error: "Este item aceita no máximo 1 foto." },
      { id: waiting.id, visitId: "v1", label: "Foto · Fachada", rejected: false },
    ]);
  });
});

