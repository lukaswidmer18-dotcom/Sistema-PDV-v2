import { describe, expect, it } from "vitest";
import { buildRanking, NO_CLOSED_ROUTE_REASON } from "../src/ranking";

const row = (id: string, planned: number, covered: number, score: number | null) => ({ id, name: id.toUpperCase(), planned, covered, score });

describe("Ranking dos Promotores (ticket 12, itens 14 e 15)", () => {
  it("combina Nota média 50 e Cobertura 50 e ordena do maior para o menor", () => {
    const { entries } = buildRanking([row("a", 10, 10, 60), row("b", 10, 5, 100), row("c", 10, 8, 80)]);
    expect(entries.map((entry) => [entry.id, entry.rankScore, entry.position])).toEqual([["a", 80, 1], ["c", 80, 1], ["b", 75, 3]]);
  });

  it("Promotor com Rota fechada e nenhuma Visita com nota tem Nota média 0, sem redistribuir o peso", () => {
    const { entries } = buildRanking([row("a", 4, 4, null)]);
    expect(entries[0]).toMatchObject({ score: 0, hasScoredVisits: false, coverage: 100, rankScore: 50, position: 1 });
  });

  it("sem Rota fechada fica sem posição e com o motivo, nunca com 0 nem 100", () => {
    const ranking = buildRanking([row("a", 0, 0, 90), row("b", 2, 1, 50)]);
    expect(ranking.entries.map((entry) => entry.id)).toEqual(["b"]);
    expect(ranking.unranked).toEqual([{ id: "a", name: "A", reason: NO_CLOSED_ROUTE_REASON }]);
  });

  it("empate no mesmo valor divide a posição e a seguinte pula (1, 1, 3)", () => {
    const { entries } = buildRanking([row("b", 10, 10, 50), row("a", 10, 10, 50), row("c", 10, 1, 10)]);
    expect(entries.map((entry) => entry.position)).toEqual([1, 1, 3]);
  });

  it("desempata a ordem por Cobertura e depois por nome, sem mudar a posição do empate", () => {
    const { entries } = buildRanking([row("x", 10, 5, 100), row("y", 10, 10, 50)]);
    expect(entries.map((entry) => entry.id)).toEqual(["y", "x"]);
    expect(entries.map((entry) => entry.position)).toEqual([1, 1]);
  });

  it("Cobertura nunca passa de 100 mesmo com dado inconsistente", () => {
    const { entries } = buildRanking([row("a", 2, 5, 100)]);
    expect(entries[0].coverage).toBe(100);
    expect(entries[0].rankScore).toBe(100);
  });

  it("lista vazia devolve ranking vazio", () => {
    expect(buildRanking([])).toEqual({ entries: [], unranked: [] });
  });
});
