import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { AlertTriangle, CloudUpload, RefreshCw, Trash2, X } from "lucide-react";
import type { QueuedPhoto } from "./offline-queue-view";
import type { PendingItem } from "./promoter-drafts";
import type { StartJustificationKind } from "./route-order";
import { useBackLayer } from "./use-back-layer";
import { useShake } from "./use-motion-cues";

const FOCUSABLE = 'a[href],button:not([disabled]),textarea:not([disabled]),input:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])';

type ModalProps = { eyebrow: string; title: string; onClose: () => void; busy?: boolean; children: ReactNode };

/** Janela do app do Promotor: foco preso dentro dela, Esc e o botão Voltar do aparelho fecham, e o foco volta ao botão que a abriu. */
export function PromoterModal({ eyebrow, title, onClose, busy = false, children }: ModalProps) {
  const titleId = useId();
  const cardRef = useRef<HTMLElement>(null);
  const latest = useRef({ onClose, busy });
  useEffect(() => { latest.current = { onClose, busy }; });
  useBackLayer(true, () => { latest.current.onClose(); });

  useEffect(() => {
    const card = cardRef.current;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const first = card?.querySelector<HTMLElement>("textarea,input,select") ?? card?.querySelector<HTMLElement>(FOCUSABLE);
    (first ?? card)?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !latest.current.busy) { event.stopPropagation(); latest.current.onClose(); return; }
      if (event.key !== "Tab" || !card) return;
      const focusable = [...card.querySelectorAll<HTMLElement>(FOCUSABLE)];
      // O botão que estava com o foco pode ter saído da tela (item descartado ou reenviado): o foco cai no <body> e o Tab não pode escapar da janela.
      if (!card.contains(document.activeElement)) {
        // Foco em outro lugar (janela empilhada, por exemplo) não é com esta janela; só o foco perdido, que cai no <body>, volta para ela.
        if (document.activeElement && document.activeElement !== document.body) return;
        event.preventDefault();
        (event.shiftKey ? focusable[focusable.length - 1] : focusable[0] ?? card).focus();
        return;
      }
      if (focusable.length === 0) { event.preventDefault(); return; }
      const firstItem = focusable[0];
      const lastItem = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === firstItem) { event.preventDefault(); lastItem.focus(); }
      else if (!event.shiftKey && document.activeElement === lastItem) { event.preventDefault(); firstItem.focus(); }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      previous?.focus?.();
    };
  }, []);

  return <div className="modal-backdrop">
    <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby={titleId} ref={cardRef} tabIndex={-1}>
      <button className="modal-close" type="button" aria-label="Fechar" onClick={onClose} disabled={busy}><X size={18} /></button>
      <p className="eyebrow">{eyebrow}</p><h2 id={titleId}>{title}</h2>
      {children}
    </section>
  </div>;
}

type ReasonDialogProps = {
  online: boolean;
  onClose: () => void;
  /** Devolve a mensagem de erro para mostrar dentro da janela, ou null quando deu certo (quem chamou fecha a janela). */
  onSubmit: (reason: string) => Promise<string | null>;
};

const JUSTIFICATION_TEXT: Record<StartJustificationKind, { eyebrow: string; text: string }> = {
  out_of_order: { eyebrow: "Fora de ordem", text: "Este não é o próximo PDV da sua Rota. Informe o motivo para continuar." },
  off_route: { eyebrow: "Fora da Rota", text: "Este PDV não está na sua Rota de hoje. Informe o motivo para continuar." },
};

export function JustificationDialog({ kind = "out_of_order", online, onClose, onSubmit }: ReasonDialogProps & { kind?: StartJustificationKind }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const fieldId = useId();
  const shaker = useShake();
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError("");
    try {
      const message = await onSubmit(reason.trim());
      setError(message ?? "");
      if (message) shaker.shake();
    } finally { setBusy(false); }
  }
  return <PromoterModal eyebrow={JUSTIFICATION_TEXT[kind].eyebrow} title="Explique antes de iniciar" onClose={onClose} busy={busy}>
    <p>{JUSTIFICATION_TEXT[kind].text}</p>
    <form onSubmit={submit}>
      <label className="modal-field" htmlFor={fieldId}>Motivo (mínimo de 10 caracteres)</label>
      <textarea {...shaker.props} id={fieldId} value={reason} onChange={(event) => setReason(event.target.value)} minLength={10} maxLength={500} placeholder="Ex.: o PDV anterior estava fechado" aria-describedby={error ? `${fieldId}-error` : undefined} aria-invalid={error ? true : undefined} />
      {error ? <p className="form-error" role="alert" id={`${fieldId}-error`}>{error}</p> : null}
      {!online ? <p className="form-note">Sem conexão: iniciar uma Visita exige internet.</p> : null}
      <button className="primary-button full-width" type="submit" disabled={busy || !online || reason.trim().length < 10}>{busy ? "Iniciando..." : "Continuar Visita"}</button>
    </form>
  </PromoterModal>;
}

