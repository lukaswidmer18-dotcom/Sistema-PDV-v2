/**
 * Tempo das rotinas agendadas: fuso da Região, corte das 03:00 locais e formato de data do banco.
 * Funções puras; o relógio entra sempre por parâmetro.
 */
import { addCalendarDays } from "./performance-domain";
import { isRealCalendarDate, isValidTimeZone } from "./visit-domain";

/** Hora local (do dia seguinte ao da Jornada ou da Visita) em que o sistema encerra o que foi esquecido em aberto (tickets 08 e 11). */
export const FORGOTTEN_CLOSING_HOUR = 3;
/** Prazo de retenção (provisório até o jurídico, tickets 11 e 14). */
export const RETENTION_MONTHS = 12;

/** "YYYY-MM-DD HH:MM:SS" em UTC, o formato que o banco usa em `datetime('now')`. */
export function toDbTimestamp(date: Date): string {
  return date.toISOString().replace("T", " ").slice(0, 19);
}

export function utcDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Normaliza datas do banco ("YYYY-MM-DD HH:MM:SS" ou ISO, com ou sem fuso) para o formato do banco. `null` se não for uma data. */
export function normalizeDbTimestamp(value: string | null | undefined): string | null {
  if (!value) return null;
  const iso = value.includes("T") ? value : value.replace(" ", "T");
  const ms = Date.parse(/(?:Z|[+-]\d\d:?\d\d)$/i.test(iso) ? iso : `${iso}Z`);
  return Number.isFinite(ms) ? toDbTimestamp(new Date(ms)) : null;
}

/** O mesmo instante `months` meses antes (calendário em UTC; 31/03 menos 1 mês vira 28/02, ou 29/02). */
export function monthsBefore(now: Date, months: number): Date {
  const result = new Date(now.getTime());
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() - months);
  const lastDay = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate();
  result.setUTCDate(Math.min(day, lastDay));
  return result;
}

function zoneOffsetMs(instantMs: number, timeZone: string): number {
  const seconds = Math.floor(instantMs / 1000) * 1000;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(new Date(seconds));
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return Date.UTC(value("year"), value("month") - 1, value("day"), value("hour"), value("minute"), value("second")) - seconds;
}

/** O instante (UTC) em que o relógio de parede de `timeZone` marca `hour`:00 em `localDate`. Respeita horário de verão. `null` se a entrada for inválida. */
export function localWallTimeToInstant(localDate: string, hour: number, timeZone: string): Date | null {
  if (!isRealCalendarDate(localDate) || !isValidTimeZone(timeZone) || !Number.isInteger(hour) || hour < 0 || hour > 23) return null;
  const [year, month, day] = localDate.split("-").map(Number);
  const wall = Date.UTC(year, month - 1, day, hour, 0, 0);
  const approximate = wall - zoneOffsetMs(wall, timeZone);
  return new Date(wall - zoneOffsetMs(approximate, timeZone));
}

/**
 * Instante a partir do qual a Jornada ou a Visita que pertence a `localDate` (dia local da Região) passa a ser "esquecida":
 * 03:00 locais do dia seguinte. `null` se a data ou o fuso forem inválidos.
 */
export function forgottenAfter(localDate: string, timeZone: string): Date | null {
  if (!isRealCalendarDate(localDate)) return null;
  return localWallTimeToInstant(addCalendarDays(localDate, 1), FORGOTTEN_CLOSING_HOUR, timeZone);
}
