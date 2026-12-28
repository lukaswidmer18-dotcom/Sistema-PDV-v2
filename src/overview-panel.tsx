import { useEffect, useState } from "react";
import { errorMessage, requestJson } from "./api-client";
import { ErrorNotice } from "./app-shared";
import type { Overview } from "./overview-domain";
import { OverviewMetrics, RegionTable } from "./overview-parts";
import { PENDING_DEFINITIONS, type PendingSummary, type PendingType } from "./pending-domain";
import "./pending-screen.css";

type Props = { onOpenPending: (type: PendingType) => void; onOpenOverdue: () => void };

/** "Precisa de ação", Desempenho do mês e tabela por Região, para Admin e Supervisor (ticket 05). O servidor limita o escopo. */
export function OverviewPanel({ onOpenPending, onOpenOverdue }: Props) {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [pending, setPending] = useState<PendingSummary | null>(null);
  const [error, setError] = useState("");
  const [pendingError, setPendingError] = useState("");
  useEffect(() => {
    let current = true;
    requestJson<Overview>("/api/overview")
      .then((data) => { if (current) setOverview(data); })
      .catch((cause) => { if (current) setError(errorMessage(cause, "Não foi possível carregar o Desempenho do mês")); });
    requestJson<PendingSummary>("/api/pending")
      .then((data) => { if (current) setPending(data); })
      .catch((cause) => { if (current) setPendingError(errorMessage(cause, "Não foi possível carregar as Pendências")); });
    return () => { current = false; };
  }, []);
  const open = pending?.types.filter((entry) => entry.count > 0) ?? [];
  return (
    <>
      <section className="overview-section" aria-label="Precisa de ação">
        <p className="eyebrow">Precisa de ação</p>
        <ErrorNotice error={pendingError} />
        {open.length ? (
          <ul className="pending-grid">
            {open.map(({ type, count }) => (
              <li key={type}>
                <button type="button" className={PENDING_DEFINITIONS[type].urgent ? "pending-card is-urgent" : "pending-card"} onClick={() => onOpenPending(type)}>
                  <strong>{count.toLocaleString("pt-BR")}</strong>
                  <span>{PENDING_DEFINITIONS[type].label}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : pending ? <p className="performance-empty">Nada pendente agora.</p> : null}
      </section>
      <section className="overview-section" aria-label="Desempenho do mês">
        <p className="eyebrow">Desempenho do mês</p>
        <ErrorNotice error={error} />
        {overview ? (
          <>
            <OverviewMetrics overview={overview} onOpenOverdue={onOpenOverdue} />
            <RegionTable regions={overview.regions} otherRegions={overview.otherRegions} />
          </>
        ) : error ? null : <div className="performance-skeleton" aria-label="Carregando Desempenho"><span /><span /><span /><span /></div>}
      </section>
    </>
  );
}
