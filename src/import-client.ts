/** Chamadas e arquivos da tela "Importar planilhas": fala com /api/imports e monta os downloads. Sem estado de tela. */
import { ApiError, requestJson } from "./api-client";
import { IMPORT_LIMITS, toCsv, type ImportGrid, type ImportKind } from "./import-domain";
import { readImportFile } from "./import-file";
import { ImportFileError } from "./import-csv";
import type { BatchSummary, CommitResult, Credential, PreviewResult } from "./import-service";
import { buildErrorCsv, buildTemplate, templateFileName, XLSX_MIME } from "./import-templates";

export type { BatchSummary, CommitResult, Credential, PreviewResult };
export type ImportListing = { batches: BatchSummary[]; order: Array<{ kind: ImportKind; label: string }> };

export const listImports = () => requestJson<ImportListing>("/api/imports");

export const previewImport = (kind: ImportKind, fileName: string, grid: ImportGrid) =>
  requestJson<PreviewResult>("/api/imports/preview", { method: "POST", body: JSON.stringify({ kind, fileName, ...grid }), timeoutMs: 60_000 });

export const commitImport = (kind: ImportKind, fileName: string, grid: ImportGrid, batchId: string, confirmImpact: boolean) =>
  requestJson<CommitResult>("/api/imports/commit", { method: "POST", body: JSON.stringify({ kind, fileName, batchId, confirmImpact, ...grid }), timeoutMs: 180_000 });

export async function readChosenFile(file: File): Promise<ImportGrid> {
  if (file.size > IMPORT_LIMITS.maxFileBytes) throw new ImportFileError("O arquivo passa de 5 MB. Divida em arquivos menores");
  return readImportFile(file.name, new Uint8Array(await file.arrayBuffer()));
}

export function describeImportError(error: unknown): string {
  if (error instanceof ImportFileError) return error.message;
  if (error instanceof ApiError || error instanceof Error) return error.message;
  return "Não foi possível concluir a importação";
}

function download(name: string, data: BlobPart, type: string): void {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const downloadTemplate = (kind: ImportKind) => download(templateFileName(kind), buildTemplate(kind) as BlobPart, XLSX_MIME);

export function downloadRowErrors(preview: PreviewResult, grid: ImportGrid): void {
  const rows = preview.rowErrors.map((entry) => ({ cells: grid.rows[entry.line - 2] ?? [], error: `Linha ${entry.line}: ${entry.message}` }));
  download(`linhas-com-erro-${preview.kind.replace("_", "-")}.csv`, buildErrorCsv(grid.headers, rows), "text/csv;charset=utf-8");
}

/** Lista das senhas provisórias, baixada uma vez. O texto vai protegido contra fórmula e nunca é guardado em outro lugar. */
export function downloadCredentials(credentials: readonly Credential[]): void {
  download("senhas-provisorias-promotores.csv", toCsv([["Nome", "Usuário", "Senha provisória"], ...credentials.map((item) => [item.name, item.username, item.temporaryPassword])]), "text/csv;charset=utf-8");
}

export const credentialsText = (credentials: readonly Credential[]) => credentials.map((item) => `${item.name}\t${item.username}\t${item.temporaryPassword}`).join("\n");
