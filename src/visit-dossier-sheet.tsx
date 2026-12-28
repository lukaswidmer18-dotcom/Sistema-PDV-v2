/**
 * A folha do dossiê da Visita, pronta para imprimir. Só desenha o que recebe: quem busca os dados e manda imprimir é
 * `visit-dossier.tsx`.
 */
import { formatDate, visitStatusLabel } from "./app-helpers";
import { GalnarMark } from "./galnar-credit";
import { reviewReasonLabel } from "./review-reason-label";
import { buildPositionDiagram, type DossierLocation, type DossierReading, type VisitDossier } from "./visit-dossier-model";
import { galleryPhotos, type VisitPhotosSnapshot } from "./visit-photos-model";
import { STATE_NOTES, type VisitScore } from "./visit-score-panel";

const DIAGRAM_SIZE = 300;
const EXPIRED_NOTE = "foto e coordenada apagadas aos 12 meses";
const LOCATION_NOTES: Record<Exclude<VisitDossier["locationNote"], null>, string> = {
  expired: `Posição: ${EXPIRED_NOTE}.`,
  disabled: "A localização está desligada nesta Empresa.",
  none: "Nenhuma posição foi lida nesta Visita.",
};

const number = (value: number) => value.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
const meters = (value: number) => (value < 1000 ? `${Math.round(value)} m` : `${number(value / 1000)} km`);

