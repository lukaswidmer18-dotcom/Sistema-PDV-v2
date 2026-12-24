import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RouteAnalysisView, formatCents, formatKm, formatLitres, type RouteAnalysisResult } from "../src/route-planner-analysis-view";

const base: RouteAnalysisResult = {
  route: { id: "rt1", routeDate: "2026-12-24", promoterId: "u1", promoterName: "Promotor Um" },
  revision: { number: 2, basis: "vigente" },
  source: "estimativa",
  calculatedAt: "2026-12-23T20:14:48.000Z",
  totalKm: 12.4,
  legs: [
    { fromPdvId: "p1", toPdvId: "p2", fromName: "Loja Um", toName: "Loja Dois", km: 5.1 },
    { fromPdvId: "p2", toPdvId: "p3", fromName: "Loja Dois", toName: "Loja Três", km: 7.3 },
  ],
  partial: false,
  missing: [],
  reason: null,
  outOfWay: [],
  fuel: { millilitres: 1078, costCents: 667 },
  fare: null,
  costNotice: null,
  transport: { mode: "carro", label: "Carro", basis: "promotor" },
};
const render = (analysis: RouteAnalysisResult) => renderToString(createElement(RouteAnalysisView, { analysis }));

describe("formatadores", () => {
  it("km em pt-BR com uma casa", () => {
    expect(formatKm(12.4)).toBe("12,4 km");
    expect(formatKm(0)).toBe("0,0 km");
  });
  it("litros a partir de mililitros", () => {
    expect(formatLitres(1078)).toBe("1,1 L");
    expect(formatLitres(0)).toBe("0,0 L");
  });
  it("centavos em reais, com milhar", () => {
    expect(formatCents(667)).toBe("R$ 6,67");
    expect(formatCents(5)).toBe("R$ 0,05");
    expect(formatCents(123456)).toBe("R$ 1.234,56");
  });
});

