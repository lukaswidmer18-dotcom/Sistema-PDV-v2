/**
 * "Seu mês" no app do Promotor (ticket 12, item 17; ticket 29): Nota média, Cobertura, a própria posição no Ranking
 * e os PDVs que hoje contam como não visitados. Sem nome nem nota de colega. Sem posição, o app diz o motivo em vez
 * de mostrar 0. Só lê `GET /api/me/month`; sem conexão o cartão fica de fora e a Rota segue normal.
 */
import { useEffect, useState } from "react";
import { Medal } from "lucide-react";
import { requestJson } from "./api-client";
import "./promoter-month-card.css";

type UncoveredStop = { routeDate: string; pdvName: string; clifor: string };
type Month = {
  from: string; to: string; score: number | null; scoredVisits: number; coverage: number | null; planned: number; covered: number;
  position: number | null; total: number; noPositionReason: string | null; uncovered: UncoveredStop[];
};

const decimal = (value: number) => value.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
const shortDate = (value: string) => value.split("-").reverse().slice(0, 2).join("/");
const monthName = (value: string) => new Date(`${value.slice(0, 7)}-01T12:00:00Z`).toLocaleDateString("pt-BR", { month: "long", timeZone: "UTC" });

export function MonthCard({ online, refreshKey }: { online: boolean; refreshKey: number }) {
  const [month, setMonth] = useState<Month | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!online) return;
    let current = true;
    requestJson<Month>("/api/me/month")
      .then((next) => { if (current) { setMonth(next); setFailed(false); } })
      .catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [online, refreshKey]);
  if (!month) {
    return failed ? <section className="month-card" aria-label="Seu mês"><p className="month-note">Não foi possível carregar seu mês agora.</p></section> : null;
  }
  const position = month.position !== null
    ? `${month.position}º de ${month.total}`
    : month.noPositionReason ? `Sem posição: ${month.noPositionReason}` : "Sem posição";
  return <section className="month-card" aria-label="Seu mês">
    <header><div><p className="eyebrow">Seu mês</p><h2>{monthName(month.from)}</h2></div>
      <span className={month.position === null ? "month-position is-empty" : "month-position"}><Medal size={16} aria-hidden="true" /> {position}</span></header>
    <dl className="month-figures">
      <div><dt>Nota média</dt><dd>{month.score === null ? "Sem nota" : decimal(month.score)}</dd><small>{month.scoredVisits ? `${month.scoredVisits} Visita(s) com nota` : "Nenhuma Visita com nota"}</small></div>
      <div><dt>Cobertura</dt><dd>{month.coverage === null ? "Sem dado" : `${decimal(month.coverage)}%`}</dd><small>{month.planned ? `${month.covered} de ${month.planned} PDVs da Rota` : "Nenhuma Rota fechada ainda"}</small></div>
    </dl>
    {month.uncovered.length ? <>
      <button className="link-button" type="button" aria-expanded={open} onClick={() => setOpen((value) => !value)}>{open ? "Ocultar" : "Ver"} {month.uncovered.length} PDV(s) não visitado(s)</button>
      {open ? <ul className="month-uncovered">{month.uncovered.map((stop) => <li key={`${stop.routeDate}-${stop.clifor}`}><strong>{stop.pdvName}</strong><small>PDV {stop.clifor} · Rota de {shortDate(stop.routeDate)}</small></li>)}</ul> : null}
    </> : null}
    <p className="month-note">Ranking pela Nota média e pela Cobertura, meio a meio. Você vê só a sua posição.</p>
  </section>;
}
