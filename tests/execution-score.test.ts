import { describe, expect, it } from "vitest";
import {
  DEFAULT_SCORE_CONFIG, averageScore, checklistItemHit, computeExecutionScore, priceWithinTolerance, validateScoreConfig,
  type ScoreConfig, type ScoreInput,
} from "../src/execution-score";

const products = (count: number, suggested: number | null = null) => Array.from({ length: count }, (_, index) => ({ id: `p${index + 1}`, suggestedPrice: suggested }));
const base = (overrides: Partial<ScoreInput> = {}): ScoreInput => ({
  noProductsFound: false, visitDate: "2026-12-10", linkedProducts: products(10, 10), stockoutProductIds: [], stockoutStepConcluded: true,
  validities: [], priceChecks: [], checklistItems: [], ...overrides,
});
const pillar = (result: ReturnType<typeof computeExecutionScore>, key: string) => result.pillars.find((item) => item.key === key)!;
const farDate = "2027-06-01";
const allValid = (count: number) => Array.from({ length: count }, (_, index) => ({ productId: `p${index + 1}`, expirationDate: farDate }));
const allPriced = (count: number, price = 10) => Array.from({ length: count }, (_, index) => ({ productId: `p${index + 1}`, observedPrice: price }));

describe("Disponibilidade", () => {
  it("(vinculados − em ruptura) ÷ vinculados × 100", () => {
    const result = computeExecutionScore(base({ stockoutProductIds: ["p1", "p2", "p3"] }), DEFAULT_SCORE_CONFIG);
    expect(pillar(result, "availability")).toMatchObject({ value: 70, detail: "3 de 10 Produtos sem gôndola" });
  });
  it("Todos disponíveis (etapa concluída sem ruptura) vale 100", () => {
    expect(pillar(computeExecutionScore(base(), DEFAULT_SCORE_CONFIG), "availability").value).toBe(100);
  });
  it("etapa nunca concluída vale 0, sem redistribuir", () => {
    const result = computeExecutionScore(base({ stockoutStepConcluded: false, validities: allValid(10), priceChecks: allPriced(10) }), DEFAULT_SCORE_CONFIG);
    expect(pillar(result, "availability")).toMatchObject({ value: 0, applicable: true, effectiveWeight: 50 });
    expect(result.score).toBe(50);
  });
  it("ignora ruptura de Produto fora da lista da época e ruptura repetida", () => {
    const result = computeExecutionScore(base({ stockoutProductIds: ["p1", "p1", "intruso"] }), DEFAULT_SCORE_CONFIG);
    expect(pillar(result, "availability").value).toBe(90);
  });
});

describe("Validade", () => {
  it("passa o Produto com registro e nenhuma unidade vencida ou a vencer em 30 dias", () => {
    const result = computeExecutionScore(base({ validities: [...allValid(8), { productId: "p9", expirationDate: "2026-12-10" }, { productId: "p10", expirationDate: "2026-12-15" }] }), DEFAULT_SCORE_CONFIG);
    expect(pillar(result, "validity").value).toBe(80);
    expect(pillar(result, "validity").detail).toContain("2 Produtos vencidos ou a vencer");
  });
  it("o limite é inclusivo: 30 dias reprova e 31 dias passa", () => {
    const thirty = computeExecutionScore(base({ linkedProducts: products(1), validities: [{ productId: "p1", expirationDate: "2027-01-09" }] }), DEFAULT_SCORE_CONFIG);
    const thirtyOne = computeExecutionScore(base({ linkedProducts: products(1), validities: [{ productId: "p1", expirationDate: "2027-01-10" }] }), DEFAULT_SCORE_CONFIG);
    expect(pillar(thirty, "validity").value).toBe(0);
    expect(pillar(thirtyOne, "validity").value).toBe(100);
  });
  it("uma unidade vencida reprova o Produto mesmo com lote novo registrado", () => {
    const result = computeExecutionScore(base({ linkedProducts: products(1), validities: [{ productId: "p1", expirationDate: farDate }, { productId: "p1", expirationDate: "2026-12-01" }] }), DEFAULT_SCORE_CONFIG);
    expect(pillar(result, "validity").value).toBe(0);
  });
  it("Produto sem registro e Produto em ruptura reprovam", () => {
    const result = computeExecutionScore(base({ linkedProducts: products(4), stockoutProductIds: ["p1"], validities: [{ productId: "p1", expirationDate: farDate }, { productId: "p2", expirationDate: farDate }] }), DEFAULT_SCORE_CONFIG);
    expect(pillar(result, "validity").value).toBe(25);
  });
  it("data ilegível reprova", () => {
    const result = computeExecutionScore(base({ linkedProducts: products(1), validities: [{ productId: "p1", expirationDate: "lixo" }] }), DEFAULT_SCORE_CONFIG);
    expect(pillar(result, "validity").value).toBe(0);
  });
});

