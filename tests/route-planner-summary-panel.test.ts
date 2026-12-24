import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RoutePlannerSummaryPanel, defaultSummaryPeriod, summaryUrl } from "../src/route-planner-summary-panel";

describe("período padrão", () => {
  it("são os 30 dias até hoje, inclusive (dentro do limite de 92)", () => {
    expect(defaultSummaryPeriod(new Date("2026-12-23T12:00:00Z"))).toEqual({ from: "2026-11-24", to: "2026-12-23" });
  });
});

describe("summaryUrl", () => {
  it("monta a consulta só com o que foi escolhido", () => {
    expect(summaryUrl({ from: "2026-12-01", to: "2026-12-31", regionId: "", promoterId: "" })).toBe("/api/route-planner/summary?from=2026-12-01&to=2026-12-31");
    expect(summaryUrl({ from: "2026-12-01", to: "2026-12-31", regionId: "r 1", promoterId: "u1" }))
      .toBe("/api/route-planner/summary?from=2026-12-01&to=2026-12-31&regionId=r+1&promoterId=u1");
  });
});

describe("painel do resumo do período", () => {
  it("mostra datas, Região, Promotor e o botão de ver o resumo, e diz que é estimativa", () => {
    const html = renderToString(createElement(RoutePlannerSummaryPanel));
    expect(html).toContain("Resumo do período");
    expect(html).toContain('type="date"');
    expect(html).toContain("Região");
    expect(html).toContain("Promotor");
    expect(html).toContain("Ver resumo");
    expect(html).toMatch(/estimativa/i);
  });
});
