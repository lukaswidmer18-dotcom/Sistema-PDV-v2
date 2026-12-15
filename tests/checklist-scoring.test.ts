import { describe, expect, it } from "vitest";
import { countScoringItems, parseStoredScoring, pillarsLeftWithoutItems, serializeCorrect, validateItemScoring } from "../src/checklist-scoring";

const pillarIds = new Set(["g", "m"]);
const ctx = (answerType: Parameters<typeof validateItemScoring>[1]["answerType"], choices: string[] | null = null) => ({ answerType, label: "Item", choices, pillarIds });

describe("validateItemScoring", () => {
  it("item sem marca não pontua", () => {
    expect(validateItemScoring(undefined, ctx("yes_no"))).toEqual({ scoring: null });
    expect(validateItemScoring(null, ctx("text"))).toEqual({ scoring: null });
  });

  it("texto nunca pontua", () => {
    expect(validateItemScoring({ pillarId: "g" }, ctx("text")).error).toBe('"Item" é de Texto curto e não pontua na Nota.');
  });

  it("exige objeto com Pilar que existe", () => {
    expect(validateItemScoring("g", ctx("yes_no")).error).toContain("inválida");
    expect(validateItemScoring([], ctx("yes_no")).error).toContain("inválida");
    expect(validateItemScoring({}, ctx("yes_no")).error).toBe('Escolha o Pilar em que "Item" pontua.');
    expect(validateItemScoring({ pillarId: "" }, ctx("yes_no")).error).toBe('Escolha o Pilar em que "Item" pontua.');
    expect(validateItemScoring({ pillarId: "z", correct: true }, ctx("yes_no")).error).toContain("não existe");
  });

  it("Foto pontua pela presença, sem resposta certa", () => {
    expect(validateItemScoring({ pillarId: "g", correct: true }, ctx("photo"))).toEqual({ scoring: { pillarId: "g", correct: null } });
  });

  it("Sim/Não pede a resposta que vale ponto, Sim ou Não", () => {
    expect(validateItemScoring({ pillarId: "g", correct: false }, ctx("yes_no"))).toEqual({ scoring: { pillarId: "g", correct: false } });
    expect(validateItemScoring({ pillarId: "g", correct: true }, ctx("yes_no"))).toEqual({ scoring: { pillarId: "g", correct: true } });
    expect(validateItemScoring({ pillarId: "g" }, ctx("yes_no")).error).toContain("Sim ou Não");
    expect(validateItemScoring({ pillarId: "g", correct: "sim" }, ctx("yes_no")).error).toContain("Sim ou Não");
  });

  it("múltipla escolha: uma ou mais opções da lista, nunca nenhuma nem todas, na ordem das opções", () => {
    const choices = ["A", "B", "C"];
    expect(validateItemScoring({ pillarId: "g", correct: ["C", "A", "A"] }, ctx("multiple_choice", choices))).toEqual({ scoring: { pillarId: "g", correct: ["A", "C"] } });
    expect(validateItemScoring({ pillarId: "g", correct: [] }, ctx("multiple_choice", choices)).error).toContain("ao menos uma opção");
    expect(validateItemScoring({ pillarId: "g" }, ctx("multiple_choice", choices)).error).toContain("ao menos uma opção");
    expect(validateItemScoring({ pillarId: "g", correct: [1] }, ctx("multiple_choice", choices)).error).toContain("ao menos uma opção");
    expect(validateItemScoring({ pillarId: "g", correct: ["D"] }, ctx("multiple_choice", choices)).error).toContain("não está na lista");
    expect(validateItemScoring({ pillarId: "g", correct: ["A", "B", "C"] }, ctx("multiple_choice", choices)).error).toContain("Nem todas");
    expect(validateItemScoring({ pillarId: "g", correct: ["A"] }, ctx("multiple_choice", null)).error).toContain("não está na lista");
  });
});

describe("armazenamento", () => {
  it("serializa a resposta certa e lê de volta", () => {
    expect(serializeCorrect(null)).toBeNull();
    expect(serializeCorrect({ pillarId: "g", correct: null })).toBeNull();
    expect(serializeCorrect({ pillarId: "g", correct: false })).toBe("false");
    expect(serializeCorrect({ pillarId: "g", correct: ["A"] })).toBe('["A"]');
    expect(parseStoredScoring(null, null)).toBeNull();
    expect(parseStoredScoring("g", null)).toEqual({ pillarId: "g", correct: null });
    expect(parseStoredScoring("g", "true")).toEqual({ pillarId: "g", correct: true });
    expect(parseStoredScoring("g", '["A","B"]')).toEqual({ pillarId: "g", correct: ["A", "B"] });
  });

  it("valor ilegível vira sem resposta certa, nunca derruba a leitura", () => {
    expect(parseStoredScoring("g", "{")).toEqual({ pillarId: "g", correct: null });
    expect(parseStoredScoring("g", "3")).toEqual({ pillarId: "g", correct: null });
    expect(parseStoredScoring("g", "[1]")).toEqual({ pillarId: "g", correct: null });
  });
});

describe("contagem por Pilar", () => {
  it("conta só os itens ativos que pontuam", () => {
    expect(countScoringItems([
      { active: 1, scoringPillarId: "g" }, { active: true, scoringPillarId: "g" }, { active: 0, scoringPillarId: "g" },
      { active: 1, scoringPillarId: "m" }, { active: 1, scoringPillarId: null },
    ])).toEqual({ g: 2, m: 1 });
    expect(countScoringItems([])).toEqual({});
  });

  it("lista os Pilares com peso que ficariam sem item", () => {
    const pillars = [{ id: "g", name: "Gôndola", weight: 40 }, { id: "m", name: "Material", weight: 0 }, { id: "x", name: "Extra", weight: 10 }];
    expect(pillarsLeftWithoutItems(pillars, { g: 1 })).toEqual(["Extra"]);
    expect(pillarsLeftWithoutItems(pillars, {})).toEqual(["Gôndola", "Extra"]);
  });
});
