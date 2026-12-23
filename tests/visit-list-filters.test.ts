import { describe, expect, it } from "vitest";
import { parseVisitListFilters, visitFilterSql } from "../src/visit-list-filters";

const read = (query: Record<string, string>) => (name: string) => query[name];

describe("parseVisitListFilters", () => {
  it("sem nenhum filtro devolve tudo vazio (comportamento de antes)", () => {
    expect(parseVisitListFilters(read({}))).toEqual({ ok: true, value: { from: "", to: "", promoterId: "", status: "", q: "" } });
  });

  it("aceita período, promotor, status e busca; apara espaços", () => {
    const parsed = parseVisitListFilters(read({ from: "2026-12-01", to: "2026-12-15", promoterId: " u1 ", status: "COMPLETED", q: "  Mercado " }));
    expect(parsed).toEqual({ ok: true, value: { from: "2026-12-01", to: "2026-12-15", promoterId: "u1", status: "COMPLETED", q: "Mercado" } });
  });

  it("aceita só a data inicial ou só a final", () => {
    expect(parseVisitListFilters(read({ from: "2026-12-01" }))).toMatchObject({ ok: true, value: { from: "2026-12-01", to: "" } });
    expect(parseVisitListFilters(read({ to: "2026-12-01" }))).toMatchObject({ ok: true, value: { from: "", to: "2026-12-01" } });
  });

  it("recusa data que não existe", () => {
    expect(parseVisitListFilters(read({ from: "2026-02-30" }))).toMatchObject({ ok: false });
    expect(parseVisitListFilters(read({ to: "ontem" }))).toMatchObject({ ok: false });
  });

  it("recusa período invertido", () => {
    const parsed = parseVisitListFilters(read({ from: "2026-12-10", to: "2026-12-01" }));
    expect(parsed).toEqual({ ok: false, error: "A data final não pode ser anterior à data inicial" });
  });

  it("recusa status desconhecido", () => {
    expect(parseVisitListFilters(read({ status: "QUALQUER" }))).toMatchObject({ ok: false });
  });

  it("aceita os quatro status das Visitas", () => {
    for (const status of ["IN_PROGRESS", "COMPLETED", "INCOMPLETE", "NOT_ATTENDED"]) {
      expect(parseVisitListFilters(read({ status }))).toMatchObject({ ok: true, value: { status } });
    }
  });

  it("limita o tamanho de busca e de id", () => {
    const parsed = parseVisitListFilters(read({ q: "x".repeat(200), promoterId: "y".repeat(200) }));
    expect(parsed).toMatchObject({ ok: true });
    if (parsed.ok) {
      expect(parsed.value.q).toHaveLength(80);
      expect(parsed.value.promoterId).toHaveLength(80);
    }
  });
});

describe("visitFilterSql", () => {
  const none = { from: "", to: "", promoterId: "", status: "", q: "" };

  it("sem filtro não acrescenta condição nem valor", () => {
    expect(visitFilterSql(none, 2)).toEqual({ sql: "", values: [] });
  });

  it("numera os parâmetros a partir do índice dado e devolve os valores na mesma ordem", () => {
    const result = visitFilterSql({ from: "2026-12-01", to: "2026-12-15", promoterId: "u1", status: "COMPLETED", q: "Mercado" }, 3);
    expect(result.values).toEqual(["2026-12-01", "2026-12-15", "u1", "COMPLETED", "%Mercado%", "%Mercado%"]);
    expect(result.sql).toContain("?3");
    expect(result.sql).toContain("?8");
    expect(result.sql).not.toContain("?9");
    expect(result.sql).not.toContain("Mercado");
  });

  it("escapa curinga da busca para não virar padrão", () => {
    const result = visitFilterSql({ ...none, q: "50%_off" }, 2);
    expect(result.values).toEqual(["%50\\%\\_off%", "%50\\%\\_off%"]);
    expect(result.sql).toContain("ESCAPE '\\'");
  });

  it("filtra a data pela data local da Visita, com a data de início como reserva", () => {
    expect(visitFilterSql({ ...none, from: "2026-12-01" }, 2).sql).toContain("COALESCE(v.local_date, substr(v.started_at, 1, 10))");
  });
});
