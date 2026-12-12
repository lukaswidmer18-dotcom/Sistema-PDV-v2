import { useCallback, useEffect, useRef, useState } from "react";
import { requestJson } from "./api-client";
import { LIVE_REFRESH_MS } from "./gps-map-config";
import type { HistoryRow, LiveRow, PdvRow } from "./gps-points";
import { buildGpsQuery, type GpsFilterState, type GpsView } from "./gps-screen-model";
import { startVisibleTicker } from "./gps-visible-ticker";

export type GpsData = {
  live: LiveRow[];
  history: HistoryRow[];
  truncated: boolean;
  loading: boolean;
  error: string;
  updatedAt: number | null;
  /** Consulta (aba + filtros) que gerou as posições atuais; null enquanto uma consulta nova ainda não respondeu. */
  loadedQuery: string | null;
  /** Sobe a cada consulta pedida pela tela (não pelo refresh automático); o Registro de acessos usa para recarregar. */
  loads: number;
};

const INITIAL: GpsData = { live: [], history: [], truncated: false, loading: true, error: "", updatedAt: null, loadedQuery: null, loads: 0 };

function visibilityObserver(listener: () => void): () => void {
  document.addEventListener("visibilitychange", listener);
  return () => document.removeEventListener("visibilitychange", listener);
}

/**
 * Carrega Ao vivo ou Histórico conforme a aba e os filtros. Ao vivo atualiza a cada 15 s só com a aba visível. Resposta
 * antiga nunca sobrescreve uma consulta mais nova. Falha no refresh automático mantém as posições na tela e mostra o erro.
 */
export function useGpsData(view: GpsView, filters: GpsFilterState, blocked: boolean): { data: GpsData; refresh: () => void; settled: boolean } {
  const [data, setData] = useState<GpsData>(INITIAL);
  const sequence = useRef(0);
  const query = buildGpsQuery(view, filters);

  const load = useCallback(async (automatic: boolean) => {
    const id = ++sequence.current;
    if (!automatic) setData((current) => ({ ...current, loading: true, error: "", loadedQuery: null, ...(view === "Ao vivo" ? { live: [] } : { history: [] }) }));
    try {
      const result = await requestJson<{ locations: LiveRow[] | HistoryRow[]; truncated?: boolean }>(query);
      if (id !== sequence.current) return;
      setData((current) => ({
        ...current, ...(view === "Ao vivo" ? { live: result.locations as LiveRow[] } : { history: result.locations as HistoryRow[] }),
        truncated: Boolean(result.truncated), loading: false, error: "", updatedAt: Date.now(), loadedQuery: query, loads: automatic ? current.loads : current.loads + 1,
      }));
    } catch (cause) {
      if (id !== sequence.current) return;
      setData((current) => ({ ...current, loading: false, error: cause instanceof Error ? cause.message : "Não foi possível carregar as posições" }));
    }
  }, [query, view]);

  useEffect(() => { if (!blocked) void load(false); }, [load, blocked]);
  useEffect(() => {
    if (view !== "Ao vivo" || blocked) return undefined;
    return startVisibleTicker({ intervalMs: LIVE_REFRESH_MS, tick: () => { void load(true); }, isVisible: () => document.visibilityState === "visible", subscribe: visibilityObserver });
  }, [view, blocked, load]);

  // "Assentado" = as posições em tela respondem à aba e aos filtros atuais. Só então o mapa pode enquadrar (senão enquadraria dados da consulta anterior).
  return { data, refresh: () => { void load(false); }, settled: !data.loading && data.loadedQuery === query };
}

export type DirectoryOption = { id: string; name: string; regionId: string | null };
export type GpsDirectories = { promoters: DirectoryOption[]; regions: DirectoryOption[]; pdvs: PdvRow[]; error: string };

/** Listas dos filtros (Promotores, Regiões) e, só quando "Mostrar PDVs" liga, os PDVs com coordenada. */
export function useGpsDirectories(needPdvs: boolean): GpsDirectories {
  const [state, setState] = useState<GpsDirectories>({ promoters: [], regions: [], pdvs: [], error: "" });
  const pdvsRequested = useRef(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      requestJson<{ promoters: Array<{ id: string; username: string; region_id: string | null }> }>("/api/promoters"),
      requestJson<{ regions: Array<{ id: string; name: string; active: number }> }>("/api/regions"),
    ]).then(([promoters, regions]) => {
      if (cancelled) return;
      setState((current) => ({
        ...current,
        promoters: promoters.promoters.map((row) => ({ id: row.id, name: row.username, regionId: row.region_id })),
        regions: regions.regions.map((row) => ({ id: row.id, name: row.active ? row.name : `${row.name} (inativa)`, regionId: null })),
      }));
    }).catch((cause) => { if (!cancelled) setState((current) => ({ ...current, error: cause instanceof Error ? cause.message : "Não foi possível carregar os filtros" })); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!needPdvs || pdvsRequested.current) return;
    pdvsRequested.current = true;
    requestJson<{ pdvs: PdvRow[] }>("/api/pdvs")
      .then((result) => setState((current) => ({ ...current, pdvs: result.pdvs })))
      .catch((cause) => setState((current) => ({ ...current, error: cause instanceof Error ? `PDVs: ${cause.message}` : "Não foi possível carregar os PDVs" })));
  }, [needPdvs]);

  return state;
}
