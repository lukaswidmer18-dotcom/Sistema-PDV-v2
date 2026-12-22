/**
 * Central de etapas da Visita (Promotor): a foto da fachada vem primeiro e libera os itens do checklist.
 * Cada foto é tirada na câmera, reduzida no aparelho, guardada na fila local e enviada em duas etapas (o registro e, depois, os bytes).
 * A foto guardada no aparelho já conta para encerrar a Visita: o servidor encerra pelos registros e os bytes chegam depois. A tela
 * avisa o app (`onReadinessChange`) se já pode encerrar e o que falta.
 */
import { useCallback, useEffect, useMemo, useRef } from "react";
import type { ChangeEvent } from "react";
import { Camera, CheckCircle2, CloudOff, LockKeyhole, RefreshCw } from "lucide-react";
import { useSystemConfirm } from "./system-dialog";
import { useChecklistAnswers } from "./use-checklist-answers";
import { useRisingEdge } from "./use-motion-cues";
import { AnswerCard } from "./visit-answer-cards";
import type { Outbox } from "./use-outbox";
import { useVisitPhotos, type LocalPhoto } from "./use-visit-photos";
import { CaptureButton, PhotoThumbs, type PhotoUi, type StepPhotos } from "./visit-photo-attachment";
import { progressLabel, queuedAnswersFor, waitingBlockMessage, type ServerPhoto, type StepProgress } from "./visit-photos-model";
import "./visit-checklist.css";

/** `facadeDone`: a fachada (já na fila do aparelho conta) abre o trabalho do Promotor: registros e encerramento. */
export type PhotoGate = { ready: boolean; missing: string[]; facadeDone: boolean };

type Props = { visitId: string; online: boolean; /** O início da Visita ainda não chegou ao servidor: respostas vão pela fila. */ startPending?: boolean; outbox: Outbox; onReadinessChange: (gate: PhotoGate) => void };

function stepHint(step: StepProgress): string {
  if (step.locked) return "Libera depois da foto da fachada.";
  if (step.kind === "facade") return "Obrigatória: mostre a fachada do PDV.";
  const range = step.max > step.min ? `de ${step.min} a ${step.max} fotos` : `${step.max} ${step.max === 1 ? "foto" : "fotos"}`;
  return `${step.required ? "Obrigatório" : "Opcional"}: ${range}.`;
}

function captureLabel(step: StepProgress): string {
  if (step.kind === "facade") return "Tirar foto da fachada";
  return step.confirmed + step.waiting > 0 ? "Tirar outra foto" : "Tirar foto";
}

type StepCardProps = { step: StepProgress; photos: StepPhotos; ui: PhotoUi };

function StepCard({ step, photos, ui }: StepCardProps) {
  const { api } = ui;
  const justDone = useRisingEdge(step.complete);
  const blockedReason = step.locked ? "" : !step.canAdd ? (step.waiting > 0 ? waitingBlockMessage(step) : "Máximo de fotos atingido. Remova uma para tirar outra.") : "";
  return <article className={`vs-step${step.complete ? " is-complete" : ""}${justDone ? " is-just-done" : ""}${step.locked ? " is-locked" : ""}`} aria-label={step.label}>
    <header className="vs-step-head">
      <span className="vs-step-icon" aria-hidden="true">{step.locked ? <LockKeyhole size={18} /> : step.complete ? <CheckCircle2 size={18} /> : <Camera size={18} />}</span>
      <div><h4>{step.label}</h4><p>{stepHint(step)}</p></div>
      <span className="vs-progress" aria-label={`Progresso: ${progressLabel(step)}`}>{progressLabel(step)}</span>
    </header>
    <PhotoThumbs step={step} photos={photos} ui={ui} />
    {api.errors[step.key] ? <p className="form-error" role="alert">{api.errors[step.key]}</p> : null}
    <CaptureButton step={step} ui={ui} label={captureLabel(step)} />
    {blockedReason ? <p className="form-note">{blockedReason}</p> : null}
  </article>;
}

