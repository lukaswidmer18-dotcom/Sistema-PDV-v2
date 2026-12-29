/**
 * .xlsx mínimo, sem dependência: escreve o modelo de cada planilha e lê a primeira aba de um arquivo enviado.
 * Nunca avalia fórmulas: de uma célula com fórmula só se lê o valor que o Excel já guardou, como texto.
 */
import { ImportFileError } from "./import-csv";
import { buildStoredZip, listZipEntries, readZipEntry } from "./import-zip";

const XML_ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
const escapeXml = (value: string) => value.replace(/[&<>"]/g, (char) => XML_ESCAPES[char]).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");

function columnLetters(index: number): string {
  let letters = "";
  for (let value = index + 1; value > 0; value = Math.floor((value - 1) / 26)) letters = String.fromCharCode(65 + ((value - 1) % 26)) + letters;
  return letters;
}

export type SheetSpec = { name: string; rows: readonly (readonly (string | number)[])[]; textColumns?: readonly number[]; widths?: readonly number[] };

function sheetXml(sheet: SheetSpec): string {
  const cols = sheet.widths || sheet.textColumns?.length
    ? `<cols>${(sheet.widths ?? sheet.rows[0]?.map(() => 18) ?? []).map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"${sheet.textColumns?.includes(index) ? ' style="1"' : ""}/>`).join("")}</cols>`
    : "";
  const rows = sheet.rows.map((cells, rowIndex) => `<row r="${rowIndex + 1}">${cells.map((value, columnIndex) => value === ""
    ? ""
    // Número só quando quem chama passa um número. Texto é sempre texto: `inlineStr` nunca vira número, data nem fórmula, mesmo que comece com "=".
    : typeof value === "number" && Number.isFinite(value)
    ? `<c r="${columnLetters(columnIndex)}${rowIndex + 1}"><v>${value}</v></c>`
    : `<c r="${columnLetters(columnIndex)}${rowIndex + 1}" t="inlineStr"${rowIndex === 0 ? ' s="2"' : ""}><is><t xml:space="preserve">${escapeXml(String(value))}</t></is></c>`).join("")}</row>`).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${cols}<sheetData>${rows}</sheetData></worksheet>`;
}

export function buildXlsx(sheets: readonly SheetSpec[]): Uint8Array {
  const encode = (text: string) => new TextEncoder().encode(text);
  const files = [
    { name: "[Content_Types].xml", data: encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, index) => `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`) },
    { name: "_rels/.rels", data: encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>') },
    { name: "xl/workbook.xml", data: encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((sheet, index) => `<sheet name="${escapeXml(sheet.name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join("")}</sheets></workbook>`) },
    { name: "xl/_rels/workbook.xml.rels", data: encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, index) => `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`) },
    // Estilo 1: formato Texto (@), para as colunas de código não perderem o zero à esquerda; estilo 2: cabeçalho em negrito.
    { name: "xl/styles.xml", data: encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="49" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyNumberFormat="1"/></cellXfs></styleSheet>') },
    ...sheets.map((sheet, index) => ({ name: `xl/worksheets/sheet${index + 1}.xml`, data: encode(sheetXml(sheet)) })),
  ];
  return buildStoredZip(files);
}

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_, entity: string) => {
    if (entity === "amp") return "&";
    if (entity === "lt") return "<";
    if (entity === "gt") return ">";
    if (entity === "quot") return '"';
    if (entity === "apos") return "'";
    const code = entity[1] === "x" ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
    return Number.isFinite(code) && code > 31 && code < 0x110000 ? String.fromCodePoint(code) : "";
  });
}

function textRuns(xml: string): string {
  const withoutPhonetics = xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "");
  let text = "";
  for (const match of withoutPhonetics.matchAll(/<t\b[^>]*?(?:\/>|>([\s\S]*?)<\/t>)/g)) text += decodeEntities(match[1] ?? "");
  return text;
}

