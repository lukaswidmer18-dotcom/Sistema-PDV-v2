/**
 * Central de etapas da Visita (Promotor): a foto da fachada vem primeiro e libera os itens do checklist.
 * Cada foto é tirada na câmera, reduzida no aparelho, guardada na fila local e enviada; só a foto confirmada pelo servidor
 * conta para encerrar a Visita. A tela avisa o app (`onReadinessChange`) se já pode encerrar e o que falta.
 */
import { useEffect, useMemo, useRef } from "react";
import type { ChangeEvent } from "react";
import { Camera, CheckCircle2, CircleHelp, CloudOff, LockKeyhole, RefreshCw, Trash2 } from "lucide-react";
import { useSystemConfirm } from "./system-dialog";
import { useChecklistAnswers, type ChecklistAnswers } from "./use-checklist-answers";
import type { Outbox } from "./use-outbox";
import { useVisitPhotos, type LocalPhoto, type VisitPhotosApi } from "./use-visit-photos";
import { describeAnswer, progressLabel, queuedAnswersFor, type AnswerStepProgress, type ServerPhoto, type StepProgress } from "./visit-photos-model";
import "./visit-checklist.css";

export type PhotoGate = { ready: boolean; missing: string[] };

type Props = { visitId: string; online: boolean; outbox: Outbox; onReadinessChange: (gate: PhotoGate) => void };

const PENDING_LABEL: Record<LocalPhoto["state"], string> = {
  queued: "Na fila para enviar",
  uploading: "Enviando...",
  failed: "Não enviada",
  rejected: "Recusada",
};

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

type StepCardProps = {
  step: StepProgress;
  uploaded: ServerPhoto[];
  waiting: LocalPhoto[];
  visitId: string;
  api: VisitPhotosApi;
  online: boolean;
  onPick: (step: StepProgress) => void;
  onRemove: (photo: ServerPhoto, step: StepProgress) => void;
  onDiscard: (photo: LocalPhoto) => void;
};

function StepCard({ step, uploaded, waiting, visitId, api, online, onPick, onRemove, onDiscard }: StepCardProps) {
  const capturing = api.busyKeys.has(step.key);
  const uploading = waiting.some((photo) => photo.state === "uploading");
  const blockedReason = step.locked ? "" : !step.canAdd ? (step.waiting > 0 ? "Aguarde o envio da foto." : "Máximo de fotos atingido. Remova uma para tirar outra.") : "";
  return <article className={`vs-step${step.complete ? " is-complete" : ""}${step.locked ? " is-locked" : ""}`} aria-label={step.label}>
    <header className="vs-step-head">
      <span className="vs-step-icon" aria-hidden="true">{step.locked ? <LockKeyhole size={18} /> : step.complete ? <CheckCircle2 size={18} /> : <Camera size={18} />}</span>
      <div><h4>{step.label}</h4><p>{stepHint(step)}</p></div>
      <span className="vs-progress" aria-label={`Progresso: ${progressLabel(step)}`}>{progressLabel(step)}</span>
    </header>
    {uploaded.length || waiting.length ? <ul className="vs-thumbs">
      {uploaded.map((photo, index) => <li key={photo.id} className="vs-thumb">
        <img src={`/api/visits/${visitId}/photos/${photo.id}`} alt={`${step.label}, foto ${index + 1}`} loading="lazy" />
        <span className="vs-thumb-state">Enviada</span>
        <button className="ghost-button" type="button" disabled={api.busyKeys.has(photo.id) || !online} onClick={() => onRemove(photo, step)}><Trash2 size={15} aria-hidden="true" /> Remover</button>
        {api.errors[photo.id] ? <p className="form-error" role="alert">{api.errors[photo.id]}</p> : null}
      </li>)}
      {waiting.map((photo) => <li key={photo.clientId} className={`vs-thumb is-${photo.state}`}>
        <img src={photo.previewUrl} alt={`${step.label}, foto ainda não enviada`} />
        <span className="vs-thumb-state">{PENDING_LABEL[photo.state]}</span>
        {photo.message ? <p className="vs-thumb-message" role={photo.state === "rejected" ? "alert" : undefined}>{photo.message}</p> : null}
        {photo.state === "failed" || photo.state === "queued" ? <button className="ghost-button" type="button" disabled={uploading || !online} onClick={() => void api.retryAll()}><RefreshCw size={15} aria-hidden="true" /> Tentar de novo</button> : null}
        {photo.state !== "uploading" ? <button className="ghost-button" type="button" disabled={api.busyKeys.has(photo.clientId)} onClick={() => onDiscard(photo)}><Trash2 size={15} aria-hidden="true" /> Descartar</button> : null}
        {api.errors[photo.clientId] ? <p className="form-error" role="alert">{api.errors[photo.clientId]}</p> : null}
      </li>)}
    </ul> : null}
    {api.errors[step.key] ? <p className="form-error" role="alert">{api.errors[step.key]}</p> : null}
    <button className="primary-button vs-capture" type="button" disabled={step.locked || !step.canAdd || capturing} onClick={() => onPick(step)}>
      <Camera size={17} aria-hidden="true" />{capturing ? "Preparando a foto..." : captureLabel(step)}
    </button>
    {blockedReason ? <p className="form-note">{blockedReason}</p> : null}
  </article>;
}

