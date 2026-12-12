import { useEffect, useState } from "react";
import { requestJson } from "./api-client";
import { formatEventTime } from "./gps-points";

type AccessItem = {
  id: string; accessed_at: string; viewer_name: string | null; subject_name: string | null; context: string | null;
  via_support: boolean; support_master_name: string | null; support_master_id: string | null;
};
type AccessPage = { items: AccessItem[]; page: number; pageSize: number; hasMore: boolean };

const PAGE_SIZE = 25;

function contextLabel(item: AccessItem): string {
  if (item.via_support) return `Suporte Primor (Master ${item.support_master_name ?? item.support_master_id ?? "não identificado"})`;
  return item.context ? "Painel do Admin" : "Registro anterior ao contexto";
}

/** Registro de acessos às posições individuais (ticket 11, item 7): quem consultou, qual Promotor e quando. Somente leitura. */
export function GpsAccessLog({ refreshKey }: { refreshKey: number }) {
  // A página volta para 1 sempre que a tela faz uma consulta nova (refreshKey muda).
  const [position, setPosition] = useState({ key: refreshKey, page: 1 });
  const page = position.key === refreshKey ? position.page : 1;
  const setPage = (update: (current: number) => number) => setPosition({ key: refreshKey, page: update(page) });
  const [result, setResult] = useState<AccessPage | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    requestJson<AccessPage>(`/api/gps/access-log?page=${page}&pageSize=${PAGE_SIZE}`)
      .then((data) => { if (!cancelled) { setResult(data); setError(""); } })
      .catch((cause) => { if (!cancelled) setError(cause instanceof Error ? cause.message : "Não foi possível carregar o Registro de acessos"); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [page, refreshKey]);

  return <section className="gps-access-log" aria-labelledby="gps-access-title">
    <h3 id="gps-access-title">Registro de acessos</h3>
    <p className="form-note">Cada consulta de posição individual fica aqui: quem consultou, qual Promotor e quando. Uma linha por pessoa, Promotor e dia. As linhas são apagadas depois de 12 meses e não guardam coordenadas.</p>
    {error ? <p className="form-error" role="alert">{error}</p> : null}
    <div className="table-wrap gps-table" aria-busy={loading}><table>
      <caption className="gps-sr-only">Acessos às posições dos Promotores, do mais recente para o mais antigo</caption>
      <thead><tr><th scope="col">Quando</th><th scope="col">Quem consultou</th><th scope="col">Promotor consultado</th><th scope="col">Origem</th></tr></thead>
      <tbody>{(result?.items ?? []).map((item) => <tr key={item.id}>
        <td data-label="Quando">{formatEventTime(item.accessed_at, null)}</td>
        <td data-label="Quem consultou">{item.viewer_name ?? "—"}</td>
        <td data-label="Promotor consultado">{item.subject_name ?? "—"}</td>
        <td data-label="Origem">{contextLabel(item)}</td>
      </tr>)}</tbody>
    </table>{result && !result.items.length && !loading ? <p className="gps-empty-row">Nenhum acesso registrado ainda.</p> : null}</div>
    <div className="gps-pager">
      <button className="ghost-button" type="button" disabled={page <= 1 || loading} onClick={() => setPage((current) => current - 1)}>Anterior</button>
      <span>Página {page}</span>
      <button className="ghost-button" type="button" disabled={!result?.hasMore || loading} onClick={() => setPage((current) => current + 1)}>Próxima</button>
    </div>
  </section>;
}
