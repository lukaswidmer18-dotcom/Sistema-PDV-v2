/**
 * Modelo .xlsx de cada planilha (ticket 27, Q5): aba "Dados" com o cabeçalho e uma linha de exemplo inventada (colunas de código em formato Texto)
 * e aba "Instruções" com o que cada coluna pede e de qual outra planilha vem a mesma informação.
 */
import { IMPORT_LIMITS, IMPORT_ORDER, IMPORT_SPECS, exampleCells, mustComeBefore, reusedInText, sameAsText, toCsv, type ImportKind } from "./import-domain";
import { buildXlsx } from "./import-xlsx";

export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export function templateFileName(kind: ImportKind): string {
  return `modelo-${kind.replace("_", "-")}.xlsx`;
}

export function buildTemplate(kind: ImportKind): Uint8Array {
  const spec = IMPORT_SPECS[kind];
  const header = spec.columns.map((column) => column.label);
  const textColumns = spec.columns.flatMap((column, index) => (column.textColumn ? [index] : []));
  const example = exampleCells(kind);
  const before = mustComeBefore(kind).map((other) => IMPORT_SPECS[other].label);
  const instructions: string[][] = [
    [`Planilha de ${spec.label} (etapa ${IMPORT_ORDER.indexOf(kind) + 1} de ${IMPORT_ORDER.length})`],
    [spec.summary],
    [before.length ? `Faça antes: ${before.join(", ")}. Esta planilha só usa o que elas já gravaram.` : "Esta é a primeira etapa: não depende de nenhuma outra planilha."],
    [`Cabeçalho na linha 1 da aba "Dados"; a ordem das colunas é livre. Até ${IMPORT_LIMITS.maxRows} linhas por arquivo.`],
    ["A linha 2 da aba \"Dados\" é um exemplo inventado: o sistema a ignora. Escreva por cima dela ou apague-a e preencha as suas linhas."],
    ["Esta aba é só ajuda. O sistema lê apenas a primeira aba (\"Dados\")."],
    [""],
    ["Coluna", "Obrigatória", "Como preencher", "Exemplo", "Relação com outras planilhas"],
    ...spec.columns.map((column) => [column.label, column.required ? "Sim" : "Não", column.hint, column.example, [sameAsText(column), reusedInText(kind, column)].filter(Boolean).join(" ")]),
  ];
  return buildXlsx([
    { name: "Dados", rows: [header, spec.columns.map((column) => example[column.key])], textColumns, widths: spec.columns.map((column) => Math.max(16, column.label.length + 6, column.example.length + 2)) },
    { name: "Instruções", rows: instructions, widths: [22, 12, 60, 28, 70] },
  ]);
}

/** Arquivo com as linhas recusadas, no mesmo layout do arquivo enviado, mais a coluna "Erro" (CSV com texto protegido contra fórmula). */
export function buildErrorCsv(headers: readonly string[], rows: ReadonlyArray<{ cells: readonly string[]; error: string }>): string {
  return toCsv([[...headers, "Erro"], ...rows.map((row) => [...row.cells, row.error])]);
}