function answerHint(step: AnswerStepProgress): string {
  if (step.locked) return "Libera depois da foto da fachada.";
  if (!step.supported) return "Este tipo de item ainda não pode ser respondido neste aparelho.";
  return `${step.required ? "Obrigatório" : "Opcional"}: responda Sim ou Não.`;
}

type AnswerCardProps = { step: AnswerStepProgress; answers: ChecklistAnswers };

/** Item Sim/Não: dois botões grandes. O estado "respondido" aparece em texto, nunca só por cor. */
function AnswerCard({ step, answers }: AnswerCardProps) {
  const busy = answers.busyItems.has(step.itemId);
  const disabled = step.locked || !step.supported || busy;
  const choose = (value: boolean) => { if (!disabled && step.value !== value) void answers.submit({ id: step.itemId, label: step.label }, value); };
  return <article className={`vs-step vs-answer${step.answered ? " is-complete" : ""}${step.locked ? " is-locked" : ""}`} aria-label={step.label}>
    <header className="vs-step-head">
      <span className="vs-step-icon" aria-hidden="true">{step.locked ? <LockKeyhole size={18} /> : step.answered ? <CheckCircle2 size={18} /> : <CircleHelp size={18} />}</span>
      <div><h4>{step.label}</h4><p>{answerHint(step)}</p></div>
      <span className="vs-progress">{step.answered ? `Respondido: ${describeAnswer(step.value)}` : "Sem resposta"}</span>
    </header>
    <div className="vs-answer-buttons" role="group" aria-label={`Resposta de ${step.label}`}>
      {([[true, "Sim"], [false, "Não"]] as const).map(([value, text]) => <button key={text} type="button" className={`vs-answer-button${step.answered && step.value === value ? " is-selected" : ""}`}
        aria-pressed={step.answered && step.value === value} disabled={disabled} onClick={() => choose(value)}>{text}</button>)}
    </div>
    {step.queued ? <p className="form-note" role="status"><CloudOff size={15} aria-hidden="true" /> Resposta guardada neste aparelho. Ela será enviada quando houver conexão.</p> : null}
    {answers.errors[step.itemId] ? <p className="form-error" role="alert">{answers.errors[step.itemId]}</p> : null}
  </article>;
}

