import { useEffect, useState } from "react";
import { visitStatusLabel } from "./app-helpers";
import { hasActiveVisitFilters, visitFiltersProblem, type VisitFilterState } from "./visit-filters-model";
import { VISIT_FILTER_STATUSES } from "./visit-list-filters";
import "./visit-filter-bar.css";

export type PromoterOption = { id: string; name: string };

interface VisitFilterBarProps {
  filters: VisitFilterState;
  /** Vazio quando o perfil não escolhe Promotor (Supervisor: a lista já vem só da Região dele). */
  promoters: readonly PromoterOption[];
  onChange: (change: Partial<VisitFilterState>) => void;
  onClear: () => void;
}

const SEARCH_DELAY_MS = 300;

export function VisitFilterBar({ filters, promoters, onChange, onClear }: VisitFilterBarProps) {
  // A busca por PDV só sai para o servidor depois de uma pausa na digitação; o resto vale na hora.
  const [search, setSearch] = useState(filters.q);
  useEffect(() => setSearch(filters.q), [filters.q]);
  useEffect(() => {
    if (search.trim() === filters.q.trim()) return undefined;
    const timer = setTimeout(() => onChange({ q: search.trim() }), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [search, filters.q, onChange]);

  const problem = visitFiltersProblem(filters);
  const knownPromoter = !filters.promoterId || promoters.some((promoter) => promoter.id === filters.promoterId);
  return (
    <form className="visit-filters" aria-label="Filtros das visitas" onSubmit={(event) => event.preventDefault()}>
      <label>
        De
        <input type="date" value={filters.from} max={filters.to || undefined} onChange={(event) => onChange({ from: event.target.value })} aria-invalid={Boolean(problem)} />
      </label>
      <label>
        Até
        <input type="date" value={filters.to} min={filters.from || undefined} onChange={(event) => onChange({ to: event.target.value })} aria-invalid={Boolean(problem)} />
      </label>
      {promoters.length || filters.promoterId ? (
        <label>
          Promotor
          <select value={filters.promoterId} onChange={(event) => onChange({ promoterId: event.target.value })}>
            <option value="">Todos</option>
            {knownPromoter ? null : <option value={filters.promoterId}>Promotor selecionado</option>}
            {promoters.map((promoter) => (
              <option key={promoter.id} value={promoter.id}>
                {promoter.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <label>
        Situação
        <select value={filters.status} onChange={(event) => onChange({ status: event.target.value as VisitFilterState["status"] })}>
          <option value="">Todas</option>
          {VISIT_FILTER_STATUSES.map((status) => (
            <option key={status} value={status}>
              {visitStatusLabel(status)}
            </option>
          ))}
        </select>
      </label>
      <label className="visit-filters-search">
        PDV (nome ou Clifor)
        <input type="search" value={search} maxLength={80} onChange={(event) => setSearch(event.target.value)} />
      </label>
      {hasActiveVisitFilters(filters) || search ? (
        <button className="ghost-button" type="button" onClick={() => { setSearch(""); onClear(); }}>
          Limpar filtros
        </button>
      ) : null}
      {problem ? (
        <p className="form-error visit-filters-problem" role="alert">
          {problem}
        </p>
      ) : null}
    </form>
  );
}
