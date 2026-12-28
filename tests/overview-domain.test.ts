import { describe, expect, it } from "vitest";
import { monthPeriods, variation, variationLabel } from "../src/overview-domain";

describe("períodos do Resumo", () => {
  it("é o mês até hoje, comparado com o mesmo número de dias logo antes", () => {
    expect(monthPeriods("2026-12-23")).toEqual({ period: { from: "2026-12-01", to: "2026-12-23" }, previous: { from: "2026-11-08", to: "2026-11-30" } });
  });

  it("no dia 1 compara um dia com o último do mês anterior, mesmo virando o ano", () => {
    expect(monthPeriods("2026-01-01")).toEqual({ period: { from: "2026-01-01", to: "2026-01-01" }, previous: { from: "2025-12-31", to: "2025-12-31" } });
  });
});

describe("variação contra o período anterior", () => {
  it("é a diferença, com uma casa", () => {
    expect(variation(42.9, 100)).toBe(-57.1);
    expect(variation(3, 1)).toBe(2);
    expect(variation(80, 80)).toBe(0);
  });

  it("sem dado em um dos lados não há variação", () => {
    expect(variation(null, 50)).toBeNull();
    expect(variation(50, null)).toBeNull();
  });
});

describe("texto da variação", () => {
  it("mostra o sinal, a unidade e a vírgula", () => {
    expect(variationLabel(2.5, 1, " p.p.")).toBe("+1,5 p.p. vs. período anterior");
    expect(variationLabel(42.9, 100, " p.p.")).toBe("-57,1 p.p. vs. período anterior");
    expect(variationLabel(3, 3, "")).toBe("Igual ao período anterior");
    expect(variationLabel(null, 3, "")).toBe("Sem comparação com o período anterior");
  });
});
