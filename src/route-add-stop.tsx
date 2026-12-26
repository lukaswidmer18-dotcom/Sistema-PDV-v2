/** "Adicionar PDV" no pé de cada coluna do quadro de Rotas: busca por nome ou Clifor, sem abrir o "Nova rota". */
import { useRef, useState, type KeyboardEvent } from "react";
import { Plus, X } from "lucide-react";
import { pdvsToAdd, type AddablePdv, type BoardRow } from "./route-board-model";
import "./route-add-stop.css";

/** A coluna é estreita e uma Região pode ter centenas de PDVs: o resto se acha pela busca. */
const MAX_OPTIONS = 30;

export type AddStopPromoter = { id: string; username: string; region_id: string | null };

interface AddStopProps {
  /** AAAA-MM-DD da coluna. */
  date: string;
  promoters: readonly AddStopPromoter[];
  pdvs: readonly AddablePdv[];
  rows: readonly BoardRow[];
  disabled: boolean;
  onAdd: (promoterId: string, pdvId: string) => void;
}

export function AddStopForm({ date, promoters, pdvs, rows, disabled, onAdd, onClose }: AddStopProps & { onClose: () => void }) {
  const [chosen, setChosen] = useState("");
  const [query, setQuery] = useState("");
  const search = useRef<HTMLInputElement>(null);
  const promoter = promoters.length === 1 ? promoters[0] : promoters.find((item) => item.id === chosen);
  const found = promoter ? pdvsToAdd(pdvs, rows, { promoterId: promoter.id, regionId: promoter.region_id, date }, query) : [];
  const keyDown = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
  // O PDV escolhido sai da lista: o foco volta para a busca em vez de se perder.
  const add = (pdvId: string) => { if (!promoter) return; setQuery(""); search.current?.focus(); onAdd(promoter.id, pdvId); };

  return (
    <div className="add-stop-form" onKeyDown={keyDown}>
      {promoters.length === 1 ? null : (
        <label>Promotor
          <select autoFocus value={chosen} onChange={(event) => setChosen(event.target.value)}>
            <option value="">Selecione</option>
            {promoters.map((item) => <option key={item.id} value={item.id}>{item.username}</option>)}
          </select>
        </label>
      )}
      {promoter ? (
        <>
          <label>PDV
            <input ref={search} type="search" autoFocus={promoters.length === 1} value={query} placeholder="Nome ou Clifor" onChange={(event) => setQuery(event.target.value)} />
          </label>
          <ul className="add-stop-options">
            {found.slice(0, MAX_OPTIONS).map((pdv) => <li key={pdv.id}><button type="button" disabled={disabled} onClick={() => add(pdv.id)}><strong>{pdv.name}</strong><small>Clifor {pdv.clifor}</small></button></li>)}
          </ul>
          {found.length === 0 ? <p>Nenhum PDV para adicionar.</p> : null}
          {found.length > MAX_OPTIONS ? <p>Mais {found.length - MAX_OPTIONS}: refine a busca.</p> : null}
        </>
      ) : null}
      <button type="button" className="add-stop-close" onClick={onClose}><X size={14} aria-hidden="true" />Fechar</button>
    </div>
  );
}

export function RouteAddStop({ label, ...props }: AddStopProps & { label: string }) {
  const [open, setOpen] = useState(false);
  const [closed, setClosed] = useState(false);
  if (open) return <AddStopForm {...props} onClose={() => { setOpen(false); setClosed(true); }} />;
  return <button type="button" autoFocus={closed} className="add-stop-open" aria-label={`Adicionar PDV em ${label}`} onClick={() => setOpen(true)}><Plus size={14} aria-hidden="true" />Adicionar PDV</button>;
}
