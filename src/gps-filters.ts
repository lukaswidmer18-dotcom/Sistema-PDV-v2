import { isRealCalendarDate } from "./visit-domain";

/** Filtros de GET /api/gps/live e /api/gps/history, validados no servidor (mesmas regras de datas de /routes). */

export const GPS_DEFAULT_LIMIT = 500;
export const GPS_MAX_LIMIT = 1000;
export const GPS_MAX_RANGE_DAYS = 90;
export const GPS_DEFAULT_RANGE_DAYS = 7;

export type GpsFilters = {
  from: string;
  to: string;
  promoterId: string | null;
  regionId: string | null;
  limit: number;
};

export type GpsFilterResult = { ok: true; value: GpsFilters } | { ok: false; error: string };

type QueryReader = (name: string) => string | undefined;

const DAY_MS = 24 * 60 * 60 * 1000;

function utcDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function idValue(raw: string | undefined): string | null {
  const value = (raw ?? "").trim().slice(0, 80);
  return value || null;
}

/**
 * withRange=false (Ao vivo): from/to não se aplicam e são ignorados. withRange=true (Histórico): sem datas, vale os últimos
 * GPS_DEFAULT_RANGE_DAYS dias até hoje (UTC); com datas, as duas são obrigatórias, reais, em ordem e com no máximo 90 dias.
 */
export function parseGpsFilters(read: QueryReader, options: { now: Date; withRange: boolean }): GpsFilterResult {
  const limitText = (read("limit") ?? "").trim();
  let limit = GPS_DEFAULT_LIMIT;
  if (limitText) {
    limit = /^\d{1,6}$/.test(limitText) ? Number(limitText) : 0;
    if (limit < 1 || limit > GPS_MAX_LIMIT) return { ok: false, error: `Limite inválido: use um número inteiro de 1 a ${GPS_MAX_LIMIT}` };
  }
  const promoterId = idValue(read("promoterId"));
  const regionId = idValue(read("regionId"));
  if (!options.withRange) return { ok: true, value: { from: "", to: "", promoterId, regionId, limit } };

  let from = (read("from") ?? "").trim();
  let to = (read("to") ?? "").trim();
  if (!from && !to) {
    to = utcDay(options.now);
    from = utcDay(new Date(options.now.getTime() - (GPS_DEFAULT_RANGE_DAYS - 1) * DAY_MS));
  }
  if (!isRealCalendarDate(from) || !isRealCalendarDate(to)) return { ok: false, error: "Informe um intervalo de datas válido" };
  const span = Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`);
  if (span < 0) return { ok: false, error: "A data final não pode ser anterior à data inicial" };
  if (span > GPS_MAX_RANGE_DAYS * DAY_MS) return { ok: false, error: `O intervalo máximo para consultar posições é de ${GPS_MAX_RANGE_DAYS} dias` };
  return { ok: true, value: { from, to, promoterId, regionId, limit } };
}
