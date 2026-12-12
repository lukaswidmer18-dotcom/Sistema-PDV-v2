import type { DirectoryOption } from "./gps-use-data";
import { localDateString, type GpsFilterState, type GpsView } from "./gps-screen-model";

type FilterBarProps = {
  view: GpsView;
  filters: GpsFilterState;
  promoters: DirectoryOption[];
  regions: DirectoryOption[];
  rangeError: string | null;
  onChange: (changes: Partial<GpsFilterState>) => void;
};

const QUICK_RANGES: Array<{ label: string; days: number }> = [{ label: "Hoje", days: 1 }, { label: "7 dias", days: 7 }, { label: "30 dias", days: 30 }];

function quickRange(days: number): Pick<GpsFilterState, "from" | "to"> {
  const now = new Date();
  return { from: localDateString(new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1))), to: localDateString(now) };
}

export function GpsFilterBar({ view, filters, promoters, regions, rangeError, onChange }: FilterBarProps) {
  const visiblePromoters = filters.regionId ? promoters.filter((promoter) => promoter.regionId === filters.regionId) : promoters;
  const today = localDateString(new Date());
  return <form className="gps-filters" aria-label="Filtros do mapa" onSubmit={(event) => event.preventDefault()}>
    {view === "Histórico" ? <>
      <label>De<input type="date" value={filters.from} max={filters.to || today} onChange={(event) => onChange({ from: event.target.value })} aria-invalid={Boolean(rangeError)} aria-describedby={rangeError ? "gps-range-error" : undefined} /></label>
      <label>Até<input type="date" value={filters.to} min={filters.from} max={today} onChange={(event) => onChange({ to: event.target.value })} aria-invalid={Boolean(rangeError)} aria-describedby={rangeError ? "gps-range-error" : undefined} /></label>
      <div className="gps-quick-ranges" role="group" aria-label="Períodos rápidos">
        {QUICK_RANGES.map((range) => <button className="ghost-button" type="button" key={range.label} onClick={() => onChange(quickRange(range.days))}>{range.label}</button>)}
      </div>
    </> : null}
    <label>Promotor<select value={filters.promoterId} onChange={(event) => onChange({ promoterId: event.target.value })}>
      <option value="">Todos</option>{visiblePromoters.map((promoter) => <option key={promoter.id} value={promoter.id}>{promoter.name}</option>)}
    </select></label>
    <label>Região<select value={filters.regionId} onChange={(event) => onChange({ regionId: event.target.value, promoterId: "" })}>
      <option value="">Todas</option>{regions.map((region) => <option key={region.id} value={region.id}>{region.name}</option>)}
    </select></label>
    <label className="gps-check"><input type="checkbox" checked={filters.showPdvs} onChange={(event) => onChange({ showPdvs: event.target.checked })} />Mostrar PDVs</label>
    {rangeError ? <p className="form-error gps-range-error" id="gps-range-error" role="alert">{rangeError}</p> : null}
  </form>;
}
