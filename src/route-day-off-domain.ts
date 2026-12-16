/**
 * Dia sem Rota: regras puras (spec rotas-nota-e-importacao, ticket 03).
 *
 * Uma marca vale para um Promotor ou para uma Região inteira, por período (datas locais, inclusive nas duas pontas). Remover a marca
 * não apaga linha: grava `removed_from`, a primeira data que deixa de valer, e o passado continua marcado. Nada aqui lê o banco.
 */
import { isRealCalendarDate } from "./visit-domain";
import { addDays } from "./route-repetition-domain";

/** Período máximo de uma marca. Evita marcar um ano de uma vez por engano e mantém a lista de confirmação legível. */
export const DAY_OFF_MAX_DAYS = 92;
/** Até onde, à frente de hoje, se pode marcar. */
export const DAY_OFF_MAX_AHEAD_DAYS = 366;
export const DAY_OFF_REASON_MAX = 200;
const ID_MAX = 80;
const DAY_MS = 86_400_000;

export type DayOffScope = "promoter" | "region";
export type DayOffInput = { scope: DayOffScope; targetId: string; startDate: string; endDate: string; reason: string | null; confirm: boolean };
export type DayOffMarkRange = { scope: DayOffScope; promoter_id: string | null; region_id: string | null; start_date: string; end_date: string; removed_from: string | null };

const daysBetween = (from: string, to: string): number => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

/** Corpo de POST /day-offs e /day-offs/preview. `endDate` ausente vale um dia só. */
export function parseDayOffBody(body: Record<string, unknown>): { ok: true; value: DayOffInput } | { ok: false; error: string } {
  const scope = body.scope;
  if (scope !== "promoter" && scope !== "region") return { ok: false, error: "Informe se o Dia sem Rota é de um Promotor ou de uma Região" };
  const target = scope === "promoter" ? body.promoterId : body.regionId;
  if (typeof target !== "string" || !target || target.length > ID_MAX) return { ok: false, error: scope === "promoter" ? "Informe o Promotor" : "Informe a Região" };
  const startDate = typeof body.startDate === "string" ? body.startDate : "";
  const endDate = body.endDate === undefined || body.endDate === null || body.endDate === "" ? startDate : typeof body.endDate === "string" ? body.endDate : "";
  if (!isRealCalendarDate(startDate) || !isRealCalendarDate(endDate)) return { ok: false, error: "Informe datas válidas, no formato AAAA-MM-DD" };
  if (endDate < startDate) return { ok: false, error: "A data final não pode ser anterior à inicial" };
  if (daysBetween(startDate, endDate) + 1 > DAY_OFF_MAX_DAYS) return { ok: false, error: `O período máximo é de ${DAY_OFF_MAX_DAYS} dias. Marque em mais de uma vez` };
  let reason: string | null = null;
  if (body.reason !== undefined && body.reason !== null) {
    if (typeof body.reason !== "string") return { ok: false, error: "O motivo precisa ser um texto" };
    const text = body.reason.trim();
    if (text.length > DAY_OFF_REASON_MAX) return { ok: false, error: `O motivo aceita até ${DAY_OFF_REASON_MAX} caracteres` };
    reason = text || null;
  }
  return { ok: true, value: { scope, targetId: target, startDate, endDate, reason, confirm: body.confirm === true } };
}

/** Só se marca de hoje em diante (no dia local da Região) e até um ano à frente. `today` é o dia local da Região. */
export function dayOffWindowError(startDate: string, today: string): { code: "route_day_closed" | "too_far_ahead"; error: string } | null {
  if (startDate < today) return { code: "route_day_closed", error: "Dia fechado: o Dia sem Rota só se marca de hoje em diante, no dia local da Região. O passado não muda" };
  if (daysBetween(today, startDate) > DAY_OFF_MAX_AHEAD_DAYS) return { code: "too_far_ahead", error: "Só se marca Dia sem Rota até um ano à frente" };
  return null;
}

/** Última data em que a marca ainda vale: o fim, ou o dia antes de `removed_from`. Nulo quando a remoção a esvaziou. */
export function effectiveEnd(mark: Pick<DayOffMarkRange, "start_date" | "end_date" | "removed_from">): string | null {
  const end = mark.removed_from && addDays(mark.removed_from, -1) < mark.end_date ? addDays(mark.removed_from, -1) : mark.end_date;
  return end >= mark.start_date ? end : null;
}

/** A marca vale para o Promotor (por ele ou pela Região dele atual) nesta data? */
export function marksCover(marks: readonly DayOffMarkRange[], promoter: { id: string; region_id: string | null }, date: string): boolean {
  return marks.some((mark) => {
    const end = effectiveEnd(mark);
    if (end === null || date < mark.start_date || date > end) return false;
    return mark.scope === "promoter" ? mark.promoter_id === promoter.id : mark.region_id !== null && mark.region_id === promoter.region_id;
  });
}

/** Datas (AAAA-MM-DD) de `from` a `to`, inclusive. */
export function datesBetween(from: string, to: string): string[] {
  const count = daysBetween(from, to);
  return count < 0 ? [] : Array.from({ length: count + 1 }, (_, index) => addDays(from, index));
}