export function VisitChecklist({ visitId, online, startPending = false, outbox, onReadinessChange }: Props) {
  const queued = useMemo(() => queuedAnswersFor(outbox.items, visitId), [outbox.items, visitId]);
  const resend = outbox.resend;
  const sendPhotos = useCallback(() => resend("photo-taken"), [resend]);
  const api = useVisitPhotos(visitId, online, outbox.photoStore, queued, sendPhotos);
  const answers = useChecklistAnswers({ visitId, online: online && !startPending, outbox, applyAnswer: api.applyAnswer, reload: api.reload });
  const { confirm, dialog } = useSystemConfirm();
  // Resposta guardada que o servidor acabou de receber (a caixa de saída esvaziou): recarrega para a tela mostrar a confirmada.
  const queuedCount = Object.keys(queued).length;
  const lastQueuedCount = useRef(queuedCount);
  useEffect(() => {
    if (queuedCount < lastQueuedCount.current) void api.reload();
    lastQueuedCount.current = queuedCount;
  }, [queuedCount]);
  // O início da Visita chegou ao servidor: as etapas locais dão lugar às dele (fotos e respostas confirmadas).
  const wasStartPending = useRef(startPending);
  useEffect(() => {
    if (wasStartPending.current && !startPending) void api.reload();
    wasStartPending.current = startPending;
  }, [startPending]);
  const inputRef = useRef<HTMLInputElement>(null);
  const targetRef = useRef<StepProgress | null>(null);
  const { progress, snapshot } = api;

  useEffect(() => {
    if (progress) onReadinessChange({ ready: progress.ready, missing: progress.missing, facadeDone: progress.facade.complete });
    else onReadinessChange({ ready: false, missing: [api.loadError ? "Não foi possível carregar as etapas da Visita" : "Carregando as etapas da Visita"], facadeDone: false });
  }, [progress, api.loadError, onReadinessChange]);

  function pick(step: StepProgress) {
    targetRef.current = step;
    inputRef.current?.click();
  }

  function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    const step = targetRef.current;
    targetRef.current = null;
    if (file && step) void api.capture(step, file);
  }

  async function remove(photo: ServerPhoto, step: StepProgress) {
    const accepted = await confirm({
      title: "Remover esta foto?",
      description: <p>A foto de <strong>{step.label}</strong> será removida desta Visita e você poderá tirar outra. O sistema guarda o registro de que ela foi removida.</p>,
      confirmLabel: "Remover foto", destructive: true,
    });
    if (accepted) await api.removeUploaded(photo.id);
  }

  async function discard(photo: LocalPhoto) {
    if (photo.state !== "rejected") {
      const accepted = await confirm({
        title: "Descartar esta foto?",
        description: <p>Esta foto ainda não chegou ao servidor. Se descartar, ela se perde e você precisa tirar outra.</p>,
        confirmLabel: "Descartar foto", destructive: true,
      });
      if (!accepted) return;
    }
    await api.discard(photo.clientId);
  }

  const photosOf = (step: StepProgress): StepPhotos => ({
    uploaded: (snapshot?.photos ?? []).filter((photo) => photo.kind === step.kind && photo.checklistItemId === step.checklistItemId),
    waiting: api.pending.filter((photo) => photo.kind === step.kind && photo.checklistItemId === step.checklistItemId),
  });
  const ui: PhotoUi = { visitId, api, online, onPick: pick, onRemove: (photo: ServerPhoto, step: StepProgress) => void remove(photo, step), onDiscard: (photo: LocalPhoto) => void discard(photo) };

  return <section className="visit-steps panel" aria-label="Etapas da Visita" aria-busy={!progress && !api.loadError}>
    <div className="vs-head"><p className="eyebrow">Etapas da Visita</p><h3>Fotos e checklist{snapshot?.checklist ? <small> · versão {snapshot.checklist.version}</small> : null}</h3></div>
    <input ref={inputRef} className="vs-file" type="file" accept="image/*" capture="environment" tabIndex={-1} aria-hidden="true" onChange={onFile} />
    {api.fromCache ? <p className="form-note" role="status"><CloudOff size={15} aria-hidden="true" /> {startPending ? "Mostrando as etapas salvas neste aparelho. As fotos ficam guardadas e seguem junto com o início da Visita." : "Mostrando as etapas salvas neste aparelho. Envio e remoção de fotos precisam de conexão."}</p> : null}
    {api.volatileQueue ? <p className="form-error" role="alert">Este aparelho não guarda fotos fora da tela aberta. Envie as fotos antes de fechar ou recarregar o Primor.</p> : null}
    {api.notice ? <p className="form-error" role="alert">{api.notice}</p> : null}
    {api.loadError ? <div className="vs-load-error"><p className="form-error" role="alert">{api.loadError}</p><button className="ghost-button" type="button" onClick={() => void api.reload()}><RefreshCw size={15} aria-hidden="true" /> Carregar de novo</button></div> : null}
    {!progress && !api.loadError ? <div className="screen-skeleton" aria-label="Carregando etapas"><span className="skeleton-block large" /></div> : null}
    {progress ? <>
      {!progress.hasChecklist ? <p className="form-note">Esta Visita não tem checklist publicado. Só a foto da fachada é exigida para encerrar.</p> : null}
      <StepCard ui={ui} step={progress.facade} photos={photosOf(progress.facade)} />
      {[...progress.items, ...progress.answerItems].sort((a, b) => a.position - b.position).map((step) => "itemId" in step
        ? <AnswerCard key={step.key} step={step} answers={answers} visitId={visitId} photo={step.photo ? { photos: photosOf(step.photo), ui } : undefined} />
        : <StepCard key={step.key} ui={ui} step={step} photos={photosOf(step)} />)}
      {progress.hasChecklist && !progress.items.length && !progress.answerItems.length ? <p className="form-note">O checklist desta Visita não tem itens além da foto da fachada.</p> : null}
      {progress.ready
        ? <p className="success-banner" role="status"><CheckCircle2 size={16} aria-hidden="true" /> Fotos e checklist completos. Falta só finalizar a Visita.</p>
        : <div className="vs-missing" role="status"><strong>Falta para encerrar a Visita</strong><ul>{progress.missing.map((entry) => <li key={entry}>{entry}</li>)}</ul></div>}
    </> : null}
    {dialog}
  </section>;
}