function attribute(attributes: string, name: string): string | null {
  const match = new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(attributes);
  return match ? decodeEntities(match[1]) : null;
}

function columnIndex(reference: string): number {
  const letters = /^[A-Za-z]+/.exec(reference)?.[0].toUpperCase() ?? "";
  let value = 0;
  for (const letter of letters) value = value * 26 + (letter.charCodeAt(0) - 64);
  return value - 1;
}

function sharedStrings(xml: string): string[] {
  const list: string[] = [];
  for (const match of xml.matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)) list.push(textRuns(match[1] ?? ""));
  return list;
}

function cellText(attributes: string, body: string, strings: readonly string[]): string {
  const type = attribute(attributes, "t") ?? "n";
  if (type === "inlineStr") return textRuns(/<is\b[^>]*>([\s\S]*?)<\/is>/.exec(body)?.[1] ?? "");
  const raw = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body)?.[1];
  if (raw === undefined) return "";
  const value = decodeEntities(raw);
  if (type === "s") return strings[Number(value)] ?? "";
  if (type === "b") return value === "1" ? "TRUE" : "FALSE";
  if (type === "n" && /e/i.test(value) && Number.isFinite(Number(value))) return String(Number(value));
  return value;
}

const MAX_SHEET_ROW = 20_000;

/** Grade de texto da primeira aba (na ordem do workbook), com as linhas vazias do meio preservadas para manter a numeração. */
export async function readXlsxGrid(bytes: Uint8Array, maxColumns: number): Promise<string[][]> {
  const entries = listZipEntries(bytes);
  const read = async (name: string) => {
    const entry = entries.get(name);
    return entry ? new TextDecoder().decode(await readZipEntry(bytes, entry)) : null;
  };
  if (!entries.has("xl/workbook.xml")) throw new ImportFileError("O arquivo não parece uma planilha .xlsx");
  const workbook = (await read("xl/workbook.xml")) ?? "";
  const relationships = (await read("xl/_rels/workbook.xml.rels")) ?? "";
  const firstSheet = /<sheet\b([^>]*)\/?>/.exec(workbook)?.[1] ?? "";
  const relationId = attribute(firstSheet, "r:id");
  let target = "xl/worksheets/sheet1.xml";
  if (relationId) {
    for (const match of relationships.matchAll(/<Relationship\b([^>]*)\/?>/g)) {
      if (attribute(match[1], "Id") === relationId) {
        const path = attribute(match[1], "Target") ?? "";
        target = path.startsWith("/") ? path.slice(1) : `xl/${path}`;
      }
    }
  }
  const sheet = await read(target);
  if (sheet === null) throw new ImportFileError("Não encontrei a primeira aba da planilha");
  const strings = sharedStrings((await read("xl/sharedStrings.xml")) ?? "");
  const grid: string[][] = [];
  let rowCursor = 0;
  for (const rowMatch of sheet.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const reference = Number(attribute(rowMatch[1], "r"));
    const rowIndex = Number.isInteger(reference) && reference > 0 ? reference - 1 : rowCursor;
    rowCursor = rowIndex + 1;
    if (rowIndex >= MAX_SHEET_ROW) throw new ImportFileError(`A planilha tem linhas demais (máximo ${MAX_SHEET_ROW})`);
    const cells: string[] = [];
    let columnCursor = 0;
    for (const cellMatch of (rowMatch[2] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const position = attribute(cellMatch[1], "r");
      const column = position ? columnIndex(position) : columnCursor;
      columnCursor = column + 1;
      const text = cellText(cellMatch[1], cellMatch[2] ?? "", strings);
      if (column >= maxColumns) { if (text.trim()) throw new ImportFileError(`A planilha tem colunas demais (máximo ${maxColumns})`); continue; }
      while (cells.length < column) cells.push("");
      cells[column] = text;
    }
    while (grid.length < rowIndex) grid.push([]);
    grid[rowIndex] = cells;
  }
  return grid;
}
