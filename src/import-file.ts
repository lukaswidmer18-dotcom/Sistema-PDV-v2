/** Do arquivo escolhido pelo Admin à grade de texto que vai ao servidor. O servidor revalida tudo; aqui só se lê e se limita. */
import { IMPORT_LIMITS, type ImportGrid } from "./import-domain";
import { ImportFileError, decodeCsvBytes, parseCsv } from "./import-csv";
import { readXlsxGrid } from "./import-xlsx";

function toGrid(rows: string[][]): ImportGrid {
  let headerIndex = rows.findIndex((row) => row.some((cell) => cell.trim()));
  if (headerIndex < 0) throw new ImportFileError("O arquivo está vazio");
  // O ticket manda o cabeçalho na linha 1; linhas vazias antes dele mudariam a numeração dos erros, então são recusadas.
  if (headerIndex > 0) throw new ImportFileError("O cabeçalho precisa estar na linha 1 da planilha");
  headerIndex = 0;
  const body = rows.slice(1);
  while (body.length && !body[body.length - 1].some((cell) => cell.trim())) body.pop();
  const width = Math.min(IMPORT_LIMITS.maxColumns, Math.max(rows[0].length, ...body.map((row) => row.length)));
  const pad = (row: string[]) => Array.from({ length: width }, (_, index) => (row[index] ?? "").replace(/\u00a0/g, " ").trim());
  if (body.length > IMPORT_LIMITS.maxRows + 1000) throw new ImportFileError(`O arquivo tem linhas demais (máximo ${IMPORT_LIMITS.maxRows})`);
  return { headers: pad(rows[0]), rows: body.map(pad) };
}

export async function readImportFile(name: string, bytes: Uint8Array): Promise<ImportGrid> {
  if (bytes.length === 0) throw new ImportFileError("O arquivo está vazio");
  if (bytes.length > IMPORT_LIMITS.maxFileBytes) throw new ImportFileError("O arquivo passa de 5 MB. Divida em arquivos menores");
  const lower = name.toLowerCase();
  if (lower.endsWith(".xlsx")) return toGrid(await readXlsxGrid(bytes, IMPORT_LIMITS.maxColumns));
  if (lower.endsWith(".csv") || lower.endsWith(".txt")) return toGrid(parseCsv(decodeCsvBytes(bytes)));
  if (lower.endsWith(".xls")) throw new ImportFileError("Arquivo .xls antigo não é aceito. Abra no Excel e salve como .xlsx ou CSV");
  throw new ImportFileError("Envie um arquivo .xlsx ou .csv");
}
