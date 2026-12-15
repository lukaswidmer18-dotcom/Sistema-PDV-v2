import { describe, expect, it } from "vitest";
import {
  checklistStatus, initialChecklist, itemScoringSummary, itemsFromConfig, newEditorItem, normalizeItem, scoringProblem, templateItems, toDraftPayload, validateEditorItem,
  type ChecklistConfigResponse, type EditorItem,
} from "../src/checklist-editor-model";

const base: EditorItem = { localId: "x", label: "Exposição", required: true, active: true, answerType: "photo", choices: [], photoRequired: false, scoringPillarId: null, scoringCorrect: null, scoringChoices: [], minPhotos: 1, maxPhotos: 3 };

function config(over: Partial<ChecklistConfigResponse> = {}): ChecklistConfigResponse {
  return { draft: null, current: null, items: [], unsupportedItems: 0, ...over };
}

describe("modelo inicial", () => {
  it("não traz a foto da fachada nem a foto de saída: a fachada é item fixo do sistema", () => {
    expect(initialChecklist.some((item) => /fachada/i.test(item.label))).toBe(false);
    expect(initialChecklist.map((item) => item.label)).toEqual(["EXPOSIÇÃO DOS PRODUTOS", "PESQUISA DE PREÇO", "PRODUTO & VALIDADE"]);
    expect(templateItems(() => "id").every((item) => validateEditorItem(item) === null)).toBe(true);
  });
});

describe("mínimo de fotos", () => {
  it("obrigatório pede pelo menos uma foto e nunca passa do máximo", () => {
    expect(normalizeItem({ ...base, minPhotos: 0 }).minPhotos).toBe(1);
    expect(normalizeItem({ ...base, minPhotos: 9, maxPhotos: 3 }).minPhotos).toBe(3);
    expect(normalizeItem({ ...base, minPhotos: 2, maxPhotos: 3 }).minPhotos).toBe(2);
  });

  it("opcional não tem mínimo", () => {
    expect(normalizeItem({ ...base, required: false, minPhotos: 2 }).minPhotos).toBe(0);
  });

  it("valida descrição, máximo, mínimo e obrigatoriedade", () => {
    expect(validateEditorItem(base)).toBeNull();
    expect(validateEditorItem({ ...base, label: "  " })).toMatch(/descrição/i);
    expect(validateEditorItem({ ...base, maxPhotos: 31 })).toMatch(/1 a 30/);
    expect(validateEditorItem({ ...base, maxPhotos: 0 })).toMatch(/1 a 30/);
    expect(validateEditorItem({ ...base, minPhotos: 4, maxPhotos: 3 })).toMatch(/entre 0 e o máximo/);
    expect(validateEditorItem({ ...base, minPhotos: 0 })).toMatch(/pelo menos 1/);
    expect(validateEditorItem({ ...base, required: false, minPhotos: 0 })).toBeNull();
  });

  it("envia ao servidor o mínimo explícito e não o localId", () => {
    expect(toDraftPayload([base])).toEqual({ items: [{ label: "Exposição", required: true, active: true, answerType: "photo", minPhotos: 1, maxPhotos: 3 }] });
  });

  it("converte o que o servidor devolve, com mínimo padrão para versões antigas", () => {
    const items = itemsFromConfig(config({ current: { id: "v", version_number: 1 }, items: [
      { id: "a", label: "A", required: 1, active: 1, answer_type: "photo", min_photos: null, max_photos: 2, choices: null, photo_required: 0 },
      { id: "b", label: "B", required: 0, active: 0, answer_type: "photo", min_photos: 0, max_photos: 5, choices: null, photo_required: 0 },
    ] }), () => "novo");
    expect(items).toEqual([
      { localId: "a", label: "A", required: true, active: true, answerType: "photo", choices: [], photoRequired: false, scoringPillarId: null, scoringCorrect: null, scoringChoices: [], minPhotos: 1, maxPhotos: 2 },
      { localId: "b", label: "B", required: false, active: false, answerType: "photo", choices: [], photoRequired: false, scoringPillarId: null, scoringCorrect: null, scoringChoices: [], minPhotos: 0, maxPhotos: 5 },
    ]);
  });
});

describe("estado do checklist", () => {
  it("rascunho salvo pode ser publicado e mostra a versão em uso", () => {
    const status = checklistStatus(config({ draft: { id: "d", version_number: 3 }, current: { id: "c", version_number: 2 } }), { dirty: false, itemCount: 2 });
    expect(status).toEqual({ title: "Rascunho 3", detail: "Salvo, ainda não publicado · versão 2 em uso", canPublish: true });
  });

  it("rascunho com alterações não salvas não pode ser publicado", () => {
    expect(checklistStatus(config({ draft: { id: "d", version_number: 1 } }), { dirty: true, itemCount: 2 })).toMatchObject({ canPublish: false, detail: "Alterações ainda não salvas · nenhuma versão publicada ainda" });
  });

  it("rascunho vazio não pode ser publicado", () => {
    expect(checklistStatus(config({ draft: { id: "d", version_number: 1 } }), { dirty: false, itemCount: 0 }).canPublish).toBe(false);
  });

  it("sem rascunho só há o que publicar depois de salvar", () => {
    expect(checklistStatus(config({ current: { id: "c", version_number: 4 } }), { dirty: false, itemCount: 2 })).toMatchObject({ title: "Versão 4 em uso", canPublish: false });
    expect(checklistStatus(config(), { dirty: true, itemCount: 3 })).toMatchObject({ title: "Modelo inicial", canPublish: false });
  });
});

