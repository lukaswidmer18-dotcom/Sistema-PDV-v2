import { describe, expect, it } from "vitest";
import { CHOICES_MAX, CHOICES_MIN } from "../src/checklist-item-types";
import {
  addChoice, choicesProblem, finalizeItem, moveChoice, newEditorItem, normalizeItem, removeChoice, setChoice,
  toDraftPayload, validateEditorItem,
} from "../src/checklist-editor-model";
import { ANSWERABLE_TYPES, buildProgress, queuedAnswersFor, type ChecklistItemView, type VisitPhotosSnapshot } from "../src/visit-photos-model";

describe("lista de opções no editor", () => {
  it("trocar para múltipla escolha já traz as duas linhas mínimas, em branco", () => {
    const item = normalizeItem({ ...newEditorItem("x"), answerType: "multiple_choice" });
    expect(item.choices).toEqual(["", ""]);
    expect(normalizeItem({ ...item, choices: ["A"] }).choices).toEqual(["A", ""]);
    expect(normalizeItem({ ...item, choices: ["A", "B", "C"] }).choices).toEqual(["A", "B", "C"]);
  });

  it("adicionar, remover, mover e editar devolvem listas novas, sem alterar a recebida", () => {
    const base = ["A", "B", "C"];
    const frozen = Object.freeze([...base]);
    expect(addChoice(frozen)).toEqual(["A", "B", "C", ""]);
    expect(removeChoice(frozen, 1)).toEqual(["A", "C"]);
    expect(moveChoice(frozen, 0, 1)).toEqual(["B", "A", "C"]);
    expect(moveChoice(frozen, 2, -1)).toEqual(["A", "C", "B"]);
    expect(setChoice(frozen, 1, "Z")).toEqual(["A", "Z", "C"]);
    expect(frozen).toEqual(base);
  });

  it("respeita os limites: no máximo 10 opções, no mínimo 2, e não move para fora da lista", () => {
    const full = Array.from({ length: CHOICES_MAX }, (_, index) => `O${index}`);
    expect(addChoice(full)).toEqual(full);
    expect(addChoice(full)).not.toBe(full);
    const minimum = ["A", "B"];
    expect(minimum.length).toBe(CHOICES_MIN);
    expect(removeChoice(minimum, 0)).toEqual(minimum);
    expect(moveChoice(["A", "B"], 0, -1)).toEqual(["A", "B"]);
    expect(moveChoice(["A", "B"], 1, 1)).toEqual(["A", "B"]);
    expect(moveChoice(["A", "B"], 5, 1)).toEqual(["A", "B"]);
  });

  it("avisa o que impede as opções de valer, em português", () => {
    expect(choicesProblem(["Cheia", "Vazia"])).toBeNull();
    expect(choicesProblem(["Cheia"])).toMatch(/2 a 10 opções/);
    expect(choicesProblem(["Cheia", " "])).toMatch(/vazia/i);
    expect(choicesProblem(["Cheia", "CHEIA"])).toMatch(/repetida/i);
    expect(choicesProblem(["Cheia", "x".repeat(81)])).toMatch(/80 caracteres/);
  });

  it("ao concluir a edição a descrição e as opções perdem os espaços das pontas", () => {
    const item = finalizeItem({ ...newEditorItem("x"), label: "  Gôndola  ", answerType: "multiple_choice", choices: [" Cheia ", "Vazia  "] });
    expect(item).toMatchObject({ label: "Gôndola", choices: ["Cheia", "Vazia"] });
    expect(validateEditorItem(item)).toBeNull();
    expect(finalizeItem({ ...newEditorItem("y"), label: " Foto " }).label).toBe("Foto");
  });

  it("o editor recusa opções inválidas e aceita as válidas", () => {
    const base = { ...newEditorItem("x"), label: "Gôndola", answerType: "multiple_choice" as const };
    expect(validateEditorItem({ ...base, choices: ["", ""] })).toMatch(/vazia/i);
    expect(validateEditorItem({ ...base, choices: ["A", "a"] })).toMatch(/repetida/i);
    expect(validateEditorItem({ ...base, choices: ["A", "B"] })).toBeNull();
  });

  it("o envio ao servidor leva as opções na ordem do Admin e só na múltipla escolha", () => {
    const choice = { ...newEditorItem("x"), label: "Gôndola", answerType: "multiple_choice" as const, choices: ["B", "A"] };
    const yesNo = { ...newEditorItem("y"), label: "Preço?", answerType: "yes_no" as const, choices: ["sobra"] };
    const [first, second] = toDraftPayload([choice, yesNo]).items;
    expect(first).toMatchObject({ answerType: "multiple_choice", choices: ["B", "A"] });
    expect(second).not.toHaveProperty("choices");
  });
});

