import { useCallback, useEffect, useState } from "react";
import { MessageSquareText } from "lucide-react";
import { requestJson } from "./api-client";
import { EmptyState, ErrorNotice, PanelHeading } from "./app-shared";
import { ExportButtons } from "./export-buttons";
import type { JustificationEntry } from "./stop-justification";
import { JUSTIFICATION_NOTE_MAX, JUSTIFICATION_STATES, justificationStateLabel, type JustificationState } from "./stop-justification-rules";
import { errorMessage } from "./api-client";

const formatDay = (value: string) => value.split("-").reverse().join("/");

/** Justificativas de PDV não visitado (ticket 20 item 24): o Supervisor (da Região dele) e o Admin aprovam ou reprovam, uma vez só. */
export function JustificationsScreen() {
  const [state, setState] = useState<JustificationState>("PENDING");
  const [items, setItems] = useState<JustificationEntry[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (wanted: JustificationState) => {
    setLoading(true);
    try {
      const data = await requestJson<{ justifications: JustificationEntry[] }>(`/api/justifications?state=${wanted}`);
      setItems(data.justifications);
      setError("");
    } catch (cause) {
      setError(errorMessage(cause, "Não foi possível carregar as Justificativas"));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load(state);
  }, [load, state]);

  async function decide(id: string, decision: "APPROVED" | "REJECTED") {
    setBusyId(id);
    setError("");
    try {
      await requestJson(`/api/justifications/${id}/decision`, { method: "POST", body: JSON.stringify({ decision, note: notes[id] ?? "" }) });
      await load(state);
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
          <select aria-label="Situação" value={state} onChange={(event) => setState(event.target.value as JustificationState)}>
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
      <ExportButtons report="justifications" query={`state=${state}`} disabled={loading || !items.length} />
      {!loading && items.length === 0 ? (
        <EmptyState title="Nenhuma Justificativa" description={state === "PENDING" ? "Não há Justificativa pendente." : `Não há Justificativa ${justificationStateLabel[state].toLowerCase()}.`} />
      ) : (
        <section className="panel data-panel">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Promotor</th>
                  <th>PDV</th>
                  <th>Rota</th>
                  <th>Motivo</th>
                  <th>Situação</th>
                  <th>Decisão</th>
                </tr>
              </thead>
              <tbody>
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
        </section>
      )}
    </>
  );
}
