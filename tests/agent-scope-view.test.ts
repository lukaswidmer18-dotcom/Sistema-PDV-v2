import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AgentKnowledge } from "../src/agent-knowledge";
import { AgentScopePicker } from "../src/agent-scope-picker";
import { ALL_PROMOTERS } from "../src/agent-questions";
import { RoutePlannerAnalysisPanel } from "../src/route-planner-analysis-panel";
import { RoutePlannerSummaryPanel } from "../src/route-planner-summary-panel";
import { RouteSweepView, type RouteSweep } from "../src/route-planner-sweep-view";

const noop = () => undefined;
const plain = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("Sobre quem?", () => {
  const picker = (scope: Parameters<typeof AgentScopePicker>[0]["scope"]) => renderToString(createElement(AgentScopePicker, {
    promoters: [{ id: "p1", name: "Ana" }, { id: "p2", name: "Bia" }], scope, onScope: noop,
  }));

  it("começa sem escolha e oferece todos ou um Promotor", () => {
    const text = plain(picker(null));
    expect(text).toContain("Sobre quem você quer ver?");
    expect(text).toContain("Escolha...");
    expect(text).toContain("Todos os Promotores (varredura geral)");
    expect(text).toContain("Ana");
    expect(text).toContain("Bia");
  });

  it("mostra a escolha feita", () => {
    expect(picker(ALL_PROMOTERS)).toMatch(/<option[^>]*value="todos"[^>]*selected/);
    expect(picker({ id: "p2", name: "Bia" })).toMatch(/<option[^>]*value="p2"[^>]*selected/);
  });
});

describe("a escolha não depende do resto", () => {
  it("aparece antes de os cadastros carregarem, e mesmo que eles falhem", () => {
    const text = plain(renderToString(createElement(AgentKnowledge, { scope: null, onScope: noop, onSaved: noop })));
    expect(text).toContain("Todos os Promotores (varredura geral)");
    expect(text).toContain("Carregando...");
  });
});

describe("os painéis seguem a escolha", () => {
  it("o resumo não pergunta o Promotor de novo", () => {
    const html = renderToString(createElement(RoutePlannerSummaryPanel, { promoterId: "p1" }));
    expect(html).toContain("Região");
    expect(html).not.toMatch(/<label>Promotor/);
  });

  it("a análise de um Promotor pede só a data", () => {
    const html = renderToString(createElement(RoutePlannerAnalysisPanel, { promoterId: "p1" }));
    expect(html).toContain('type="date"');
    expect(html).not.toContain("<select");
    expect(plain(html)).toContain("Analisar Rota");
  });

  it("uma Rota aberta pela varredura não mostra o formulário", () => {
    const html = renderToString(createElement(RoutePlannerAnalysisPanel, { routeId: "rt1" }));
    expect(html).not.toContain("<form");
  });
});

describe("varredura do dia", () => {
  const sweep: RouteSweep = {
    date: "2027-01-04", source: "estimativa", calculatedAt: "2027-01-04T12:00:00.000Z",
    routes: [
      { promoterId: "p1", name: "Ana", routeId: "ra", stops: 3, missingCoordinates: [], outOfWay: [], savableKm: null, missingTransport: false },
      {
        promoterId: "p2", name: "Bia", routeId: "rb", stops: 4, missingCoordinates: ["Loja Cega"], outOfWay: [{ name: "Loja Longe", detourKm: 41.2 }],
        savableKm: 12.5, missingTransport: true,
      },
    ],
    withoutRoute: ["Caio"], dayOff: ["Duda"],
  };
  const view = (data: RouteSweep = sweep) => plain(renderToString(createElement(RouteSweepView, { sweep: data, openedId: null, onOpen: noop })));

  it("diz o que precisa de atenção em cada Rota e quem está sem Rota", () => {
    const text = view();
    expect(text).toContain("Ana 3 PDVs Nada a apontar");
    expect(text).toContain("Sem coordenada: Loja Cega");
    expect(text).toContain("Fora do caminho: Loja Longe (41,2 km de desvio)");
    expect(text).toContain("Ordem mais curta economiza 12,5 km");
    expect(text).toContain("Sem transporte cadastrado");
    expect(text).toContain("Sem Rota neste dia: Caio");
    expect(text).toContain("Dia sem Rota marcado: Duda");
    expect(text).toContain("1 de 2 Rotas com algo a ver");
  });

  it("sem nenhuma Rota no dia, diz isso", () => {
    expect(view({ ...sweep, routes: [] })).toContain("Nenhuma Rota neste dia.");
  });
});