describe("Preço", () => {
  it("tolerância de ±5% inclusiva, sem erro de ponto flutuante", () => {
    expect(priceWithinTolerance(10.5, 10)).toBe(true);
    expect(priceWithinTolerance(9.5, 10)).toBe(true);
    expect(priceWithinTolerance(1.05, 1)).toBe(true);
    expect(priceWithinTolerance(10.51, 10)).toBe(false);
    expect(priceWithinTolerance(9.49, 10)).toBe(false);
    expect(priceWithinTolerance(10, 0)).toBe(false);
    expect(priceWithinTolerance(Number.NaN, 10)).toBe(false);
  });
  it("conta só Produtos com preço sugerido; sem registro reprova", () => {
    const linked = [{ id: "a", suggestedPrice: 10 }, { id: "b", suggestedPrice: 20 }, { id: "c", suggestedPrice: 5 }, { id: "d", suggestedPrice: null }];
    const result = computeExecutionScore(base({ linkedProducts: linked, priceChecks: [{ productId: "a", observedPrice: 10.4 }, { productId: "b", observedPrice: 25 }, { productId: "d", observedPrice: 1 }] }), DEFAULT_SCORE_CONFIG);
    expect(pillar(result, "price").value).toBe(33.3);
    expect(pillar(result, "price").detail).toContain("2 Produtos fora");
  });
  it("PDV sem Produto com preço sugerido tira o Pilar e redistribui os pesos", () => {
    const result = computeExecutionScore(base({ linkedProducts: products(10, null), validities: allValid(5) }), DEFAULT_SCORE_CONFIG);
    expect(pillar(result, "price")).toMatchObject({ applicable: false, value: null, effectiveWeight: 0 });
    expect(pillar(result, "availability").effectiveWeight).toBe(62.5);
    expect(pillar(result, "validity").effectiveWeight).toBe(37.5);
    expect(result.score).toBe(81.3); // (50×100 + 30×50) ÷ 80 = 81,25, arredondado para 81,3
  });
});

