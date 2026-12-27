import { useEffect, useRef, useState } from "react";
import { ErrorNotice, EmptyState } from "./app-shared";
import { VisitDetailPanel, type VisitDetailTarget } from "./visit-detail-panel";
import { dataUntilText } from "./content-report-domain";
import { ContentChips, ContentFilterForm, ContentPagination, type ContentOptions } from "./content-report-parts";
import { PHOTO_SPEC, parsePhotoSearchFilters, photoSearchParams, type PhotoSearchFilters } from "./content-photo-domain";
import type { PhotoItem, PhotoSearch } from "./content-photo-service";
import { shownDate, useContentReport } from "./use-content-report";

const CONFIG = { tab: "fotos", endpoint: "/api/content/photos", spec: PHOTO_SPEC, parse: parsePhotoSearchFilters, toParams: photoSearchParams };
const FACADE_LABEL = "Foto de fachada";

/** Uma foto da galeria: a imagem carrega sob demanda pela rota autenticada; nada aqui baixa, apaga ou substitui. */
function PhotoCard({ photo, onOpen }: { photo: PhotoItem; onOpen: () => void }) {
  const [failed, setFailed] = useState(false);
  const label = photo.question ?? FACADE_LABEL;
  return (
    <li className="photo-card">
      {photo.expired ? (
        <p className="photo-missing">foto apagada aos 12 meses</p>
      ) : failed ? (
        <p className="photo-missing">Não foi possível abrir esta foto.</p>
      ) : (
        <img
          src={`/api/visits/${encodeURIComponent(photo.visitId)}/photos/${encodeURIComponent(photo.id)}`}
          alt={`${label} em ${photo.pdv}, ${shownDate(photo.day)}`} loading="lazy" onError={() => setFailed(true)}
        />
      )}
      <div className="photo-caption">
        <strong>{label}</strong>
        <span>{photo.pdv}{photo.clifor ? ` · ${photo.clifor}` : ""}</span>
        <span>{photo.promoter} · {shownDate(photo.day)}</span>
        <button type="button" className="ghost-button" onClick={onOpen}>Ver Visita</button>
      </div>
    </li>
  );
}

/** Aba "Fotos": as fotos do Checklist, sem abrir Visita por Visita. A Foto de fachada só vem quando pedida. */
export function ContentPhotoTab({ options }: { options: ContentOptions }) {
  const state = useContentReport<PhotoSearchFilters, PhotoSearch>(CONFIG);
  const { filters, report, loading, change } = state;
  const [opened, setOpened] = useState<VisitDetailTarget | null>(null);
  const facade = filters.kind === "facade";
  const detail = useRef<HTMLDivElement>(null);
  // A galeria é alta: sem rolar até o detalhe, "Ver Visita" parece não fazer nada.
  useEffect(() => { if (opened) detail.current?.scrollIntoView({ block: "start" }); }, [opened]);

  return (
    <>
      <ContentFilterForm filters={filters} draft={state.draft} onDraft={state.setDraft} options={options} today={state.today} onChange={change} onShortcut={state.applyShortcut} onSubmit={state.submit}>
        <label>Tipo de foto
          <select value={filters.kind} onChange={(event) => change({ kind: event.target.value === "facade" ? "facade" : "checklist", question: null })}>
            <option value="checklist">Fotos do Checklist</option>
            <option value="facade">{FACADE_LABEL}</option>
          </select>
        </label>
        <label>Pergunta do Checklist
          <select value={filters.question ?? ""} disabled={facade} onChange={(event) => change({ question: event.target.value || null })}>
            <option value="">Todas</option>
            {options.questions.map((question) => <option key={question} value={question}>{question}</option>)}
          </select>
        </label>
      </ContentFilterForm>
      <ContentChips filters={filters} options={options} onChange={change} />
      {facade ? <p className="content-totals" role="note">A Foto de fachada mostra o lugar onde o Promotor esteve. Cada consulta fica no registro de acesso à posição.</p> : null}
      <ErrorNotice error={state.error} />
      {report ? (
        <p className="content-totals">
          <strong>{report.total.toLocaleString("pt-BR")}</strong> fotos · Visitas de {shownDate(filters.from)} a {shownDate(filters.to)}
          <small className="content-until">{dataUntilText(report.generatedAt)}</small>
        </p>
      ) : null}
      {report?.photos.length ? (
        <ul className="photo-gallery" aria-busy={loading}>
          {report.photos.map((photo) => (
            <PhotoCard key={`${report.generatedAt}-${photo.id}`} photo={photo} onOpen={() => setOpened({ id: photo.visitId, pdv_name: photo.pdv, promoter_name: photo.promoter, started_at: photo.startedAt })} />
          ))}
        </ul>
      ) : loading ? (
        <div className="visits-table-skeleton" aria-label="Carregando Fotos"><span className="skeleton-line" /><span className="skeleton-line" /></div>
      ) : report ? (
        <EmptyState title="Nenhuma foto no período" description="Nenhuma foto recebida neste período e com estes filtros." />
      ) : null}
      {report ? <ContentPagination page={filters.page} hasMore={report.hasMore} loading={loading} onPage={state.goToPage} /> : null}
      {opened ? <div ref={detail}><VisitDetailPanel visit={opened} onClose={() => setOpened(null)} /></div> : null}
    </>
  );
}
