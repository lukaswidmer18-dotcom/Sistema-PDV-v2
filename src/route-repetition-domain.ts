/**
 * Repetição de Rotas: regras puras (spec rotas-nota-e-importacao, ticket 02).
 *
 * A Repetição é uma grade de 1 a 4 semanas, de segunda (1) a domingo (7), com a lista ordenada de PDVs de cada dia. Aqui ficam o ciclo,
 * a janela de 14 dias, a validação do corpo e a regra de "entrada suspensa". Nada aqui lê o banco.
 */
import { isRealCalendarDate } from "./visit-domain";
import { MAX_ROUTE_STOPS } from "./route-revisions";

/** Até quantos dias à frente (a partir de amanhã) o sistema cria Rotas. Constante do sistema, não é configuração. */
export const REPETITION_HORIZON_DAYS = 14;
export const REPETITION_MAX_WEEKS = 4;
const ID_MAX = 80;
const DAY_MS = 86_400_000;

/** `grid[semana][dia]`, com dia 0 = segunda e 6 = domingo; cada célula é a lista ordenada de ids de PDV. */
export type RepetitionGrid = string[][][];
export type RepetitionInput = { cycleWeeks: number; startDate: string; grid: RepetitionGrid };
export type GridEntry = { weekIndex: number; weekday: number; pdvId: string; order: number };

const dayNumber = (date: string): number => {
  const [year, month, day] = date.split("-").map(Number);
  return Date.UTC(year, month - 1, day) / DAY_MS;
};

export function addDays(date: string, amount: number): string {
  return new Date((dayNumber(date) + amount) * DAY_MS).toISOString().slice(0, 10);
}

/** Dia da semana ISO: segunda = 1 ... domingo = 7. */
export function isoWeekday(date: string): number {
  const day = new Date(dayNumber(date) * DAY_MS).getUTCDay();
  return day === 0 ? 7 : day;
}

/**
 * Posição de uma data no ciclo. As semanas contam de segunda a domingo a partir da segunda-feira da semana da data de início:
 * o ciclo encaixa na semana certa mesmo que o início caia no meio dela. Antes da data de início não há Rota (nulo).
 */
export function cyclePosition(startDate: string, date: string, cycleWeeks: number): { weekIndex: number; weekday: number } | null {
  if (date < startDate) return null;
  const firstMonday = dayNumber(startDate) - (isoWeekday(startDate) - 1);
  const weeks = Math.floor((dayNumber(date) - firstMonday) / 7);
  return { weekIndex: weeks % cycleWeeks, weekday: isoWeekday(date) };
}

/** Os dias que a geração cobre: de amanhã até `REPETITION_HORIZON_DAYS` dias à frente, no dia local do Promotor. A Rota de hoje nunca entra. */
export function horizonDates(today: string): string[] {
  return Array.from({ length: REPETITION_HORIZON_DAYS }, (_, index) => addDays(today, index + 1));
}

export function flattenGrid(grid: RepetitionGrid): GridEntry[] {
  return grid.flatMap((week, weekIndex) => week.flatMap((day, dayIndex) => day.map((pdvId, index) => ({ weekIndex, weekday: dayIndex + 1, pdvId, order: index + 1 }))));
}

export function emptyGrid(cycleWeeks: number): RepetitionGrid {
  return Array.from({ length: cycleWeeks }, () => Array.from({ length: 7 }, () => [] as string[]));
}

/** Monta a grade a partir das linhas guardadas (semanas além do ciclo, se houver, são ignoradas). */
export function gridFromEntries(cycleWeeks: number, entries: ReadonlyArray<{ week_index: number; weekday: number; pdv_id: string; order_index: number }>): RepetitionGrid {
  const grid = emptyGrid(cycleWeeks);
  for (const entry of [...entries].sort((left, right) => left.order_index - right.order_index)) {
    if (entry.week_index < cycleWeeks) grid[entry.week_index][entry.weekday - 1].push(entry.pdv_id);
  }
  return grid;
}

export type ParsedRepetition = { ok: true; value: RepetitionInput } | { ok: false; error: string };

/** Valida o corpo do Admin: ciclo de 1 a 4 semanas, data de início real e uma lista de PDVs sem repetição para cada um dos 7 dias de cada semana. */
export function parseRepetitionBody(body: unknown): ParsedRepetition {
  if (!body || typeof body !== "object") return { ok: false, error: "Corpo da requisição inválido" };
  const { cycleWeeks, startDate, grid } = body as { cycleWeeks?: unknown; startDate?: unknown; grid?: unknown };
  if (typeof cycleWeeks !== "number" || !Number.isInteger(cycleWeeks) || cycleWeeks < 1 || cycleWeeks > REPETITION_MAX_WEEKS) {
    return { ok: false, error: `O ciclo vai de 1 a ${REPETITION_MAX_WEEKS} semanas` };
  }
  if (typeof startDate !== "string" || !isRealCalendarDate(startDate)) return { ok: false, error: "Informe uma data de início válida" };
  if (!Array.isArray(grid) || grid.length !== cycleWeeks) return { ok: false, error: "A grade precisa ter uma linha para cada semana do ciclo" };
  const parsed: RepetitionGrid = [];
  for (const week of grid as unknown[]) {
    if (!Array.isArray(week) || week.length !== 7) return { ok: false, error: "Cada semana da grade tem 7 dias, de segunda a domingo" };
    const days: string[][] = [];
    for (const day of week as unknown[]) {
      if (!Array.isArray(day) || day.some((id) => typeof id !== "string" || id.length === 0 || id.length > ID_MAX)) return { ok: false, error: "Cada dia da grade é uma lista de PDVs" };
      const ids = day as string[];
      if (new Set(ids).size !== ids.length) return { ok: false, error: "Um dia da grade não pode repetir PDVs" };
      if (ids.length > MAX_ROUTE_STOPS) return { ok: false, error: `Um dia aceita no máximo ${MAX_ROUTE_STOPS} PDVs` };
      days.push(ids);
    }
    parsed.push(days);
  }
  return { ok: true, value: { cycleWeeks, startDate, grid: parsed } };
}

export type SuspensionReason = "pdv_inactive" | "pdv_other_region" | "promoter_without_region";

export const SUSPENSION_LABELS: Readonly<Record<SuspensionReason, string>> = {
  pdv_inactive: "PDV desativado",
  pdv_other_region: "PDV fora da Região do Promotor",
  promoter_without_region: "Promotor sem Região",
};

/** Motivo de a entrada ficar suspensa (a geração pula, a grade guarda), ou nulo se ela vale. */
export function suspensionOf(pdv: { active: number; region_id: string | null }, promoterRegionId: string | null): SuspensionReason | null {
  if (!promoterRegionId) return "promoter_without_region";
  if (!pdv.active) return "pdv_inactive";
  if (pdv.region_id !== promoterRegionId) return "pdv_other_region";
  return null;
}

export function sameList(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((id, index) => id === right[index]);
}