describe("nota da Visita", () => {
  it("exemplo completo: 50/30/20 com Disponibilidade 70, Validade 50 e Preço 50 dá 60", () => {
    const result = computeExecutionScore(base({
      stockoutProductIds: ["p1", "p2", "p3"],
      validities: [...[4, 5, 6, 7, 8].map((n) => ({ productId: `p${n}`, expirationDate: farDate })), { productId: "p9", expirationDate: "2026-12-10" }],
      priceChecks: [...[1, 2, 3, 4, 5].map((n) => ({ productId: `p${n}`, observedPrice: 10.4 })), { productId: "p6", observedPrice: 11 }],
    }), DEFAULT_SCORE_CONFIG);
    expect(pillar(result, "availability").value).toBe(70);
    expect(pillar(result, "validity").value).toBe(50);
    expect(pillar(result, "price").value).toBe(50);
    expect(result.score).toBe(60); // 0,5×70 + 0,3×50 + 0,2×50
  });
  it("tudo certo vale 100 e tudo faltando vale 0", () => {
    expect(computeExecutionScore(base({ validities: allValid(10), priceChecks: allPriced(10) }), DEFAULT_SCORE_CONFIG).score).toBe(100);
    const nothing = computeExecutionScore(base({ stockoutStepConcluded: false }), DEFAULT_SCORE_CONFIG);
    expect(nothing.score).toBe(0);
    expect(nothing.reason).toBeNull();
  });
  it("Não encontrei produtos zera os três Pilares do sistema; a nota sai só do Checklist", () => {
    const config: ScoreConfig = { weights: { availability: 30, validity: 20, price: 10 }, checklistPillars: [{ id: "g", name: "Gôndola", weight: 40 }] };
    const result = computeExecutionScore(base({ noProductsFound: true, checklistItems: [{ pillarId: "g", kind: "yes_no", correct: true, answer: true }] }), config);
    expect(pillar(result, "availability").value).toBe(0);
    expect(pillar(result, "validity").value).toBe(0);
    expect(pillar(result, "price").value).toBe(0);
    expect(result.score).toBe(40); // (0×60 + 100×40) ÷ 100
  });
  it("PDV sem Produtos vinculados tira Disponibilidade, Validade e Preço; sem Pilar do Checklist fica sem nota", () => {
    const result = computeExecutionScore(base({ linkedProducts: [] }), DEFAULT_SCORE_CONFIG);
    expect(result.score).toBeNull();
    expect(result.reason).toBe("no_applicable_pillar");
    expect(result.pillars.every((item) => !item.applicable)).toBe(true);
  });
  it("peso 0 desliga o Pilar e os pesos aplicáveis se redistribuem", () => {
    const config: ScoreConfig = { weights: { availability: 100, validity: 0, price: 0 }, checklistPillars: [] };
    const result = computeExecutionScore(base({ stockoutProductIds: ["p1"] }), config);
    expect(pillar(result, "validity").applicable).toBe(false);
    expect(result.score).toBe(90);
  });
  it("todos os Pilares aplicáveis com peso 0 deixa a Visita sem nota", () => {
    const config: ScoreConfig = { weights: { availability: 0, validity: 0, price: 0 }, checklistPillars: [] };
    expect(computeExecutionScore(base(), config).score).toBeNull();
  });
  it("arredonda para uma casa decimal", () => {
    const config: ScoreConfig = { weights: { availability: 100, validity: 0, price: 0 }, checklistPillars: [] };
    const result = computeExecutionScore(base({ linkedProducts: products(3), stockoutProductIds: ["p1"] }), config);
    expect(result.score).toBe(66.7);
  });
});

