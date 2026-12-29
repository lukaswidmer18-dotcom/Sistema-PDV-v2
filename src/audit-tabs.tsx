/**
 * Abas "Acesso à posição" e "Exportações" da Auditoria do Admin (spec pendencias-e-paineis, tickets 07 e 08).
 * Só leitura: o servidor confere o perfil e nada aqui apaga registro antigo.
 */
import { useEffect, useState, type ReactNode } from "react";
import { requestJson } from "./api-client";
import { roleLabels, type Role } from "./app-types";
import { dataUntilText, shiftDay } from "./content-report-domain";
import { REPORT_LABELS, type ExportReport } from "./export-domain";
import { formatDbDateTime } from "./security-log-model";

type Person = { id: string; name: string };
type Page<T> = { items: T[]; page: number; pageSize: number; hasMore: boolean };
type Support = { via_support: boolean; support_master_name: string | null };
type Access = Support & { id: string; accessed_at: string; viewer_name: string | null; subject_name: string | null };
type Export = Support & { id: string; created_at: string; user_name: string | null; role: string; report: string; format: string; row_count: number; filters: Array<[string, string]> };

const who = (name: string | null, item: Support) => (item.via_support ? `Suporte Primor (Master ${item.support_master_name ?? "não identificado"})` : name ?? "—");

/** Meia-noite local do dia escolhido, como instante: o período vale no fuso de quem consulta. */
const localMidnight = (day: string) => new Date(`${day}T00:00:00`).toISOString();

function auditUrl(path: string, filters: { from: string; to: string; userId: string; page: number }): string {
  const params = new URLSearchParams({ page: String(filters.page) });
  if (filters.from) params.set("since", localMidnight(filters.from));
  if (filters.to) params.set("until", localMidnight(shiftDay(filters.to, 1)));
  if (filters.userId) params.set("userId", filters.userId);
  return `${path}?${params.toString()}`;
}

type PanelProps<T> = {
  id: string;
  path: string;
  title: string;
  help: string;
  empty: string;
  personLabel: string;
  headers: string[];
  row: (item: T) => ReactNode;
};

function AuditPanel<T extends { id: string }>({ id, path, title, help, empty, personLabel, headers, row }: PanelProps<T>) {
  const [filters, setFilters] = useState({ from: "", to: "", userId: "", page: 1 });
  const [people, setPeople] = useState<Person[]>([]);
  const [data, setData] = useState<(Page<T> & { generatedAt: string }) | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const change = (next: Partial<typeof filters>) => setFilters((current) => ({ ...current, page: 1, ...next }));

  useEffect(() => {
    requestJson<{ people: Person[] }>("/api/audit/people").then((result) => setPeople(result.people)).catch(() => setPeople([]));
  }, []);

  useEffect(() => {
    let current = true;
    setBusy(true);
    requestJson<Page<T>>(auditUrl(path, filters))
      .then((result) => { if (current) { setData({ ...result, generatedAt: new Date().toISOString() }); setError(""); } })
      .catch((cause) => { if (current) { setData(null); setError(cause instanceof Error ? cause.message : "Não foi possível carregar o registro"); } })
      .finally(() => { if (current) setBusy(false); });
    return () => { current = false; };
  }, [path, filters]);

  return (
    <section className="seclog-panel" aria-labelledby={id}>
      <div className="seclog-panel-head">
        <div><p className="eyebrow">Últimos 12 meses</p><h2 id={id}>{title}</h2></div>
        <div className="seclog-filters">
          <label>De<input type="date" value={filters.from} max={filters.to || undefined} onChange={(event) => change({ from: event.target.value })} /></label>
          <label>Até<input type="date" value={filters.to} min={filters.from || undefined} onChange={(event) => change({ to: event.target.value })} /></label>
          <label>{personLabel}
            <select value={filters.userId} onChange={(event) => change({ userId: event.target.value })}>
              <option value="">Todas</option>
              {people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
            </select>
          </label>
        </div>
      </div>
      <p className="seclog-help">{help} Guardado por 12 meses; a limpeza roda na rotina diária, nunca ao consultar.{data ? ` Tela com ${dataUntilText(data.generatedAt)}.` : ""}</p>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {data && data.items.length === 0 && !busy ? <p className="seclog-empty">{empty}</p> : null}
      {data && data.items.length > 0 ? (
        <div className="seclog-table-wrap" aria-busy={busy}>
          <table>
            <thead><tr>{headers.map((header) => <th key={header} scope="col">{header}</th>)}</tr></thead>
            <tbody>{data.items.map((item) => <tr key={item.id}>{row(item)}</tr>)}</tbody>
          </table>
        </div>
      ) : null}
      {data && (data.page > 1 || data.hasMore) ? (
        <nav className="seclog-pager" aria-label="Paginação">
          <button className="ghost-button" type="button" disabled={busy || filters.page <= 1} onClick={() => change({ page: filters.page - 1 })}>Anterior</button>
          <span>Página {data.page}</span>
          <button className="ghost-button" type="button" disabled={busy || !data.hasMore} onClick={() => change({ page: filters.page + 1 })}>Próxima</button>
        </nav>
      ) : null}
    </section>
  );
}

export function PositionAccessPanel() {
  return (
    <AuditPanel<Access>
      id="seclog-position-title" path="/api/audit/location-access" title="Acesso à posição" personLabel="Pessoa (quem abriu ou de quem)"
      help="Quem abriu a posição de qual Promotor: uma linha por pessoa, Promotor e dia, sem coordenada."
      empty="Nenhum acesso no período." headers={["Quando", "Quem abriu", "Posição de quem"]}
      row={(item) => (
        <>
          <td data-label="Quando">{formatDbDateTime(item.accessed_at)}</td>
          <td data-label="Quem abriu">{who(item.viewer_name, item)}</td>
          <td data-label="Posição de quem">{item.subject_name ?? "—"}</td>
        </>
      )}
    />
  );
}

export function ExportsPanel() {
  return (
    <AuditPanel<Export>
      id="seclog-exports-title" path="/api/audit/exports" title="Exportações" personLabel="Quem exportou"
      help="Arquivos pedidos em Excel ou CSV. Mostra que a exportação foi pedida, não que o arquivo foi salvo; o conteúdo não é guardado."
      empty="Nenhuma exportação registrada." headers={["Quando", "Quem", "Relatório", "Filtros", "Linhas"]}
      row={(item) => (
        <>
          <td data-label="Quando">{formatDbDateTime(item.created_at)}</td>
          <td data-label="Quem">{who(item.user_name, item)}<small>{roleLabels[item.role as Role] ?? item.role}</small></td>
          <td data-label="Relatório">{REPORT_LABELS[item.report as ExportReport] ?? item.report}<small>{item.format === "xlsx" ? "Excel" : "CSV"}</small></td>
          <td data-label="Filtros">{item.filters.map(([name, value]) => <small key={name}>{name}: {value}</small>)}</td>
          <td data-label="Linhas">{item.row_count.toLocaleString("pt-BR")}</td>
        </>
      )}
    />
  );
}
