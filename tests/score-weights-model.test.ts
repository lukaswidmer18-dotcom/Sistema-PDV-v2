import { describe, expect, it } from "vitest";
import {
  addPillar, draftFromConfig, newPillar, parseWeightInput, patchPillar, removeUnsavedPillar, setSystemWeight, toConfigPayload, totalStatus,
  weightsProblems, weightsTotal, type ScoreConfigResponse,
} from "../src/score-weights-model";

const config: ScoreConfigResponse = {
  version: 2, isDefault: false, createdAt: "2026-12-15 10:00:00",
  weights: { availability: 30, validity: 20, price: 10 },
  checklistPillars: [{ id: "g", name: "Gôndola", weight: 40 }],
  scoringItems: { g: 2 },
};

describe("modelo da tela de pesos", () => {
  it("monta o rascunho com a contagem de itens por Pilar", () => {
    expect(draftFromConfig(config)).toEqual({
      weights: { availability: 30, validity: 20, price: 10 },
      pillars: [{ key: "g", id: "g", name: "Gôndola", weight: 40, scoringItems: 2 }],
    });
    expect(draftFromConfig({ ...config, scoringItems: {} }).pillars[0]?.scoringItems).toBe(0);
  });

  it("soma e informa o que falta ou sobra para 100", () => {
    const draft = draftFromConfig(config);
    expect(weightsTotal(draft)).toBe(100);
    expect(totalStatus(100)).toEqual({ ok: true, text: "Soma 100: pronto para salvar" });
    expect(totalStatus(90)).toEqual({ ok: false, text: "Soma 90: faltam 10 para chegar a 100" });
    expect(totalStatus(130)).toEqual({ ok: false, text: "Soma 130: passa 30 de 100" });
  });

  it("aponta os mesmos problemas da API", () => {
    const ok = draftFromConfig(config);
    expect(weightsProblems(ok)).toEqual([]);
    expect(weightsProblems(setSystemWeight(ok, "price", 20))).toContain("Os pesos devem somar 100");
    expect(weightsProblems(setSystemWeight(ok, "price", 10.5))).toContain("Cada peso deve ser um inteiro de 0 a 100");
    expect(weightsProblems(patchPillar(ok, "g", { name: "  " }))).toContain("O nome do Pilar deve ter de 1 a 60 caracteres");
    expect(weightsProblems({ ...ok, pillars: [{ ...ok.pillars[0]!, scoringItems: 0 }] })).toContain('O Pilar "Gôndola" tem peso e precisa de ao menos um item que pontua');
  });

  it("Pilar novo nasce com peso 0 e não trava a soma", () => {
    const draft = addPillar(draftFromConfig(config), "novo-1");
    expect(draft.pillars[1]).toEqual(newPillar("novo-1"));
    expect(weightsProblems(patchPillar(draft, "novo-1", { name: "Material de PDV" }))).toEqual([]);
    expect(weightsTotal(draft)).toBe(100);
  });

  it("limita a quantidade de Pilares do Checklist", () => {
    let draft = draftFromConfig({ ...config, checklistPillars: [] });
    for (let index = 0; index < 12; index += 1) draft = addPillar(draft, `n${index}`);
    expect(draft.pillars).toHaveLength(10);
  });

  it("só o Pilar ainda não salvo pode ser removido; o salvo se desliga com peso 0", () => {
    const draft = addPillar(draftFromConfig(config), "novo-1");
    expect(removeUnsavedPillar(draft, "g").pillars.map((pillar) => pillar.key)).toEqual(["g", "novo-1"]);
    expect(removeUnsavedPillar(draft, "novo-1").pillars.map((pillar) => pillar.key)).toEqual(["g"]);
  });

  it("monta o corpo do PUT: Pilar salvo leva o id, o novo vai sem id e o nome sem espaços nas pontas", () => {
    const draft = patchPillar(addPillar(draftFromConfig(config), "novo-1"), "novo-1", { name: "  Material  " });
    expect(toConfigPayload(draft)).toEqual({
      weights: { availability: 30, validity: 20, price: 10 },
      checklistPillars: [{ id: "g", name: "Gôndola", weight: 40 }, { name: "Material", weight: 0 }],
    });
  });

  it("não altera o rascunho recebido", () => {
    const draft = draftFromConfig(config);
    const frozen = JSON.stringify(draft);
    setSystemWeight(draft, "price", 0); patchPillar(draft, "g", { weight: 0 }); addPillar(draft, "n"); removeUnsavedPillar(draft, "g");
    expect(JSON.stringify(draft)).toBe(frozen);
  });

  it("o peso digitado vira inteiro de 0 a 100", () => {
    expect(parseWeightInput("40")).toBe(40);
    expect(parseWeightInput("")).toBe(0);
    expect(parseWeightInput("abc")).toBe(0);
    expect(parseWeightInput("-5")).toBe(0);
    expect(parseWeightInput("250")).toBe(100);
    expect(parseWeightInput("12.6")).toBe(13);
  });
});
