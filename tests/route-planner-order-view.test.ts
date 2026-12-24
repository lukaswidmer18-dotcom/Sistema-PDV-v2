import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { OrderSuggestionView, applyRequestBody, type OrderSuggestionResult } from "../src/route-planner-order-view";

const suggestion: OrderSuggestionResult = {
  route: { id: "rt1", routeDate: "2026-12-26", promoterId: "u1", promoterName: "Promotor Um" },
  revision: { number: 2, basis: "vigente" },
  source: "estimativa",
  calculatedAt: "2026-12-24T14:00:00.000Z",
  suggested: true,
  reason: null,
  current: { order: [{ pdvId: "a", name: "Loja A" }, { pdvId: "c", name: "Loja C" }, { pdvId: "b", name: "Loja B" }, { pdvId: "d", name: "Loja D" }], km: 31.4 },
  proposed: { order: [{ pdvId: "a", name: "Loja A" }, { pdvId: "b", name: "Loja B" }, { pdvId: "c", name: "Loja C" }, { pdvId: "d", name: "Loja D" }], km: 24.2 },
  savedKm: 7.2,
  partial: false,
  missing: [],
  canApply: true,
  applyBlockedReason: null,
};
type Props = Parameters<typeof OrderSuggestionView>[0];
const noop = () => undefined;
const render = (overrides: Partial<Props> = {}) => renderToString(createElement(OrderSuggestionView, { suggestion, state: "idle", onAsk: noop, onConfirm: noop, onCancel: noop, ...overrides }));

describe("visão da ordem mais curta", () => {
  it("mostra a ordem atual e a sugerida lado a lado, com os km e a economia, tudo como estimativa", () => {
    const html = render();
    expect(html).toContain("Ordem atual");
    expect(html).toContain("Ordem sugerida");
    expect(html).toContain("31,4 km");
    expect(html).toContain("24,2 km");
    expect(html).toContain("Economia de 7,2 km");
    expect((html.match(/estimativa/gi) ?? []).length).toBeGreaterThanOrEqual(3);
    for (const name of ["Loja A", "Loja B", "Loja C", "Loja D"]) expect(html).toContain(name);
  });

  it("marca as paradas que mudaram de posição", () => {
    const html = render();
    expect((html.match(/is-moved/g) ?? []).length).toBe(4);
    expect(render({ suggestion: { ...suggestion, current: { ...suggestion.current, order: suggestion.proposed.order } } })).not.toContain("is-moved");
  });

  it("com sugestão e permissão, mostra 'Aplicar na Rota'", () => {
    const html = render();
    expect(html).toContain("Aplicar na Rota");
    expect(html).not.toContain("Confirmar e aplicar");
  });

  it("ao pedir a confirmação, explica a Revisão e mostra Confirmar e Cancelar", () => {
    const html = render({ state: "confirming" });
    expect(html).toContain("Confirmar e aplicar");
    expect(html).toContain("Cancelar");
    expect(html).toContain("Revisão");
    expect(html).toContain("Planejador de Rotas");
    expect(html).not.toContain(">Aplicar na Rota<");
  });

  it("aplicando: os botões ficam desligados", () => {
    const html = render({ state: "applying" });
    expect(html).toContain("Aplicando...");
    expect(html).toContain("disabled");
  });

  it("depois de aplicar, avisa e some o botão", () => {
    const html = render({ state: "applied" });
    expect(html).toContain("Ordem aplicada na Rota");
    expect(html).not.toContain("Aplicar na Rota<");
  });

  it("Rota fechada: mostra a sugestão sem botão e diz o motivo", () => {
    const html = render({ suggestion: { ...suggestion, canApply: false, applyBlockedReason: "Dia fechado: só dá para aplicar a ordem em Rota de hoje em diante" } });
    expect(html).toContain("Dia fechado: só dá para aplicar a ordem em Rota de hoje em diante");
    expect(html).not.toContain("Aplicar na Rota");
    expect(html).toContain("Ordem sugerida");
  });

  it("sem sugestão: mostra o motivo, não mostra a segunda lista nem o botão", () => {
    const html = render({ suggestion: { ...suggestion, suggested: false, reason: "A ordem atual já é a mais curta que o Planejador encontrou", savedKm: 0, canApply: false } });
    expect(html).toContain("A ordem atual já é a mais curta que o Planejador encontrou");
    expect(html).not.toContain("Ordem sugerida");
    expect(html).not.toContain("Aplicar na Rota");
  });

  it("parada sem coordenada: avisa que ficou fora da conta e manteve a posição", () => {
    const html = render({ suggestion: { ...suggestion, partial: true, missing: [{ pdvId: "m", name: "Loja Sem Coordenada" }] } });
    expect(html).toContain("Loja Sem Coordenada");
    expect(html).toMatch(/mant[eéê]m a posição/);
  });

  it("deixa claro que nada muda sozinho e não fala de hora, salário nem ranking (ADR 0007)", () => {
    const html = render();
    expect(html).toContain("Nada muda sozinho");
    const lower = html.toLowerCase();
    for (const word of ["ranking", "salário", "hora"]) expect(lower).not.toContain(word);
  });
});

describe("applyRequestBody", () => {
  it("manda a ordem sugerida e a origem 'planner' para a edição de Rota existente", () => {
    expect(applyRequestBody(suggestion)).toEqual({ pdvIds: ["a", "b", "c", "d"], origin: "planner" });
  });
});
