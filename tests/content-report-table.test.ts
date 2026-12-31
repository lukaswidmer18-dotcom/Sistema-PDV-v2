import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { contentColumns } from "../src/content-columns";
import { ContentReportTable } from "../src/content-report-parts";

const nothing = () => undefined;
const columns = [{ key: "name", label: "PDV" }, { key: "clifor", label: "Clifor" }, { key: "products", label: "Produtos em Ruptura" }];
const control = (filters: Record<string, string> = {}, touched = false) => ({
  state: { filters, sort: null, offsetMinutes: 0 }, query: "", active: Object.keys(filters).length > 0, touched,
  setFilter: nothing, toggleSort: nothing, clearSort: nothing, clear: nothing,
});

function table(rows: Array<Record<string, unknown>>, options: { loading?: boolean; filters?: Record<string, string>; touched?: boolean } = {}) {
  return renderToStaticMarkup(createElement(ContentReportTable, {
    view: "pdvs", columns, rows, control: control(options.filters, options.touched), sortable: ["name"], sort: "name", dir: "asc", onSort: nothing,
    renderCell: (key: string, row: Record<string, unknown>) => String(row[key]), loading: options.loading ?? false,
    empty: { title: "Nada no período", description: "Sem registros." },
  }));
}

describe("tabela de Conteúdo com filtro por coluna", () => {
  it("o tipo do campo sai da coluna e da visão", () => {
    const kinds = (view: string) => contentColumns(view, [{ key: "products", label: "P" }, { key: "day", label: "D" }, { key: "band", label: "S" }, { key: "extra:lote", label: "L" }]).map((column) => column.kind);
    expect(kinds("pdvs")).toEqual(["number", "date", "choice", "text"]);
    expect(kinds("records")).toEqual(["text", "date", "choice", "text"]);
  });

  it("toda coluna tem campo e título clicável, e a ordem do relatório aparece no título", () => {
    const html = table([{ id: "p1", name: "Loja", clifor: "111", products: 2 }]);
    for (const label of ["PDV", "Clifor", "Produtos em Ruptura"]) expect(html).toContain(`aria-label="Filtrar ${label}"`);
    expect(html).toContain("PDV ▲");
    expect(html.match(/class="column-sort"/g)).toHaveLength(3);
  });

  it("filtro sem resultado, ou carregando, não desmonta a tabela", () => {
    expect(table([], { filters: { name: "x" }, touched: true })).toContain("Nada com esse filtro");
    expect(table([], { filters: { name: "x" }, touched: true, loading: true })).toContain('aria-label="Filtrar PDV"');
    expect(table([], { touched: true })).toContain('aria-label="Filtrar PDV"');
  });

  it("sem filtro nenhum, recorte vazio continua como antes", () => {
    expect(table([])).toContain("Nada no período");
    expect(table([])).not.toContain("Filtrar PDV");
    expect(table([], { loading: true })).toContain("skeleton-line");
  });
});