describe("visão da análise de uma Rota", () => {
  it("mostra o total, as pernas e a palavra 'estimativa' ao lado do km e do custo", () => {
    const html = render(base);
    expect(html).toContain("12,4 km");
    expect(html).toContain("Loja Um");
    expect(html).toContain("Loja Três");
    expect(html).toContain("5,1 km");
    expect(html).toContain("R$ 6,67");
    expect(html).toContain("1,1 L");
    expect((html.match(/estimativa/gi) ?? []).length).toBeGreaterThanOrEqual(2);
  });
  it("diz qual Revisão foi usada e quando foi calculado", () => {
    expect(render(base)).toContain("Revisão 2 (vigente)");
    expect(render({ ...base, revision: { number: 1, basis: "entregue" } })).toContain("Revisão 1 (entregue ao Promotor)");
    expect(render(base)).toContain("Calculado em");
  });
  it("sem transporte cadastrado, mostra o km e o aviso, sem custo", () => {
    const html = render({ ...base, fuel: null, transport: { mode: null, label: null, basis: null }, costNotice: "transporte do Promotor não cadastrado: custo não calculado. Cadastre o transporte dele ou o padrão da Empresa" });
    expect(html).toContain("12,4 km");
    expect(html).toContain("transporte do Promotor não cadastrado: custo não calculado");
    expect(html).not.toContain("R$ 6,67");
    expect(html).not.toContain("Transporte:");
  });
  it("diz o transporte do Promotor e de onde vieram os valores do combustível", () => {
    expect(render(base)).toContain("Transporte: Carro (valores do Promotor)");
    expect(render({ ...base, transport: { mode: null, label: null, basis: "empresa" } })).toContain("Transporte: não cadastrado, usando o padrão da Empresa");
  });
  it("transporte público: mostra as passagens e o custo de passagem, sem litros, com 'estimativa' e o que fica de fora", () => {
    const html = render({ ...base, fuel: null, fare: { fareCents: 550, legs: 2, costCents: 1100 }, transport: { mode: "transporte_publico", label: "Transporte público", basis: "promotor" } });
    expect(html).toContain("Transporte: Transporte público (valores do Promotor)");
    expect(html).toContain("Passagens");
    expect(html).toContain("Custo de passagem");
    expect(html).toContain("R$ 11,00");
    expect(html).toMatch(/uma passagem por perna/i);
    expect(html).toMatch(/ida de casa/i);
    expect(html).not.toContain("Custo de combustível");
    expect(html).not.toContain(" L<");
  });
  it("transporte público sem km calculável: mostra o motivo do km e ainda a passagem", () => {
    const html = render({ ...base, totalKm: null, legs: [], fuel: null, partial: true, reason: "Nenhuma parada da Rota tem coordenada", missing: [{ pdvId: "p4", name: "Loja Sem Coordenada" }],
      fare: { fareCents: 550, legs: 1, costCents: 550 }, transport: { mode: "transporte_publico", label: "Transporte público", basis: "promotor" } });
    expect(html).toContain("Nenhuma parada da Rota tem coordenada");
    expect(html).toContain("Custo de passagem");
    expect(html).toContain("R$ 5,50");
    expect(html).not.toContain("Distância");
  });
  it("a pé: mostra o km e o motivo de não ter custo", () => {
    const html = render({ ...base, fuel: null, transport: { mode: "a_pe", label: "A pé", basis: "promotor" }, costNotice: "a pé: sem custo de deslocamento" });
    expect(html).toContain("12,4 km");
    expect(html).toContain("a pé: sem custo de deslocamento");
    expect(html).not.toContain("Custo de combustível");
    expect(html).not.toContain("Custo de passagem");
  });
  it("não se aplica: mostra o km e o motivo, sem dizer que são valores do Promotor", () => {
    const html = render({ ...base, fuel: null, transport: { mode: "nao_se_aplica", label: "Não se aplica", basis: "promotor" }, costNotice: "transporte não se aplica a este Promotor: sem custo de deslocamento" });
    expect(html).toContain("12,4 km");
    expect(html).toContain("transporte não se aplica a este Promotor: sem custo de deslocamento");
    expect(html).toContain("Transporte: não se aplica a este Promotor");
    expect(html).not.toContain("valores do Promotor");
    expect(html).not.toContain("Custo de combustível");
    expect(html).not.toContain("Custo de passagem");
  });
  it("parcial: lista os PDVs sem coordenada e avisa que eles ficaram de fora", () => {
    const html = render({ ...base, partial: true, missing: [{ pdvId: "p4", name: "Loja Sem Coordenada" }] });
    expect(html).toContain("Loja Sem Coordenada");
    expect(html).toMatch(/sem coordenada/i);
    expect(html).toMatch(/cálculo parcial/i);
  });
  it("sem número: mostra o motivo e não mostra km nem custo", () => {
    const html = render({ ...base, totalKm: null, legs: [], fuel: null, partial: true, reason: "Nenhuma parada da Rota tem coordenada", missing: [{ pdvId: "p4", name: "Loja Sem Coordenada" }] });
    expect(html).toContain("Nenhuma parada da Rota tem coordenada");
    expect(html).not.toMatch(/\d km/);
    expect(html).toContain("Loja Sem Coordenada");
  });
  it("lista as paradas fora do caminho, com o desvio, a fatia da Rota e 'estimativa'", () => {
    const html = render({ ...base, outOfWay: [{ pdvId: "p3", name: "Loja Três", detourKm: 42.5, shareOfRoute: 0.32 }] });
    expect(html).toContain("Fora do caminho");
    expect(html).toContain("Loja Três");
    expect(html).toContain("desvio de 42,5 km");
    expect(html).toContain("32% da Rota");
    expect(html).toContain("a partir de 5 km e 30% da Rota");
  });
  it("sem paradas fora do caminho, não mostra a seção", () => {
    expect(render(base)).not.toContain("Fora do caminho");
  });
  it("sem ranking, hora ou salário (ADR 0007)", () => {
    const html = render(base).toLowerCase();
    for (const word of ["ranking", "salário", "hora"]) expect(html).not.toContain(word);
  });
});
