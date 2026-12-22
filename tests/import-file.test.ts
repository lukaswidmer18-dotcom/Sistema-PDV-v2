import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { IMPORT_LIMITS, IMPORT_ORDER, IMPORT_SPECS, mapHeaders, parseCalendarDate } from "../src/import-domain";
import { ImportFileError, decodeCsvBytes, parseCsv } from "../src/import-csv";
import { readImportFile } from "../src/import-file";
import { buildErrorCsv, buildTemplate } from "../src/import-templates";
import { buildXlsx } from "../src/import-xlsx";
import { ZIP_LIMITS, buildStoredZip, crc32 } from "../src/import-zip";

const enc = (text: string) => new TextEncoder().encode(text);

/** ZIP com entrada "deflate", declarando `declaredSize` no cabeçalho (para simular bomba ou mentira). */
function deflatedZip(name: string, content: Uint8Array, declaredSize = content.length) {
  const compressed = deflateRawSync(content);
  const nameBytes = enc(name);
  const u16 = (v: number) => [v & 255, (v >>> 8) & 255];
  const u32 = (v: number) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
  const local = [...u32(0x04034b50), ...u16(20), ...u16(0), ...u16(8), ...u16(0), ...u16(0), ...u32(crc32(content)), ...u32(compressed.length), ...u32(declaredSize), ...u16(nameBytes.length), ...u16(0)];
  const central = [...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0), ...u16(8), ...u16(0), ...u16(0), ...u32(crc32(content)), ...u32(compressed.length), ...u32(declaredSize), ...u16(nameBytes.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(0)];
  const directoryOffset = local.length + nameBytes.length + compressed.length;
  const end = [...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(1), ...u16(1), ...u32(central.length + nameBytes.length), ...u32(directoryOffset), ...u16(0)];
  return Uint8Array.from([...local, ...nameBytes, ...compressed, ...central, ...nameBytes, ...end]);
}

describe("CSV", () => {
  it("lê ; com aspas, aspas duplicadas e quebra de linha dentro do campo", () => {
    expect(parseCsv('Nome;Obs\r\n"Sul; Norte";"diz ""oi""\nlinha 2"\r\nLeste;\r\n')).toEqual([["Nome", "Obs"], ["Sul; Norte", 'diz "oi"\nlinha 2'], ["Leste", ""]]);
  });
  it("detecta vírgula e tabulação", () => {
    expect(parseCsv("a,b\n1,2")).toEqual([["a", "b"], ["1", "2"]]);
    expect(parseCsv("a\tb\n1\t2")).toEqual([["a", "b"], ["1", "2"]]);
  });
  it("lê UTF-8 com BOM e Windows-1252", () => {
    expect(decodeCsvBytes(Uint8Array.from([0xef, 0xbb, 0xbf, ...enc("Região")]))).toBe("Região");
    expect(decodeCsvBytes(Uint8Array.from([0x52, 0x65, 0x67, 0x69, 0xe3, 0x6f]))).toBe("Regiã" + "o");
  });
  it("recusa aspas sem fechar", () => {
    expect(() => parseCsv('a;b\n"x;y')).toThrow(ImportFileError);
  });
});

describe("modelos .xlsx", () => {
  it.each(IMPORT_ORDER)("o modelo de %s volta lido com o cabeçalho completo e a linha de exemplo", async (kind) => {
    const grid = await readImportFile("modelo.xlsx", buildTemplate(kind));
    expect(grid.headers).toEqual(IMPORT_SPECS[kind].columns.map((column) => column.label));
    expect(grid.rows).toEqual([IMPORT_SPECS[kind].columns.map((column) => column.example)]);
    expect(mapHeaders(kind, grid.headers).missing).toEqual([]);
  });

  it("guarda texto como texto, inclusive o que começa com = e o que tem acento, &, < e aspas", async () => {
    const bytes = buildXlsx([{ name: "Dados", rows: [["Clifor", "Nome"], ["000123", "=SOMA(1;2)"], ["7", 'Ação & "Cia" <1>']] }]);
    const grid = await readImportFile("x.xlsx", bytes);
    expect(grid.rows).toEqual([["000123", "=SOMA(1;2)"], ["7", 'Ação & "Cia" <1>']]);
  });
});

