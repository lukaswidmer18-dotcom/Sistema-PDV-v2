import { isRealCalendarDate } from "./visit-domain";

/** Estado dos filtros da tela de GPS e a montagem da consulta. Puro, sem React. Mesmas regras de datas do servidor. */

export type GpsView = "Ao vivo" | "Histórico";
export type GpsFilterState = { from: string; to: string; promoterId: string; regionId: string; showPdvs: boolean };

export const MAX_RANGE_DAYS = 90;
export const DEFAULT_RANGE_DAYS = 7;

export function localDateString(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** Últimos 7 dias até hoje, no calendário do navegador. */
export function defaultFilterState(now: Date): GpsFilterState {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (DEFAULT_RANGE_DAYS - 1));
  return { from: localDateString(start), to: localDateString(now), promoterId: "", regionId: "", showPdvs: true };
}

export function validateFilterRange(state: Pick<GpsFilterState, "from" | "to">): string | null {
  if (!isRealCalendarDate(state.from) || !isRealCalendarDate(state.to)) return "Informe as datas inicial e final.";
  const span = Date.parse(`${state.to}T00:00:00Z`) - Date.parse(`${state.from}T00:00:00Z`);
  if (span < 0) return "A data final não pode ser anterior à data inicial.";
  if (span > MAX_RANGE_DAYS * 24 * 60 * 60 * 1000) return `O período máximo é de ${MAX_RANGE_DAYS} dias.`;
  return null;
}

/** Ao vivo ignora datas; Histórico leva o período. "Mostrar PDVs" não vai ao servidor. */
export function buildGpsQuery(view: GpsView, state: GpsFilterState): string {
  const params = new URLSearchParams();
  if (view === "Histórico") { params.set("from", state.from); params.set("to", state.to); }
  if (state.promoterId) params.set("promoterId", state.promoterId);
  if (state.regionId) params.set("regionId", state.regionId);
  const query = params.toString();
  return `/api/gps/${view === "Ao vivo" ? "live" : "history"}${query ? `?${query}` : ""}`;
}

/** Muda quando o enquadramento do mapa deve ser refeito (aba, período, Promotor, Região, PDVs). O refresh de 15 s não muda. */
export function fitKeyOf(view: GpsView, state: GpsFilterState): string {
  return JSON.stringify([view, view === "Histórico" ? [state.from, state.to] : null, state.promoterId, state.regionId, state.showPdvs]);
}
