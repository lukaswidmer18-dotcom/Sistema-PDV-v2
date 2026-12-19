import { describe, expect, it } from "vitest";
import {
  closingPendingForVisit, clearFinishDraft, clearFormDraft, createMemoryStorage, draftsKey, emptyFormDraft, isFormDraftEmpty, orderForSending, outboxKey,
  pruneDrafts, readFinishDraft, readFormDraft, recordAttempt, removePending, sanitizePending, saveFinishDraft, saveFormDraft,
  type PendingItem, type StorageLike,
} from "../src/promoter-drafts";

const item = (overrides: Partial<PendingItem> = {}): PendingItem => ({
  id: "r1", kind: "form-record", visitId: "v1", createdAt: "2026-12-12T10:00:00.000Z", label: "Validade · Leite", payload: { kind: "validity" }, attempts: 0, ...overrides,
});

describe("caixa de saída antiga: formato e leitura de itens", () => {
  it("aceita item válido e completa o que faltar", () => {
    expect(sanitizePending(item())).toEqual(item());
    expect(sanitizePending({ id: "x", kind: "finish", visitId: "v1", payload: {} })).toMatchObject({ createdAt: new Date(0).toISOString(), label: "Envio guardado", attempts: 0 });
  });

  it("ignora lixo e itens malformados em vez de quebrar", () => {
    for (const garbage of [{ id: "x" }, null, { id: "y", kind: "hack", visitId: "v", payload: {} }, "texto", { id: "z", kind: "finish", visitId: "", payload: {} }]) {
      expect(sanitizePending(garbage)).toBeNull();
    }
  });

  it("a chave da caixa antiga é por usuário", () => {
    expect(outboxKey("ana")).not.toBe(outboxKey("bia"));
  });

  it("encontra o encerramento guardado de uma Visita", () => {
    const finish = item({ id: "f", kind: "finish" });
    const incomplete = item({ id: "i", kind: "incomplete", visitId: "v2" });
    expect(closingPendingForVisit([item(), finish, incomplete], "v1")?.id).toBe("f");
    expect(closingPendingForVisit([item(), finish, incomplete], "v2")?.id).toBe("i");
    expect(closingPendingForVisit([item()], "v1")).toBeUndefined();
  });

  it("não altera a lista original ao remover ou registrar tentativa", () => {
    const original = [item(), item({ id: "r2" })];
    const without = removePending(original, "r1");
    const retried = recordAttempt(original, "r2", { error: "Sem conexão" });
    expect(original).toHaveLength(2);
    expect(without.map((entry) => entry.id)).toEqual(["r2"]);
    expect(retried[1]).toMatchObject({ attempts: 1, error: "Sem conexão" });
    expect(original[1].attempts).toBe(0);
    expect(recordAttempt(original, "r1", { error: "x", rejected: true })[0].rejected).toBe(true);
  });

  it("envia os registros antes do encerramento e deixa de fora os recusados", () => {
    const ordered = orderForSending([
      item({ id: "fim", kind: "finish", createdAt: "2026-12-12T09:00:00.000Z" }),
      item({ id: "b", createdAt: "2026-12-12T10:05:00.000Z" }),
      item({ id: "a", createdAt: "2026-12-12T10:00:00.000Z" }),
      item({ id: "recusado", rejected: true }),
    ]);
    expect(ordered.map((entry) => entry.id)).toEqual(["a", "b", "fim"]);
  });
});