function Entry({ term, value }: { term: string; value: string }) {
  return (
    <div>
      <dt>{term}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function readingText(reading: DossierReading | null, distance: number | null): string {
  if (!reading) return "Não disponível";
  const coordinates = `${reading.latitude.toFixed(5)}, ${reading.longitude.toFixed(5)}`;
  const accuracy = reading.accuracy === null ? "" : ` (±${Math.round(reading.accuracy)} m)`;
  return `${coordinates}${accuracy}${distance === null ? "" : ` · a ${meters(distance)} do PDV`}`;
}

function Diagram({ location }: { location: DossierLocation }) {
  const diagram = buildPositionDiagram(location.pdv, location.start, location.end, DIAGRAM_SIZE);
  if (!diagram) return null;
  const readings = [
    { key: "start", letter: "I", value: diagram.start },
    { key: "end", letter: "F", value: diagram.end },
  ];
  return (
    <figure className="dossier-diagram">
      <svg viewBox={`0 0 ${DIAGRAM_SIZE} ${DIAGRAM_SIZE}`} role="img" aria-label="Diagrama em escala das posições em relação ao PDV">
        {readings.map(({ key, value }) =>
          value && value.radius > 0 ? <circle key={key} className={`dossier-accuracy is-${key}`} cx={value.x} cy={value.y} r={value.radius} /> : null,
        )}
        {diagram.pdv ? <rect className="dossier-pdv" x={diagram.pdv.x - 7} y={diagram.pdv.y - 7} width="14" height="14" /> : null}
        {readings.map(({ key, letter, value }) =>
          value ? (
            <g key={key} className={`dossier-reading is-${key}`}>
              <circle cx={value.x} cy={value.y} r="9" />
              <text x={value.x} y={value.y}>{letter}</text>
            </g>
          ) : null,
        )}
        <path className="dossier-scale" d={`M12 ${DIAGRAM_SIZE - 14}h${diagram.scale.pixels}`} />
        <text className="dossier-scale-label" x="12" y={DIAGRAM_SIZE - 20}>{meters(diagram.scale.meters)}</text>
      </svg>
      <figcaption>Quadrado: PDV no cadastro · I: início · F: fim · círculo: precisão da leitura · norte para cima, sem ruas.</figcaption>
    </figure>
  );
}

type VisitDossierSheetProps = {
  dossier: VisitDossier;
  /** `null` quando a Visita passou dos 12 meses. */
  photos: VisitPhotosSnapshot | null;
  score: VisitScore | null;
  onPhotoSettled: (photoId: string, loaded: boolean) => void;
};

/** O dossiê serve de prova: não pode dizer que não houve foto de fachada quando ela só não chegou ou já expirou. */
function missingFacadeNote(snapshot: VisitPhotosSnapshot): string {
  if (snapshot.waitingPhotos?.some((photo) => photo.kind === "facade")) return "Foto de fachada ainda não chegou ao servidor.";
  if (snapshot.expiredPhotos?.some((photo) => photo.kind === "facade")) return "Foto de fachada expirada (guardada por 12 meses).";
  return "Sem foto de fachada.";
}

function Photos({ visitId, snapshot, onPhotoSettled }: { visitId: string; snapshot: VisitPhotosSnapshot; onPhotoSettled: VisitDossierSheetProps["onPhotoSettled"] }) {
  const photos = galleryPhotos(snapshot);
  const facadeIds = new Set(snapshot.photos.filter((photo) => photo.kind === "facade").map((photo) => photo.id));
  const waiting = snapshot.waitingPhotos?.length ?? 0;
  const expired = snapshot.expiredPhotos?.length ?? 0;
  return (
    <>
      {snapshot.photos.some((photo) => photo.kind === "facade") ? null : <p>{missingFacadeNote(snapshot)}</p>}
      {photos.length ? (
        <ul className="dossier-photos">
          {photos.map((photo) => (
            <li className="dossier-photo" key={photo.id}>
              <div className="dossier-frame">
                <img
                  className="dossier-shot"
                  src={`/api/visits/${visitId}/photos/${photo.id}`}
                  alt={photo.label}
                  onLoad={() => onPhotoSettled(photo.id, true)}
                  onError={() => onPhotoSettled(photo.id, false)}
                />
                {facadeIds.has(photo.id) ? <GalnarMark className="dossier-mark" /> : null}
              </div>
              <strong>{photo.label}</strong>
              <span>{formatDate(photo.capturedAt)}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {waiting > 0 ? <p>{waiting} {waiting === 1 ? "foto ainda não chegou" : "fotos ainda não chegaram"} ao servidor.</p> : null}
      {expired > 0 ? <p>{expired} {expired === 1 ? "foto expirada" : "fotos expiradas"} (guardadas por 12 meses).</p> : null}
      {snapshot.removedCount > 0 ? <p>{snapshot.removedCount} {snapshot.removedCount === 1 ? "foto removida" : "fotos removidas"} pelo Promotor durante a Visita.</p> : null}
    </>
  );
}

function Score({ score }: { score: VisitScore }) {
  return (
    <section className="dossier-block">
      <h3>Nota de Execução Perfeita: {score.score === null ? "sem nota" : number(score.score)}</h3>
      {score.state === "scored" ? null : <p>{STATE_NOTES[score.state]}</p>}
      {score.pillars.length ? (
        <table>
          <thead>
            <tr><th>Pilar</th><th>Pontos</th><th>O que aconteceu</th></tr>
          </thead>
          <tbody>
            {score.pillars.map((pillar) => (
              <tr key={pillar.key}>
                <td>{pillar.label}</td>
                <td>{pillar.value === null ? "—" : number(pillar.value)}</td>
                <td>{pillar.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {score.correctedAt ? <p>Nota recalculada pelo Admin em {formatDate(score.correctedAt)}.</p> : null}
    </section>
  );
}

export function VisitDossierSheet({ dossier, photos, score, onPhotoSettled }: VisitDossierSheetProps) {
  const { visit, location } = dossier;
  const address = [visit.address, visit.city, visit.state].filter(Boolean).join(", ");
  return (
    <article className="dossier-sheet">
      <header className="dossier-head">
        <p className="eyebrow">Primor · {dossier.companyName}</p>
        <h2>Relatório da Visita</h2>
        {visit.annulledAt ? <p className="dossier-annulled">Visita Anulada</p> : null}
        <dl>
          <Entry term="PDV" value={visit.clifor ? `${visit.pdvName} · ${visit.clifor}` : visit.pdvName} />
          {address ? <Entry term="Endereço" value={address} /> : null}
          <Entry term="Promotor" value={visit.promoterName} />
          <Entry term="Região" value={dossier.regionName ?? "—"} />
          <Entry term="Situação" value={visitStatusLabel(visit.status)} />
          <Entry term="Início" value={formatDate(visit.startedAt)} />
          <Entry term="Fim" value={formatDate(visit.completedAt)} />
          <Entry term="Caixas abertas" value={visit.boxesGenerated === null ? "—" : String(visit.boxesGenerated)} />
          {visit.incompleteReason ? <Entry term="Motivo da Visita incompleta" value={visit.incompleteReason} /> : null}
          {visit.sequenceMark ? (
            <Entry term={visit.sequenceMark === "off_route" ? "Fora da Rota" : "Fora de ordem"} value={visit.sequenceJustification || "Sem justificativa registrada."} />
          ) : null}
          {visit.annulledAt ? <Entry term="Anulada em" value={`${formatDate(visit.annulledAt)} por ${visit.annulledByName ?? "—"}`} /> : null}
          {visit.annulledAt ? <Entry term="Motivo da anulação" value={visit.annulmentReason ?? "—"} /> : null}
        </dl>
      </header>

      <section className="dossier-block">
        <h3>Fotos</h3>
        {dossier.expired || !photos ? <p>Fotos: {EXPIRED_NOTE}.</p> : <Photos visitId={visit.id} snapshot={photos} onPhotoSettled={onPhotoSettled} />}
      </section>

      <section className="dossier-block">
        <h3>Posição</h3>
        {location ? (
          <div className="dossier-position">
            <Diagram location={location} />
            <dl>
              <Entry term="PDV no cadastro" value={location.pdv ? `${location.pdv.latitude.toFixed(5)}, ${location.pdv.longitude.toFixed(5)}` : "Sem coordenada"} />
              <Entry term="Início" value={readingText(location.start, location.startDistanceMeters)} />
              <Entry term="Fim" value={readingText(location.end, location.endDistanceMeters)} />
            </dl>
          </div>
        ) : (
          <p>{LOCATION_NOTES[dossier.locationNote ?? "none"]}</p>
        )}
      </section>

      {score ? <Score score={score} /> : null}

      <section className="dossier-block">
        <h3>Trilha de revisão</h3>
        {dossier.trail.length ? (
          <table>
            <thead>
              <tr><th>Quando</th><th>Motivo</th><th>Decisão</th></tr>
            </thead>
            <tbody>
              {dossier.trail.map((entry) => (
                <tr key={entry.reason}>
                  <td>{formatDate(entry.createdAt)}</td>
                  <td>{reviewReasonLabel(entry.reason)}</td>
                  <td>{entry.resolvedAt ? [`${formatDate(entry.resolvedAt)} por ${entry.resolvedByName ?? "—"}`, entry.note].filter(Boolean).join(": ") : "Sem decisão"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p>Nenhuma marca de revisão nesta Visita.</p>
        )}
      </section>

      <footer className="dossier-foot">
        <p>Gerado por {dossier.generatedBy} em {formatDate(dossier.generatedAt)}. Este relatório não é documento assinado nem tem carimbo de tempo.</p>
      </footer>
    </article>
  );
}