export function IncompleteDialog({ initialReason, onDraft, onClose, onSubmit }: Omit<ReasonDialogProps, "online"> & { initialReason: string; onDraft: (reason: string) => void }) {
  const [reason, setReason] = useState(initialReason);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const fieldId = useId();
  const shaker = useShake();
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError("");
    try {
      const message = await onSubmit(reason.trim());
      setError(message ?? "");
      if (message) shaker.shake();
    } finally { setBusy(false); }
  }
  return <PromoterModal eyebrow="Encerrar Visita" title="O que impediu a conclusão?" onClose={onClose} busy={busy}>
    <form className="record-form" onSubmit={submit}>
      <label htmlFor={fieldId}>Motivo</label>
      <textarea {...shaker.props} id={fieldId} value={reason} onChange={(event) => { setReason(event.target.value); onDraft(event.target.value); }} minLength={1} maxLength={500} required aria-describedby={error ? `${fieldId}-error` : undefined} aria-invalid={error ? true : undefined} />
      {error ? <p className="form-error" role="alert" id={`${fieldId}-error`}>{error}</p> : null}
      <button className="primary-button" type="submit" disabled={busy || !reason.trim()}>{busy ? "Enviando..." : "Encerrar como incompleta"}</button>
    </form>
  </PromoterModal>;
}

type PendingSheetProps = {
  items: PendingItem[];
  /** Fotos guardadas neste aparelho que o servidor ainda não confirmou; as recusadas podem ser descartadas aqui. */
  photos: QueuedPhoto[];
  /** Aviso sobre a fila guardada neste aparelho (item ilegível, armazenamento que não é durável). */
  warning: string;
  resending: boolean;
  online: boolean;
  notice: string;
  onResend: () => void;
  /** Devolve à fila um item "com problema" para o envio tentar de novo. */
  onRetry: (item: { id: string; label: string }) => void;
  onDiscard: (item: { id: string; label: string; problem?: boolean }) => void;
  onClose: () => void;
};

const kindLabel = (item: PendingItem) => item.kind === "form-record" ? "Registro" : item.kind === "checklist-answer" ? "Resposta do Checklist" : item.kind === "finish" ? "Encerramento" : "Encerramento como incompleta";

export function PendingSheet({ items, photos, warning, resending, online, notice, onResend, onRetry, onDiscard, onClose }: PendingSheetProps) {
  const total = items.length + photos.length;
  const sendable = items.some((item) => !item.rejected && !item.problem) || photos.some((photo) => !photo.rejected);
  return <PromoterModal eyebrow="Envios" title={total ? `${total} a enviar` : "Nada a enviar"} onClose={onClose}>
    <p>O que não chegou ao servidor fica guardado neste aparelho. Reenvie quando houver conexão; nada é apagado sozinho.</p>
    {warning ? <p className="form-error" role="alert">{warning}</p> : null}
    {notice ? <p className="form-note" role="status">{notice}</p> : null}
    {total ? <ul className="pending-list">{items.map((item) => <li key={item.id} className={item.rejected || item.problem ? "rejected" : ""}>
      {item.rejected || item.problem ? <AlertTriangle size={18} aria-hidden="true" /> : <CloudUpload size={18} aria-hidden="true" />}
      <div><strong>{item.label}</strong><span>{kindLabel(item)} · {item.rejected ? "recusado pelo servidor" : item.problem ? "com problema, fora da fila" : "a enviar"}</span>{item.error ? <small>{item.error}</small> : null}</div>
      {item.rejected || item.problem ? <div className="pending-actions">
        {item.problem ? <button className="ghost-button" type="button" aria-label={`Tentar de novo: ${item.label}`} onClick={() => onRetry(item)} disabled={resending || !online}><RefreshCw size={16} aria-hidden="true" />Tentar de novo</button> : null}
        <button className="ghost-button" type="button" aria-label={`Descartar: ${item.label}`} onClick={() => onDiscard(item)}><Trash2 size={16} aria-hidden="true" />Descartar</button>
      </div> : null}
    </li>)}{photos.map((photo) => <li key={photo.id} className={photo.rejected ? "rejected" : ""}>
      {photo.rejected ? <AlertTriangle size={18} aria-hidden="true" /> : <CloudUpload size={18} aria-hidden="true" />}
      <div><strong>{photo.label}</strong><span>Foto · {photo.rejected ? "recusada pelo servidor" : "a enviar"}</span>{photo.error ? <small>{photo.error}</small> : null}</div>
      {photo.rejected ? <button className="ghost-button" type="button" onClick={() => onDiscard(photo)}><Trash2 size={16} aria-hidden="true" />Descartar</button> : null}
    </li>)}</ul> : null}
    {sendable ? <button className="primary-button full-width" type="button" onClick={onResend} disabled={resending || !online}>{resending ? "Enviando..." : online ? "Reenviar agora" : "Sem conexão"}</button> : null}
  </PromoterModal>;
}
