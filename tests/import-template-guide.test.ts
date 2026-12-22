import { describe, expect, it } from "vitest";
import { IMPORT_ORDER, IMPORT_SPECS, exampleRowLines, extractRows, mapHeaders, mustComeBefore, reusedInText, sameAsText, type ImportGrid, type ImportKind } from "../src/import-domain";
import { buildTemplate } from "../src/import-templates";
import { listZipEntries, readZipEntry } from "../src/import-zip";

/** O modelo de cada planilha: linha de exemplo ignorada na leitura e instruções que ligam cada coluna à planilha de onde vem. */
const decode = new TextDecoder();
async function instructionsText(kind: ImportKind): Promise<string> {
  const bytes = buildTemplate(kind);
  const entry = listZipEntries(bytes).get("xl/worksheets/sheet2.xml");
  if (!entry) throw new Error("aba Instruções ausente");
  return decode.decode(await readZipEntry(bytes, entry));
}
const exampleGrid = (kind: ImportKind): ImportGrid => ({ headers: IMPORT_SPECS[kind].columns.map((column) => column.label), rows: [IMPORT_SPECS[kind].columns.map((column) => column.example)] });

describe("ligação entre as colunas das planilhas", () => {
  const linked = IMPORT_ORDER.flatMap((kind) => IMPORT_SPECS[kind].columns.filter((column) => column.sameAs).map((column) => ({ kind, column })));

  it("há colunas ligadas a outras planilhas", () => {
    expect(linked.length).toBeGreaterThanOrEqual(6);
  });

  it.each(linked.map((item) => [`${item.kind}.${item.column.key}`, item] as const))("%s aponta para uma coluna que existe, de uma etapa anterior, com o mesmo exemplo", (_name, { kind, column }) => {
    const source = column.sameAs!;
    const target = IMPORT_SPECS[source.kind].columns.find((candidate) => candidate.label === source.label);
    expect(target, "coluna de origem não existe").toBeDefined();
    expect(IMPORT_ORDER.indexOf(source.kind)).toBeLessThan(IMPORT_ORDER.indexOf(kind));
    expect(column.example).toBe(target!.example);
  });

  it("escreve a frase nos dois sentidos e a ordem do que fazer antes", () => {
    const pdvRegion = IMPORT_SPECS.pdvs.columns.find((column) => column.key === "regiao")!;
    expect(sameAsText(pdvRegion)).toBe('Mesma informação da coluna "Nome" da planilha de Regiões (etapa 1).');
    const regionName = IMPORT_SPECS.regions.columns.find((column) => column.key === "nome")!;
    expect(reusedInText("regions", regionName)).toBe('Use o mesmo valor na coluna "Região" de PDVs e na coluna "Região" de Promotores.');
    expect(sameAsText(IMPORT_SPECS.routes.columns.find((column) => column.key === "promotor")!)).toContain("coluna Usuário");
    expect(sameAsText(regionName)).toBe("");
    expect(mustComeBefore("regions")).toEqual([]);
    expect(mustComeBefore("product_pdvs")).toEqual(["products", "pdvs"]);
    expect(mustComeBefore("routes")).toEqual(["pdvs", "promoters"]);
  });
});

describe("aba Instruções do modelo", () => {
  it("diz que a linha 2 é exemplo e o que fazer antes, e liga cada coluna à outra planilha", async () => {
    const text = await instructionsText("product_pdvs");
    expect(text).toContain("Planilha de Produtos por PDV (etapa 4 de 6)");
    expect(text).toContain("Faça antes: Produtos, PDVs");
    expect(text).toContain("A linha 2 da aba");
    expect(text).toContain("o sistema a ignora");
    expect(text).toContain("Mesma informação da coluna &quot;Clifor&quot; da planilha de PDVs (etapa 3)");
    expect(text).toContain("Mesma informação da coluna &quot;Código&quot; da planilha de Produtos (etapa 2)");
  });

  it("a primeira etapa diz que não depende de nenhuma outra e mostra onde o Nome volta a aparecer", async () => {
    const text = await instructionsText("regions");
    expect(text).toContain("primeira etapa");
    expect(text).toContain("Use o mesmo valor na coluna &quot;Região&quot; de PDVs");
  });
});

describe("linha de exemplo na leitura", () => {
  it.each(IMPORT_ORDER)("em %s, o modelo sem mudança não tem linha de dados e a de exemplo é apontada", (kind) => {
    const grid = exampleGrid(kind);
    const mapping = mapHeaders(kind, grid.headers);
    expect(extractRows(kind, grid, mapping)).toEqual([]);
    expect(exampleRowLines(kind, grid, mapping)).toEqual([2]);
  });

  it("lê as linhas de verdade e ignora só a de exemplo, em qualquer lugar do arquivo", () => {
    const grid = exampleGrid("regions");
    grid.rows.push(["Região Real Sul", "America/Sao_Paulo"], [...grid.rows[0]]);
    const mapping = mapHeaders("regions", grid.headers);
    expect(extractRows("regions", grid, mapping).map((row) => row.line)).toEqual([3]);
    expect(exampleRowLines("regions", grid, mapping)).toEqual([2, 4]);
  });

  it("uma linha com o exemplo editado, mesmo em parte, é dado de verdade", () => {
    const grid = exampleGrid("regions");
    grid.rows[0][0] = "Região Exemplo Sul";
    expect(extractRows("regions", grid, mapHeaders("regions", grid.headers))).toHaveLength(1);
  });

  it("vale com as colunas fora de ordem e com colunas opcionais omitidas", () => {
    const grid: ImportGrid = { headers: ["Código", "Nome"], rows: [["PROD-0001", "Produto Exemplo 500 g"], ["PROD-0002", "Produto Real"]] };
    const mapping = mapHeaders("products", grid.headers);
    expect(extractRows("products", grid, mapping).map((row) => row.cells.codigo)).toEqual(["PROD-0002"]);
  });
});
