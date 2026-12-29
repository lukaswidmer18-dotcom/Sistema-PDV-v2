import { useCallback, useEffect, useRef, useState } from "react";
import { FileSpreadsheet, Download, Upload } from "lucide-react";
import { useBeforeUnloadGuard } from "./use-back-layer";
import { IMPORT_LIMITS, IMPORT_ORDER, IMPORT_SPECS, sameAsText, type ImportGrid, type ImportKind } from "./import-domain";
import { ApiError } from "./api-client";
import { commitImport, describeImportError, downloadTemplate, listImports, previewImport, readChosenFile, type BatchSummary, type CommitResult, type PreviewResult } from "./import-client";
import { CredentialsPanel, PreviewPanel, ResultPanel } from "./import-results";
import "./import-screen.css";

type Loaded = { fileName: string; grid: ImportGrid };

function formatWhen(value: string) {
  return new Date(`${value.replace(" ", "T")}Z`).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

export function ImportScreen() {
  const [kind, setKind] = useState<ImportKind>("regions");
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [result, setResult] = useState<CommitResult | null>(null);
  const [credentials, setCredentials] = useState<CommitResult["credentials"]>([]);
  const [confirmImpact, setConfirmImpact] = useState(false);
  const [busy, setBusy] = useState<"" | "reading" | "checking" | "saving">("");
  const [error, setError] = useState("");
  const [history, setHistory] = useState<BatchSummary[] | null>(null);
  const batchId = useRef<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const spec = IMPORT_SPECS[kind];
  useBeforeUnloadGuard(credentials.length > 0);

  const loadHistory = useCallback(async () => {
    try { setHistory((await listImports()).batches); } catch (cause) { setError(describeImportError(cause)); }
  }, []);
  useEffect(() => { void loadHistory(); }, [loadHistory]);

  function reset(nextKind: ImportKind) {
    setKind(nextKind); setLoaded(null); setPreview(null); setResult(null); setConfirmImpact(false); setError(""); batchId.current = null;
    if (input.current) input.current.value = "";
  }

  async function choose(file: File | undefined) {
    if (!file) return;
    setError(""); setPreview(null); setResult(null); setConfirmImpact(false); batchId.current = null;
    setBusy("reading");
    try {
      const grid = await readChosenFile(file);
      setLoaded({ fileName: file.name, grid });
      setBusy("checking");
      setPreview(await previewImport(kind, file.name, grid));
    } catch (cause) { setLoaded(null); setError(describeImportError(cause)); } finally { setBusy(""); }
  }

  async function save() {
    if (!loaded || !preview) return;
    // O mesmo identificador vale para repetir uma gravação que ficou sem resposta; qualquer recusa definitiva gera outro.
    batchId.current ??= crypto.randomUUID();
    setBusy("saving"); setError("");
    try {
      const response = await commitImport(kind, loaded.fileName, loaded.grid, batchId.current, confirmImpact);
      setResult(response); setPreview(null); setCredentials(response.credentials); batchId.current = null;
      await loadHistory();
    } catch (cause) {
      if (cause instanceof ApiError && cause.status >= 400 && cause.status < 500) batchId.current = null;
      setError(describeImportError(cause));
    } finally { setBusy(""); }
  }

  const needsConfirmation = Boolean(preview?.routeImpact.length);
  const canSave = Boolean(preview?.canCommit) && busy === "" && (!needsConfirmation || confirmImpact);
  return <section className="import-page">
    <header className="import-header"><p className="eyebrow">Configuração</p><h1><FileSpreadsheet aria-hidden="true" /> Importar planilhas</h1>
      <p>Carga inicial dos cadastros por planilha (.xlsx ou CSV). Siga a ordem abaixo: cada etapa depende da anterior. A conferência vem antes e nada é gravado até você confirmar. Reenviar a mesma planilha não duplica, e a importação nunca exclui nem apaga por célula vazia.</p></header>
    <nav className="import-steps" aria-label="Ordem da carga">{IMPORT_ORDER.map((item, index) => <button key={item} type="button" className={item === kind ? "active" : ""} aria-current={item === kind ? "step" : undefined} onClick={() => reset(item)}><span>{index + 1}</span>{IMPORT_SPECS[item].label}</button>)}</nav>
    <section className="import-panel">
      <div className="import-panel-head"><div><p className="eyebrow">Etapa {IMPORT_ORDER.indexOf(kind) + 1} de {IMPORT_ORDER.length}</p><h2>{spec.label}</h2></div></div>
      <p className="import-summary">{spec.summary}</p>
      <ul className="import-columns">{spec.columns.map((column) => <li key={column.key}><strong>{column.label}{column.required ? " *" : ""}</strong> {column.hint}{column.sameAs ? <> <em>{sameAsText(column)}</em></> : null}</li>)}</ul>
      <p className="import-note">Até {IMPORT_LIMITS.maxRows} linhas e 5 MB por arquivo{kind === "promoters" ? `; no máximo ${IMPORT_LIMITS.maxPromoters} Promotores por arquivo` : ""}. Cabeçalho na linha 1; só a primeira aba é lida. O modelo traz uma linha de exemplo, que o sistema ignora.</p>
      <div className="import-actions">
        <button className="ghost-button" type="button" onClick={() => downloadTemplate(kind)}><Download size={15} aria-hidden="true" /> Baixar modelo (.xlsx)</button>
        <label className="primary-button import-file-button"><Upload size={16} aria-hidden="true" /> {busy === "reading" ? "Lendo…" : busy === "checking" ? "Conferindo…" : "Escolher planilha"}
          <input ref={input} type="file" accept=".xlsx,.csv,.txt" disabled={busy !== ""} onChange={(event) => void choose(event.target.files?.[0])} /></label>
      </div>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
    </section>
    {credentials.length ? <CredentialsPanel credentials={credentials} days={result?.expiresInDays ?? IMPORT_LIMITS.provisionalPasswordDays} onClose={() => setCredentials([])} /> : null}
    {preview && loaded ? <>
      <PreviewPanel preview={preview} grid={loaded.grid} />
      {needsConfirmation ? <label className="import-confirm"><input type="checkbox" checked={confirmImpact} onChange={(event) => setConfirmImpact(event.target.checked)} /> Confirmo que há {preview.routeImpact.reduce((sum, item) => sum + item.routeStopCount, 0)} parada(s) de Rota de hoje em diante afetada(s) por esta importação.</label> : null}
      <div className="import-actions"><button className="primary-button" type="button" disabled={!canSave} onClick={() => void save()}>{busy === "saving" ? "Gravando…" : `Gravar ${preview.counts.create + preview.counts.update} linha(s)`}</button>
        {preview.counts.errorRows && preview.canCommit ? <small>As linhas com erro ficam de fora; as válidas são gravadas.</small> : null}</div>
    </> : null}
    {result ? <ResultPanel result={result} /> : null}
    <section className="import-panel" aria-label="Importações anteriores">
      <div className="import-panel-head"><div><p className="eyebrow">Histórico</p><h2>Importações</h2></div></div>
      {history === null ? <p className="import-note">Carregando…</p> : history.length === 0 ? <p className="import-note">Nenhuma importação gravada ainda.</p> :
        <div className="import-table-wrap"><table><thead><tr><th>Quando</th><th>Planilha</th><th>Arquivo</th><th>Por</th><th>Novos</th><th>Atualizados</th><th>Sem mudança</th><th>Erros</th></tr></thead><tbody>
          {history.map((batch) => <tr key={batch.id}><td>{formatWhen(batch.createdAt)}</td><td>{batch.kindLabel}</td><td>{batch.fileName}{batch.note ? <><br /><small>{batch.note}</small></> : null}</td><td>{batch.createdByName}{batch.support ? " (suporte)" : ""}</td><td>{batch.counts.create}</td><td>{batch.counts.update}</td><td>{batch.counts.unchanged}</td><td>{batch.counts.errorRows}</td></tr>)}
        </tbody></table></div>}
    </section>
  </section>;
}
