import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RoutePlannerSettingsPanel } from "../src/route-planner-settings-panel";

const render = (record: Parameters<typeof RoutePlannerSettingsPanel>[0]["record"], extra: { error?: string; saved?: boolean; saving?: boolean } = {}) =>
  renderToString(createElement(RoutePlannerSettingsPanel, { record, saving: extra.saving ?? false, saved: extra.saved ?? false, error: extra.error ?? "", onSave: () => undefined }));

describe("painel dos parâmetros de combustível do Planejador", () => {
  it("sem cadastro, mostra os dois campos vazios e avisa que Promotor sem transporte fica sem custo", () => {
    const html = render({ settings: null, updatedAt: null, updatedBy: null, canEdit: true });
    expect(html).toContain("Preço do litro");
    expect(html).toContain("Consumo médio");
    expect(html).toContain("sem custo calculado");
    expect(html).not.toContain("Alterado por");
  });
  it("diz que é o padrão da Empresa, usado só por quem ainda não tem transporte cadastrado", () => {
    const html = render({ settings: null, updatedAt: null, updatedBy: null, canEdit: true });
    expect(html).toContain("Padrão da Empresa");
    expect(html).toMatch(/ainda não tem transporte cadastrado/i);
  });
  it("com cadastro, preenche no formato brasileiro e mostra quem alterou", () => {
    const html = render({ settings: { fuelPriceCents: 619, kmPerLiterTenths: 115 }, updatedAt: "2026-12-23 20:14:48", updatedBy: "Admin Um", canEdit: true });
    expect(html).toContain('value="6,19"');
    expect(html).toContain('value="11,5"');
    expect(html).toContain("Alterado por Admin Um");
    expect(html).not.toContain("sem custo calculado");
  });
  it("diz que é só combustível: sem salário nem horas", () => {
    expect(render({ settings: null, updatedAt: null, updatedBy: null, canEdit: true })).toMatch(/salário/i);
  });
  it("tem botão de salvar e, ao salvar, mostra o aviso de sucesso", () => {
    const record = { settings: { fuelPriceCents: 619, kmPerLiterTenths: 115 }, updatedAt: null, updatedBy: null, canEdit: true };
    expect(render(record)).toContain("Salvar parâmetros");
    expect(render(record, { saved: true })).toContain("Parâmetros salvos");
    expect(render(record, { saving: true })).toContain("Salvando...");
  });
  it("mostra o erro do servidor", () => {
    expect(render({ settings: null, updatedAt: null, updatedBy: null, canEdit: true }, { error: "Falhou ao salvar" })).toContain("Falhou ao salvar");
  });
});
