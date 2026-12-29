/**
 * Botões "Exportar" de uma lista ou relatório (spec pendencias-e-paineis, ticket 08): pede ao servidor as linhas com os
 * filtros da tela (o pedido fica registrado) e monta o arquivo no navegador.
 */
import { useState } from "react";
import { Download } from "lucide-react";
import { requestJson } from "./api-client";
import { downloadFile } from "./download-file";
import type { ExportFormat, ExportPayload, ExportReport } from "./export-domain";
import { buildExportCsv, buildExportXlsx, exportFileName } from "./export-file";
import { XLSX_MIME } from "./import-templates";
import "./export-buttons.css";

const LABELS: Record<ExportFormat, string> = { xlsx: "Excel", csv: "CSV" };

type ExportButtonsProps = {
  report: ExportReport;
  /** Filtros da tela, no formato do endereço (`from=...&to=...`). */
  query: string;
  disabled?: boolean;
};

export function ExportButtons({ report, query, disabled = false }: ExportButtonsProps) {
  const [busy, setBusy] = useState<ExportFormat | null>(null);
  const [error, setError] = useState("");

  async function run(format: ExportFormat) {
    setBusy(format);
    setError("");
    try {
      const payload = await requestJson<ExportPayload>("/api/exports", { method: "POST", body: JSON.stringify({ report, format, query }), timeoutMs: 60_000 });
      const file = format === "xlsx" ? buildExportXlsx(payload) : buildExportCsv(payload);
      downloadFile(exportFileName(report, format, payload.generatedAt), file as BlobPart, format === "xlsx" ? XLSX_MIME : "text/csv;charset=utf-8");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível exportar.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="export-buttons">
      <div role="group" aria-label="Exportar o que está na tela">
        <span><Download size={15} aria-hidden="true" /> Exportar</span>
        {(Object.keys(LABELS) as ExportFormat[]).map((format) => (
          <button key={format} type="button" className="ghost-button" disabled={disabled || busy !== null} onClick={() => void run(format)}>
            {busy === format ? "Gerando..." : LABELS[format]}
          </button>
        ))}
      </div>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
    </div>
  );
}
