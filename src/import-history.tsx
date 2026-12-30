import { useState } from "react";
import { describeImportError, undoImport, type BatchSummary } from "./import-client";
import { useSystemConfirm } from "./system-dialog";

export function formatWhen(value: string) {
  return new Date(`${value.replace(" ", "T")}Z`).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

function UndoneCell({ undone }: { undone: NonNullable<BatchSummary["undone"]> }) {
  return <>
    <strong>Desfeita</strong> em {formatWhen(undone.at)} por {undone.byName}
    <br /><small>{undone.restored} restaurado(s), {undone.deleted} excluído(s), {undone.deactivated} desativado(s)</small>
    {undone.skipped.length ? <details><summary>{undone.skipped.length} não voltaram</summary>
      <ul>{undone.skipped.map((item, index) => <li key={`${item.name}-${index}`}>{item.name}: {item.reason}</li>)}</ul></details> : null}
  </>;
}

type Props = { history: BatchSummary[] | null; onUndone: () => Promise<void>; onError: (message: string) => void };

export function ImportHistory({ history, onUndone, onError }: Props) {
  const { confirm, dialog } = useSystemConfirm();
  const [undoing, setUndoing] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);

  async function undo(batch: BatchSummary) {
    const accepted = await confirm({
      title: "Desfazer importação",
      description: `${batch.kindLabel}: ${batch.fileName}. O que este lote criou e ninguém usou é excluído; o que já tem uso é desativado; o que ele mudou volta ao valor anterior, menos o que foi editado depois.`,
      confirmLabel: "Desfazer",
      destructive: true,
    });
    if (!accepted) return;
    setUndoing(batch.id); setWarnings([]); onError("");
    try {
      setWarnings((await undoImport(batch.id)).warnings);
    } catch (cause) { onError(describeImportError(cause)); }
    // Recarrega mesmo na recusa: o histórico pode ter mudado por outra pessoa.
    finally { await onUndone(); setUndoing(null); }
  }

  return <section className="import-panel" aria-label="Importações anteriores">
    <div className="import-panel-head"><div><p className="eyebrow">Histórico</p><h2>Importações</h2></div></div>
    {warnings.map((message) => <p className="import-note" role="alert" key={message}>{message}</p>)}
    {history === null ? <p className="import-note">Carregando…</p> : history.length === 0 ? <p className="import-note">Nenhuma importação gravada ainda.</p> :
      <div className="import-table-wrap"><table><thead><tr><th>Quando</th><th>Planilha</th><th>Arquivo</th><th>Por</th><th>Novos</th><th>Atualizados</th><th>Sem mudança</th><th>Erros</th><th>Desfazer</th></tr></thead><tbody>
        {history.map((batch) => <tr key={batch.id}><td>{formatWhen(batch.createdAt)}</td><td>{batch.kindLabel}</td><td>{batch.fileName}{batch.note ? <><br /><small>{batch.note}</small></> : null}</td><td>{batch.createdByName}{batch.support ? " (suporte)" : ""}</td><td>{batch.counts.create}</td><td>{batch.counts.update}</td><td>{batch.counts.unchanged}</td><td>{batch.counts.errorRows}</td>
          <td className="import-undo">{batch.undone ? <UndoneCell undone={batch.undone} />
            : batch.undo.allowed ? <button className="ghost-button import-inline-button" type="button" disabled={undoing !== null} aria-label={`Desfazer importação de ${batch.kindLabel}: ${batch.fileName}`} onClick={() => void undo(batch)}>{undoing === batch.id ? "Desfazendo…" : "Desfazer"}</button>
              : <small>{batch.undo.reason ?? "—"}</small>}</td></tr>)}
      </tbody></table></div>}
    {dialog}
  </section>;
}
