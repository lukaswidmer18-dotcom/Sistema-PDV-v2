import { useEffect, useState, type ReactNode } from "react";
import { ShieldCheck } from "lucide-react";
import { requestJson } from "./api-client";
import { roleLabels, type Role } from "./app-types";
import { actorLabel, EVENT_HELP, EVENT_LABELS, EVENT_TYPES, eventTone, formatDbDateTime, pageCount, surfaceLabel } from "./security-log-model";
import type { AccessPage, EventPage } from "./security-log";
import { ExportsPanel, PositionAccessPanel } from "./audit-tabs";
import { SECURITY_EVENT_COLUMNS, USER_ACCESS_COLUMNS } from "./audit-columns";
import { ColumnEmptyRow, ColumnHead, TableFooter } from "./column-head";
import { useColumnState } from "./use-column-view";
import "./security-log-screen.css";

type Tab = "events" | "access" | "position" | "exports";

const TABS: ReadonlyArray<{ key: Tab; label: string; panel: () => ReactNode }> = [
  { key: "events", label: "Eventos", panel: () => <EventsPanel /> },
  { key: "access", label: "Acessos", panel: () => <AccessPanel /> },
  { key: "position", label: "Acesso à posição", panel: () => <PositionAccessPanel /> },
  { key: "exports", label: "Exportações", panel: () => <ExportsPanel /> },
];

function Pager({ page, total, pageSize, onPage, busy }: { page: number; total: number; pageSize: number; onPage: (page: number) => void; busy: boolean }) {
  const pages = pageCount(total, pageSize);
  if (pages <= 1) return null;
  return (
    <nav className="seclog-pager" aria-label="Paginação">
      <button className="ghost-button" type="button" disabled={busy || page <= 1} onClick={() => onPage(page - 1)}>Anterior</button>
      <span>Página {page} de {pages}</span>
      <button className="ghost-button" type="button" disabled={busy || page >= pages} onClick={() => onPage(page + 1)}>Próxima</button>
    </nav>
  );
}

