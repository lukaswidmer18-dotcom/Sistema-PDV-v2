import { describe, expect, it } from "vitest";
import { browserDraftStorage, clearTextDraft, loadTextDraft, saveTextDraft, textDraftKey, type DraftStorage } from "../src/checklist-text-draft";
import { ANSWERABLE_TYPES, buildProgress, describeAnswer, queuedAnswersFor, type ChecklistItemView } from "../src/visit-photos-model";

function memory(): DraftStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (key) => data.get(key) ?? null, setItem: (key, value) => { data.set(key, value); }, removeItem: (key) => { data.delete(key); } };
}

describe("rascunho local do texto", () => {
  it("guarda o que foi digitado e devolve ao reabrir a Visita", () => {
    const storage = memory();
    saveTextDraft(storage, "v1", "i1", "metade da frase");
    expect(loadTextDraft(storage, "v1", "i1")).toBe("metade da frase");
    expect(loadTextDraft(storage, "v1", "i2")).toBeNull();
    expect(loadTextDraft(storage, "v2", "i1")).toBeNull();
    expect(storage.data.has(textDraftKey("v1", "i1"))).toBe(true);
  });

  it("texto vazio e envio concluído apagam o rascunho", () => {
    const storage = memory();
    saveTextDraft(storage, "v1", "i1", "abc");
    saveTextDraft(storage, "v1", "i1", "");
    expect(loadTextDraft(storage, "v1", "i1")).toBeNull();
    saveTextDraft(storage, "v1", "i1", "abc");
    clearTextDraft(storage, "v1", "i1");
    expect(storage.data.size).toBe(0);
  });

  it("armazenamento ausente ou que falha nunca derruba a digitação", () => {
    const broken: DraftStorage = {
      getItem: () => { throw new Error("bloqueado"); }, setItem: () => { throw new Error("cheio"); }, removeItem: () => { throw new Error("bloqueado"); },
    };
    expect(loadTextDraft(null, "v", "i")).toBeNull();
    expect(() => saveTextDraft(null, "v", "i", "x")).not.toThrow();
    expect(() => clearTextDraft(null, "v", "i")).not.toThrow();
    expect(loadTextDraft(broken, "v", "i")).toBeNull();
    expect(() => saveTextDraft(broken, "v", "i", "x")).not.toThrow();
    expect(() => clearTextDraft(broken, "v", "i")).not.toThrow();
  });

  it("sem localStorage (ambiente sem navegador) devolve null", () => {
    expect(browserDraftStorage()).toBeNull();
  });
});

describe("progresso com itens de texto", () => {
  const view = (id: string, position: number, over: Partial<ChecklistItemView> = {}): ChecklistItemView => ({
    id, position, label: `Item ${id}`, answer_type: "text", required: 1, min_photos: null, max_photos: null, photo_required: 0, active: 1, ...over,
  });
  const facade = { id: "f", kind: "facade" as const, checklistItemId: null, byteSize: 1, sha256: "f", capturedAt: "2026-12-12T12:00:00Z", createdAt: "2026-12-12T12:00:00Z", clientId: null };
  const snapshot = (items: ChecklistItemView[], answers: Array<{ itemId: string; answer: unknown; answeredAt: string }> = []) => ({
    visit: { id: "v1", status: "IN_PROGRESS" }, checklist: { id: "cv", version: 1, items }, photos: [facade], answers, removedCount: 0,
  });

  it("o app já responde texto", () => {
    expect(ANSWERABLE_TYPES).toContain("text");
  });

  it("texto obrigatório sem resposta pede a resposta; com resposta libera", () => {
    const pending = buildProgress(snapshot([view("t", 1)]), []);
    expect(pending.answerItems[0]).toMatchObject({ type: "text", supported: true, answered: false });
    expect(pending.missing).toEqual(["Item t: sem resposta"]);
    const done = buildProgress(snapshot([view("t", 1)], [{ itemId: "t", answer: "ok", answeredAt: "2026-12-12T12:00:00Z" }]), []);
    expect(done.ready).toBe(true);
  });

  it("texto opcional sem resposta não trava", () => {
    expect(buildProgress(snapshot([view("t", 1, { required: 0 })]), []).ready).toBe(true);
  });

  it("o texto na caixa de saída conta como respondido e a mais recente vence", () => {
    const queued = queuedAnswersFor([
      { kind: "checklist-answer", visitId: "v1", createdAt: "2026-12-12T12:00:00Z", payload: { itemId: "t", answer: "antigo" } },
      { kind: "checklist-answer", visitId: "v1", createdAt: "2026-12-12T12:05:00Z", payload: { itemId: "t", answer: "novo" } },
    ], "v1");
    const progress = buildProgress(snapshot([view("t", 1)]), [], queued);
    expect(progress.answerItems[0]).toMatchObject({ answered: true, queued: true, value: "novo" });
    expect(progress.ready).toBe(true);
  });

  it("descreve o texto como está, sem interpretar marcação", () => {
    expect(describeAnswer("<b>oi</b>")).toBe("<b>oi</b>");
    expect(describeAnswer("   ")).toBe("Sem resposta");
  });
});