describe("Pilares do Checklist", () => {
  const config: ScoreConfig = { weights: { availability: 0, validity: 0, price: 0 }, checklistPillars: [{ id: "g", name: "Espaço na gôndola", weight: 60 }, { id: "m", name: "Material de PDV", weight: 40 }] };
  it("acerto de cada tipo de item", () => {
    expect(checklistItemHit({ pillarId: "g", kind: "yes_no", correct: false, answer: false })).toBe(true);
    expect(checklistItemHit({ pillarId: "g", kind: "yes_no", correct: true, answer: false })).toBe(false);
    expect(checklistItemHit({ pillarId: "g", kind: "yes_no", correct: true, answer: "true" })).toBe(false);
    expect(checklistItemHit({ pillarId: "g", kind: "multiple_choice", correct: ["A", "B"], answer: "B" })).toBe(true);
    expect(checklistItemHit({ pillarId: "g", kind: "multiple_choice", correct: ["A"], answer: "C" })).toBe(false);
    expect(checklistItemHit({ pillarId: "g", kind: "photo", photoCount: 1 })).toBe(true);
    expect(checklistItemHit({ pillarId: "g", kind: "photo", photoCount: 0 })).toBe(false);
    expect(checklistItemHit({ pillarId: "g", kind: "yes_no", correct: true })).toBe(false);
  });
  it("Pilar = itens certos ÷ itens que pontuam; sem resposta vale 0", () => {
    const result = computeExecutionScore(base({ checklistItems: [
      { pillarId: "g", kind: "yes_no", correct: true, answer: true },
      { pillarId: "g", kind: "yes_no", correct: true, answer: false },
      { pillarId: "g", kind: "photo", photoCount: 1 },
      { pillarId: "g", kind: "multiple_choice", correct: ["A"] },
      { pillarId: "m", kind: "photo", photoCount: 2 },
    ] }), config);
    expect(pillar(result, "checklist:g").value).toBe(50);
    expect(pillar(result, "checklist:m").value).toBe(100);
    expect(result.score).toBe(70); // (60×50 + 40×100) ÷ 100
  });
  it("o detalhe cita pelo nome os itens errados ou sem resposta, até 5, sem a resposta certa", () => {
    const wrong = (label: string) => ({ pillarId: "g", label, kind: "yes_no" as const, correct: true, answer: false });
    const right = { pillarId: "g", label: "Certo?", kind: "yes_no" as const, correct: true, answer: true };
    const one = computeExecutionScore(base({ checklistItems: [right, wrong("Gôndola limpa?")] }), config);
    expect(pillar(one, "checklist:g").detail).toBe('1 item errado ou sem resposta de 2: "Gôndola limpa?"');
    const many = computeExecutionScore(base({ checklistItems: ["A", "B", "C", "D", "E", "F", "G"].map(wrong) }), config);
    expect(pillar(many, "checklist:g").detail).toBe('7 itens errados ou sem resposta de 7: "A", "B", "C", "D", "E" e mais 2');
    const allRight = computeExecutionScore(base({ checklistItems: [right] }), config);
    expect(pillar(allRight, "checklist:g").detail).toBe("1 item certo");
    const noLabel = computeExecutionScore(base({ checklistItems: [{ pillarId: "g", kind: "yes_no", correct: true, answer: false }] }), config);
    expect(pillar(noLabel, "checklist:g").detail).toBe("1 item errado ou sem resposta de 1");
  });
  it("Pilar do Checklist sem item que pontua sai da nota daquela Visita", () => {
    const result = computeExecutionScore(base({ checklistItems: [{ pillarId: "m", kind: "photo", photoCount: 1 }] }), config);
    expect(pillar(result, "checklist:g").applicable).toBe(false);
    expect(result.score).toBe(100);
  });
});

describe("validateScoreConfig", () => {
  it("aceita o padrão e recusa soma diferente de 100, peso fracionado ou fora da faixa", () => {
    expect(validateScoreConfig(DEFAULT_SCORE_CONFIG)).toEqual([]);
    expect(validateScoreConfig({ weights: { availability: 50, validity: 30, price: 30 }, checklistPillars: [] })).toContain("Os pesos devem somar 100");
    expect(validateScoreConfig({ weights: { availability: 50.5, validity: 29.5, price: 20 }, checklistPillars: [] })).toContain("Cada peso deve ser um inteiro de 0 a 100");
    expect(validateScoreConfig({ weights: { availability: 120, validity: -10, price: -10 }, checklistPillars: [] })).toContain("Cada peso deve ser um inteiro de 0 a 100");
  });
  it("Pilar do Checklist com peso exige item que pontua e nome único", () => {
    const config: ScoreConfig = { weights: { availability: 40, validity: 30, price: 10 }, checklistPillars: [{ id: "g", name: "Gôndola", weight: 20 }] };
    expect(validateScoreConfig(config)).toEqual(['O Pilar "Gôndola" tem peso e precisa de ao menos um item que pontua']);
    expect(validateScoreConfig(config, { g: 2 })).toEqual([]);
    const twice: ScoreConfig = { weights: { availability: 40, validity: 20, price: 0 }, checklistPillars: [{ id: "a", name: "Gôndola", weight: 20 }, { id: "b", name: "gôndola", weight: 20 }] };
    expect(validateScoreConfig(twice, { a: 1, b: 1 })).toContain('Já existe um Pilar chamado "gôndola"');
  });
});

describe("averageScore", () => {
  it("média simples das notas; sem nota é null, não 0", () => {
    expect(averageScore([80, 100, 60])).toBe(80);
    expect(averageScore([70.5, 71])).toBe(70.8);
    expect(averageScore([null, undefined])).toBeNull();
    expect(averageScore([])).toBeNull();
    expect(averageScore([0, 100, null])).toBe(50);
  });
});
