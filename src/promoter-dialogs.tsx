import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { AlertTriangle, Check, Clock, CloudUpload, RefreshCw, Trash2, X } from "lucide-react";
import type { QueuedPhoto, QueuedRemoval } from "./offline-queue-view";
import type { PendingItem } from "./promoter-drafts";
import { itemSendState, sendStateInfo, type SendIcon, type StorageNotice } from "./queue-status";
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
  /** Pedidos de remoção ainda não confirmados: contam no chip, então precisam estar na lista. */
  removals: QueuedRemoval[];
  /** Aviso sobre a fila guardada neste aparelho (item ilegível, armazenamento que não é durável). */
  warning: string;
  /** A fila foi lida por inteiro e sem item ilegível: só então a tela pode afirmar "Tudo enviado". */
  settled: boolean;
  /** A fila ainda está sendo lida do aparelho. */
  loading: boolean;
  resending: boolean;
  online: boolean;
  notice: string;
  /** "Último envio às hh:mm"; vazio se este aparelho ainda não enviou nada. */
  lastSend: string;
  /** Quanto a fila ocupa no aparelho e o aviso de espaço (vazio abaixo de 150 MB). */
  storage: StorageNotice;
  onResend: () => void;
  /** Devolve à fila um item "com problema" para o envio tentar de novo. */
  onRetry: (item: { id: string; label: string }) => void;
  onDiscard: (item: { id: string; label: string; problem?: boolean; rejected?: boolean; registered?: boolean }) => void;
  onClose: () => void;
};

const STATE_ICONS: Record<SendIcon, typeof Clock> = { clock: Clock, cloud: CloudUpload, check: Check, alert: AlertTriangle };

type Flags = { rejected?: boolean; problem?: boolean };

/**
 * O estado que a tela mostra. A fila não grava "enviando" (um registro em voo continua "salvo" até o servidor responder), então, enquanto um ciclo
 * roda, o que ele vai mandar aparece como enviando.
 */
const displayState = (item: Flags, resending: boolean) => itemSendState({ ...item, sending: resending && !item.rejected && !item.problem });

/** O ícone do estado do item: relógio (salvo), nuvem (enviando), check (confirmado) ou alerta (recusado, com problema). */
function StateIcon({ item, resending }: { item: Flags; resending: boolean }) {
  const Icon = STATE_ICONS[sendStateInfo(displayState(item, resending)).icon];
  return <Icon size={18} aria-hidden="true" />;
}

const KIND_LABELS: Record<PendingItem["kind"], string> = {
  "journey-start": "Início da Jornada", "journey-finish": "Fim da Jornada", "visit-start": "Início da Visita", "form-record": "Registro",
  "checklist-answer": "Resposta do Checklist", finish: "Encerramento", incomplete: "Encerramento como incompleta", "stop-justification": "Justificativa",
};
const kindLabel = (item: PendingItem) => KIND_LABELS[item.kind];

type RowActionsProps = { label: string; flags: Flags; resending: boolean; online: boolean; onRetry?: () => void; onDiscard: () => void };

/** Os botões de um item parado: "Tentar de novo" (só com problema) e "Dispensar aviso" (recusado) ou "Descartar" (com problema). */
function RowActions({ label, flags, resending, online, onRetry, onDiscard }: RowActionsProps) {
  if (!flags.rejected && !flags.problem) return null;
  return <div className="pending-actions">
    {flags.problem && onRetry ? <button className="ghost-button" type="button" aria-label={`Tentar de novo: ${label}`} onClick={onRetry} disabled={resending || !online}><RefreshCw size={16} aria-hidden="true" />Tentar de novo</button> : null}
    <button className="ghost-button" type="button" aria-label={flags.rejected ? `Dispensar aviso: ${label}` : `Descartar: ${label}`} onClick={onDiscard}><Trash2 size={16} aria-hidden="true" />{flags.rejected ? "Dispensar aviso" : "Descartar"}</button>
  </div>;
}

export function PendingSheet({ items, photos, removals, warning, settled, loading, resending, online, notice, lastSend, storage, onResend, onRetry, onDiscard, onClose }: PendingSheetProps) {
  const total = items.length + photos.length + removals.length;
  const moving = (flags: Flags) => !flags.rejected && !flags.problem;
  const sendable = items.some(moving) || photos.some(moving) || removals.some(moving);
  const title = total ? `${total} a enviar` : loading ? "Lendo a fila..." : settled ? "Tudo enviado" : "Nada a enviar";
  const lead = total
    ? "O que não chegou ao servidor fica guardado neste aparelho. Envie quando houver conexão; nada é apagado sozinho."
    : loading ? "Conferindo o que está guardado neste aparelho." : settled ? "Tudo o que você registrou já chegou ao servidor." : "Não há envio a mostrar, mas o aviso abaixo diz o que ficou guardado neste aparelho.";
  return <PromoterModal eyebrow="Envios" title={title} onClose={onClose}>
    <p>{lead}</p>
    {lastSend ? <p className="form-note" role="status">{lastSend}</p> : null}
    {storage.level !== "ok" ? <p className={storage.level === "blocked" ? "form-error" : "form-note"} role={storage.level === "blocked" ? "alert" : "status"}>{storage.message}</p> : null}
    {warning ? <p className="form-error" role="alert">{warning}</p> : null}
    {notice ? <p className="form-note" role="status">{notice}</p> : null}
    {total ? <ul className="pending-list">{items.map((item) => <li key={item.id} className={item.rejected || item.problem ? "rejected" : ""}>
      <StateIcon item={item} resending={resending} />
      <div><strong>{item.label}</strong><span>{kindLabel(item)} · {sendStateInfo(displayState(item, resending)).text}</span>{item.error ? <small>{item.rejected ? `Motivo: ${item.error}` : item.error}</small> : null}</div>
      <RowActions label={item.label} flags={item} resending={resending} online={online} onRetry={() => onRetry(item)} onDiscard={() => onDiscard(item)} />
    </li>)}{photos.map((photo) => <li key={photo.id} className={photo.rejected || photo.problem ? "rejected" : ""}>
      <StateIcon item={photo} resending={resending} />
      <div><strong>{photo.label}</strong><span>Foto · {sendStateInfo(displayState(photo, resending)).text}</span>{photo.error ? <small>{photo.rejected ? `Motivo: ${photo.error}` : photo.error}</small> : null}</div>
      <RowActions label={photo.label} flags={photo} resending={resending} online={online} onRetry={() => onRetry(photo)} onDiscard={() => onDiscard(photo)} />
    </li>)}{removals.map((removal) => <li key={removal.id} className={removal.rejected || removal.problem ? "rejected" : ""}>
      <StateIcon item={removal} resending={resending} />
      <div><strong>{removal.label}</strong><span>Remoção pedida ao servidor · {sendStateInfo(displayState(removal, resending)).text}</span>{removal.error ? <small>{removal.rejected ? `Motivo: ${removal.error}` : removal.error}</small> : null}</div>
      <RowActions label={removal.label} flags={removal} resending={resending} online={online} onRetry={() => onRetry(removal)} onDiscard={() => onDiscard(removal)} />
    </li>)}</ul> : null}
    {sendable ? <button className="primary-button full-width" type="button" onClick={onResend} disabled={resending || !online}>{resending ? "Enviando..." : online ? "Enviar agora" : "Sem conexão"}</button> : null}
  </PromoterModal>;
}
