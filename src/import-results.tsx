import { useState } from "react";
import { AlertTriangle, CheckCircle2, ClipboardCopy, Download } from "lucide-react";
import type { ImportGrid } from "./import-domain";
import { ColumnEmptyRow, ColumnHead, TableFooter } from "./column-head";
import { useColumnView } from "./use-column-view";
import type { Column } from "./column-view";
import { credentialsText, downloadCredentials, downloadRowErrors, type CommitResult, type Credential, type PreviewResult } from "./import-client";

type ClassChange = PreviewResult["classChanges"][number];
type Issue = PreviewResult["issues"][number] & { id: number };

const classOptions = ["A", "B", "C"].map((value) => ({ value, label: value }));
const CLASS_COLUMNS: readonly Column<ClassChange>[] = [
  { key: "line", label: "Linha", kind: "number", value: (change) => change.line },
  { key: "pdv", label: "PDV", kind: "text", value: (change) => change.pdvName },
  { key: "from", label: "Classe atual", kind: "choice", value: (change) => change.from, options: classOptions },
  { key: "to", label: "Classe nova", kind: "choice", value: (change) => change.to, options: classOptions },
];

const severityLabel = (issue: Issue) => (issue.severity === "error" ? "Erro" : "Aviso");
const ISSUE_COLUMNS: readonly Column<Issue>[] = [
  { key: "line", label: "Linha", kind: "number", value: (issue) => issue.line },
  { key: "column", label: "Coluna", kind: "text", value: (issue) => issue.column ?? "Rota" },
  { key: "value", label: "Valor lido", kind: "text", value: (issue) => issue.value },
  { key: "message", label: "O que fazer", kind: "text", value: (issue) => `${severityLabel(issue)} ${issue.message}` },
];

const CREDENTIAL_COLUMNS: readonly Column<Credential>[] = [
  { key: "name", label: "Nome", kind: "text", value: (item) => item.name },
  { key: "username", label: "Usuário", kind: "text", value: (item) => item.username },
  { key: "password", label: "Senha provisória" },
];

function ClassChangesTable({ changes }: { changes: readonly ClassChange[] }) {
  const view = useColumnView(changes, CLASS_COLUMNS);
  return <><div className="import-table-wrap"><table><ColumnHead columns={CLASS_COLUMNS} state={view.state} onFilter={view.setFilter} onSort={view.toggleSort} /><tbody>
    {!view.rows.length && view.active ? <ColumnEmptyRow span={CLASS_COLUMNS.length} active onClear={view.clear} message="" /> : null}
    {view.rows.map((change) => <tr key={change.line}><td>{change.line}</td><td>{change.pdvName}</td><td>{change.from}</td><td>{change.to}</td></tr>)}
  </tbody></table></div>
    <TableFooter label="Páginas de mudanças de Classe" active={view.active} onClear={view.clear} page={view.page} hasMore={view.hasMore} loading={false} onPage={view.goToPage} /></>;
}

function IssuesTable({ issues }: { issues: PreviewResult["issues"] }) {
  const view = useColumnView(issues.map((issue, id) => ({ ...issue, id })), ISSUE_COLUMNS);
  return <><div className="import-table-wrap"><table><ColumnHead columns={ISSUE_COLUMNS} state={view.state} onFilter={view.setFilter} onSort={view.toggleSort} /><tbody>
    {!view.rows.length && view.active ? <ColumnEmptyRow span={ISSUE_COLUMNS.length} active onClear={view.clear} message="" /> : null}
    {view.rows.map((issue) => <tr key={issue.id} className={issue.severity === "error" ? "is-error" : "is-warning"}><td>{issue.line}</td><td>{issue.column ?? "Rota"}</td><td>{issue.value ?? "—"}</td><td><span className="import-tag">{severityLabel(issue)}</span> {issue.message}</td></tr>)}
  </tbody></table></div>
    <TableFooter label="Páginas de problemas" active={view.active} onClear={view.clear} page={view.page} hasMore={view.hasMore} loading={false} onPage={view.goToPage} /></>;
}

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
      <ClassChangesTable changes={preview.classChanges} />
    </> : null}
    {preview.issues.length ? <IssuesTable issues={preview.issues} /> : null}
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
  const view = useColumnView(credentials, CREDENTIAL_COLUMNS);
  async function copy() {
    try { await navigator.clipboard.writeText(credentialsText(credentials)); setCopied(true); } catch { setCopied(false); }
  }
  return <section className="import-panel import-credentials" role="alert" aria-label="Senhas provisórias">
    <div className="import-panel-head"><div><p className="eyebrow">Aparece uma única vez</p><h2>Senhas provisórias dos Promotores</h2></div></div>
    <p className="import-note"><AlertTriangle size={16} aria-hidden="true" />Anote ou baixe agora: depois de fechar não há como ver de novo (para quem perder a senha, use "Redefinir senha" em Usuários). Cada senha vale {days} dias e uma entrada. Se baixar o arquivo, apague-o depois de enviar as senhas.</p>
    <div className="import-table-wrap"><table><ColumnHead columns={CREDENTIAL_COLUMNS} state={view.state} onFilter={view.setFilter} onSort={view.toggleSort} /><tbody>
      {!view.rows.length && view.active ? <ColumnEmptyRow span={CREDENTIAL_COLUMNS.length} active onClear={view.clear} message="" /> : null}
      {view.rows.map((item) => <tr key={item.username}><td>{item.name}</td><td>{item.username}</td><td><code>{item.temporaryPassword}</code></td></tr>)}</tbody></table></div>
    <TableFooter label="Páginas de senhas" active={view.active} onClear={view.clear} page={view.page} hasMore={view.hasMore} loading={false} onPage={view.goToPage} />
    <div className="import-actions">
      <button className="ghost-button" type="button" onClick={copy}><ClipboardCopy size={15} aria-hidden="true" /> {copied ? "Copiado" : "Copiar lista"}</button>
      <button className="ghost-button" type="button" disabled={downloaded} onClick={() => { downloadCredentials(credentials); setDownloaded(true); }}><Download size={15} aria-hidden="true" /> {downloaded ? "Arquivo já baixado" : "Baixar CSV (uma vez)"}</button>
      <button className="primary-button" type="button" onClick={onClose}>Já anotei, fechar</button>
    </div>
  </section>;
}
