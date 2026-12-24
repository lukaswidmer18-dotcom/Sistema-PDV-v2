import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RoutePlannerAnalysisPanel, findRouteIdOf } from "../src/route-planner-analysis-panel";

describe("findRouteIdOf", () => {
  const rows = [
    { id: "rt1", promoter_id: "u1" }, { id: "rt1", promoter_id: "u1" },
    { id: "rt2", promoter_id: "u2" },
  ];
  it("acha a Rota do Promotor, mesmo com uma linha por parada", () => {
    expect(findRouteIdOf(rows, "u1")).toBe("rt1");
    expect(findRouteIdOf(rows, "u2")).toBe("rt2");
  });
  it("sem Rota do Promotor naquele dia, devolve null", () => {
    expect(findRouteIdOf(rows, "u3")).toBeNull();
    expect(findRouteIdOf([], "u1")).toBeNull();
  });
});

describe("painel da análise de Rota", () => {
  it("mostra os campos de Promotor e data e o botão de analisar", () => {
    const html = renderToString(createElement(RoutePlannerAnalysisPanel));
    expect(html).toContain("Promotor");
    expect(html).toContain('type="date"');
    expect(html).toContain("Analisar Rota");
    expect(html).toMatch(/estimativa/i);
  });
});