describe("leitura de .xlsx de outros programas", () => {
  const workbook = '<workbook xmlns:r="x"><sheets><sheet name="Plan1" sheetId="1" r:id="rId9"/><sheet name="Outra" sheetId="2" r:id="rId2"/></sheets></workbook>';
  const rels = '<Relationships><Relationship Id="rId2" Target="worksheets/sheet1.xml"/><Relationship Id="rId9" Target="worksheets/sheet2.xml"/></Relationships>';
  const sheetOf = (rows: string) => `<worksheet><sheetData>${rows}</sheetData></worksheet>`;

  it("usa a primeira aba do workbook, textos compartilhados, números, booleanos, vazios e linhas puladas", async () => {
    const shared = '<sst><si><t>Clifor</t></si><si><t>Preço</t></si><si><r><t>Mer</t></r><r><t>cado</t></r></si><si><t>x</t><rPh><t>ignorado</t></rPh></si></sst>';
    const sheet2 = sheetOf(
      '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row>'
      + '<row r="3"><c r="A3"><v>123</v></c><c r="B3" t="s"><v>2</v></c><c r="C3"><v>1.5E-3</v></c><c r="D3" t="b"><v>1</v></c></row>'
      + '<row r="4"><c r="A4" t="str"><f>A3&amp;"x"</f><v>123x</v></c><c r="B4" t="inlineStr"><is><t>a &amp; b</t></is></c><c r="C4" s="1"/><c r="E4" t="s"><v>3</v></c></row>',
    );
    const bytes = buildStoredZip([
      { name: "xl/workbook.xml", data: enc(workbook) }, { name: "xl/_rels/workbook.xml.rels", data: enc(rels) },
      { name: "xl/sharedStrings.xml", data: enc(shared) }, { name: "xl/worksheets/sheet1.xml", data: enc(sheetOf('<row r="1"><c r="A1" t="inlineStr"><is><t>aba errada</t></is></c></row>')) },
      { name: "xl/worksheets/sheet2.xml", data: enc(sheet2) },
    ]);
    const grid = await readImportFile("x.xlsx", bytes);
    expect(grid.headers.slice(0, 3)).toEqual(["Clifor", "", "Preço"]);
    // Linha 2 vazia preservada para manter a numeração; fórmula entra como o valor guardado, nunca é calculada.
    expect(grid.rows[0].every((cell) => cell === "")).toBe(true);
    expect(grid.rows[1].slice(0, 4)).toEqual(["123", "Mercado", "0.0015", "TRUE"]);
    expect(grid.rows[2].slice(0, 5)).toEqual(["123x", "a & b", "", "", "x"]);
  });

  it("recusa arquivo que não é .xlsx e formatos antigos", async () => {
    await expect(readImportFile("x.xlsx", enc("isto não é um zip de verdade, nem de longe"))).rejects.toThrow(ImportFileError);
    await expect(readImportFile("x.xls", enc("abc"))).rejects.toThrow(/\.xls/);
    await expect(readImportFile("x.pdf", enc("abc"))).rejects.toThrow(/\.xlsx ou \.csv/);
    await expect(readImportFile("x.csv", new Uint8Array())).rejects.toThrow(/vazio/);
  });

  it("recusa .xlsx com dado corrompido (CRC)", async () => {
    const bytes = buildXlsx([{ name: "Dados", rows: [["Nome"], ["Sul"]] }]);
    const at = bytes.findIndex((_, index) => String.fromCharCode(...bytes.slice(index, index + 3)) === "Sul");
    bytes[at] = 88;
    await expect(readImportFile("x.xlsx", bytes)).rejects.toThrow(/corrompido/);
  });
});

describe("defesa contra zip bomb", () => {
  it("recusa o tamanho declarado acima do teto sem descomprimir", async () => {
    const bytes = deflatedZip("xl/workbook.xml", enc("<workbook/>"), ZIP_LIMITS.maxEntryBytes + 1);
    await expect(readImportFile("x.xlsx", bytes)).rejects.toThrow(/grande demais/);
  });

  it("corta a descompressão que passa do tamanho declarado", async () => {
    const huge = new Uint8Array(20 * 1024 * 1024);
    const bytes = deflatedZip("xl/workbook.xml", huge, 1000);
    await expect(readImportFile("x.xlsx", bytes)).rejects.toThrow(ImportFileError);
  });

  it("recusa arquivo maior que 5 MB antes de abrir", async () => {
    await expect(readImportFile("x.xlsx", new Uint8Array(IMPORT_LIMITS.maxFileBytes + 1))).rejects.toThrow(/5 MB/);
    await expect(readImportFile("x.csv", new Uint8Array(IMPORT_LIMITS.maxFileBytes + 1))).rejects.toThrow(/5 MB/);
  });
});

describe("cabeçalho e arquivo de erros", () => {
  it("exige o cabeçalho na linha 1", async () => {
    await expect(readImportFile("x.csv", enc("\nNome\nSul"))).rejects.toThrow(/linha 1/);
  });
  it("tira linhas vazias do fim e iguala a largura", async () => {
    const grid = await readImportFile("x.csv", enc("Nome;Fuso\nSul\n\n;\n"));
    expect(grid).toEqual({ headers: ["Nome", "Fuso"], rows: [["Sul", ""]] });
  });
  it("o arquivo de erros acrescenta a coluna Erro e protege fórmulas", () => {
    expect(buildErrorCsv(["Nome"], [{ cells: ["=1+1"], error: "Linha 2, Nome: inválido" }])).toBe("﻿Nome;Erro\r\n'=1+1;Linha 2, Nome: inválido\r\n");
  });
});

describe("arquivo gerado por outro programa (openpyxl, com compressão e fórmulas)", () => {
  it("lê a primeira aba, números, datas como número de série, texto com símbolos e fórmula só como valor guardado", async () => {
    const { readFileSync } = await import("node:fs");
    const bytes = new Uint8Array(readFileSync(new URL("./fixtures/openpyxl-exemplo.xlsx", import.meta.url)));
    const grid = await readImportFile("exemplo.xlsx", bytes);
    expect(grid.headers).toEqual(["Clifor", "Nome", "Latitude", "Preço sugerido", "Data", "Obs"]);
    expect(grid.rows[0].slice(0, 4)).toEqual(["000123", "Mercado Á & Cia", "-23.55052", "12.9"]);
    expect(grid.rows[0][4]).toBe("46412");
    expect(parseCalendarDate("46412")).toBe("2027-01-25");
    // openpyxl não calcula a fórmula e não guarda valor: vira vazio, nunca é avaliada.
    expect(grid.rows[0][5]).toBe("");
    expect(grid.rows[1].slice(0, 2)).toEqual(["456", 'Loja "B" <x>']);
    expect(grid.rows[2].every((cell) => cell === "")).toBe(true);
    expect(grid.rows[3].every((cell) => cell === "")).toBe(true);
    expect(grid.rows[4]).toEqual(["777", "Última", "0.1", "1234.5", "25/01/2027", ""]);
  });
});
