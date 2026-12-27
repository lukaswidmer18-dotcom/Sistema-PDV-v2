/**
 * Foto ampliada de uma Visita, com anterior e próxima em ciclo (botões e setas do teclado). Fecha no botão, no Esc, no fundo
 * e no Voltar do aparelho. A imagem vem da mesma rota autenticada das miniaturas.
 */
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useBackLayer } from "./use-back-layer";
import { stepIndex, type GalleryPhoto } from "./visit-photos-model";
import "./photo-lightbox.css";

interface PhotoLightboxProps {
  visitId: string;
  photos: readonly GalleryPhoto[];
  startId: string;
  /** PDV e Promotor, quando a tela sabe; vai na legenda. */
  context?: string;
  formatTime: (value: string) => string;
  onClose: () => void;
}

export function PhotoLightbox({ visitId, photos, startId, context, formatTime, onClose }: PhotoLightboxProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(() => Math.max(0, photos.findIndex((photo) => photo.id === startId)));
  useBackLayer(true, () => {
    onClose();
  });
  // Antes de o nó sair da página, para o foco voltar à miniatura que abriu a janela.
  useLayoutEffect(() => {
    const node = dialog.current;
    if (!node) return undefined;
    node.showModal();
    // Foco na própria janela: nenhum botão abre já marcado, e as setas do teclado valem.
    node.focus();
    return () => node.close();
  }, []);

  const photo = photos[index];
  if (!photo) return null;
  const many = photos.length > 1;
  const move = (delta: number) => setIndex((current) => stepIndex(current, delta, photos.length));
  const url = `/api/visits/${visitId}/photos/${photo.id}`;
  const onKeyDown = (event: KeyboardEvent) => {
    if (many && event.key === "ArrowLeft") move(-1);
    if (many && event.key === "ArrowRight") move(1);
  };
  // O diálogo não tem espaço interno: clique cujo alvo é ele mesmo foi no fundo escuro.
  const onClick = (event: MouseEvent<HTMLDialogElement>) => {
    if (event.target === event.currentTarget) onClose();
  };

  return (
    <dialog
      className="photo-lightbox"
      ref={dialog}
      aria-label="Foto ampliada"
      tabIndex={-1}
      onKeyDown={onKeyDown}
      onClick={onClick}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <figure>
        <div className="photo-lightbox-stage">
          <img key={photo.id} src={url} alt={`${photo.label}, ${formatTime(photo.capturedAt)}`} />
          {many ? (
            <button className="photo-lightbox-icon is-previous" type="button" aria-label="Foto anterior" onClick={() => move(-1)}>
              <ChevronLeft size={24} aria-hidden="true" />
            </button>
          ) : null}
          {many ? (
            <button className="photo-lightbox-icon is-next" type="button" aria-label="Próxima foto" onClick={() => move(1)}>
              <ChevronRight size={24} aria-hidden="true" />
            </button>
          ) : null}
          <button className="photo-lightbox-icon is-close" type="button" aria-label="Fechar" onClick={onClose}>
            <X size={22} aria-hidden="true" />
          </button>
        </div>
        <figcaption aria-live="polite">
          <strong>{photo.label}</strong>
          <span>{[context, formatTime(photo.capturedAt)].filter(Boolean).join(" · ")}</span>
          {many ? <span>Foto {index + 1} de {photos.length}</span> : null}
        </figcaption>
      </figure>
      <a className="photo-lightbox-original" href={url} target="_blank" rel="noopener noreferrer">
        Abrir original
      </a>
    </dialog>
  );
}
