/**
 * Classe do PDV e Frequência de visita (ticket 13, rodada 1).
 *
 * Domínio puro, sem banco e sem relógio: quem chama entrega as datas (AAAA-MM-DD) já no fuso certo.
 * - Classe A, B ou C, dada pelo Admin; PDV sem Classe vale C.
 * - Frequência = intervalo máximo, em dias corridos, entre Visitas COMPLETAS do PDV (qualquer Promotor, dentro ou fora da Rota).
 * - A contagem parte da última Visita completa; sem Visita, parte do cadastro; e uma reativação posterior reinicia a contagem
 *   (o PDV não volta "em atraso" por ter ficado parado).
 * - Não entra em nota nem em Ranking e o Promotor não vê.
 */
export const PDV_CLASSES = ["A", "B", "C"] as const;
export type PdvClass = (typeof PDV_CLASSES)[number];
export type FrequencySettings = Readonly<Record<PdvClass, number>>;

/** Padrão do ticket 13 (material de fornecedor, não medição nossa): a Empresa ajusta. */
export const DEFAULT_FREQUENCY: FrequencySettings = { A: 7, B: 14, C: 30 };
export const MIN_FREQUENCY_DAYS = 1;
export const MAX_FREQUENCY_DAYS = 365;
export const DEFAULT_PDV_CLASS: PdvClass = "C";

export type FrequencyStatus = "ok" | "due" | "overdue";

export type FrequencyInput = {
  pdvClass: PdvClass;
  settings: FrequencySettings;
  /** Data local da última Visita completa e não anulada, ou null se nunca houve. */
  lastCompletedDate: string | null;
  /** Data local do cadastro do PDV. */
  createdDate: string;
  /** Data local da última reativação do PDV, se houve. */
  activatedDate: string | null;
  /** Data de referência (hoje no fuso da Região, ou a data da Rota ao montar sugestões). */
  today: string;
};

export type FrequencyResult = {
  pdvClass: PdvClass;
  limit: number;
  lastCompletedDate: string | null;
  neverVisited: boolean;
  anchorDate: string;
  daysSince: number;
  overdueDays: number;
  dueDate: string;
  status: FrequencyStatus;
};

export function normalizePdvClass(value: unknown): PdvClass {
  const text = typeof value === "string" ? value.trim().toUpperCase() : "";
  return (PDV_CLASSES as readonly string[]).includes(text) ? (text as PdvClass) : DEFAULT_PDV_CLASS;
}

export type ParseResult<T> = { ok: true; value: T } | { ok: false; error: string };

/** Entrada do Admin: aqui não se aceita lixo silenciosamente (ao contrário de `normalizePdvClass`, que lê dado antigo). */
export function parsePdvClass(value: unknown): ParseResult<PdvClass> {
  const text = typeof value === "string" ? value.trim().toUpperCase() : "";
  if ((PDV_CLASSES as readonly string[]).includes(text)) return { ok: true, value: text as PdvClass };
  return { ok: false, error: "Classe inválida: use A, B ou C" };
}

export function parseFrequencySettings(value: unknown): ParseResult<FrequencySettings> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return { ok: false, error: "Informe os dias das Classes A, B e C" };
  const source = value as Record<string, unknown>;
  const parsed: Partial<Record<PdvClass, number>> = {};
  for (const pdvClass of PDV_CLASSES) {
    const days = source[pdvClass];
    if (typeof days !== "number" || !Number.isInteger(days) || days < MIN_FREQUENCY_DAYS || days > MAX_FREQUENCY_DAYS) {
      return { ok: false, error: `Classe ${pdvClass}: informe um número inteiro de dias entre ${MIN_FREQUENCY_DAYS} e ${MAX_FREQUENCY_DAYS}` };
    }
    parsed[pdvClass] = days;
  }
  return { ok: true, value: { A: parsed.A as number, B: parsed.B as number, C: parsed.C as number } };
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function dayNumber(value: string): number {
  if (!DATE_PATTERN.test(value)) throw new Error(`Data inválida: ${value}`);
  const [year, month, day] = value.split("-").map(Number);
  const time = Date.UTC(year, month - 1, day);
  if (!Number.isFinite(time)) throw new Error(`Data inválida: ${value}`);
  return Math.round(time / 86_400_000);
}

export function addDays(value: string, days: number): string {
  return new Date((dayNumber(value) + days) * 86_400_000).toISOString().slice(0, 10);
}

/** O maior de dois dias; null não vence. */
function latest(a: string | null, b: string | null): string | null {
  if (a === null) return b;
  if (b === null) return a;
  return a >= b ? a : b;
}

export function evaluatePdvFrequency(input: FrequencyInput): FrequencyResult {
  const pdvClass = normalizePdvClass(input.pdvClass);
  const limit = input.settings[pdvClass];
  const neverVisited = input.lastCompletedDate === null;
  // Sem Visita, a contagem parte do cadastro; com ou sem Visita, uma reativação mais nova reinicia a contagem.
  const anchorDate = latest(input.lastCompletedDate ?? input.createdDate, input.activatedDate) as string;
  const daysSince = Math.max(0, dayNumber(input.today) - dayNumber(anchorDate));
  const overdueDays = Math.max(0, daysSince - limit);
  const status: FrequencyStatus = daysSince > limit ? "overdue" : daysSince === limit ? "due" : "ok";
  return { pdvClass, limit, lastCompletedDate: input.lastCompletedDate, neverVisited, anchorDate, daysSince, overdueDays, dueDate: addDays(anchorDate, limit), status };
}

/** Do mais atrasado ao menos atrasado; empate pelos dias desde a última Visita e depois pelo nome. Não muta a entrada. */
export function sortByOverdue<T extends { overdueDays: number; daysSince: number; name?: string }>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => b.overdueDays - a.overdueDays || b.daysSince - a.daysSince || (a.name ?? "").localeCompare(b.name ?? "", "pt-BR"));
}
