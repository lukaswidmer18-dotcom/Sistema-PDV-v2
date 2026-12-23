/**
 * Regras puras da Justificativa de PDV não visitado (tickets 09 item 8, 12 item 9 e 29 item 11). O Worker e o app usam as mesmas,
 * para o formulário e o servidor nunca discordarem do mínimo de caracteres nem do prazo.
 */

export const JUSTIFICATION_TEXT_MIN = 10;
export const JUSTIFICATION_TEXT_MAX = 500;
export const JUSTIFICATION_NOTE_MAX = 500;
/** Dias depois da data da Rota em que o Promotor ainda pode justificar (a janela de Rotas passadas do pacote, ticket 08). */
export const JUSTIFICATION_DEADLINE_DAYS = 2;

export type JustificationState = "PENDING" | "APPROVED" | "REJECTED";
export const JUSTIFICATION_STATES: readonly JustificationState[] = ["PENDING", "APPROVED", "REJECTED"];

export const justificationStateLabel: Readonly<Record<JustificationState, string>> = {
  PENDING: "Pendente",
  APPROVED: "Aprovada",
  REJECTED: "Reprovada",
};

export function shiftIsoDate(isoDate: string, days: number): string {
  return new Date(Date.parse(`${isoDate}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

export type TextCheck = { ok: true; text: string } | { ok: false; error: string };

export function checkJustificationText(raw: unknown): TextCheck {
  if (typeof raw !== "string") return { ok: false, error: "Escreva o motivo da Justificativa" };
  const text = raw.trim();
  if (text.length < JUSTIFICATION_TEXT_MIN) return { ok: false, error: `Escreva pelo menos ${JUSTIFICATION_TEXT_MIN} caracteres` };
  if (text.length > JUSTIFICATION_TEXT_MAX) return { ok: false, error: `A Justificativa passa de ${JUSTIFICATION_TEXT_MAX} caracteres` };
  return { ok: true, text };
}

/** Nota opcional da decisão: vazia vira `null`. */
export function checkDecisionNote(raw: unknown): { ok: true; note: string | null } | { ok: false; error: string } {
  if (raw === undefined || raw === null) return { ok: true, note: null };
  if (typeof raw !== "string") return { ok: false, error: "A nota da decisão precisa ser texto" };
  const note = raw.trim();
  if (note.length > JUSTIFICATION_NOTE_MAX) return { ok: false, error: `A nota passa de ${JUSTIFICATION_NOTE_MAX} caracteres` };
  return { ok: true, note: note || null };
}

/** `future`: data depois de hoje (nunca justifica o que ainda não aconteceu). `expired`: passou do prazo. */
export function justificationWindow(today: string, routeDate: string): "open" | "future" | "expired" {
  if (routeDate > today) return "future";
  if (routeDate < shiftIsoDate(today, -JUSTIFICATION_DEADLINE_DAYS)) return "expired";
  return "open";
}

/** Último dia em que ainda dá para justificar a parada de uma Rota ("até 25/12"). */
export const justificationDeadline = (routeDate: string): string => shiftIsoDate(routeDate, JUSTIFICATION_DEADLINE_DAYS);
