import { useCallback, useEffect, useRef, useState } from "react";
import { requestJson } from "./app-helpers";
import { LIST_PAGE_DEFAULT_SIZE, listPageUrl } from "./list-page";

export const SEARCH_DEBOUNCE_MS = 300;

export interface PagedList<T> {
  readonly rows: readonly T[];
  readonly page: number;
  readonly hasMore: boolean;
  readonly loading: boolean;
  readonly error: string;
  /** Texto digitado na busca (a consulta só sai depois de uma pausa na digitação). */
  readonly search: string;
  /** Texto que já foi para o servidor; vazio quando não há busca ativa. */
  readonly appliedSearch: string;
  readonly setSearch: (text: string) => void;
  readonly goToPage: (page: number) => void;
  /** Lê de novo a página atual (depois de editar ou desativar um registro). */
  readonly reload: () => void;
  /** Depois de criar um registro: busca por ele na página 1, para ele aparecer na tela em vez de ficar numa página adiante ou fora da busca. */
  readonly showMatching: (text: string) => void;
}

/**
 * Lista de cadastro paginada no servidor, com busca. `key` é o campo da resposta que traz as linhas
 * (`pdvs`, `users`, `products`...). Uma resposta atrasada de busca ou página anterior nunca sobrescreve a atual,
 * e a página que ficou vazia (último registro da última página desativado ou apagado) recua uma página.
 */
export function usePagedList<T>(path: string, key: string, pageSize: number = LIST_PAGE_DEFAULT_SIZE): PagedList<T> {
  const [page, setPage] = useState(1);
  const [search, setSearchText] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [rows, setRows] = useState<readonly T[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const appliedRef = useRef("");

  useEffect(() => {
    const timer = setTimeout(() => {
      const next = search.trim();
      if (next === appliedRef.current) return;
      appliedRef.current = next;
      setAppliedSearch(next);
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    let current = true;
    setLoading(true);
    requestJson<Record<string, unknown> & { hasMore?: boolean }>(listPageUrl(path, { page, pageSize, query: appliedSearch }))
      .then((data) => {
        if (!current) return;
        const list = Array.isArray(data[key]) ? (data[key] as T[]) : [];
        if (list.length === 0 && page > 1) {
          setPage(page - 1);
          return;
        }
        setRows(list);
        setHasMore(Boolean(data.hasMore));
        setError("");
      })
      .catch((cause: unknown) => {
        if (!current) return;
        // Sem a página nova, não deixar as linhas da anterior sob o número da nova.
        setRows([]);
        setHasMore(false);
        setError(cause instanceof Error ? cause.message : "Erro ao carregar a lista");
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [path, key, pageSize, page, appliedSearch, version]);

  const goToPage = useCallback((target: number) => setPage(Math.max(1, target)), []);
  const reload = useCallback(() => setVersion((value) => value + 1), []);
  const showMatching = useCallback((text: string) => {
    const next = text.trim();
    appliedRef.current = next;
    setSearchText(text);
    setAppliedSearch(next);
    setPage(1);
    setVersion((value) => value + 1);
  }, []);
  return { rows, page, hasMore, loading, error, search, appliedSearch, setSearch: setSearchText, goToPage, reload, showMatching };
}
