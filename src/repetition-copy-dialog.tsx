import { useEffect, useId, useState } from "react";
import { X } from "lucide-react";
import { ApiError, requestJson } from "./api-client";

type CopyResult = { dropped: number; generation: { created: number; updated: number; exceptions: number } };

/** Copia a Repetição de um Promotor para outro. A grade copiada só leva PDVs ativos da Região do destino; se o destino já tem Repetição, pede confirmação para trocá-la. */
export function RepetitionCopyDialog({ fromPromoterId, fromName, promoters, onClose, onCopied }: {
  fromPromoterId: string; fromName: string; promoters: Array<{ id: string; username: string }>; onClose: () => void; onCopied: (message: string) => void;
}) {
  const titleId = useId();
  const [node, setNode] = useState<HTMLElement | null>(null);
  useEffect(() => { node?.focus(); }, [node]);
  const [targetId, setTargetId] = useState("");
  const [needsConfirm, setNeedsConfirm] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function copy() {
    setSaving(true); setError("");
    try {
      const result = await requestJson<CopyResult>(`/api/repetitions/${fromPromoterId}/copy`, { method: "POST", body: JSON.stringify({ toPromoterId: targetId, confirmReplace: confirmed }) });
      const target = promoters.find((promoter) => promoter.id === targetId)?.username ?? "o Promotor";
      onCopied(`Repetição copiada para ${target}. Rotas criadas: ${result.generation.created}. Refeitas: ${result.generation.updated}.${result.dropped ? ` ${result.dropped} entrada(s) ficaram de fora por não valerem na Região do destino.` : ""}`);
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === "destination_has_repetition") setNeedsConfirm(true);
      setError(cause instanceof Error ? cause.message : "Não foi possível copiar a Repetição");
      setSaving(false);
    }
  }

  return <div className="modal-backdrop">
    <section className="modal-card repetition-copy-card" role="dialog" aria-modal="true" aria-labelledby={titleId} ref={setNode} tabIndex={-1}>
      <button className="modal-close" type="button" aria-label="Fechar" onClick={onClose} disabled={saving}><X size={18} /></button>
      <p className="eyebrow">Copiar Repetição</p>
      <h2 id={titleId}>De {fromName} para outro Promotor</h2>
      <p>Leva o ciclo, a data de início e a grade. Só entram PDVs ativos da Região do Promotor de destino; o sistema cria as Rotas dele ao copiar.</p>
      <label className="repetition-copy-field">Promotor de destino
        <select value={targetId} onChange={(event) => { setTargetId(event.target.value); setNeedsConfirm(false); setConfirmed(false); setError(""); }} disabled={saving}>
          <option value="">Selecione</option>
          {promoters.map((promoter) => <option key={promoter.id} value={promoter.id}>{promoter.username}</option>)}
        </select>
      </label>
      {needsConfirm ? <label className="check-row"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />Trocar a grade que o destino já tem</label> : null}
      {error ? <div className="form-error" role="alert">{error}</div> : null}
      <div className="route-edit-actions">
        <button className="ghost-button" type="button" onClick={onClose} disabled={saving}>Cancelar</button>
        <button className="primary-button" type="button" onClick={copy} disabled={saving || !targetId || (needsConfirm && !confirmed)}>{saving ? "Copiando..." : "Copiar"}</button>
      </div>
    </section>
  </div>;
}
