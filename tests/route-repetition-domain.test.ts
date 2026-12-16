import { describe, expect, it } from "vitest";
import {
  addDays, cyclePosition, emptyGrid, flattenGrid, gridFromEntries, horizonDates, isoWeekday, parseRepetitionBody, sameList, suspensionOf,
} from "../src/route-repetition-domain";

/** Regras puras da Repetição (rotas-nota-e-importacao/02): ciclo, janela de 14 dias, validação do corpo e entrada suspensa. */
describe("datas e dias da semana", () => {
  it("conta segunda como 1 e domingo como 7", () => {
    expect(isoWeekday("2026-12-14")).toBe(1); // segunda
    expect(isoWeekday("2026-12-16")).toBe(3); // quarta
    expect(isoWeekday("2026-12-20")).toBe(7); // domingo
  });

  it("soma dias passando de mês e de ano", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
});

describe("posição no ciclo", () => {
  it("encaixa as semanas na segunda-feira da semana da data de início", () => {
    // Início numa quarta (2026-12-16): a semana 0 vai de segunda 14/12 a domingo 20/12.
    expect(cyclePosition("2026-12-16", "2026-12-16", 2)).toEqual({ weekIndex: 0, weekday: 3 });
    expect(cyclePosition("2026-12-16", "2026-12-20", 2)).toEqual({ weekIndex: 0, weekday: 7 });
    expect(cyclePosition("2026-12-16", "2026-12-21", 2)).toEqual({ weekIndex: 1, weekday: 1 });
    expect(cyclePosition("2026-12-16", "2026-12-28", 2)).toEqual({ weekIndex: 0, weekday: 1 });
  });

  it("não tem Rota antes da data de início, mesmo na mesma semana", () => {
    expect(cyclePosition("2026-12-16", "2026-12-15", 1)).toBeNull();
    expect(cyclePosition("2026-12-16", "2026-12-14", 4)).toBeNull();
  });

  it("volta à semana 0 depois de 4 semanas", () => {
    expect(cyclePosition("2026-12-14", "2027-01-11", 4)).toEqual({ weekIndex: 0, weekday: 1 });
    expect(cyclePosition("2026-12-14", "2027-01-04", 4)).toEqual({ weekIndex: 3, weekday: 1 });
  });
});

describe("janela de geração", () => {
  it("vai de amanhã a 14 dias à frente e nunca inclui hoje", () => {
    const dates = horizonDates("2026-12-16");
    expect(dates).toHaveLength(14);
    expect(dates[0]).toBe("2026-12-17");
    expect(dates[13]).toBe("2026-12-30");
    expect(dates).not.toContain("2026-12-16");
  });
});

describe("grade", () => {
  it("planifica e remonta a grade na mesma ordem", () => {
    const grid = emptyGrid(2);
    grid[0][0] = ["a", "b"];
    grid[1][6] = ["c"];
    const entries = flattenGrid(grid);
    expect(entries).toEqual([
      { weekIndex: 0, weekday: 1, pdvId: "a", order: 1 },
      { weekIndex: 0, weekday: 1, pdvId: "b", order: 2 },
      { weekIndex: 1, weekday: 7, pdvId: "c", order: 1 },
    ]);
    const rebuilt = gridFromEntries(2, entries.map((entry) => ({ week_index: entry.weekIndex, weekday: entry.weekday, pdv_id: entry.pdvId, order_index: entry.order })).reverse());
    expect(rebuilt).toEqual(grid);
  });

  it("ignora entradas de semanas além do ciclo", () => {
    const rebuilt = gridFromEntries(1, [{ week_index: 2, weekday: 1, pdv_id: "x", order_index: 1 }]);
    expect(rebuilt).toEqual(emptyGrid(1));
  });
});

describe("corpo da Repetição", () => {
  const valid = () => ({ cycleWeeks: 2, startDate: "2026-12-16", grid: [[["a"], [], [], [], [], [], []], [[], ["b", "c"], [], [], [], [], []]] });

  it("aceita um ciclo válido", () => {
    const parsed = parseRepetitionBody(valid());
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.value.grid[1][1]).toEqual(["b", "c"]);
  });

  it.each([
    ["ciclo de 0 semanas", { ...valid(), cycleWeeks: 0 }],
    ["ciclo de 5 semanas", { ...valid(), cycleWeeks: 5 }],
    ["ciclo fracionado", { ...valid(), cycleWeeks: 1.5 }],
    ["ciclo em texto", { ...valid(), cycleWeeks: "2" }],
    ["data inexistente", { ...valid(), startDate: "2026-02-30" }],
    ["data fora do formato", { ...valid(), startDate: "16/12/2026" }],
    ["menos linhas que semanas", { ...valid(), grid: [valid().grid[0]] }],
    ["semana sem 7 dias", { ...valid(), grid: [valid().grid[0].slice(0, 6), valid().grid[1]] }],
    ["dia que não é lista", { ...valid(), grid: [[...valid().grid[0].slice(0, 6), "a"], valid().grid[1]] }],
    ["PDV que não é texto", { ...valid(), grid: [[[1], [], [], [], [], [], []], valid().grid[1]] }],
    ["PDV repetido no dia", { ...valid(), grid: [[["a", "a"], [], [], [], [], [], []], valid().grid[1]] }],
    ["id vazio", { ...valid(), grid: [[[""], [], [], [], [], [], []], valid().grid[1]] }],
    ["dia acima do teto", { ...valid(), grid: [[Array.from({ length: 301 }, (_, index) => `p${index}`), [], [], [], [], [], []], valid().grid[1]] }],
  ])("recusa %s", (_name, body) => {
    expect(parseRepetitionBody(body).ok).toBe(false);
  });

  it("recusa corpo que não é objeto", () => {
    expect(parseRepetitionBody(null).ok).toBe(false);
    expect(parseRepetitionBody("x").ok).toBe(false);
  });
});

describe("entrada suspensa", () => {
  it("vale quando o PDV está ativo e na Região do Promotor", () => {
    expect(suspensionOf({ active: 1, region_id: "r1" }, "r1")).toBeNull();
  });

  it("suspende por PDV desativado, por PDV de outra Região e por Promotor sem Região", () => {
    expect(suspensionOf({ active: 0, region_id: "r1" }, "r1")).toBe("pdv_inactive");
    expect(suspensionOf({ active: 1, region_id: "r2" }, "r1")).toBe("pdv_other_region");
    expect(suspensionOf({ active: 1, region_id: null }, "r1")).toBe("pdv_other_region");
    expect(suspensionOf({ active: 1, region_id: "r1" }, null)).toBe("promoter_without_region");
  });

  it("compara listas na ordem", () => {
    expect(sameList(["a", "b"], ["a", "b"])).toBe(true);
    expect(sameList(["a", "b"], ["b", "a"])).toBe(false);
    expect(sameList(["a"], ["a", "b"])).toBe(false);
  });
});
