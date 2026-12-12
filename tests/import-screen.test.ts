import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CountCards, CredentialsPanel } from "../src/import-results";
import { ImportScreen } from "../src/import-screen";

describe("tela Importar planilhas", () => {
  it("renderiza as seis etapas na ordem da carga, o modelo e o envio", () => {
    const html = renderToString(createElement(ImportScreen));
    const order = ["Regiões", "Produtos", "PDVs", "Produtos por PDV", "Promotores", "Rotas"].map((label) => html.indexOf(`</span>${label}</button>`));
    expect(order.every((position) => position > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(html).toContain("Baixar modelo (.xlsx)");
    expect(html).toContain("Escolher planilha");
    expect(html).toContain('accept=".xlsx,.csv,.txt"');
  });

  it("mostra as contagens e as senhas provisórias com o aviso de que aparecem uma vez", () => {
    const cards = renderToString(createElement(CountCards, { counts: { rows: 3, create: 2, update: 1, unchanged: 0, errorRows: 0, warnings: 0 } }));
    expect(cards).toContain("Novos");
    const panel = renderToString(createElement(CredentialsPanel, { credentials: [{ line: 2, name: "Maria", username: "Maria", temporaryPassword: "Abcdefgh23" }], days: 7, onClose: () => undefined }));
    expect(panel).toContain("Aparece uma única vez");
    expect(panel).toContain("Abcdefgh23");
    expect(panel).toContain("Baixar CSV (uma vez)");
  });
});