function EventsPanel() {
  const [type, setType] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<(EventPage & { truncated?: boolean }) | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const columns = useColumnState(300);
  const filterColumn = (key: string, value: string) => {
    columns.setFilter(key, value);
    setPage(1);
  };
  const sortColumn = (key: string) => {
    columns.toggleSort(key);
    setPage(1);
  };
  useEffect(() => {
    let current = true;
    setBusy(true);
    const query = new URLSearchParams({ page: String(page), ...(type ? { type } : {}) });
    requestJson<EventPage & { truncated?: boolean }>(`/api/security-log/events?${query}${columns.query ? `&${columns.query}` : ""}`)
      .then((result) => { if (current) { setData(result); setError(""); } })
      .catch((cause) => { if (current) setError(cause instanceof Error ? cause.message : "Não foi possível carregar o registro"); })
      .finally(() => { if (current) setBusy(false); });
    return () => { current = false; };
  }, [page, type, columns.query]);
  return (
    <section className="seclog-panel" aria-labelledby="seclog-events-title">
      <div className="seclog-panel-head">
        <div><p className="eyebrow">Últimos 12 meses</p><h2 id="seclog-events-title">Eventos de segurança</h2></div>
        <label>Tipo de evento
          <select value={type} onChange={(event) => { setType(event.target.value); setPage(1); }}>
            <option value="">Todos</option>
            {EVENT_TYPES.map((item) => <option key={item} value={item}>{EVENT_LABELS[item]}</option>)}
          </select>
        </label>
      </div>
      <p className="seclog-help">O registro guarda quem, o quê e quando. Não guarda IP, senha nem código.</p>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {data && data.events.length === 0 && !busy && !columns.touched ? <p className="seclog-empty">Nenhum evento no período.</p> : null}
      {data && (data.events.length > 0 || columns.touched) ? (
        <div className="seclog-table-wrap">
          <table>
            <ColumnHead columns={SECURITY_EVENT_COLUMNS} state={columns.state} onFilter={filterColumn} onSort={sortColumn} />
            <tbody>
              {!data.events.length && !busy ? <ColumnEmptyRow span={SECURITY_EVENT_COLUMNS.length} active={columns.active} onClear={columns.clear} message="Nenhum evento no período." /> : null}
              {data.events.map((event) => {
                const tone = eventTone(event.type);
                return (
                  <tr className={`seclog-row ${tone}`} key={event.id}>
                    <td data-label="Quando">{formatDbDateTime(event.occurredAt)}</td>
                    <td data-label="Evento"><span className={`seclog-badge ${tone}`}>{EVENT_LABELS[event.type]}</span><small>{EVENT_HELP[event.type]}</small></td>
                    <td data-label="Usuário">{event.userName}</td>
                    <td data-label="Por quem">{actorLabel(event.actorName)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
      <TableFooter label="Filtro de eventos" active={columns.active} onClear={columns.clear} page={1} hasMore={false} loading={busy} onPage={setPage} truncated={data?.truncated} />
      {data ? <Pager page={data.page} total={data.total} pageSize={data.pageSize} busy={busy} onPage={setPage} /> : null}
    </section>
  );
}

function AccessPanel() {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<(AccessPage & { truncated?: boolean }) | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const columns = useColumnState(300);
  const filterColumn = (key: string, value: string) => {
    columns.setFilter(key, value);
    setPage(1);
  };
  const sortColumn = (key: string) => {
    columns.toggleSort(key);
    setPage(1);
  };
  useEffect(() => {
    let current = true;
    setBusy(true);
    requestJson<AccessPage & { truncated?: boolean }>(`/api/security-log/access?page=${page}${columns.query ? `&${columns.query}` : ""}`)
      .then((result) => { if (current) { setData(result); setError(""); } })
      .catch((cause) => { if (current) setError(cause instanceof Error ? cause.message : "Não foi possível carregar os acessos"); })
      .finally(() => { if (current) setBusy(false); });
    return () => { current = false; };
  }, [page, columns.query]);
  return (
    <section className="seclog-panel" aria-labelledby="seclog-access-title">
      <div className="seclog-panel-head"><div><p className="eyebrow">Por usuário</p><h2 id="seclog-access-title">Primeiro e último acesso</h2></div></div>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {data && data.users.length === 0 && !busy && !columns.touched ? <p className="seclog-empty">Nenhum usuário nesta Empresa.</p> : null}
      {data && (data.users.length > 0 || columns.touched) ? (
        <div className="seclog-table-wrap">
          <table>
            <ColumnHead columns={USER_ACCESS_COLUMNS} state={columns.state} onFilter={filterColumn} onSort={sortColumn} />
            <tbody>
              {!data.users.length && !busy ? <ColumnEmptyRow span={USER_ACCESS_COLUMNS.length} active={columns.active} onClear={columns.clear} message="Nenhum usuário nesta Empresa." /> : null}
              {data.users.map((user) => (
                <tr key={user.userId}>
                  <td data-label="Usuário">{user.userName}{user.active ? null : <small>Desativado</small>}</td>
                  <td data-label="Perfil">{roleLabels[user.role as Role] ?? user.role}</td>
                  <td data-label="Primeiro acesso">{user.firstAccessAt ? <>{formatDbDateTime(user.firstAccessAt)}<small>{surfaceLabel(user.firstAccessSurface)}</small></> : <span className="seclog-empty">Nunca entrou</span>}</td>
                  <td data-label="Último acesso">{user.lastAccessAt ? <>{formatDbDateTime(user.lastAccessAt)}<small>{surfaceLabel(user.lastAccessSurface)}</small></> : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <TableFooter label="Filtro de acessos" active={columns.active} onClear={columns.clear} page={1} hasMore={false} loading={busy} onPage={setPage} truncated={data?.truncated} />
      {data ? <Pager page={data.page} total={data.total} pageSize={data.pageSize} busy={busy} onPage={setPage} /> : null}
    </section>
  );
}

/** Auditoria do Admin: registro de segurança da própria Empresa (ticket 06). Só o Admin chega aqui; o servidor confere de novo. */
export function SecurityLogScreen() {
  const [tab, setTab] = useState<Tab>("events");
  return (
    <div className="seclog-page">
      <header className="seclog-header">
        <span className="seclog-icon" aria-hidden="true"><ShieldCheck size={24} /></span>
        <div>
          <p className="eyebrow">Segurança</p>
          <h1>Auditoria</h1>
          <p>Eventos de segurança, acessos, consultas de posição e exportações da sua Empresa.</p>
        </div>
      </header>
      <div className="seclog-tabs" role="group" aria-label="Seção da Auditoria">
        {TABS.map((item) => <button key={item.key} type="button" aria-pressed={tab === item.key} onClick={() => setTab(item.key)}>{item.label}</button>)}
      </div>
      {TABS.find((item) => item.key === tab)?.panel()}
    </div>
  );
}
