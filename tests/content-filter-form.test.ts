import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ContentFilterForm } from "../src/content-report-parts";
import { parseStockoutFilters } from "../src/content-stockout-domain";

/**
 * Clicar numa linha "Por Região" pode escolher uma Região já desativada (com Visitas antigas). Ela não vem na lista de
 * filtros, e a caixa não pode mostrar "Todas" enquanto o relatório está recortado por ela.
 */
function regionSelect(regionId: string | null, regions: Array<{ id: string; name: string }>): string {
  const parsed = parseStockoutFilters(regionId ? { regionId } : {}, "2026-12-26");
  if (!parsed.ok) throw new Error(parsed.error);
  const html = renderToStaticMarkup(createElement(ContentFilterForm, {
    filters: parsed.value, draft: { from: parsed.value.from, to: parsed.value.to, q: "" }, onDraft: () => undefined,
    options: { regions, promoters: [], products: [] }, today: "2026-12-26", onChange: () => undefined, onShortcut: () => undefined, onSubmit: () => undefined,
  }));
  return /Região<select[^>]*>(.*?)<\/select>/.exec(html)![1]!;
}

const campinas = { id: "r1", name: "Campinas" };
const manaus = { id: "r2", name: "Manaus" };

describe("filtro de Região", () => {
  it("Região fora da lista aparece escolhida e 'Todas' continua disponível para sair dela", () => {
    for (const regions of [[campinas, manaus], [campinas]]) {
      const select = regionSelect("r9", regions);
      expect(select).toContain('<option value="r9" selected="">Região escolhida</option>');
      expect(select).toContain('<option value="">Todas</option>');
    }
  });

  it("Região da lista não ganha opção extra, e com uma Região só não há 'Todas'", () => {
    expect(regionSelect("r1", [campinas, manaus])).not.toContain("Região escolhida");
    expect(regionSelect(null, [campinas])).toBe('<option value="r1">Campinas</option>');
  });
});
