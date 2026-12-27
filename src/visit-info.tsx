/**
 * Informações gerais de uma Visita no detalhe do painel: horários, situação, motivo, sequência da Rota e, quando o servidor
 * devolve (Admin, com a localização ligada), a posição. Pedir este detalhe é o que grava o registro de acesso à posição.
 */
import { useEffect, useState } from "react";
import { formatDate, requestJson, visitStatusLabel } from "./app-helpers";
import type { VisitDetail, VisitPosition } from "./visit-detail-routes";

const positionText = (position: VisitPosition | null): string =>
  position
    ? `${position.latitude.toFixed(5)}, ${position.longitude.toFixed(5)}${position.accuracy === null ? "" : ` (±${Math.round(position.accuracy)} m)`}`
    : "Não disponível";

function Entry({ term, value }: { term: string; value: string }) {
  return (
    <div>
      <dt>{term}</dt>
      <dd>{value}</dd>
    </div>
  );
}

export function VisitInfo({ visitId }: { visitId: string }) {
  const [visit, setVisit] = useState<VisitDetail | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    setVisit(null);
    setError("");
    requestJson<{ visit: VisitDetail }>(`/api/visits/${visitId}`)
      .then((data) => {
        if (current) setVisit(data.visit);
      })
      .catch((cause) => {
        if (current) setError(cause instanceof Error ? cause.message : "Não foi possível carregar as informações da Visita");
      });
    return () => {
      current = false;
    };
  }, [visitId]);

  if (error) {
    return (
      <p className="form-error" role="alert">
        {error}
      </p>
    );
  }
  if (!visit) {
    return (
      <div className="visits-table-skeleton" aria-label="Carregando informações">
        <span className="skeleton-line" />
      </div>
    );
  }
  return (
    <>
      {visit.sequence_mark ? (
        <div className="visit-sequence-note" role="note">
          <strong>{visit.sequence_mark === "off_route" ? "Visita fora da Rota" : "Visita fora de ordem"}</strong>
          <p>{visit.sequence_justification || "Sem justificativa registrada."}</p>
        </div>
      ) : null}
      <dl className="visit-info">
        <Entry term="Promotor" value={visit.promoter_name} />
        <Entry term="PDV" value={visit.clifor ? `${visit.pdv_name} · ${visit.clifor}` : visit.pdv_name} />
        <Entry term="Situação" value={visit.annulled_at ? `${visitStatusLabel(visit.status)} · Anulada` : visitStatusLabel(visit.status)} />
        <Entry term="Início" value={formatDate(visit.started_at)} />
        <Entry term="Fim" value={formatDate(visit.completed_at)} />
        <Entry term="Caixas abertas" value={visit.boxes_generated === null ? "—" : String(visit.boxes_generated)} />
        {visit.incomplete_reason ? <Entry term="Motivo da Visita incompleta" value={visit.incomplete_reason} /> : null}
        {visit.location ? <Entry term="Posição no início" value={positionText(visit.location.start)} /> : null}
        {visit.location ? <Entry term="Posição no fim" value={positionText(visit.location.end)} /> : null}
      </dl>
    </>
  );
}
