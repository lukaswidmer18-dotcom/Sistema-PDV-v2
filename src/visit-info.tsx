/**
 * Informações gerais de uma Visita no detalhe do painel: horários, situação, motivo, sequência da Rota e, quando o servidor
 * devolve (Admin, com a localização ligada), a posição. Pedir este detalhe é o que grava o registro de acesso à posição.
 */
import { useEffect, useState } from "react";
import { formatDate, requestJson, visitStatusLabel } from "./app-helpers";
import type { VisitDetail, VisitPosition } from "./visit-detail-routes";
import { VisitReasonButton } from "./visit-reason-button";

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

export function VisitInfo({ visitId, onChanged }: { visitId: string; onChanged?: () => void }) {
  const [visit, setVisit] = useState<VisitDetail | null>(null);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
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
  }, [visitId, version]);

  // Depois de uma ação do Admin, o detalhe e a lista atrás dele buscam de novo.
  const changed = () => {
    setVersion((current) => current + 1);
    onChanged?.();
  };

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
        {visit.annulled_at ? <Entry term="Anulada em" value={formatDate(visit.annulled_at)} /> : null}
        {visit.annulled_at ? <Entry term="Anulada por" value={visit.annulled_by_name ?? "—"} /> : null}
        {visit.annulled_at ? <Entry term="Motivo da anulação" value={visit.annulment_reason ?? "—"} /> : null}
        {visit.location ? <Entry term="Posição no início" value={positionText(visit.location.start)} /> : null}
        {visit.location ? <Entry term="Posição no fim" value={positionText(visit.location.end)} /> : null}
      </dl>
      {visit.can_force_close ? (
        <VisitReasonButton
          label="Encerrar Visita"
          warning="A Visita fica incompleta e o Promotor vê o motivo. O que ele registrou antes deste momento continua valendo. Não dá para desfazer."
          url={`/api/visits/${visit.id}/force-close`}
          onDone={changed}
        />
      ) : null}
      {visit.can_annul ? (
        <VisitReasonButton
          label="Anular Visita"
          warning="A Visita sai das notas, da Cobertura e dos relatórios. O Promotor vê que foi anulada e lê o motivo. Não dá para desfazer."
          url={`/api/visits/${visit.id}/annul`}
          onDone={changed}
        />
      ) : null}
    </>
  );
}
