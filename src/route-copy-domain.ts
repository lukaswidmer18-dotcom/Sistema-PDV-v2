/**
 * Copiar Rota (spec rotas-nota-e-importacao, ticket 04): regras puras do pedido de cópia, sem banco.
 *
 * A origem é um dia ou uma semana (até 7 dias seguidos) de um Promotor. Cada data de destino em `targetStartDates` é onde o primeiro dia da
 * origem cai; os demais dias mantêm a distância. Assim "um dia para várias datas" e "uma semana para várias semanas" são o mesmo pedido.
 */
import { isRealCalendarDate } from "./visit-domain";
import { addDays } from "./route-repetition-domain";

export const COPY_MAX_SOURCE_DAYS = 7;
export const COPY_MAX_TARGETS = 12;
/** Até onde se copia à frente, como no Dia sem Rota. */
export const COPY_MAX_AHEAD_DAYS = 366;
/** Datas aceitas no pedido: fora disso o pedido é recusado (evita datas absurdas que só custariam varredura). */
export const COPY_DATE_MIN = "2000-01-01";
export const COPY_DATE_MAX = "2100-12-31";

export type CopyInput = { promoterId: string; startDate: string; endDate: string; targetPromoterId: string; targetStartDates: string[] };

export type CopyParse = { ok: true; value: CopyInput } | { ok: false; error: string };

const ID_MAX = 80;
const inRange = (value: string) => value >= COPY_DATE_MIN && value <= COPY_DATE_MAX;
const isId = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0 && value.length <= ID_MAX;
const MS_PER_DAY = 86_400_000;

/** Quantos dias há de `from` a `to`, contando os dois extremos. Datas reais, `to >= from`. */
export function inclusiveDays(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / MS_PER_DAY) + 1;
}

/** Valida o corpo. Sem `endDate` vale um dia só; sem `targetPromoterId` copia para o mesmo Promotor. */
export function parseCopyBody(body: Record<string, unknown>): CopyParse {
  if (!isId(body.promoterId)) return { ok: false, error: "Informe o Promotor de origem" };
  if (typeof body.startDate !== "string" || !isRealCalendarDate(body.startDate) || !inRange(body.startDate)) return { ok: false, error: "Informe uma data de origem válida" };
  const endDate = body.endDate === undefined || body.endDate === null ? body.startDate : body.endDate;
  if (typeof endDate !== "string" || !isRealCalendarDate(endDate)) return { ok: false, error: "Informe uma data final de origem válida" };
  if (endDate < body.startDate) return { ok: false, error: "A data final da origem não pode ser anterior à inicial" };
  if (inclusiveDays(body.startDate, endDate) > COPY_MAX_SOURCE_DAYS) return { ok: false, error: `A origem tem no máximo ${COPY_MAX_SOURCE_DAYS} dias: um dia ou uma semana` };
  const targetPromoterId = body.targetPromoterId === undefined || body.targetPromoterId === null ? body.promoterId : body.targetPromoterId;
  if (!isId(targetPromoterId)) return { ok: false, error: "Informe o Promotor de destino" };
  if (!Array.isArray(body.targetStartDates) || !body.targetStartDates.length) return { ok: false, error: "Informe pelo menos uma data de destino" };
  if (body.targetStartDates.length > COPY_MAX_TARGETS) return { ok: false, error: `Informe no máximo ${COPY_MAX_TARGETS} datas de destino por cópia` };
  const targets: string[] = [];
  for (const value of body.targetStartDates) {
    if (typeof value !== "string" || !isRealCalendarDate(value) || !inRange(value)) return { ok: false, error: "Há uma data de destino inválida" };
    if (targets.includes(value)) return { ok: false, error: "Há datas de destino repetidas" };
    targets.push(value);
  }
  return { ok: true, value: { promoterId: body.promoterId, startDate: body.startDate, endDate, targetPromoterId, targetStartDates: targets } };
}

/** Datas de destino de cada dia da origem: o dia `sourceDate` cai em `targetStart + (sourceDate - startDate)`. */
export function shiftedDate(sourceDate: string, startDate: string, targetStart: string): string {
  return addDays(targetStart, inclusiveDays(startDate, sourceDate) - 1);
}

/** Os dias de `startDate` a `endDate`, em ordem. */
export function sourceDays(startDate: string, endDate: string): string[] {
  return Array.from({ length: inclusiveDays(startDate, endDate) }, (_, index) => addDays(startDate, index));
}