describe("marca 'pontua' no editor", () => {
  const base = newEditorItem("a");
  const yesNoItem = (patch: Partial<EditorItem> = {}): EditorItem => ({ ...base, answerType: "yes_no", label: "Cheia?", ...patch });
  const choiceItem = (patch: Partial<EditorItem> = {}): EditorItem => ({ ...base, answerType: "multiple_choice", label: "Estado", choices: ["Cheia", "Metade", "Vazia"], ...patch });

  it("item novo não pontua", () => {
    expect(base).toMatchObject({ scoringPillarId: null, scoringCorrect: null, scoringChoices: [] });
    expect(scoringProblem(base)).toBeNull();
  });

  it("texto nunca pontua e a marca some ao trocar o tipo", () => {
    expect(normalizeItem({ ...yesNoItem({ scoringPillarId: "g", scoringCorrect: true }), answerType: "text" })).toMatchObject({ scoringPillarId: null, scoringCorrect: null, scoringChoices: [] });
  });

  it("cada tipo guarda só a resposta certa que usa", () => {
    expect(normalizeItem(yesNoItem({ scoringPillarId: "g", scoringCorrect: true, scoringChoices: ["x"] }))).toMatchObject({ scoringCorrect: true, scoringChoices: [] });
    expect(normalizeItem(choiceItem({ scoringPillarId: "g", scoringCorrect: true, scoringChoices: ["Cheia", "Outra"] }))).toMatchObject({ scoringCorrect: null, scoringChoices: ["Cheia"] });
    expect(normalizeItem({ ...base, scoringPillarId: "g", scoringCorrect: true, scoringChoices: ["Cheia"], minPhotos: 1, maxPhotos: 1 })).toMatchObject({ scoringPillarId: "g", scoringCorrect: null, scoringChoices: [] });
    expect(normalizeItem(yesNoItem({ scoringPillarId: null, scoringCorrect: true }))).toMatchObject({ scoringCorrect: null });
  });

  it("espelha as recusas do servidor", () => {
    expect(scoringProblem(yesNoItem({ scoringPillarId: "g" }))).toBe("Diga qual resposta vale ponto: Sim ou Não.");
    expect(scoringProblem(yesNoItem({ scoringPillarId: "g", scoringCorrect: false }))).toBeNull();
    expect(scoringProblem(choiceItem({ scoringPillarId: "g" }))).toBe("Escolha ao menos uma opção que vale ponto.");
    expect(scoringProblem(choiceItem({ scoringPillarId: "g", scoringChoices: ["Cheia", "Metade", "Vazia"] }))).toContain("Nem todas");
    expect(scoringProblem(choiceItem({ scoringPillarId: "g", scoringChoices: ["Cheia"] }))).toBeNull();
    expect(validateEditorItem(yesNoItem({ scoringPillarId: "g" }))).toBe("Diga qual resposta vale ponto: Sim ou Não.");
    expect(validateEditorItem(choiceItem({ scoringPillarId: "g", scoringChoices: ["Metade"] }))).toBeNull();
  });

  it("lê do servidor e manda de volta Pilar e resposta certa por tipo", () => {
    const items = itemsFromConfig(config({ current: { id: "v", version_number: 1 }, items: [
      { id: "a", label: "Cheia?", required: 1, active: 1, answer_type: "yes_no", min_photos: null, max_photos: null, choices: null, photo_required: 0, scoring_pillar_id: "g", scoring_correct: false },
      { id: "b", label: "Estado", required: 1, active: 1, answer_type: "multiple_choice", min_photos: null, max_photos: null, choices: ["A", "B"], photo_required: 0, scoring_pillar_id: "g", scoring_correct: ["B"] },
      { id: "c", label: "Foto", required: 1, active: 1, answer_type: "photo", min_photos: 1, max_photos: 1, choices: null, photo_required: 0, scoring_pillar_id: "m", scoring_correct: null },
      { id: "d", label: "Obs", required: 0, active: 1, answer_type: "text", min_photos: null, max_photos: null, choices: null, photo_required: 0 },
    ] }), () => "novo");
    expect(items.map((item) => [item.scoringPillarId, item.scoringCorrect, item.scoringChoices])).toEqual([["g", false, []], ["g", null, ["B"]], ["m", null, []], [null, null, []]]);
    expect(toDraftPayload(items).items.map((item) => item.scoring)).toEqual([
      { pillarId: "g", correct: false }, { pillarId: "g", correct: ["B"] }, { pillarId: "m" }, undefined,
    ]);
  });

  it("o resumo da lista cita o Pilar em que o item pontua", () => {
    const pillars = [{ id: "g", name: "Gôndola" }];
    expect(itemScoringSummary(yesNoItem(), pillars)).toBe("Sim/Não");
    expect(itemScoringSummary(yesNoItem({ scoringPillarId: "g", scoringCorrect: true }), pillars)).toBe("Sim/Não · pontua em Gôndola");
    expect(itemScoringSummary(yesNoItem({ scoringPillarId: "z", scoringCorrect: true, photoRequired: true }), pillars)).toBe("Sim/Não · exige foto · pontua");
  });
});
