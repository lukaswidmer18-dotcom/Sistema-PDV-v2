import { type FormEvent, useEffect, useState } from "react";
import { formatDate, requestJson } from "./app-helpers";
import { ErrorNotice } from "./app-shared";
import { errorMessage } from "./api-client";
import { LUNCH_COMMENT_MAX, type LunchEntry } from "./lunch";

type LunchList = { enabled: boolean; canComment: boolean; lunches: LunchEntry[] };

/**
 * Almoço como fato do dia (spec acesso-e-termo, ticket 05): saída e retorno, sem conta de horas, comparação ou alerta.
 * O Admin acrescenta comentário com trilha; os horários não se editam. Some quando a Empresa nunca ligou o Almoço.
 */
export function AdminLunchPanel() {
  const [data, setData] = useState<LunchList | null>(null);
  const [error, setError] = useState("");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  async function load() {
    try {
      setData(await requestJson<LunchList>("/api/lunches"));
      setError("");
    } catch (cause) {
      setError(errorMessage(cause, "Não foi possível carregar o Almoço"));
    }
  }
  useEffect(() => {
    void load();
  }, []);

  async function comment(event: FormEvent, lunchId: string) {
    event.preventDefault();
    setBusy(lunchId);
    try {
      await requestJson(`/api/lunches/${lunchId}/comments`, { method: "POST", body: JSON.stringify({ comment: drafts[lunchId] ?? "" }) });
      setDrafts((current) => ({ ...current, [lunchId]: "" }));
      await load();
    } catch (cause) {
      setError(errorMessage(cause, "Não foi possível salvar o comentário"));
    } finally {
      setBusy(null);
    }
  }

  if (!data || (!data.enabled && !data.lunches.length && !error)) return null;
  return (
    <section className="lunch-admin" aria-label="Almoço dos Promotores">
      <p className="eyebrow">Almoço</p>
      <ErrorNotice error={error} />
      {data.lunches.length ? (
        <ul className="lunch-admin-list">
          {data.lunches.map((entry) => (
            <li key={entry.id}>
              <span>
                <strong>{entry.promoterName}</strong> · {entry.localDate.split("-").reverse().join("/")}
              </span>
              <span>
                Saída: {formatDate(entry.leftAt)} · Retorno: {entry.returnedAt ? formatDate(entry.returnedAt) : "sem retorno"}
              </span>
              {entry.comments.map((item) => (
                <small key={item.id}>
                  {item.authorName}
                  {item.support ? " (suporte)" : ""}, {formatDate(item.createdAt)}: {item.comment}
                </small>
              ))}
              {data.canComment ? (
                <form className="inline-form" onSubmit={(event) => void comment(event, entry.id)}>
                  <label>
                    Comentário
                    <input
                      type="text"
                      maxLength={LUNCH_COMMENT_MAX}
                      value={drafts[entry.id] ?? ""}
                      onChange={(event) => setDrafts((current) => ({ ...current, [entry.id]: event.target.value }))}
                    />
                  </label>
                  <button className="ghost-button" type="submit" disabled={busy === entry.id || !(drafts[entry.id] ?? "").trim()}>
                    Comentar
                  </button>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="form-note">Nenhum Almoço registrado ainda.</p>
      )}
    </section>
  );
}
