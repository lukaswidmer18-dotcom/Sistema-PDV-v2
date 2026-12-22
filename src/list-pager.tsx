import "./list-pager.css";

interface ListSearchProps {
  readonly label: string;
  readonly value: string;
  readonly onChange: (text: string) => void;
}

/** Campo de busca das listas de cadastro; o texto vai ao servidor depois de uma pausa na digitação. */
export function ListSearch({ label, value, onChange }: ListSearchProps) {
  return (
    <label className="list-search">
      {label}
      <input type="search" value={value} maxLength={80} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

interface ListPagerProps {
  readonly page: number;
  readonly hasMore: boolean;
  readonly loading: boolean;
  readonly onPage: (page: number) => void;
  readonly label: string;
}

/** Anterior/Próxima das listas paginadas pelo servidor (sem total: só se sabe se há mais). Some quando cabe numa página. */
export function ListPager({ page, hasMore, loading, onPage, label }: ListPagerProps) {
  if (page === 1 && !hasMore) return null;
  return (
    <nav className="list-pager" aria-label={label}>
      <button className="ghost-button" type="button" disabled={page <= 1 || loading} onClick={() => onPage(page - 1)}>Anterior</button>
      <span aria-live="polite">Página {page}</span>
      <button className="ghost-button" type="button" disabled={!hasMore || loading} onClick={() => onPage(page + 1)}>Próxima</button>
    </nav>
  );
}
