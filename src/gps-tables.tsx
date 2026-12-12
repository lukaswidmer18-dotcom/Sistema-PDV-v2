import { useEffect, useState } from "react";
import { formatAccuracy, formatAge, formatDistance, formatEventTime, type EvidenceFeature, type LiveFeature, type PdvLink } from "./gps-points";

/** Alternativa em tabela ao mapa (ticket 23: o mapa nunca é o único caminho). Mostra as mesmas feições, com os mesmos números. */

const PAGE_SIZE = 50;

function coordinate(latitude: number, longitude: number): string {
  return `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
}

function pdvCell(pdv: PdvLink | null): string {
  return pdv ? (pdv.clifor ? `${pdv.name} (${pdv.clifor})` : pdv.name) : "—";
}

type LiveTableProps = { rows: LiveFeature[]; onLocate: (id: string) => void };

export function LiveTable({ rows, onLocate }: LiveTableProps) {
  return <div className="table-wrap gps-table"><table>
    <caption className="gps-sr-only">Última posição recebida de cada Jornada aberta</caption>
    <thead><tr><th scope="col">Promotor</th><th scope="col">Região</th><th scope="col">Em visita no PDV</th><th scope="col">Posição</th><th scope="col">Precisão</th><th scope="col">Recebida</th><th scope="col">Situação</th><th scope="col">Distância ao PDV</th><th scope="col"><span className="gps-sr-only">Ação</span></th></tr></thead>
    <tbody>{rows.map((row) => <tr key={row.id}>
      <td data-label="Promotor">{row.name}</td>
      <td data-label="Região">{row.regionName ?? "—"}</td>
      <td data-label="Em visita no PDV">{pdvCell(row.pdv)}</td>
      <td data-label="Posição">{coordinate(row.latitude, row.longitude)}</td>
      <td data-label="Precisão">{formatAccuracy(row.accuracy)}</td>
      <td data-label="Recebida">{formatEventTime(row.receivedAt, row.timeZone)}<small>{formatAge(row.ageSeconds)}</small></td>
      <td data-label="Situação"><span className={`gps-chip ${row.fresh ? "is-fresh" : "is-stale"}`}>{row.fresh ? "Atual" : "Desatualizada"}</span></td>
      <td data-label="Distância ao PDV">{formatDistance(row.pdv?.distanceMeters)}</td>
      <td data-label="Ação"><button className="ghost-button" type="button" onClick={() => onLocate(row.id)} aria-label={`Localizar ${row.name} no mapa`}>Localizar no mapa</button></td>
    </tr>)}</tbody>
  </table></div>;
}

type HistoryTableProps = { rows: EvidenceFeature[]; onLocate: (id: string) => void };

export function HistoryTable({ rows, onLocate }: HistoryTableProps) {
  const [visible, setVisible] = useState(PAGE_SIZE);
  useEffect(() => { setVisible(PAGE_SIZE); }, [rows]);
  return <>
    <div className="table-wrap gps-table"><table>
      <caption className="gps-sr-only">Posições registradas no período, da mais recente para a mais antiga</caption>
      <thead><tr><th scope="col">Promotor</th><th scope="col">Evento</th><th scope="col">Data e hora</th><th scope="col">PDV da Visita</th><th scope="col">Região</th><th scope="col">Posição</th><th scope="col">Precisão</th><th scope="col">Distância ao PDV</th><th scope="col"><span className="gps-sr-only">Ação</span></th></tr></thead>
      <tbody>{rows.slice(0, visible).map((row) => <tr key={row.id}>
        <td data-label="Promotor">{row.name}</td>
        <td data-label="Evento">{row.eventLabel}</td>
        <td data-label="Data e hora">{formatEventTime(row.capturedAt, row.timeZone)}</td>
        <td data-label="PDV da Visita">{pdvCell(row.pdv)}</td>
        <td data-label="Região">{row.regionName ?? "—"}</td>
        <td data-label="Posição">{coordinate(row.latitude, row.longitude)}</td>
        <td data-label="Precisão">{formatAccuracy(row.accuracy)}</td>
        <td data-label="Distância ao PDV">{formatDistance(row.pdv?.distanceMeters)}</td>
        <td data-label="Ação"><button className="ghost-button" type="button" onClick={() => onLocate(row.id)} aria-label={`Localizar ${row.eventLabel} de ${row.name} no mapa`}>Localizar no mapa</button></td>
      </tr>)}</tbody>
    </table></div>
    {rows.length > visible ? <p className="gps-more"><button className="ghost-button" type="button" onClick={() => setVisible((current) => current + 100)}>Mostrar mais ({rows.length - visible} restantes)</button></p> : null}
  </>;
}
