/** Célula "Fotos" da lista de Visitas: atendidas de exigidas. A falta só é acusada com a Visita encerrada. */
import type { VisitPhotoCount } from "./visit-photo-counts";
import "./visit-photo-count-cell.css";

export function VisitPhotoCountCell({ photos, finished }: { photos: VisitPhotoCount | undefined; finished: boolean }) {
  if (!photos) return <>—</>;
  const missing = photos.required - photos.met;
  return (
    <span className="visit-photo-count">
      {`${photos.met} de ${photos.required}`}
      {finished && missing > 0 ? <span className="status-chip visit-sequence-chip">{`Falta ${missing}`}</span> : null}
      {photos.extra > 0 ? <small>{`+${photos.extra} ${photos.extra === 1 ? "extra" : "extras"}`}</small> : null}
      {photos.waiting > 0 ? <small>{`${photos.waiting} a chegar`}</small> : null}
    </span>
  );
}
