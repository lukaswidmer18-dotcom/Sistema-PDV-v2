import { describe, expect, it } from "vitest";
import { buildRecord, QUEUE_KINDS } from "../src/offline-queue";
import { toAddInput, toPendingItem } from "../src/offline-queue-view";
import type { PendingItem } from "../src/promoter-drafts";
import { justificationFromQueue, justificationKey } from "../src/use-stop-justifications";

const item = (overrides: Partial<PendingItem> = {}): PendingItem => ({
  id: "rec-1", kind: "stop-justification", visitId: "j-uuid", createdAt: "2026-12-23T14:00:00.000Z", label: "Justificativa · Loja 1",
  payload: { pdvId: "p1", routeDate: "2026-12-21", text: "Loja fechada hoje" }, attempts: 0, ...overrides,
});

describe("Justificativa na fila offline", () => {
  it("é um tipo da fila e passa pelo registro e pela lista de envios sem perder o conteúdo", () => {
    expect(QUEUE_KINDS).toContain("stop-justification");
    const record = buildRecord({ id: "rec-1", userId: "u1", visitId: "j-uuid", kind: "stop-justification", label: "Justificativa · Loja 1", payload: { pdvId: "p1", routeDate: "2026-12-21", text: "Loja fechada hoje" }, sequence: 1, order: 1, now: new Date("2026-12-23T14:00:00.000Z"), offset: null });
    expect(toPendingItem(record)).toMatchObject({ kind: "stop-justification", visitId: "j-uuid", payload: { pdvId: "p1", routeDate: "2026-12-21", text: "Loja fechada hoje" } });
    expect(toAddInput({ kind: "stop-justification", visitId: "j-uuid", label: "x", payload: {} })).toMatchObject({ kind: "stop-justification", visitId: "j-uuid" });
  });

  it("item guardado aparece como Justificativa pendente aguardando envio, com o UUID do envio como id", () => {
    expect(justificationFromQueue(item())).toEqual({
      id: "j-uuid", pdvId: "p1", routeDate: "2026-12-21", text: "Loja fechada hoje", state: "PENDING",
      createdAt: "2026-12-23T14:00:00.000Z", decidedAt: null, decisionNote: null, queued: true,
    });
  });

  it("item recusado ou com problema não bloqueia a parada: ela volta a aceitar uma Justificativa", () => {
    expect(justificationFromQueue(item({ rejected: true }))).toBeNull();
    expect(justificationFromQueue(item({ problem: true }))).toBeNull();
  });

  it("ignora item de outro tipo ou sem PDV e data", () => {
    expect(justificationFromQueue(item({ kind: "finish" }))).toBeNull();
    expect(justificationFromQueue(item({ payload: { text: "sem pdv nem data" } }))).toBeNull();
  });

  it("a chave junta data e PDV", () => {
    expect(justificationKey("2026-12-21", "p1")).toBe("2026-12-21|p1");
  });
});
