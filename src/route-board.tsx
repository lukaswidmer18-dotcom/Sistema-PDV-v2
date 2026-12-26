import { Fragment, useState, type DragEvent, type ReactNode } from "react";
import { CalendarOff, Circle, GripVertical, MapPin, Users } from "lucide-react";
import type { BoardLine, BoardStop } from "./route-board-model";

export type BoardDay = { key: string; short: string; name: string; date: string };
/** Barra de uma Rota: Promotor, X de apagar e os demais botões. */
type RenderActions = (routeId: string) => ReactNode;

function isThirdParty(name: string) {
  return name.toLocaleLowerCase().includes("terceir");
}

function DayOffChips({ labels }: { labels: string[] }) {
  return <>{labels.map((label, index) => <p className="day-off-chip" key={`${index}-${label}`}><CalendarOff size={13} />{label}</p>)}</>;
}

type StopDrag = { draggable: boolean; dragging: boolean; target: boolean; onStart: (event: DragEvent) => void; onOver: (event: DragEvent) => void; onDrop: (event: DragEvent) => void; onEnd: () => void };

function RouteStopCard({ stop, promoterName, drag }: { stop: BoardStop; promoterName: string; drag: StopDrag }) {
  const className = [`route-stop-card stop-${stop.status.toLocaleLowerCase().replaceAll(" ", "-")}`, drag.draggable ? "is-draggable" : "", drag.dragging ? "is-dragging" : "", drag.target ? "is-drop-target" : ""].filter(Boolean).join(" ");
  return <article className={className} draggable={drag.draggable} onDragStart={drag.onStart} onDragOver={drag.onOver} onDrop={drag.onDrop} onDragEnd={drag.onEnd}>
    <div className="stop-topline"><span className="stop-order">{stop.order}</span><span className="stop-clifor">Clifor {stop.clifor}</span>{drag.draggable ? <GripVertical className="stop-grip" size={16} aria-hidden="true" /> : null}</div>
    <h3>{stop.pdvName}</h3>
    {stop.place ? <div className="stop-address"><MapPin size={14} /><span>{stop.place}</span></div> : null}
    <p className="stop-promoter"><Users size={14} />{promoterName}</p>
    <div className="stop-badges">{isThirdParty(promoterName) ? <span className="mini-badge">Terceiro</span> : null}<span className="mini-badge status-mini">{stop.status}</span>{stop.late ? <span className="mini-badge late-mini">Atrasado</span> : null}</div>
  </article>;
}

/** Arrastar muda a ordem das paradas dentro da mesma Rota; sem estas funções, nada arrasta. */
type Reorder = { canReorder?: (routeId: string) => boolean; onReorder?: (routeId: string, draggedPdvId: string, targetPdvId: string) => void };
type Point = { routeId: string; pdvId: string };

function useStopDrag({ canReorder, onReorder }: Reorder): (stop: BoardStop) => StopDrag {
  const [from, setFrom] = useState<Point | null>(null);
  const [over, setOver] = useState<Point | null>(null);
  const clear = () => { setFrom(null); setOver(null); };
  return ({ routeId, pdvId }) => {
    const draggable = Boolean(onReorder && canReorder?.(routeId));
    const accepts = draggable && from?.routeId === routeId && from.pdvId !== pdvId;
    return {
      draggable,
      dragging: from?.routeId === routeId && from.pdvId === pdvId,
      target: accepts && over?.routeId === routeId && over.pdvId === pdvId,
      // O Firefox só começa a arrastar quando há algum dado no evento.
      onStart: (event) => { event.dataTransfer.setData("text/plain", pdvId); event.dataTransfer.effectAllowed = "move"; setFrom({ routeId, pdvId }); },
      onOver: (event) => { if (!accepts) return; event.preventDefault(); setOver({ routeId, pdvId }); },
      onDrop: (event) => { event.preventDefault(); if (accepts) onReorder?.(routeId, from.pdvId, pdvId); clear(); },
      onEnd: clear,
    };
  };
}

/** O pé da coluna fica fora da rolagem; dia sem nada a oferecer (`null`) fica sem pé. */
type RenderFooter = (day: BoardDay) => ReactNode;

function KanbanColumn({ day, lines, index, today, labels, renderActions, renderFooter, dragFor }: { day: BoardDay; lines: BoardLine[]; index: number; today: string; labels: string[]; renderActions: RenderActions; renderFooter?: RenderFooter; dragFor: (stop: BoardStop) => StopDrag }) {
  const busy = lines.filter((line) => line.cells[index].stops.length);
  const footer = renderFooter?.(day);
  return <article className={day.key === today ? "route-day-column is-today" : "route-day-column"}>
    <header className="route-day-header"><div><strong>{day.short}</strong><span>{day.date}</span><small>{day.name}</small></div>{day.key === today ? <span className="today-badge">Hoje</span> : null}</header>
    <div className="route-stop-list" tabIndex={0} role="group" aria-label={`Rotas de ${day.name}, ${day.date}`}>
      <DayOffChips labels={labels} />
      {busy.map((line) => line.cells[index].routeIds.map((routeId) => <Fragment key={routeId}>
        {renderActions(routeId)}
        {line.cells[index].stops.filter((stop) => stop.routeId === routeId).map((stop) => <RouteStopCard key={stop.key} stop={stop} promoterName={line.promoterName} drag={dragFor(stop)} />)}
      </Fragment>))}
      {busy.length ? null : <div className="route-empty"><Circle size={14} /><span>{labels.length ? "Dia sem Rota" : "Sem PDV nesse dia"}</span></div>}
    </div>
    {footer ? <div className="route-day-footer">{footer}</div> : null}
  </article>;
}

/** Semana em colunas, uma por dia, cada uma com rolagem própria; as paradas ficam juntas por Rota. */
export function RouteKanban({ days, lines, today, dayOffsOn, renderActions, renderFooter, canReorder, onReorder }: { days: BoardDay[]; lines: BoardLine[]; today: string; dayOffsOn: (date: string) => string[]; renderActions: RenderActions; renderFooter?: RenderFooter } & Reorder) {
  const dragFor = useStopDrag({ canReorder, onReorder });
  return <section className="routes-grid" aria-label="Grade semanal">
    {days.map((day, index) => <KanbanColumn key={day.key} day={day} lines={lines} index={index} today={today} labels={dayOffsOn(day.key)} renderActions={renderActions} renderFooter={renderFooter} dragFor={dragFor} />)}
  </section>;
}