describe("rascunhos do formulário e do encerramento", () => {
  const draft = { ...emptyFormDraft("cid-1"), productId: "p1", quantity: "4", extraValues: { extra_1: "Lote B" } };

  it("guarda o que foi digitado por Visita e tipo de formulário", () => {
    const storage = createMemoryStorage();
    saveFormDraft(storage, "ana", "v1", "validity", draft);
    expect(readFormDraft(storage, "ana", "v1", "validity")).toEqual(draft);
    expect(readFormDraft(storage, "ana", "v1", "price")).toBeNull();
    expect(readFormDraft(storage, "ana", "v2", "validity")).toBeNull();
    expect(readFormDraft(storage, "bia", "v1", "validity")).toBeNull();
  });

  it("não guarda rascunho vazio e remove o anterior quando o formulário é esvaziado", () => {
    const storage = createMemoryStorage();
    saveFormDraft(storage, "ana", "v1", "validity", draft);
    saveFormDraft(storage, "ana", "v1", "validity", emptyFormDraft("cid-1"));
    expect(readFormDraft(storage, "ana", "v1", "validity")).toBeNull();
    expect(storage.getItem(draftsKey("ana"))).toBeNull();
    expect(isFormDraftEmpty(emptyFormDraft("x"))).toBe(true);
    expect(isFormDraftEmpty({ ...emptyFormDraft("x"), extraValues: { a: "" } })).toBe(true);
    expect(isFormDraftEmpty(draft)).toBe(false);
  });

  it("limpa o rascunho depois de salvo sem mexer nos outros", () => {
    const storage = createMemoryStorage();
    saveFormDraft(storage, "ana", "v1", "validity", draft);
    saveFormDraft(storage, "ana", "v1", "price", { ...draft, observedPrice: "9,90" });
    clearFormDraft(storage, "ana", "v1", "validity");
    expect(readFormDraft(storage, "ana", "v1", "validity")).toBeNull();
    expect(readFormDraft(storage, "ana", "v1", "price")?.observedPrice).toBe("9,90");
  });

  it("guarda caixas abertas, 'não encontrei produtos' e o motivo de encerrar como incompleta", () => {
    const storage = createMemoryStorage();
    saveFinishDraft(storage, "ana", "v1", { boxes: "3" });
    saveFinishDraft(storage, "ana", "v1", { incompleteReason: "Loja fechada" });
    expect(readFinishDraft(storage, "ana", "v1")).toEqual({ boxes: "3", noProducts: false, allAvailable: false, incompleteReason: "Loja fechada" });
    saveFinishDraft(storage, "ana", "v1", { allAvailable: true });
    expect(readFinishDraft(storage, "ana", "v1")).toMatchObject({ allAvailable: true });
    saveFinishDraft(storage, "ana", "v1", { allAvailable: false });
    saveFinishDraft(storage, "ana", "v1", { boxes: "0", incompleteReason: "" });
    expect(readFinishDraft(storage, "ana", "v1")).toBeNull();
    saveFinishDraft(storage, "ana", "v1", { noProducts: true });
    clearFinishDraft(storage, "ana", "v1");
    expect(readFinishDraft(storage, "ana", "v1")).toBeNull();
  });

  it("apaga rascunhos de Visitas que já não estão em andamento", () => {
    const storage = createMemoryStorage();
    saveFormDraft(storage, "ana", "v1", "validity", draft);
    saveFormDraft(storage, "ana", "v2", "validity", draft);
    saveFinishDraft(storage, "ana", "v2", { boxes: "5" });
    pruneDrafts(storage, "ana", ["v2"]);
    expect(readFormDraft(storage, "ana", "v1", "validity")).toBeNull();
    expect(readFormDraft(storage, "ana", "v2", "validity")).not.toBeNull();
    expect(readFinishDraft(storage, "ana", "v2")?.boxes).toBe("5");
  });

  it("descarta rascunhos corrompidos sem lançar erro", () => {
    const storage = createMemoryStorage();
    storage.setItem(draftsKey("ana"), JSON.stringify({ forms: { "v1:validity": { productId: 7 }, "v1:price": { clientId: "c", productId: "p", extraValues: { a: 1, b: "ok" } } }, finish: { v1: "x" } }));
    expect(readFormDraft(storage, "ana", "v1", "validity")).toBeNull();
    expect(readFormDraft(storage, "ana", "v1", "price")?.extraValues).toEqual({ b: "ok" });
    expect(readFinishDraft(storage, "ana", "v1")).toBeNull();
  });
});
