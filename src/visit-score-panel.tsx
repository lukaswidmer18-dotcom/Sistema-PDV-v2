/**
 * Nota de Execução Perfeita da Visita para Admin e Supervisor (detalhe da Visita): a nota de 0 a 100 e a decomposição
 * por Pilar, com os fatos que explicam o que não pontuou. Só lê `GET /api/visits/:id/score`; a conta é do servidor.
 */
import { useEffect, useState } from "react";
import { describeApiError, requestJson } from "./api-client";
import "./visit-score-panel.css";

type Pillar = { key: string; label: string; weight: number; effectiveWeight: number; applicable: boolean; value: number | null; detail: string };
export type VisitScore = { state: "scored" | "no_score" | "pending" | "annulled" | "not_scored"; score: number | null; reason?: string | null; pillars: Pillar[]; configVersion?: number; correctedAt?: string | null };

export const STATE_NOTES: Record<Exclude<VisitScore["state"], "scored">, string> = {
  no_score: "Sem nota: nenhum Pilar se aplica a esta Visita (por exemplo, PDV sem Produtos vinculados).",
  pending: "Nota ainda não calculada para esta Visita.",
  annulled: "Visita anulada: fica fora das notas.",
  not_scored: "Sem nota: só a Visita completa recebe nota.",
};
const number = (value: number) => value.toLocaleString("pt-BR", { maximumFractionDigits: 1 });

export function VisitScorePanel({ visitId }: { visitId: string }) {
  const [data, setData] = useState<VisitScore | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    setData(null); setError("");
    requestJson<VisitScore>(`/api/visits/${visitId}/score`)
      .then((next) => { if (current) setData(next); })
      .catch((cause) => { if (current) setError(describeApiError(cause, "Não foi possível carregar a nota")); });
    return () => { current = false; };
  }, [visitId]);
  if (error) return <p className="form-error" role="alert">{error}</p>;
  if (!data) return <div className="visits-table-skeleton" aria-label="Carregando nota"><span className="skeleton-line" /></div>;
  return <section className="visit-score" aria-label="Nota de Execução Perfeita">
    <div className="visit-score-head">
      <div><p className="eyebrow">Execução Perfeita</p><h4>Nota da Visita</h4></div>
      <strong className={data.score === null ? "visit-score-value is-empty" : "visit-score-value"}>{data.score === null ? "Sem nota" : number(data.score)}</strong>
    </div>
    {data.state !== "scored" ? <p className="form-note">{STATE_NOTES[data.state]}</p> : null}
    {data.pillars.length ? <ul className="visit-score-pillars">{data.pillars.map((pillar) => <li key={pillar.key} className={pillar.applicable ? "" : "is-off"}>
      <div><strong>{pillar.label}</strong><small>{pillar.applicable ? `peso ${number(pillar.effectiveWeight)}%${pillar.effectiveWeight !== pillar.weight ? ` (configurado ${number(pillar.weight)}%)` : ""}` : pillar.weight === 0 ? "desligado (peso 0)" : "não se aplica a esta Visita"}</small></div>
      <div className="visit-score-bar" aria-hidden="true"><span style={{ width: `${pillar.value ?? 0}%` }} /></div>
      <span className="visit-score-pillar-value">{pillar.value === null ? "—" : number(pillar.value)}</span>
      <small className="visit-score-detail">{pillar.detail}</small>
    </li>)}</ul> : null}
    {data.correctedAt ? <p className="form-note">Corrigida pelo Admin em {new Date(`${data.correctedAt.replace(" ", "T")}Z`).toLocaleDateString("pt-BR")}; recalculada com os pesos da época{data.configVersion ? ` (versão ${data.configVersion})` : " (configuração padrão)"}.</p> : null}
  </section>;
}
