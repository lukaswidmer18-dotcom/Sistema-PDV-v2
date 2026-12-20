/**
 * Peças de foto da central de etapas: as miniaturas (enviadas e na fila) e o botão de tirar foto. O cartão de item de
 * foto e o cartão de resposta que exige foto (ticket 05) usam as mesmas peças: a mesma câmera ao vivo, a mesma fila
 * local e os mesmos avisos.
 */
import { Camera, RefreshCw, Trash2 } from "lucide-react";
import { useArrivals } from "./use-motion-cues";
import type { LocalPhoto, VisitPhotosApi } from "./use-visit-photos";
import { waitingBlockMessage, type AnswerStepProgress, type ServerPhoto, type StepProgress } from "./visit-photos-model";

/** O que as peças precisam do resto da tela: a API de fotos e as ações que pedem confirmação. */
export type PhotoUi = {
  visitId: string;
  api: VisitPhotosApi;
  online: boolean;
  onPick: (step: StepProgress) => void;
  onRemove: (photo: ServerPhoto, step: StepProgress) => void;
  onDiscard: (photo: LocalPhoto) => void;
};

/** As fotos de uma etapa: as que o servidor já tem e as que esperam na fila deste aparelho. */
export type StepPhotos = { uploaded: ServerPhoto[]; waiting: LocalPhoto[] };

const PENDING_LABEL: Record<LocalPhoto["state"], string> = {
  queued: "Na fila para enviar",
  uploading: "Enviando...",
  failed: "Não enviada",
  rejected: "Recusada",
};

export function PhotoThumbs({ step, photos, ui }: { step: StepProgress; photos: StepPhotos; ui: PhotoUi }) {
  const { api, online, visitId } = ui;
  const uploading = photos.waiting.some((photo) => photo.state === "uploading");
  const arrived = useArrivals(photos.uploaded.map((photo) => photo.id));
  if (!photos.uploaded.length && !photos.waiting.length) return null;
  return <ul className="vs-thumbs">
    {photos.uploaded.map((photo, index) => <li key={photo.id} className={`vs-thumb${arrived.has(photo.id) ? " is-arrived" : ""}`}>
      <img src={`/api/visits/${visitId}/photos/${photo.id}`} alt={`${step.label}, foto ${index + 1}`} loading="lazy" />
      <span className="vs-thumb-state">Enviada</span>
      <button className="ghost-button" type="button" disabled={api.busyKeys.has(photo.id) || !online} onClick={() => ui.onRemove(photo, step)}><Trash2 size={15} aria-hidden="true" /> Remover</button>
      {api.errors[photo.id] ? <p className="form-error" role="alert">{api.errors[photo.id]}</p> : null}
    </li>)}
    {photos.waiting.map((photo) => <li key={photo.clientId} className={`vs-thumb is-${photo.state}`}>
      <img src={photo.previewUrl} alt={`${step.label}, foto ainda não enviada`} />
      <span className="vs-thumb-state">{PENDING_LABEL[photo.state]}</span>
      {photo.message ? <p className="vs-thumb-message" role={photo.state === "rejected" ? "alert" : undefined}>{photo.message}</p> : null}
      {photo.state === "failed" || photo.state === "queued" ? <button className="ghost-button" type="button" disabled={uploading || !online} onClick={() => void api.retryAll()}><RefreshCw size={15} aria-hidden="true" /> Tentar de novo</button> : null}
      {photo.state !== "uploading" ? <button className="ghost-button" type="button" disabled={api.busyKeys.has(photo.clientId)} onClick={() => ui.onDiscard(photo)}><Trash2 size={15} aria-hidden="true" /> Descartar</button> : null}
      {api.errors[photo.clientId] ? <p className="form-error" role="alert">{api.errors[photo.clientId]}</p> : null}
    </li>)}
  </ul>;
}

export function CaptureButton({ step, ui, label }: { step: StepProgress; ui: PhotoUi; label: string }) {
  const capturing = ui.api.busyKeys.has(step.key);
  return <button className="primary-button vs-capture" type="button" disabled={step.locked || !step.canAdd || capturing} onClick={() => ui.onPick(step)}>
    <Camera size={17} aria-hidden="true" />{capturing ? "Preparando a foto..." : label}
  </button>;
}

/** Texto do estado da foto da resposta, em português: nunca só por cor. */
export function answerPhotoStatus(step: AnswerStepProgress): string {
  const photo = step.photo;
  if (!photo) return "";
  if (photo.confirmed >= photo.min) return "Foto da resposta: enviada.";
  if (photo.queued > 0) return "Foto da resposta: aguardando envio.";
  if (photo.waiting > 0) return "Foto da resposta: recusada pelo servidor. Descarte e tire outra.";
  return step.answered ? "Foto da resposta: falta tirar a foto." : "Esta resposta exige foto. Responda e tire a foto.";
}

/** A foto que a resposta exige, dentro do cartão do item (uma foto, só pela câmera). */
export function AnswerPhoto({ step, photos, ui }: { step: AnswerStepProgress; photos: StepPhotos; ui: PhotoUi }) {
  const photo = step.photo;
  if (!photo || !step.supported) return null;
  const blocked = !photo.locked && !photo.canAdd ? (photo.waiting > 0 ? waitingBlockMessage(photo) : "Já tem a foto desta resposta. Remova-a para tirar outra.") : "";
  return <div className="vs-answer-photo">
    <p className="vs-answer-photo-status" role="status">{answerPhotoStatus(step)}</p>
    <PhotoThumbs step={photo} photos={photos} ui={ui} />
    {ui.api.errors[photo.key] ? <p className="form-error" role="alert">{ui.api.errors[photo.key]}</p> : null}
    <CaptureButton step={photo} ui={ui} label={photo.confirmed + photo.waiting > 0 ? "Tirar outra foto" : "Tirar foto da resposta"} />
    {blocked ? <p className="form-note">{blocked}</p> : null}
  </div>;
}
