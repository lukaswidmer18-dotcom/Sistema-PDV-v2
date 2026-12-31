import { ColumnEmptyRow, ColumnHead, TableFooter } from "./column-head";
import type { useColumnView } from "./use-column-view";
import type { Column } from "./column-view";
import { formatAccuracy, formatAge, formatDistance, formatEventTime, type EvidenceFeature, type LiveFeature, type PdvLink } from "./gps-points";

/** Alternativa em tabela ao mapa (ticket 23: o mapa nunca é o único caminho). Mostra as mesmas feições, com os mesmos números. */

export const GPS_PAGE_SIZE = 50;

function coordinate(latitude: number, longitude: number): string {
  return `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
}

function pdvCell(pdv: PdvLink | null): string {
  return pdv ? (pdv.clifor ? `${pdv.name} (${pdv.clifor})` : pdv.name) : "—";
}

const meters = (value: number | null | undefined) => (value === null || value === undefined ? null : Math.round(value));

export const LIVE_COLUMNS: readonly Column<LiveFeature>[] = [
  { key: "name", label: "Promotor", kind: "text", value: (row) => row.name },
  { key: "region", label: "Região", kind: "text", value: (row) => row.regionName },
  { key: "pdv", label: "Em visita no PDV", kind: "text", value: (row) => pdvCell(row.pdv) },
  { key: "position", label: "Posição", kind: "text", value: (row) => coordinate(row.latitude, row.longitude) },
  { key: "accuracy", label: "Precisão", kind: "number", value: (row) => meters(row.accuracy) },
  { key: "received", label: "Recebida", kind: "instant", value: (row) => row.receivedAt },
  { key: "situation", label: "Situação", kind: "choice", value: (row) => (row.fresh ? "fresh" : "stale"), options: [{ value: "fresh", label: "Atual" }, { value: "stale", label: "Desatualizada" }] },
  { key: "distance", label: "Distância ao PDV", kind: "number", value: (row) => meters(row.pdv?.distanceMeters) },
  { key: "action", label: "Ação", hideLabel: true },
];

export const HISTORY_COLUMNS: readonly Column<EvidenceFeature>[] = [
  { key: "name", label: "Promotor", kind: "text", value: (row) => row.name },
  { key: "event", label: "Evento", kind: "text", value: (row) => row.eventLabel },
  { key: "captured", label: "Data e hora", kind: "instant", value: (row) => row.capturedAt },
  { key: "pdv", label: "PDV da Visita", kind: "text", value: (row) => pdvCell(row.pdv) },
  { key: "region", label: "Região", kind: "text", value: (row) => row.regionName },
  { key: "position", label: "Posição", kind: "text", value: (row) => coordinate(row.latitude, row.longitude) },
  { key: "accuracy", label: "Precisão", kind: "number", value: (row) => meters(row.accuracy) },
  { key: "distance", label: "Distância ao PDV", kind: "number", value: (row) => meters(row.pdv?.distanceMeters) },
  { key: "action", label: "Ação", hideLabel: true },
];

type TableView<Row> = ReturnType<typeof useColumnView<Row>>;

function Footer<Row>({ table, label }: { table: TableView<Row>; label: string }) {
  return <TableFooter label={label} active={table.active} onClear={table.clear} page={table.page} hasMore={table.hasMore} loading={false} onPage={table.goToPage} />;
}

type LiveTableProps = { table: TableView<LiveFeature>; onLocate: (id: string) => void };

export function LiveTable({ table, onLocate }: LiveTableProps) {
  return <><div className="table-wrap gps-table"><table>
    <caption className="gps-sr-only">Última posição recebida de cada Jornada aberta</caption>
    <ColumnHead columns={LIVE_COLUMNS} state={table.state} onFilter={table.setFilter} onSort={table.toggleSort} />
    <tbody>{!table.rows.length && table.active ? <ColumnEmptyRow span={LIVE_COLUMNS.length} active onClear={table.clear} message="" /> : null}{table.rows.map((row) => <tr key={row.id}>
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
  </table></div>
  <Footer table={table} label="Páginas das posições ao vivo" /></>;
}

type HistoryTableProps = { table: TableView<EvidenceFeature>; onLocate: (id: string) => void };

export function HistoryTable({ table, onLocate }: HistoryTableProps) {
  return <>
    <div className="table-wrap gps-table"><table>
      <caption className="gps-sr-only">Posições registradas no período, da mais recente para a mais antiga</caption>
      <ColumnHead columns={HISTORY_COLUMNS} state={table.state} onFilter={table.setFilter} onSort={table.toggleSort} />
      <tbody>{!table.rows.length && table.active ? <ColumnEmptyRow span={HISTORY_COLUMNS.length} active onClear={table.clear} message="" /> : null}{table.rows.map((row) => <tr key={row.id}>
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
    <Footer table={table} label="Páginas do histórico de posições" />
  </>;
}
