import { useState } from "react";
import { AlertTriangle, CheckCircle2, ClipboardCopy, Download } from "lucide-react";
import type { ImportGrid } from "./import-domain";
import { credentialsText, downloadCredentials, downloadRowErrors, type CommitResult, type Credential, type PreviewResult } from "./import-client";

export function CountCards({ counts }: { counts: PreviewResult["counts"] }) {
  const cards: Array<[string, number, string]> = [["Novos", counts.create, "ok"], ["Atualizados", counts.update, "ok"], ["Sem mudança", counts.unchanged, "neutral"], ["Com erro", counts.errorRows, counts.errorRows ? "bad" : "neutral"], ["Avisos", counts.warnings, counts.warnings ? "warn" : "neutral"]];
  return <div className="import-counts" role="list" aria-label="Resultado da conferência">{cards.map(([label, value, tone]) => <div role="listitem" className={`import-count tone-${tone}`} key={label}><strong>{value}</strong><span>{label}</span></div>)}</div>;
}

export function PreviewPanel({ preview, grid }: { preview: PreviewResult; grid: ImportGrid }) {
  const errors = preview.issues.filter((issue) => issue.severity === "error").length;
  return <section className="import-panel" aria-label="Conferência da planilha">
    <div className="import-panel-head"><div><p className="eyebrow">Conferência (nada foi gravado)</p><h2>{preview.fileName}</h2></div><small>{preview.counts.rows} linha(s) com dados</small></div>
    {preview.fileErrors.map((message) => <p className="form-error" role="alert" key={message}>{message}</p>)}
    {preview.fileWarnings.map((message) => <p className="import-note" key={message}><AlertTriangle size={16} aria-hidden="true" />{message}</p>)}
    {preview.fileErrors.length ? null : <CountCards counts={preview.counts} />}
    {preview.extra.routesCreated !== undefined ? <p className="import-note">Rotas: {preview.extra.routesCreated} nova(s), {preview.extra.routesReplaced} com a lista substituída, {preview.extra.routesUnchanged} sem mudança.</p> : null}
    {preview.classChanges.length ? <>
      <p className="import-note">{preview.extra.classChanged} PDV(s) mudam de Classe{preview.extra.classChanged > preview.classChanges.length ? ` (mostrando os ${preview.classChanges.length} primeiros)` : ""}. A Classe define o intervalo de Visita.</p>
      <div className="import-table-wrap"><table><thead><tr><th>Linha</th><th>PDV</th><th>Classe atual</th><th>Classe nova</th></tr></thead><tbody>
        {preview.classChanges.map((change) => <tr key={change.line}><td>{change.line}</td><td>{change.pdvName}</td><td>{change.from}</td><td>{change.to}</td></tr>)}
      </tbody></table></div>
    </> : null}
    {preview.issues.length ? <div className="import-table-wrap"><table><thead><tr><th>Linha</th><th>Coluna</th><th>Valor lido</th><th>O que fazer</th></tr></thead><tbody>
      {preview.issues.map((issue, index) => <tr key={`${issue.line}-${index}`} className={issue.severity === "error" ? "is-error" : "is-warning"}><td>{issue.line}</td><td>{issue.column ?? "Rota"}</td><td>{issue.value ?? "—"}</td><td><span className="import-tag">{issue.severity === "error" ? "Erro" : "Aviso"}</span> {issue.message}</td></tr>)}
    </tbody></table></div> : null}
    {preview.issuesTruncated ? <p className="import-note">Mostrando os {preview.issues.length} primeiros problemas{errors ? "; baixe as linhas com erro para ver todos" : ""}.</p> : null}
    {preview.rowErrors.length ? <button className="ghost-button import-inline-button" type="button" onClick={() => downloadRowErrors(preview, grid)}><Download size={15} aria-hidden="true" /> Baixar linhas com erro ({preview.rowErrors.length})</button> : null}
  </section>;
}

export function ResultPanel({ result }: { result: CommitResult }) {
  const nothing = !result.batchId;
  return <section className="import-panel import-done" aria-live="polite">
    <div className="import-panel-head"><div><p className="eyebrow">{result.alreadyApplied ? "Já gravada antes" : nothing ? "Nada a gravar" : "Importação gravada"}</p><h2><CheckCircle2 size={22} aria-hidden="true" /> {nothing ? "A planilha não trouxe mudanças" : "Dados gravados"}</h2></div></div>
    <CountCards counts={result.counts} />
    {nothing ? <p className="import-note">Nada foi alterado e nenhum lote foi criado.</p> : null}
  </section>;
}

export function CredentialsPanel({ credentials, days, onClose }: { credentials: readonly Credential[]; days: number; onClose: () => void }) {
  const [downloaded, setDownloaded] = useState(false);
  const [copied, setCopied] = useState(false);
  async function copy() {
    try { await navigator.clipboard.writeText(credentialsText(credentials)); setCopied(true); } catch { setCopied(false); }
  }
  return <section className="import-panel import-credentials" role="alert" aria-label="Senhas provisórias">
    <div className="import-panel-head"><div><p className="eyebrow">Aparece uma única vez</p><h2>Senhas provisórias dos Promotores</h2></div></div>
    <p className="import-note"><AlertTriangle size={16} aria-hidden="true" />Anote ou baixe agora: depois de fechar não há como ver de novo (para quem perder a senha, use "Redefinir senha" em Usuários). Cada senha vale {days} dias e uma entrada. Se baixar o arquivo, apague-o depois de enviar as senhas.</p>
    <div className="import-table-wrap"><table><thead><tr><th>Nome</th><th>Usuário</th><th>Senha provisória</th></tr></thead><tbody>{credentials.map((item) => <tr key={item.username}><td>{item.name}</td><td>{item.username}</td><td><code>{item.temporaryPassword}</code></td></tr>)}</tbody></table></div>
    <div className="import-actions">
      <button className="ghost-button" type="button" onClick={copy}><ClipboardCopy size={15} aria-hidden="true" /> {copied ? "Copiado" : "Copiar lista"}</button>
      <button className="ghost-button" type="button" disabled={downloaded} onClick={() => { downloadCredentials(credentials); setDownloaded(true); }}><Download size={15} aria-hidden="true" /> {downloaded ? "Arquivo já baixado" : "Baixar CSV (uma vez)"}</button>
      <button className="primary-button" type="button" onClick={onClose}>Já anotei, fechar</button>
    </div>
  </section>;
}
