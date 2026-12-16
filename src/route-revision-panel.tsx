import { useEffect, useId, useState } from "react";
import { ArrowDown, ArrowUp, History, Pencil, X } from "lucide-react";
import { requestJson } from "./api-client";
import "./route-revision-panel.css";

export type EditablePdv = { id: string; name: string; clifor: string };
export type RouteSummary = { id: string; promoterName: string; routeDate: string; pdvIds: string[]; regionPdvs: EditablePdv[] };

type RevisionView = {
  number: number;
  sourceLabel: string;
  authorName: string | null;
  createdAt: string;
  stops: Array<{ pdvId: string; pdvName: string }>;
  summary: string;
};

const dateFormat = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });
function formatDate(isoDate: string) {
  const [year, month, day] = isoDate.split("-");
  return `${day}/${month}/${year}`;
}
/** O banco guarda "YYYY-MM-DD HH:MM:SS" em UTC; o navegador mostra no fuso de quem olha. */
function formatInstant(value: string) {
  const date = new Date(`${value.replace(" ", "T")}Z`);
  return Number.isFinite(date.getTime()) ? dateFormat.format(date) : value;
}

function useFocusOnOpen() {
  const [node, setNode] = useState<HTMLElement | null>(null);
  useEffect(() => { node?.focus(); }, [node]);
  return setNode;
}

export function RouteGroupActions({ route, canEdit, onEdit, onHistory }: { route: RouteSummary; canEdit: boolean; onEdit: () => void; onHistory: () => void }) {
  return <div className="route-group-bar">
    <span><strong>{route.promoterName}</strong><small>{route.pdvIds.length} PDV{route.pdvIds.length === 1 ? "" : "s"}</small></span>
    <span className="route-group-buttons">
      {canEdit ? <button className="icon-text-button" type="button" onClick={onEdit} aria-label={`Editar a Rota de ${route.promoterName}`}><Pencil size={13} />Editar</button> : null}
      <button className="icon-text-button" type="button" onClick={onHistory} aria-label={`Ver histórico da Rota de ${route.promoterName}`}><History size={13} />Histórico</button>
    </span>
  </div>;
}

