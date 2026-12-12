/** Modelo .xlsx de cada planilha (ticket 27, Q5): cabeçalho na aba "Dados" (colunas de código em formato Texto) e aba "Instruções" com exemplos inventados. */
import { IMPORT_LIMITS, IMPORT_SPECS, toCsv, type ImportKind } from "./import-domain";
import { buildXlsx } from "./import-xlsx";

export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export function templateFileName(kind: ImportKind): string {
  return `modelo-${kind.replace("_", "-")}.xlsx`;
}

export function buildTemplate(kind: ImportKind): Uint8Array {
  const spec = IMPORT_SPECS[kind];
  const header = spec.columns.map((column) => column.label);
  const textColumns = spec.columns.flatMap((column, index) => (column.textColumn ? [index] : []));
  const instructions: string[][] = [
    [`Planilha de ${spec.label}`],
    [spec.summary],
    [`Cabeçalho na linha 1 da aba "Dados"; a ordem das colunas é livre. Até ${IMPORT_LIMITS.maxRows} linhas por arquivo.`],
    ["Os dados abaixo são inventados, só para mostrar o formato. Apague esta aba ou não a preencha: o sistema lê só a primeira aba."],
    [""],
    ["Coluna", "Obrigatória", "Como preencher", "Exemplo"],
    ...spec.columns.map((column) => [column.label, column.required ? "Sim" : "Não", column.hint, column.example]),
  ];
  return buildXlsx([
    { name: "Dados", rows: [header], textColumns, widths: spec.columns.map((column) => Math.max(16, column.label.length + 6)) },
    { name: "Instruções", rows: instructions, widths: [22, 12, 60, 28] },
  ]);
}

/** Arquivo com as linhas recusadas, no mesmo layout do arquivo enviado, mais a coluna "Erro" (CSV com texto protegido contra fórmula). */
export function buildErrorCsv(headers: readonly string[], rows: ReadonlyArray<{ cells: readonly string[]; error: string }>): string {
  return toCsv([[...headers, "Erro"], ...rows.map((row) => [...row.cells, row.error])]);
}
