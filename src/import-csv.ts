/** Leitura de CSV para a carga por planilha: UTF-8 (com ou sem BOM) ou Windows-1252, separador `;`, `,` ou tabulação, aspas duplicadas e quebra de linha dentro de aspas. */

export class ImportFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ImportFileError";
  }
}

/** Mais linhas que isto (mesmo vazias) já é arquivo errado; o limite fino de linhas úteis é do servidor. */
export const CSV_MAX_LINES = 20_000;

export function decodeCsvBytes(bytes: Uint8Array): string {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    text = new TextDecoder("windows-1252").decode(bytes);
  }
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function detectDelimiter(text: string): string {
  const firstLine = text.split(/\r\n|\n|\r/).find((line) => line.trim()) ?? "";
  let inQuotes = false;
  const counts: Record<string, number> = { ";": 0, ",": 0, "\t": 0 };
  for (const char of firstLine) {
    if (char === '"') inQuotes = !inQuotes;
    else if (!inQuotes && char in counts) counts[char] += 1;
  }
  const best = Object.entries(counts).sort((left, right) => right[1] - left[1])[0];
  return best[1] > 0 ? best[0] : ";";
}

export function parseCsv(text: string): string[][] {
  const delimiter = detectDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let touched = false;
  const endField = () => { row.push(field); field = ""; };
  const endRow = () => {
    endField();
    rows.push(row);
    row = [];
    touched = false;
    if (rows.length > CSV_MAX_LINES) throw new ImportFileError(`O arquivo tem linhas demais (máximo ${CSV_MAX_LINES} linhas)`);
  };
  for (let position = 0; position < text.length; position += 1) {
    const char = text[position];
    if (inQuotes) {
      if (char === '"') {
        if (text[position + 1] === '"') { field += '"'; position += 1; } else inQuotes = false;
      } else field += char;
      continue;
    }
    if (char === '"' && !field) { inQuotes = true; touched = true; } else if (char === delimiter) { endField(); touched = true; } else if (char === "\r" || char === "\n") {
      if (char === "\r" && text[position + 1] === "\n") position += 1;
      endRow();
    } else { field += char; touched = true; }
  }
  if (inQuotes) throw new ImportFileError("O CSV tem aspas sem fechar");
  if (touched || field) endRow();
  return rows;
}
