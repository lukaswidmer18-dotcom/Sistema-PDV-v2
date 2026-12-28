/**
 * Dossiê da Visita em tela cheia: busca os dados, mostra a folha e manda para a impressão do navegador (que salva em PDF).
 * Abrir esta janela é o que grava o registro de acesso à posição, no servidor. Nada é gerado no servidor além dos dados.
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { describeApiError, requestJson } from "./api-client";
import { useBackLayer } from "./use-back-layer";
import type { VisitDossier } from "./visit-dossier-model";
import { VisitDossierSheet } from "./visit-dossier-sheet";
import { galleryPhotos, type VisitPhotosSnapshot } from "./visit-photos-model";
import type { VisitScore } from "./visit-score-panel";
import "./visit-dossier.css";

type Loaded = { dossier: VisitDossier; photos: VisitPhotosSnapshot | null; score: VisitScore };

async function loadDossier(visitId: string): Promise<Loaded> {
  const { dossier } = await requestJson<{ dossier: VisitDossier }>(`/api/visits/${visitId}/dossier`);
  const [photos, score] = await Promise.all([
    dossier.expired ? Promise.resolve(null) : requestJson<VisitPhotosSnapshot>(`/api/visits/${visitId}/photos`),
    requestJson<VisitScore>(`/api/visits/${visitId}/score`),
  ]);
  return { dossier, photos, score };
}

export function VisitDossierDialog({ visitId, onClose }: { visitId: string; onClose: () => void }) {
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState("");
  const [settled, setSettled] = useState<Readonly<Record<string, boolean>>>({});
  const layer = useRef<HTMLDivElement>(null);
  useBackLayer(true, () => {
    onClose();
  });
  // A tela de baixo fica inerte enquanto o dossiê está aberto; o foco volta para onde estava.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const app = document.getElementById("root");
    if (app) app.inert = true;
    layer.current?.focus();
    return () => {
      if (app) app.inert = false;
      opener?.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    let current = true;
    loadDossier(visitId)
      .then((loaded) => {
        if (current) setData(loaded);
      })
      .catch((cause) => {
        if (current) setError(describeApiError(cause, "Não foi possível exportar a Visita."));
      });
    return () => {
      current = false;
    };
  }, [visitId]);

  const total = data?.photos ? galleryPhotos(data.photos).length : 0;
  const results = Object.values(settled);
  const failed = results.filter((loaded) => !loaded).length;
  const loading = data !== null && results.length < total;

  return createPortal(
    <div
      className="dossier-layer"
      ref={layer}
      role="dialog"
      aria-modal="true"
      aria-label="Relatório da Visita"
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
    >
      <div className="dossier-toolbar">
        <button className="ghost-button" type="button" onClick={onClose}>
          Fechar
        </button>
        <span role="status">
          {loading ? `Carregando fotos (${results.length} de ${total})` : failed ? `${failed} ${failed === 1 ? "foto não carregou" : "fotos não carregaram"}: feche e gere de novo.` : ""}
        </span>
        <button className="primary-button" type="button" disabled={!data || loading} onClick={() => window.print()}>
          Imprimir ou salvar PDF
        </button>
      </div>
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      {!data && !error ? (
        <div className="visits-table-skeleton" aria-label="Montando o relatório">
          <span className="skeleton-line" />
          <span className="skeleton-line" />
        </div>
      ) : null}
      {data ? (
        <VisitDossierSheet
          dossier={data.dossier}
          photos={data.photos}
          score={data.score}
          onPhotoSettled={(photoId, loaded) => setSettled((previous) => ({ ...previous, [photoId]: loaded }))}
        />
      ) : null}
    </div>,
    document.body,
  );
}