export function VisitChecklist({ visitId, online, outbox, onReadinessChange }: Props) {
  const queued = useMemo(() => queuedAnswersFor(outbox.items, visitId), [outbox.items, visitId]);
  const api = useVisitPhotos(visitId, online, queued);
  const answers = useChecklistAnswers({ visitId, online, outbox, applyAnswer: api.applyAnswer, reload: api.reload });
  const { confirm, dialog } = useSystemConfirm();
  // Resposta guardada que o servidor acabou de receber (a caixa de saída esvaziou): recarrega para a tela mostrar a confirmada.
  const queuedCount = Object.keys(queued).length;
  const lastQueuedCount = useRef(queuedCount);
  useEffect(() => {
    if (queuedCount < lastQueuedCount.current) void api.reload();
    lastQueuedCount.current = queuedCount;
  }, [queuedCount]);
  const inputRef = useRef<HTMLInputElement>(null);
  const targetRef = useRef<StepProgress | null>(null);
  const { progress, snapshot } = api;

  useEffect(() => {
    if (progress) onReadinessChange({ ready: progress.ready, missing: progress.missing });
    else onReadinessChange({ ready: false, missing: [api.loadError ? "Não foi possível carregar as etapas da Visita" : "Carregando as etapas da Visita"] });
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

  const uploadedBy = (step: StepProgress) => (snapshot?.photos ?? []).filter((photo) => photo.kind === step.kind && photo.checklistItemId === step.checklistItemId);
  const waitingBy = (step: StepProgress) => api.pending.filter((photo) => photo.kind === step.kind && photo.checklistItemId === step.checklistItemId);
  const cardProps = { visitId, api, online, onPick: pick, onRemove: (photo: ServerPhoto, step: StepProgress) => void remove(photo, step), onDiscard: (photo: LocalPhoto) => void discard(photo) };

  return <section className="visit-steps panel" aria-label="Etapas da Visita" aria-busy={!progress && !api.loadError}>
    <div className="vs-head"><p className="eyebrow">Etapas da Visita</p><h3>Fotos e checklist{snapshot?.checklist ? <small> · versão {snapshot.checklist.version}</small> : null}</h3></div>
    <input ref={inputRef} className="vs-file" type="file" accept="image/*" capture="environment" tabIndex={-1} aria-hidden="true" onChange={onFile} />
    {api.fromCache ? <p className="form-note" role="status"><CloudOff size={15} aria-hidden="true" /> Mostrando as etapas salvas neste aparelho. Envio e remoção de fotos precisam de conexão.</p> : null}
    {api.volatileQueue ? <p className="form-error" role="alert">Este aparelho não guarda fotos fora da tela aberta. Envie as fotos antes de fechar ou recarregar o Primor.</p> : null}
    {api.notice ? <p className="form-error" role="alert">{api.notice}</p> : null}
    {api.loadError ? <div className="vs-load-error"><p className="form-error" role="alert">{api.loadError}</p><button className="ghost-button" type="button" onClick={() => void api.reload()}><RefreshCw size={15} aria-hidden="true" /> Carregar de novo</button></div> : null}
    {!progress && !api.loadError ? <div className="screen-skeleton" aria-label="Carregando etapas"><span className="skeleton-block large" /></div> : null}
    {progress ? <>
      {!progress.hasChecklist ? <p className="form-note">Esta Visita não tem checklist publicado. A foto da fachada é opcional e nenhum item de foto é exigido para encerrar.</p> : null}
      <StepCard {...cardProps} step={progress.facade} uploaded={uploadedBy(progress.facade)} waiting={waitingBy(progress.facade)} />
      {[...progress.items, ...progress.answerItems].sort((a, b) => a.position - b.position).map((step) => "itemId" in step
        ? <AnswerCard key={step.key} step={step} answers={answers} />
        : <StepCard key={step.key} {...cardProps} step={step} uploaded={uploadedBy(step)} waiting={waitingBy(step)} />)}
      {progress.hasChecklist && !progress.items.length && !progress.answerItems.length ? <p className="form-note">O checklist desta Visita não tem itens além da foto da fachada.</p> : null}
      {progress.ready
        ? <p className="success-banner" role="status"><CheckCircle2 size={16} aria-hidden="true" /> Fotos e checklist completos. Falta só finalizar a Visita.</p>
        : <div className="vs-missing" role="status"><strong>Falta para encerrar a Visita</strong><ul>{progress.missing.map((entry) => <li key={entry}>{entry}</li>)}</ul></div>}
    </> : null}
    {dialog}
  </section>;
}
