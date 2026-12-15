import { describe, expect, it } from "vitest";
import {
  BOXES_SORTS, CONTENT_QUERY_MAX, addMonths, contentSearchParams, dataUntilText, parseContentFilters, periodForShortcut, periodProblem, shiftDay, shortcutOfPeriod,
  type ContentFilters,
} from "../src/content-report-domain";

const TODAY = "2026-12-15";

function ok(query: Record<string, string>): ContentFilters {
  const result = parseContentFilters(query, TODAY);
  if (!result.ok) throw new Error(result.error);
  return result.value;
}

describe("datas do relatório", () => {
  it("soma dias e meses, e dia que não existe cai no último dia do mês", () => {
    expect(shiftDay("2026-03-01", -1)).toBe("2026-02-28");
    expect(shiftDay("2026-12-31", 1)).toBe("2027-01-01");
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2028-02-29", 12)).toBe("2029-02-28");
    expect(addMonths("2026-01-01", -1)).toBe("2025-12-01");
  });

  it("atalhos de período a partir de hoje", () => {
    expect(periodForShortcut("today", TODAY)).toEqual({ from: TODAY, to: TODAY });
    expect(periodForShortcut("yesterday", TODAY)).toEqual({ from: "2026-12-14", to: "2026-12-14" });
    expect(periodForShortcut("last7", TODAY)).toEqual({ from: "2026-12-09", to: TODAY });
    expect(periodForShortcut("month", TODAY)).toEqual({ from: "2026-12-01", to: TODAY });
    expect(periodForShortcut("previousMonth", TODAY)).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(periodForShortcut("previousMonth", "2026-01-10")).toEqual({ from: "2025-12-01", to: "2025-12-31" });
    expect(shortcutOfPeriod("2026-12-01", TODAY, TODAY)).toBe("month");
    expect(shortcutOfPeriod("2026-05-01", "2026-05-09", TODAY)).toBeNull();
  });
});

describe("período", () => {
  it("aceita até 12 meses e recusa 12 meses e um dia", () => {
    expect(periodProblem("2026-01-01", "2026-12-31")).toBeNull();
    expect(periodProblem("2026-01-01", "2027-01-01")).toMatch(/12 meses/);
    expect(periodProblem("2026-03-15", "2027-03-14")).toBeNull();
    expect(periodProblem("2026-03-15", "2027-03-15")).toMatch(/12 meses/);
  });

  it("recusa data inexistente e início depois do fim, com mensagem clara", () => {
    expect(periodProblem("2026-02-30", "2026-03-01")).toMatch(/datas reais/);
    expect(periodProblem("nada", "2026-03-01")).toMatch(/datas reais/);
    expect(periodProblem("2026-03-10", "2026-03-09")).toMatch(/inicial não pode ser depois/);
    expect(periodProblem("2026-03-10", "2026-03-10")).toBeNull();
  });
});

describe("parseContentFilters", () => {
  it("padrão: mês corrente, Visitas completas e incompletas, por Promotor, nome crescente", () => {
    expect(ok({})).toMatchObject({ from: "2026-12-01", to: TODAY, situation: "all", view: "promoters", sort: "name", dir: "asc", page: 1, regionId: null, promoterId: null, pdvId: null, pdvQuery: "" });
  });

  it("a lista de Visitas começa pela mais recente", () => {
    expect(ok({ view: "visits" })).toMatchObject({ sort: "day", dir: "desc" });
    expect(ok({ view: "visits", sort: "boxes" })).toMatchObject({ sort: "boxes", dir: "asc" });
    expect(ok({ view: "visits", sort: "boxes", dir: "desc" })).toMatchObject({ dir: "desc" });
  });

  it("recusa o que não vale: período, situação, visão, coluna, direção, página e busca longa", () => {
    const bad = (query: Record<string, string>) => { const result = parseContentFilters(query, TODAY); expect(result.ok).toBe(false); return result.ok ? "" : result.error; };
    expect(bad({ from: "2025-01-01", to: "2026-01-02" })).toMatch(/12 meses/);
    expect(bad({ situation: "todas" })).toMatch(/Situação/);
    expect(bad({ view: "constructor" })).toMatch(/Visão/);
    expect(bad({ view: "toString" })).toMatch(/Visão/);
    expect(bad({ sort: "latitude" })).toMatch(/ordenação/);
    expect(bad({ view: "pdvs", sort: "promoter" })).toMatch(/ordenação/);
    expect(bad({ dir: "sideways" })).toMatch(/Direção/);
    expect(bad({ page: "0" })).toMatch(/Página/);
    expect(bad({ page: "1.5" })).toMatch(/Página/);
    expect(bad({ page: "10001" })).toMatch(/Página/);
    expect(bad({ q: "x".repeat(CONTENT_QUERY_MAX + 1) })).toMatch(/80 caracteres/);
  });

  it("o endereço reproduz o recorte: filtros viram parâmetros e voltam iguais", () => {
    const filters = ok({ from: "2026-05-01", to: "2026-05-31", regionId: "r1", promoterId: "p1", pdvId: "d1", q: "Loja", situation: "completed", view: "visits", sort: "boxes", dir: "desc", page: "3" });
    const params = contentSearchParams(filters, TODAY);
    expect(ok(Object.fromEntries(params))).toEqual(filters);
    expect(contentSearchParams(ok({}), TODAY).toString()).toBe("");
  });

  it("cada visão tem uma coluna padrão que é ordenável", () => {
    for (const sorts of Object.values(BOXES_SORTS)) expect(sorts.keys).toContain(sorts.default);
  });
});

describe("dataUntilText", () => {
  it("escreve 'dados até hh:mm' no fuso pedido e fica vazio com data inválida", () => {
    expect(dataUntilText("2026-12-15T15:07:00.000Z", "America/Sao_Paulo")).toBe("dados até 12:07");
    expect(dataUntilText("2026-12-15T15:07:00.000Z", "UTC")).toBe("dados até 15:07");
    expect(dataUntilText("lixo")).toBe("");
  });
});