describe("progresso do app com múltipla escolha", () => {
  const view = (id: string, position: number, over: Partial<ChecklistItemView> = {}): ChecklistItemView => ({
    id, position, label: `Item ${id}`, answer_type: "multiple_choice", required: 1, min_photos: null, max_photos: null, photo_required: 0, active: 1,
    choices: ["Cheia", "Parcial", "Vazia"], ...over,
  });
  const facade = { id: "f", kind: "facade" as const, checklistItemId: null, byteSize: 1, sha256: "f", capturedAt: "2026-12-12T12:00:00Z", createdAt: "2026-12-12T12:00:00Z", clientId: null };
  const snapshot = (items: ChecklistItemView[], answers: Array<{ itemId: string; answer: unknown; answeredAt: string }> = [], photos = [facade]): VisitPhotosSnapshot => ({
    visit: { id: "v1", status: "IN_PROGRESS" }, checklist: { id: "cv", version: 1, items }, photos, answers, removedCount: 0,
  });

  it("o app responde múltipla escolha e guarda as opções na ordem do Admin", () => {
    expect(ANSWERABLE_TYPES).toContain("multiple_choice");
    const progress = buildProgress(snapshot([view("m", 1)]), []);
    expect(progress.answerItems[0]).toMatchObject({ type: "multiple_choice", supported: true, answered: false, choices: ["Cheia", "Parcial", "Vazia"] });
    expect(progress.missing).toEqual(["Item m: sem resposta"]);
  });

  it("travada até a fachada e na ordem do Checklist", () => {
    const locked = buildProgress(snapshot([view("m", 2)], [], []), []);
    expect(locked.answerItems[0]).toMatchObject({ locked: true });
    const mixed = buildProgress(snapshot([view("m", 1), view("y", 2, { answer_type: "yes_no", choices: null })]), []);
    expect(mixed.answerItems.map((step) => step.itemId)).toEqual(["m", "y"]);
  });

  it("obrigatória respondida libera; opcional sem resposta não trava", () => {
    expect(buildProgress(snapshot([view("m", 1)], [{ itemId: "m", answer: "Vazia", answeredAt: "2026-12-12T12:00:00Z" }]), []).ready).toBe(true);
    expect(buildProgress(snapshot([view("m", 1, { required: 0 })]), []).ready).toBe(true);
  });

  it("a escolha guardada na caixa de saída conta como respondida e a mais recente vence", () => {
    const queued = queuedAnswersFor([
      { kind: "checklist-answer", visitId: "v1", createdAt: "2026-12-12T12:00:00Z", payload: { itemId: "m", answer: "Cheia" } },
      { kind: "checklist-answer", visitId: "v1", createdAt: "2026-12-12T12:05:00Z", payload: { itemId: "m", answer: "Vazia" } },
    ], "v1");
    const progress = buildProgress(snapshot([view("m", 1)]), [], queued);
    expect(progress.answerItems[0]).toMatchObject({ answered: true, queued: true, value: "Vazia" });
    expect(progress.ready).toBe(true);
  });

  it("sem as opções (resposta antiga do servidor) o item obrigatório avisa em texto e não deixa encerrar", () => {
    for (const choices of [undefined, null, [], ["Só uma"]]) {
      const progress = buildProgress(snapshot([view("m", 1, { choices })]), []);
      expect(progress.answerItems[0]).toMatchObject({ supported: false, choices: choices ?? [] });
      expect(progress.ready).toBe(false);
      expect(progress.missing[0]).toMatch(/não pode ser respondido neste aparelho/);
    }
  });
});
