import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { requestJson } from "./api-client";
import "./route-suggestions.css";

type Suggestion = { id: string; name: string; clifor: string; pdvClass: string; neverVisited: boolean; lastCompletedDate: string | null; daysSince: number; limit: number; overdueDays: number; status: string; scheduledFor?: string };
type Response = { suggestions: Suggestion[]; alreadyScheduled: Suggestion[]; truncated: boolean };

const formatDay = (value: string | null) => (value ? value.split("-").reverse().join("/") : "—");

function reasonLabel(item: Suggestion) {
  const since = item.neverVisited ? "Nunca visitado" : `Última Visita completa em ${formatDay(item.lastCompletedDate)}`;
  return item.overdueDays > 0 ? `${since} · ${item.overdueDays} ${item.overdueDays === 1 ? "dia" : "dias"} em atraso` : `${since} · vence nesta data`;
}

/**
 * Sugestão de PDVs na montagem da Rota (ticket 13, item 6): só sugere. O Admin decide, e a ordem continua manual.
 * `selected` são os PDVs já marcados na Rota que está sendo montada.
 */
export function RouteSuggestions({ promoterId, routeDate, selected, onAdd }: { promoterId: string; routeDate: string; selected: string[]; onAdd: (pdvId: string) => void }) {
  const [data, setData] = useState<Response | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!promoterId || !routeDate) { setData(null); return; }
    let active = true;
    setLoading(true); setError("");
    requestJson<Response>(`/api/frequency/suggestions?${new URLSearchParams({ promoterId, date: routeDate })}`)
      .then((result) => { if (active) setData(result); })
      .catch((cause) => { if (active) { setData(null); setError(cause instanceof Error ? cause.message : "Não foi possível carregar as sugestões"); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [promoterId, routeDate]);
  if (!promoterId) return null;
  const pending = data?.suggestions.filter((item) => !selected.includes(item.id)) ?? [];
  return <section className="route-suggestions" aria-label="PDVs sugeridos pela Frequência">
    <div className="route-suggestions-head"><div><p className="eyebrow">Sugestão pela Frequência</p><h3>PDVs sugeridos</h3></div>{loading ? <small>Carregando...</small> : null}</div>
    <p className="route-suggestions-help">PDVs ativos da Região do Promotor cujo prazo de visita vence até {formatDay(routeDate)}, do mais atrasado ao menos atrasado. Nada entra na Rota sozinho.</p>
    {error ? <p className="form-error" role="alert">{error}</p> : null}
    {data && !pending.length && !loading ? <p className="route-suggestions-empty">{data.suggestions.length ? "Todos os PDVs sugeridos já estão marcados nesta Rota." : "Nenhum PDV a sugerir para esta data."}</p> : null}
    {pending.length ? <ul className="route-suggestions-list">{pending.map((item) => <li key={item.id}>
      <div><strong>{item.name}</strong><small>Clifor {item.clifor} · Classe {item.pdvClass} · {reasonLabel(item)}</small></div>
      <button className="ghost-button compact-button" type="button" aria-label={`Adicionar ${item.name} à Rota`} onClick={() => onAdd(item.id)}><Plus size={14} />Adicionar</button>
    </li>)}</ul> : null}
    {data?.truncated ? <p className="route-suggestions-help">Há mais PDVs além dos mostrados; monte a Rota em partes.</p> : null}
    {data?.alreadyScheduled.length ? <details className="route-suggestions-taken"><summary>{data.alreadyScheduled.length} {data.alreadyScheduled.length === 1 ? "PDV já está" : "PDVs já estão"} em outra Rota</summary>
      <ul>{data.alreadyScheduled.map((item) => <li key={item.id}>{item.name}<small>Rota de {formatDay(item.scheduledFor ?? null)}</small></li>)}</ul></details> : null}
  </section>;
}
