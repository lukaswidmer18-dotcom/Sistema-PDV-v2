import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ColumnEmptyRow, ColumnHead, TableFooter } from "../src/column-head";
import type { Column, ColumnViewState } from "../src/column-view";

const columns: Column<unknown>[] = [
  { key: "name", label: "PDV", kind: "text" },
  { key: "class", label: "Classe", kind: "choice", options: [{ value: "A", label: "A" }, { value: "B", label: "B" }] },
  { key: "day", label: "Rota", kind: "date" },
  { key: "boxes", label: "Caixas", kind: "number" },
  { key: "actions", label: "Ações", hideLabel: true },
];

const nothing = () => undefined;
const head = (state: Partial<ColumnViewState> = {}) => renderToStaticMarkup(createElement("table", null, createElement(ColumnHead, {
  columns, state: { filters: {}, sort: null, offsetMinutes: 0, ...state }, onFilter: nothing, onSort: nothing,
})));

const row = (html: string, marker: string) => new RegExp(`<tr class="[^"]*${marker}[^"]*">(.*?)</tr>`).exec(html)![1]!;

describe("cabeçalho com filtro sob o título", () => {
  it("põe um campo por coluna filtrável, do tipo certo, e nenhum na coluna de ações", () => {
    const filters = row(head(), "column-filter-row");
    expect(filters).toContain('aria-label="Filtrar PDV"');
    expect(filters).toContain('<option value="" selected="">Todas</option><option value="A">A</option>');
    expect(filters).toMatch(/type="date"[^>]*aria-label="Filtrar Rota"/);
    expect(filters).toContain('aria-label="Filtrar Caixas"');
    expect(filters).not.toContain("Filtrar Ações");
    expect(filters.match(/<th/g)).toHaveLength(5);
  });

  it("o título das colunas filtráveis ordena e diz a ordem atual", () => {
    const html = head({ sort: { key: "boxes", dir: "desc" } });
    expect(html).toContain('aria-sort="descending"');
    expect(html).toContain("Caixas ▼");
    expect(html).toContain('<span class="visually-hidden">Ações</span>');
  });

  it("mostra o que foi digitado", () => {
    expect(head({ filters: { name: "joão", class: "B" } })).toContain('value="joão"');
    expect(head({ filters: { class: "B" } })).toContain('<option value="B" selected="">B</option>');
  });

  it("as linhas que não são o nome das colunas vêm marcadas, para o rótulo do celular pular", () => {
    const rows = [...head().matchAll(/<tr( class="([^"]*)")?>/g)].map((match) => match[2] ?? "");
    expect(rows[0]).toBe("");
    expect(rows.slice(1).every((name) => name.includes("column-extra-row"))).toBe(true);
  });
});

describe("tabela filtrada", () => {
  it("sem resultado continua com o cabeçalho e oferece limpar", () => {
    const html = renderToStaticMarkup(createElement(ColumnEmptyRow, { span: 5, active: true, onClear: nothing, message: "Nenhum PDV" }));
    expect(html).toContain('colSpan="5"');
    expect(html).toContain("Nada com esse filtro");
    expect(html).toContain("Limpar filtros");
  });

  it("sem filtro mostra o aviso da própria tela", () => {
    const html = renderToStaticMarkup(createElement(ColumnEmptyRow, { span: 2, active: false, onClear: nothing, message: "Nenhum PDV" }));
    expect(html).toContain("Nenhum PDV");
    expect(html).not.toContain("Limpar filtros");
  });

  it("o rodapé some quando não há filtro nem outra página", () => {
    const footer = (active: boolean, hasMore: boolean) => renderToStaticMarkup(createElement(TableFooter, {
      label: "Páginas", active, onClear: nothing, page: 1, hasMore, loading: false, onPage: nothing,
    }));
    expect(footer(false, false)).toBe("");
    expect(footer(true, false)).toContain("Limpar filtros");
    expect(footer(false, true)).toContain("Próxima");
  });

  it("o rodapé avisa quando a busca olhou só parte das linhas", () => {
    const html = renderToStaticMarkup(createElement(TableFooter, {
      label: "Páginas", active: true, onClear: nothing, page: 1, hasMore: false, loading: false, onPage: nothing, truncated: true,
    }));
    expect(html).toContain("só parte das linhas");
  });
});

describe("ordem no celular", () => {
  it("o seletor oferece as duas direções de cada coluna e marca a atual", async () => {
    const { sortOptions } = await import("../src/column-head");
    expect(sortOptions(columns.slice(0, 1))).toEqual([{ value: "name|asc", label: "PDV ▲" }, { value: "name|desc", label: "PDV ▼" }]);
    expect(sortOptions(columns.slice(4))).toEqual([]);
  });
});
