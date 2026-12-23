import { useId, useState } from "react";
import type { FormEvent } from "react";
import { PromoterModal } from "./promoter-dialogs";
import { checkJustificationText, JUSTIFICATION_TEXT_MAX, JUSTIFICATION_TEXT_MIN } from "./stop-justification-rules";
import { formatDayMonth } from "./promoter-logic";
import { useShake } from "./use-motion-cues";

export type StopJustificationTarget = { pdvId: string; pdvName: string; routeDate: string };

/** Formulário da Justificativa de PDV não visitado (ticket 29 item 11): PDV e data já preenchidos, texto com contador, sem foto. */
export function StopJustificationDialog({ target, online, onClose, onSubmit }: {
  target: StopJustificationTarget;
  online: boolean;
  onClose: () => void;
  /** Devolve a mensagem de erro para mostrar na janela, ou `null` quando enviou (quem chamou fecha a janela). */
  onSubmit: (text: string) => Promise<string | null>;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const fieldId = useId();
  const shaker = useShake();
  const valid = checkJustificationText(text).ok;
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !valid) return;
    setBusy(true);
    setError("");
    try {
      const message = await onSubmit(text.trim());
      setError(message ?? "");
      if (message) shaker.shake();
    } finally {
      setBusy(false);
    }
  }
  return (
    <PromoterModal eyebrow={`Rota de ${formatDayMonth(target.routeDate)}`} title="Por que não visitou?" onClose={onClose} busy={busy}>
      <p>
        <strong>{target.pdvName}</strong>. A Justificativa vai para o seu Supervisor ou Admin aprovar. Depois de enviada, não dá para mudar.
      </p>
      <form onSubmit={submit}>
        <label className="modal-field" htmlFor={fieldId}>
          Motivo (mínimo de {JUSTIFICATION_TEXT_MIN} caracteres)
        </label>
        <textarea
          {...shaker.props}
          id={fieldId}
          value={text}
          onChange={(event) => setText(event.target.value)}
          maxLength={JUSTIFICATION_TEXT_MAX}
          placeholder="Ex.: loja fechada para reforma"
          aria-describedby={`${fieldId}-count${error ? ` ${fieldId}-error` : ""}`}
          aria-invalid={error ? true : undefined}
        />
        <p className="form-note" id={`${fieldId}-count`}>
          {text.trim().length}/{JUSTIFICATION_TEXT_MAX}
        </p>
        {error ? (
          <p className="form-error" role="alert" id={`${fieldId}-error`}>
            {error}
          </p>
        ) : null}
        {!online ? <p className="form-note">Sem conexão: a Justificativa fica guardada neste aparelho e é enviada quando houver sinal.</p> : null}
        <button className="primary-button full-width" type="submit" disabled={busy || !valid}>
          {busy ? "Enviando..." : online ? "Enviar Justificativa" : "Guardar Justificativa"}
        </button>
      </form>
    </PromoterModal>
  );
}
