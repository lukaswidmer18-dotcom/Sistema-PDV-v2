import { useEffect, useState } from "react";
import { MessageSquareText } from "lucide-react";
import { requestJson } from "./api-client";
import { EmptyState, ErrorNotice, PanelHeading } from "./app-shared";
import { ExportButtons } from "./export-buttons";
import type { JustificationEntry } from "./stop-justification";
import { JUSTIFICATION_NOTE_MAX, JUSTIFICATION_STATES, justificationStateLabel, type JustificationState } from "./stop-justification-rules";
import { errorMessage } from "./api-client";
import { ColumnEmptyRow, ColumnHead, TableFooter } from "./column-head";
import { JUSTIFICATION_COLUMNS } from "./justification-columns";
import { LIST_PAGE_DEFAULT_SIZE } from "./list-page";
import { useColumnState } from "./use-column-view";

const formatDay = (value: string) => value.split("-").reverse().join("/");

/** Justificativas de PDV não visitado (ticket 20 item 24): o Supervisor (da Região dele) e o Admin aprovam ou reprovam, uma vez só. */
export function JustificationsScreen() {
  const [state, setState] = useState<JustificationState>("PENDING");
  const [items, setItems] = useState<JustificationEntry[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [truncated, setTruncated] = useState(false);
  const columns = useColumnState(300);
  const filterColumn = (key: string, value: string) => {
    columns.setFilter(key, value);
    setPage(1);
  };
  const sortColumn = (key: string) => {
    columns.toggleSort(key);
    setPage(1);
  };

  // Sobe depois de uma decisão, para a lista buscar de novo com o filtro que estiver na tela.
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    // Resposta atrasada de filtro ou página anterior nunca passa por cima da atual.
    let current = true;
    setLoading(true);
    const url = `/api/justifications?state=${state}&page=${page}&pageSize=${LIST_PAGE_DEFAULT_SIZE}${columns.query ? `&${columns.query}` : ""}`;
    requestJson<{ justifications: JustificationEntry[]; hasMore: boolean; truncated?: boolean }>(url)
      .then((data) => {
        if (!current) return;
        if (!data.justifications.length && page > 1) {
          setPage(page - 1);
          return;
        }
        setItems(data.justifications);
        setHasMore(data.hasMore);
        setTruncated(Boolean(data.truncated));
        setError("");
      })
      .catch((cause: unknown) => {
        if (current) setError(errorMessage(cause, "Não foi possível carregar as Justificativas"));
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [state, page, columns.query, revision]);

  async function decide(id: string, decision: "APPROVED" | "REJECTED") {
    setBusyId(id);
    setError("");
    try {
      await requestJson(`/api/justifications/${id}/decision`, { method: "POST", body: JSON.stringify({ decision, note: notes[id] ?? "" }) });
      setRevision((value) => value + 1);
    } catch (cause) {
      setError(errorMessage(cause, "Não foi possível registrar a decisão"));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <PanelHeading
        eyebrow="Operação de campo"
        title="Justificativas"
        icon={MessageSquareText}
        action={
          <select aria-label="Situação" value={state} onChange={(event) => { setState(event.target.value as JustificationState); setPage(1); }}>
            {JUSTIFICATION_STATES.map((value) => (
              <option key={value} value={value}>
                {justificationStateLabel[value]}
              </option>
            ))}
          </select>
        }
      />
      <p className="lede">Motivos que o Promotor deu para PDVs da Rota sem Visita concluída. Aprovada, a parada sai da Cobertura; reprovada ou pendente, continua contando como não visitada. A decisão não muda depois.</p>
      <ErrorNotice error={error} />
      <ExportButtons report="justifications" query={[`state=${state}`, columns.query].filter(Boolean).join("&")} disabled={loading || !items.length} />
      {!loading && items.length === 0 && !columns.touched ? (
        <EmptyState title="Nenhuma Justificativa" description={state === "PENDING" ? "Não há Justificativa pendente." : `Não há Justificativa ${justificationStateLabel[state].toLowerCase()}.`} />
      ) : (
        <section className="panel data-panel">
          <div className="table-wrap">
            <table>
              <ColumnHead columns={JUSTIFICATION_COLUMNS} state={columns.state} onFilter={filterColumn} onSort={sortColumn} />
              <tbody>
                {!items.length && !loading ? <ColumnEmptyRow span={JUSTIFICATION_COLUMNS.length} active={columns.active} onClear={columns.clear} message="Nenhuma Justificativa." /> : null}
                {items.map((item) => (
                  <tr key={item.id}>
                    <td>{item.promoterName}</td>
                    <td>
                      {item.pdvName} <small>({item.clifor})</small>
                    </td>
                    <td>{formatDay(item.routeDate)}</td>
                    <td>{item.text}</td>
                    <td>{justificationStateLabel[item.state]}</td>
                    <td>
                      {item.state === "PENDING" ? (
                        <>
                          <input
                            aria-label={`Nota sobre a Justificativa de ${item.promoterName} em ${item.pdvName}`}
                            placeholder="Nota (opcional)"
                            maxLength={JUSTIFICATION_NOTE_MAX}
                            value={notes[item.id] ?? ""}
                            onChange={(event) => setNotes((current) => ({ ...current, [item.id]: event.target.value }))}
                          />
                          <button className="primary-button" type="button" disabled={busyId === item.id} onClick={() => void decide(item.id, "APPROVED")}>
                            Aprovar
                          </button>{" "}
                          <button className="ghost-button" type="button" disabled={busyId === item.id} onClick={() => void decide(item.id, "REJECTED")}>
                            Reprovar
                          </button>
                        </>
                      ) : (
                        <>
                          {item.decidedByName ? `${item.decidedByName}` : "—"}
                          {item.decidedAt ? `, ${item.decidedAt.slice(0, 10).split("-").reverse().join("/")}` : ""}
                          {item.decisionNote ? <small> · {item.decisionNote}</small> : null}
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <TableFooter label="Páginas de Justificativas" active={columns.active} onClear={columns.clear} page={page} hasMore={hasMore} loading={loading} onPage={setPage} truncated={truncated} />
        </section>
      )}
    </>
  );
}
