import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PromoterTransportFields } from "../src/promoter-transport-fields";
import { emptyTransportDraft, type TransportDraft } from "../src/promoter-transport-draft";
import { RoutePlannerTransportPanel, type TransportListResponse } from "../src/route-planner-transport-panel";

const noop = () => undefined;
const fields = (draft: TransportDraft) => renderToString(createElement(PromoterTransportFields, { draft, onChange: noop, disabled: false }));

describe("campos de transporte do Promotor", () => {
  it("oferece os quatro meios e deixa pular", () => {
    const html = fields(emptyTransportDraft);
    for (const text of ["Não informar agora", "Carro", "Moto", "A pé", "Transporte público"]) expect(html).toContain(text);
    expect(html).not.toContain("Consumo");
    expect(html).not.toContain("Passagem");
  });
  it("carro e moto pedem combustível, consumo e preço do litro (varia por região)", () => {
    for (const mode of ["carro", "moto"] as const) {
      const html = fields({ ...emptyTransportDraft, mode });
      for (const text of ["Combustível", "Gasolina", "Etanol", "Diesel", "Consumo (km por litro)", "Preço do litro (R$)"]) expect(html, mode).toContain(text);
      expect(html).toMatch(/região/i);
      expect(html).not.toContain("Passagem");
    }
  });
  it("a pé não pede nada e diz que não tem custo", () => {
    const html = fields({ ...emptyTransportDraft, mode: "a_pe" });
    expect(html).toMatch(/sem custo/i);
    expect(html).not.toContain("Consumo");
    expect(html).not.toContain("Passagem (R$)");
  });
  it("não se aplica não pede nada e explica que não entra em custo nem no padrão da Empresa", () => {
    const html = fields({ ...emptyTransportDraft, mode: "nao_se_aplica" });
    expect(html).toContain("Não se aplica");
    expect(html).toMatch(/sem custo/i);
    expect(html).toMatch(/padrão da Empresa/i);
    expect(html).not.toContain("Consumo");
    expect(html).not.toContain("Passagem (R$)");
  });
  it("transporte público pede só o valor da passagem", () => {
    const html = fields({ ...emptyTransportDraft, mode: "transporte_publico", fare: "5,50" });
    expect(html).toContain("Passagem (R$)");
    expect(html).toContain('value="5,50"');
    expect(html).not.toContain("Consumo");
  });
  it("preenche os campos com o rascunho recebido", () => {
    const html = fields({ ...emptyTransportDraft, mode: "carro", consumption: "11,5", price: "6,19" });
    expect(html).toContain('value="11,5"');
    expect(html).toContain('value="6,19"');
  });
});

const list = (promoters: TransportListResponse["promoters"]): TransportListResponse => ({ promoters, totals: { promoters: promoters.length, registered: promoters.filter((item) => item.transport).length } });
const panel = (data: TransportListResponse, extra: { error?: string; savingId?: string | null } = {}) =>
  renderToString(createElement(RoutePlannerTransportPanel, { data, error: extra.error ?? "", savingId: extra.savingId ?? null, savedId: null, onSave: noop }));

describe("painel do transporte dos Promotores", () => {
  const data = list([
    { id: "p2", name: "Ana Promotora", regionName: "Norte", transport: null },
    { id: "p1", name: "Bruno Promotor", regionName: "Sul", transport: { mode: "carro", fuelType: "gasolina", kmPerLiterTenths: 115, fuelPriceCents: 619 } },
    { id: "p3", name: "Caio Promotor", regionName: "Sul", transport: { mode: "transporte_publico", fareCents: 550 } },
  ]);

  it("mostra quantos Promotores têm transporte cadastrado", () => {
    expect(panel(data)).toContain("2 de 3");
  });
  it("lista cada Promotor com a Região e o transporte, em um texto só", () => {
    const html = panel(data);
    expect(html).toContain("Bruno Promotor");
    expect(html).toContain("Sul");
    expect(html).toContain("Carro, gasolina, 11,5 km/l, R$ 6,19 por litro");
    expect(html).toContain("Transporte público, passagem de R$ 5,50");
    expect(html).toContain("Não cadastrado");
  });
  it("mantém a ordem recebida (nome) e não mostra km, custo nem posição", () => {
    const html = panel(data);
    expect(html.indexOf("Ana Promotora")).toBeLessThan(html.indexOf("Bruno Promotor"));
    expect(html.indexOf("Bruno Promotor")).toBeLessThan(html.indexOf("Caio Promotor"));
    expect(html).not.toMatch(/ranking|posição|custo estimado/i);
  });
  it("diz que o dado é do Admin e que não é salário nem hora", () => {
    const html = panel(data);
    expect(html).toMatch(/só o Admin/i);
    expect(html).toMatch(/salário/i);
  });
  it("sem Promotor ativo, mostra o aviso em vez da tabela", () => {
    const html = panel(list([]));
    expect(html).toMatch(/nenhum promotor ativo/i);
    expect(html).not.toContain("<table");
  });
  it("mostra o erro do servidor", () => {
    expect(panel(data, { error: "Falhou ao salvar" })).toContain("Falhou ao salvar");
  });
});
