/**
 * Fotos e checklist de uma Visita para Admin e Supervisor (detalhe da Visita e Revisão).
 * Só lê: `GET /api/visits/:id/photos`. As miniaturas são `<img loading="lazy">` apontando para o endpoint de bytes,
 * que exige a sessão e não fica em cache compartilhado.
 */
import { useEffect, useState } from "react";
import { describeApiError, requestJson } from "./api-client";
import { PhotoLightbox } from "./photo-lightbox";
import { FACADE_LABEL, activeAnswerItems, activePhotoItems, describeAnswer, galleryPhotos, type ChecklistItemView, type ServerPhoto, type VisitPhotosSnapshot } from "./visit-photos-model";
import "./visit-checklist.css";

const capturedAt = (value: string) => new Date(value).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

function PhotoGrid({ visitId, label, photos, onOpen }: { visitId: string; label: string; photos: ServerPhoto[]; onOpen: (photoId: string) => void }) {
  if (!photos.length) return <p className="form-note">Nenhuma foto enviada.</p>;
  return <ul className="vs-thumbs">{photos.map((photo, index) => <li className="vs-thumb" key={photo.id}>
    <button className="vs-thumb-open" type="button" aria-label={`Ampliar ${label}, foto ${index + 1}`} onClick={() => onOpen(photo.id)}>
      <img src={`/api/visits/${visitId}/photos/${photo.id}`} alt={`${label}, foto ${index + 1}`} loading="lazy" decoding="async" />
    </button>
    <span className="vs-thumb-state">{capturedAt(photo.capturedAt)}</span>
  </li>)}</ul>;
}

function limitsText(item: ChecklistItemView): string {
  const required = item.required === true || item.required === 1;
  const min = Math.max(item.min_photos ?? 0, required ? 1 : 0);
  const max = Math.max(item.max_photos ?? min, min, 1);
  return `${required ? "Obrigatório" : "Opcional"} · ${min === max ? `${max} ${max === 1 ? "foto" : "fotos"}` : `de ${min} a ${max} fotos`}`;
}

function answerLimitsText(item: ChecklistItemView): string {
  const required = item.required === true || item.required === 1;
  const kind = item.answer_type === "yes_no" ? "Sim ou Não" : item.answer_type === "text" ? "Texto curto" : item.answer_type === "multiple_choice" ? "Múltipla escolha" : "Resposta";
  return `${required ? "Obrigatório" : "Opcional"} · ${kind}${item.photo_required === true || item.photo_required === 1 ? " · exige foto" : ""}`;
}

export function VisitPhotosPanel({ visitId, context }: { visitId: string; context?: string }) {
  const [snapshot, setSnapshot] = useState<VisitPhotosSnapshot | null>(null);
  const [error, setError] = useState("");
  const [zoomed, setZoomed] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    setSnapshot(null);
    setError("");
    setZoomed(null);
    requestJson<VisitPhotosSnapshot>(`/api/visits/${visitId}/photos`)
      .then((data) => { if (current) setSnapshot(data); })
      .catch((cause) => { if (current) setError(describeApiError(cause, "Não foi possível carregar as fotos desta Visita.")); });
    return () => { current = false; };
  }, [visitId]);

  if (error) return <p className="form-error" role="alert">{error}</p>;
  if (!snapshot) return <div className="visits-table-skeleton" aria-label="Carregando fotos"><span className="skeleton-line" /><span className="skeleton-line" /></div>;

  const facade = snapshot.photos.filter((photo) => photo.kind === "facade");
  const items = snapshot.checklist ? activePhotoItems(snapshot.checklist.items) : [];
  const answerItems = snapshot.checklist ? activeAnswerItems(snapshot.checklist.items) : [];
  const answers = new Map((snapshot.answers ?? []).map((entry) => [entry.itemId, entry.answer]));
  const ordered = [...items, ...answerItems].sort((a, b) => a.position - b.position);
  // A foto de um item de resposta que exige foto aparece no cartão dele, não entre as de itens desativados.
  const known = new Set([...items, ...answerItems].map((item) => item.id));
  const others = snapshot.photos.filter((photo) => photo.kind === "checklist" && !known.has(photo.checklistItemId ?? ""));
  return <div className="visit-photos-panel">
    <p className="form-note">{snapshot.checklist ? `Checklist versão ${snapshot.checklist.version} fixada nesta Visita.` : "Esta Visita não tem checklist publicado (iniciada antes da primeira publicação)."}</p>
    <section className="vs-step" aria-label={FACADE_LABEL}>
      <header className="vs-step-head"><div><h4>{FACADE_LABEL}</h4><p>{facade.length ? "Enviada" : snapshot.checklist ? "Não enviada" : "Opcional nesta Visita"}</p></div><span className="vs-progress">{facade.length}/1</span></header>
      <PhotoGrid onOpen={setZoomed} visitId={visitId} label={FACADE_LABEL} photos={facade} />
    </section>
    {ordered.map((item) => {
      if (item.answer_type !== "photo") {
        const answered = answers.has(item.id);
        return <section className="vs-step" key={item.id} aria-label={item.label}>
          <header className="vs-step-head"><div><h4>{item.label}</h4><p>{answerLimitsText(item)}</p></div><span className="vs-progress">{answered && item.answer_type !== "yes_no" ? "Respondido" : answered ? describeAnswer(answers.get(item.id)) : "Sem resposta"}</span></header>
          {answered && item.answer_type !== "yes_no" ? <p className="vs-answer-text">{describeAnswer(answers.get(item.id))}</p> : null}
          {item.photo_required === true || item.photo_required === 1
            ? <PhotoGrid onOpen={setZoomed} visitId={visitId} label={`Foto da resposta de ${item.label}`} photos={snapshot.photos.filter((photo) => photo.kind === "checklist" && photo.checklistItemId === item.id)} />
            : null}
        </section>;
      }
      const photos = snapshot.photos.filter((photo) => photo.kind === "checklist" && photo.checklistItemId === item.id);
      return <section className="vs-step" key={item.id} aria-label={item.label}>
        <header className="vs-step-head"><div><h4>{item.label}</h4><p>{limitsText(item)}</p></div><span className="vs-progress">{photos.length} {photos.length === 1 ? "foto" : "fotos"}</span></header>
        <PhotoGrid onOpen={setZoomed} visitId={visitId} label={item.label} photos={photos} />
      </section>;
    })}
    {others.length ? <section className="vs-step" aria-label="Fotos de itens desativados"><header className="vs-step-head"><div><h4>Itens desativados depois do envio</h4></div><span className="vs-progress">{others.length}</span></header><PhotoGrid onOpen={setZoomed} visitId={visitId} label="Foto de item desativado" photos={others} /></section> : null}
    {(snapshot.expiredPhotos?.length ?? 0) > 0 ? <p className="form-note" role="status">{snapshot.expiredPhotos!.length} {snapshot.expiredPhotos!.length === 1 ? "foto expirada" : "fotos expiradas"}: as fotos são guardadas por 12 meses e depois saem do armazenamento (o registro fica).</p> : null}
    {snapshot.removedCount > 0 ? <p className="form-note">{snapshot.removedCount} {snapshot.removedCount === 1 ? "foto foi removida" : "fotos foram removidas"} pelo Promotor durante a Visita (o registro da remoção fica guardado).</p> : null}
    {zoomed ? <PhotoLightbox visitId={visitId} photos={galleryPhotos(snapshot)} startId={zoomed} context={context} formatTime={capturedAt} onClose={() => setZoomed(null)} /> : null}
  </div>;
}
