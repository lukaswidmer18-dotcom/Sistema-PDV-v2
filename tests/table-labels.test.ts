import { describe, expect, it } from "vitest";
import { cellLabels, headerRowIndex } from "../src/table-labels";

const header = (text: string, span = 1) => ({ text, span });

describe("rótulos da tabela no celular", () => {
  it("dá a cada célula o nome da própria coluna", () => {
    const headers = [header("Promotor"), header("PDV"), header(" Início "), header("Fim")];
    expect(cellLabels(headers, [1, 1, 1, 1])).toEqual(["Promotor", "PDV", "Início", "Fim"]);
  });

  it("repete o nome quando o cabeçalho cobre mais de uma coluna", () => {
    expect(cellLabels([header("Cliente"), header("Chaves", 2)], [1, 1, 1])).toEqual(["Cliente", "Chaves", "Chaves"]);
  });

  it("não rotula célula que atravessa colunas, e segue contando depois dela", () => {
    const headers = [header("A"), header("B"), header("C")];
    expect(cellLabels(headers, [2, 1])).toEqual(["", "C"]);
  });

  it("deixa sem rótulo a célula além do cabeçalho", () => {
    expect(cellLabels([header("A")], [1, 1])).toEqual(["A", ""]);
  });

  it("tira a seta de ordenação do nome da coluna", () => {
    expect(cellLabels([header("Promotor ▲"), header("Caixas ▼")], [1, 1])).toEqual(["Promotor", "Caixas"]);
  });
});

describe("qual linha do cabeçalho dá o nome das colunas", () => {
  it("pula as linhas de filtro, e sem filtro continua sendo a última", () => {
    expect(headerRowIndex(["", "column-extra-row column-toggle-row", "column-extra-row column-filter-row"])).toBe(0);
    expect(headerRowIndex(["grupos", ""])).toBe(1);
    expect(headerRowIndex([])).toBe(-1);
  });
});
