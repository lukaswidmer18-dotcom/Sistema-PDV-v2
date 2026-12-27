import { describe, expect, it } from "vitest";
import { EMPTY_VISIT_FILTERS, VISITS_PAGE_SIZE, changeVisitFilters, hasActiveVisitFilters, parseStoredVisitFilters, visitFiltersProblem, visitsQuery } from "../src/visit-filters-model";

describe("modelo dos filtros de Visitas", () => {
  it("começa sem filtro, na página 1", () => {
    expect(EMPTY_VISIT_FILTERS).toEqual({ from: "", to: "", promoterId: "", status: "", q: "", page: 1 });
    expect(hasActiveVisitFilters(EMPTY_VISIT_FILTERS)).toBe(false);
  });

  it("mudar um filtro volta para a página 1; mudar só a página, não", () => {
    const onPage3 = { ...EMPTY_VISIT_FILTERS, page: 3 };
    expect(changeVisitFilters(onPage3, { status: "COMPLETED" })).toEqual({ ...EMPTY_VISIT_FILTERS, status: "COMPLETED", page: 1 });
    expect(changeVisitFilters(onPage3, { page: 4 }).page).toBe(4);
  });

  it("não altera o objeto de origem", () => {
    const before = { ...EMPTY_VISIT_FILTERS };
    changeVisitFilters(EMPTY_VISIT_FILTERS, { q: "x" });
    expect(EMPTY_VISIT_FILTERS).toEqual(before);
  });

  it("monta a consulta só com o que está preenchido", () => {
    expect(visitsQuery(EMPTY_VISIT_FILTERS)).toBe(`/api/visits?page=1&pageSize=${VISITS_PAGE_SIZE}&missedStops=1`);
    const query = visitsQuery({ from: "2026-12-01", to: "2026-12-15", promoterId: "u 1", status: "COMPLETED", q: " Mercado & Cia ", page: 2 });
    const params = new URL(query, "https://x.test").searchParams;
    expect(Object.fromEntries(params)).toEqual({ page: "2", pageSize: String(VISITS_PAGE_SIZE), missedStops: "1", from: "2026-12-01", to: "2026-12-15", promoterId: "u 1", status: "COMPLETED", q: "Mercado & Cia" });
  });

  it("aponta período invertido antes de pedir ao servidor", () => {
    expect(visitFiltersProblem({ ...EMPTY_VISIT_FILTERS, from: "2026-12-10", to: "2026-12-01" })).toMatch(/final/);
    expect(visitFiltersProblem({ ...EMPTY_VISIT_FILTERS, from: "2026-12-01", to: "2026-12-10" })).toBe("");
    expect(visitFiltersProblem({ ...EMPTY_VISIT_FILTERS, from: "2026-12-10" })).toBe("");
  });

  it("lê o valor guardado só se tiver o formato certo", () => {
    const good = { from: "2026-12-01", to: "", promoterId: "u1", status: "INCOMPLETE", q: "x", page: 2 };
    expect(parseStoredVisitFilters(good)).toEqual(good);
    expect(parseStoredVisitFilters({ ...good, status: "XYZ" })).toBeNull();
    expect(parseStoredVisitFilters({ ...good, page: 0 })).toBeNull();
    expect(parseStoredVisitFilters({ ...good, page: 1.5 })).toBeNull();
    expect(parseStoredVisitFilters({ ...good, from: 20261201 })).toBeNull();
    expect(parseStoredVisitFilters({ ...good, from: "ontem" })).toBeNull();
    expect(parseStoredVisitFilters(null)).toBeNull();
    expect(parseStoredVisitFilters("texto")).toBeNull();
  });

  it("ignora campo a mais vindo do armazenamento", () => {
    expect(parseStoredVisitFilters({ ...EMPTY_VISIT_FILTERS, extra: "<script>" })).toEqual(EMPTY_VISIT_FILTERS);
  });

  it("acusa filtro ativo em qualquer campo menos a página", () => {
    expect(hasActiveVisitFilters({ ...EMPTY_VISIT_FILTERS, page: 5 })).toBe(false);
    for (const change of [{ from: "2026-12-01" }, { to: "2026-12-01" }, { promoterId: "u1" }, { status: "COMPLETED" as const }, { q: "x" }]) {
      expect(hasActiveVisitFilters({ ...EMPTY_VISIT_FILTERS, ...change })).toBe(true);
    }
  });
});
