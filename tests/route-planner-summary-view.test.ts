import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RouteSummaryView, type RouteSummaryResult } from "../src/route-planner-summary-view";

const base: RouteSummaryResult = {
  period: { from: "2026-12-01", to: "2026-12-31" },
  filters: { regionId: null, promoterId: null },
  source: "estimativa",
  calculatedAt: "2026-12-23T20:14:48.000Z",
  closed: {
    routes: 12, km: 340.5, fuel: { millilitres: 29609, costCents: 18327 }, fare: null, withoutCost: { onFoot: 0, notRegistered: 0, notApplicable: 0 }, partial: false, missingStops: 0,
    completedVisits: 80, kmPerCompletedVisit: 4.3,
    byClass: { A: { km: 40.2, completedVisits: 20 }, B: { km: 100, completedVisits: 25 }, C: { km: 200.3, completedVisits: 35 } },
  },
  planned: { routes: 3, km: 51.2, fuel: { millilitres: 4452, costCents: 2756 }, fare: null, withoutCost: { onFoot: 0, notRegistered: 0, notApplicable: 0 }, partial: false, missingStops: 0 },
  costNotice: null,
  classCAboveFrequency: {
    limitDays: 30, totalPdvs: 2, totalOccurrences: 3,
    items: [
      { pdvId: "p2", name: "Loja C2", count: 2, occurrences: [{ date: "2026-12-10", previousDate: "2026-12-01", daysBetween: 9 }, { date: "2026-12-20", previousDate: "2026-12-10", daysBetween: 10 }] },
      { pdvId: "p3", name: "Loja C3", count: 1, occurrences: [{ date: "2026-12-05", previousDate: "2026-11-30", daysBetween: 5 }] },
    ],
  },
  completeness: { percent: 53, label: "Planejador de Rotas: 53%", coordinatesPercent: 75, missing: ["1 de 4 PDVs ativos sem coordenada", "1 de 2 Promotores ativos sem transporte cadastrado"] },
  returnBasis: "Retorno pela Classe, sem venda no sistema",
};
const render = (summary: RouteSummaryResult) => renderToString(createElement(RouteSummaryView, { summary }));

describe("visão do resumo do período", () => {
  it("km por Classe desconhecido aparece como \"sem coordenada\", nunca como 0,0 km", () => {
    const html = render({ ...base, closed: { ...base.closed, byClass: { A: { km: null, completedVisits: 2 }, B: { km: 0, completedVisits: 0 }, C: { km: 12.5, completedVisits: 1 } } } });
    expect(html).toContain("sem coordenada");
    expect(html).toContain("12,5 km (estimativa)");
    expect(html.match(/0,0 km/g)).toHaveLength(1);
  });
  it("mostra a completude no topo, com o que falta", () => {
    const html = render(base);
    expect(html).toContain("Planejador de Rotas: 53%");
    expect(html).toContain("1 de 4 PDVs ativos sem coordenada");
    expect(html).toContain("1 de 2 Promotores ativos sem transporte cadastrado");
    expect(html.indexOf("Planejador de Rotas: 53%")).toBeLessThan(html.indexOf("340,5 km"));
  });
  it("mostra os cartões das Rotas fechadas: Rotas, km, combustível, Visitas e km por Visita, sempre com 'estimativa'", () => {
    const html = render(base);
    for (const text of ["340,5 km", "R$ 183,27", "29,6 L", "80", "4,3 km"]) expect(html).toContain(text);
    expect((html.match(/estimativa/gi) ?? []).length).toBeGreaterThanOrEqual(3);
  });
  it("separa as Rotas planejadas das fechadas", () => {
    const html = render(base);
    expect(html).toMatch(/planejad/i);
    expect(html).toContain("51,2 km");
  });
  it("mostra a tabela por Classe com km e Visitas", () => {
    const html = render(base);
    for (const text of ["Classe A", "Classe B", "Classe C", "40,2 km", "100,0 km", "200,3 km"]) expect(html).toContain(text);
  });
  it("diz que o retorno é pela Classe, sem venda no sistema", () => {
    expect(render(base)).toContain("Retorno pela Classe, sem venda no sistema");
  });
  it("lista os PDVs de Classe C acima da Frequência, com a Frequência da Empresa", () => {
    const html = render(base);
    expect(html).toContain("Loja C2");
    expect(html).toContain("Loja C3");
    expect(html).toMatch(/30 dias/);
    expect(html).toContain("2 vezes");
    expect(html).toContain("1 vez");
  });
  it("sem Classe C acima da Frequência, diz que não há nenhum", () => {
    const html = render({ ...base, classCAboveFrequency: { limitDays: 30, totalPdvs: 0, totalOccurrences: 0, items: [] } });
    expect(html).toMatch(/nenhum PDV de Classe C/i);
  });
  it("sem transporte cadastrado, mostra quantos Promotores ficaram sem custo e não mostra custo", () => {
    const html = render({ ...base, costNotice: "2 Promotores sem transporte cadastrado: custo não calculado", closed: { ...base.closed, fuel: null }, planned: { ...base.planned, fuel: null } });
    expect(html).toContain("2 Promotores sem transporte cadastrado: custo não calculado");
    expect(html).not.toContain("R$ 183,27");
  });
  it("transporte público: mostra passagens e custo de passagem, separados do combustível", () => {
    const html = render({ ...base, closed: { ...base.closed, fuel: null, fare: { costCents: 123400, legs: 224, routes: 12 } } });
    expect(html).toContain("Passagens");
    expect(html).toContain("224");
    expect(html).toContain("Custo de passagem");
    expect(html).toContain("R$ 1.234,00");
    expect(html).toMatch(/uma passagem por perna/i);
  });
  it("combustível e passagem convivem quando há Promotores com os dois meios", () => {
    const html = render({ ...base, closed: { ...base.closed, fare: { costCents: 5500, legs: 10, routes: 2 } } });
    expect(html).toContain("R$ 183,27");
    expect(html).toContain("R$ 55,00");
  });
  it("as Rotas planejadas também dizem a passagem", () => {
    const html = render({ ...base, planned: { ...base.planned, fuel: null, fare: { costCents: 1650, legs: 3, routes: 1 } } });
    expect(html).toContain("R$ 16,50 de passagem");
  });
  it("sem Promotor sem custo, a completude diz que nada falta de transporte", () => {
    const html = render({ ...base, completeness: { percent: 100, label: "Planejador de Rotas: 100%", coordinatesPercent: 100, missing: [] } });
    expect(html).toMatch(/transporte dos Promotores/i);
  });
  it("sem Rota fechada no período, não inventa km nem km por Visita", () => {
    const html = render({ ...base, closed: { ...base.closed, routes: 0, km: null, fuel: null, kmPerCompletedVisit: null, completedVisits: 0 } });
    expect(html).toMatch(/sem Rota fechada/i);
    expect(html).not.toContain("340,5 km");
  });
  it("resultado parcial avisa das paradas sem coordenada", () => {
    const html = render({ ...base, closed: { ...base.closed, partial: true, missingStops: 7 } });
    expect(html).toMatch(/cálculo parcial/i);
    expect(html).toContain("7 paradas");
  });
  it("sem ranking de Promotores, hora ou salário (ADR 0007)", () => {
    const html = render(base).toLowerCase();
    for (const word of ["ranking", "salário", "hora"]) expect(html).not.toContain(word);
  });
});