export function RouteEditDialog({ route, onClose, onSaved }: { route: RouteSummary; onClose: () => void; onSaved: (message: string) => void }) {
  const titleId = useId();
  const focusRef = useFocusOnOpen();
  const [order, setOrder] = useState<string[]>(route.pdvIds);
  const [addId, setAddId] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const byId = new Map(route.regionPdvs.map((pdv) => [pdv.id, pdv]));
  const free = route.regionPdvs.filter((pdv) => !order.includes(pdv.id));
  const changed = order.length !== route.pdvIds.length || order.some((id, index) => id !== route.pdvIds[index]);

  const move = (index: number, delta: number) => setOrder((current) => {
    const target = index + delta;
    if (target < 0 || target >= current.length) return current;
    const next = [...current];
    [next[index], next[target]] = [next[target], next[index]];
    return next;
  });

  async function save() {
    setSaving(true); setError("");
    try {
      const result = await requestJson<{ changed: boolean; warnings: string[] }>(`/api/routes/${route.id}/stops`, { method: "PUT", body: JSON.stringify({ pdvIds: order }) });
      onSaved([result.changed ? "Rota salva. A mudança ficou no histórico." : "Nada mudou na Rota.", ...result.warnings].join(" "));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Não foi possível salvar a Rota");
      setSaving(false);
    }
  }

  return <div className="modal-backdrop">
    <section className="modal-card route-edit-card" role="dialog" aria-modal="true" aria-labelledby={titleId} ref={focusRef} tabIndex={-1}>
      <button className="modal-close" type="button" aria-label="Fechar" onClick={onClose} disabled={saving}><X size={18} /></button>
      <p className="eyebrow">Editar Rota</p>
      <h2 id={titleId}>{route.promoterName} · {formatDate(route.routeDate)}</h2>
      <p>Inclua, retire ou mude a ordem dos PDVs. Cada salvamento vira uma revisão no histórico da Rota. A Visita que já começou num PDV retirado continua valendo.</p>
      <ol className="route-edit-list">
        {order.map((id, index) => <li key={id}>
          <span className="route-edit-position">{index + 1}</span>
          <span className="route-edit-name">{byId.get(id)?.name ?? "PDV fora da lista"}<small>{byId.get(id)?.clifor}</small></span>
          <button type="button" className="square-button" aria-label={`Subir ${byId.get(id)?.name ?? "PDV"}`} onClick={() => move(index, -1)} disabled={index === 0 || saving}><ArrowUp size={15} /></button>
          <button type="button" className="square-button" aria-label={`Descer ${byId.get(id)?.name ?? "PDV"}`} onClick={() => move(index, 1)} disabled={index === order.length - 1 || saving}><ArrowDown size={15} /></button>
          <button type="button" className="square-button" aria-label={`Retirar ${byId.get(id)?.name ?? "PDV"} da Rota`} onClick={() => setOrder(order.filter((item) => item !== id))} disabled={saving}><X size={15} /></button>
        </li>)}
      </ol>
      {order.length ? null : <p className="route-edit-empty">A Rota precisa de pelo menos um PDV.</p>}
      <div className="route-edit-add">
        <label>Incluir PDV da Região
          <select value={addId} onChange={(event) => setAddId(event.target.value)} disabled={saving || !free.length}>
            <option value="">{free.length ? "Selecione" : "Todos os PDVs da Região já estão na Rota"}</option>
            {free.map((pdv) => <option key={pdv.id} value={pdv.id}>{pdv.name} · {pdv.clifor}</option>)}
          </select>
        </label>
        <button className="ghost-button compact-button" type="button" disabled={!addId || saving} onClick={() => { setOrder([...order, addId]); setAddId(""); }}>Incluir</button>
      </div>
      {error ? <div className="form-error" role="alert">{error}</div> : null}
      <div className="route-edit-actions">
        <button className="ghost-button" type="button" onClick={onClose} disabled={saving}>Cancelar</button>
        <button className="primary-button" type="button" onClick={save} disabled={saving || !changed || !order.length}>{saving ? "Salvando..." : "Salvar Rota"}</button>
      </div>
    </section>
  </div>;
}

export function RouteHistoryDialog({ routeId, onClose }: { routeId: string; onClose: () => void }) {
  const titleId = useId();
  const focusRef = useFocusOnOpen();
  const [data, setData] = useState<{ route: { promoterName: string; routeDate: string }; revisions: RevisionView[] } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    requestJson<{ route: { promoterName: string; routeDate: string }; revisions: RevisionView[] }>(`/api/routes/${routeId}/revisions`)
      .then((result) => { if (alive) setData(result); })
      .catch((requestError) => { if (alive) setError(requestError instanceof Error ? requestError.message : "Não foi possível carregar o histórico"); });
    return () => { alive = false; };
  }, [routeId]);

  return <div className="modal-backdrop">
    <section className="modal-card route-edit-card" role="dialog" aria-modal="true" aria-labelledby={titleId} ref={focusRef} tabIndex={-1}>
      <button className="modal-close" type="button" aria-label="Fechar" onClick={onClose}><X size={18} /></button>
      <p className="eyebrow">Histórico da Rota</p>
      <h2 id={titleId}>{data ? `${data.route.promoterName} · ${formatDate(data.route.routeDate)}` : "Carregando..."}</h2>
      {error ? <div className="form-error" role="alert">{error}</div> : null}
      {data ? <ol className="route-history-list">
        {[...data.revisions].reverse().map((revision) => <li key={revision.number}>
          <header><strong>Revisão {revision.number}</strong><span>{revision.sourceLabel}</span></header>
          <p>{revision.summary}</p>
          <small>{formatInstant(revision.createdAt)}{revision.authorName ? ` · ${revision.authorName}` : " · pelo sistema"}</small>
          <details><summary>Lista nesta revisão ({revision.stops.length})</summary><ol>{revision.stops.map((stop) => <li key={stop.pdvId}>{stop.pdvName}</li>)}</ol></details>
        </li>)}
      </ol> : null}
    </section>
  </div>;
}
