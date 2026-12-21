/**
 * Idade do pacote e regras de começar a Jornada sem conexão (spec fila-offline, tarefa 04). Lógica pura: o app mostra "Rota de dd/mm às hh:mm"
 * e usa `canStartJourney` para dizer, antes de tentar, se o pacote que está no aparelho ainda serve. A Jornada e a Visita que já estão em
 * andamento seguem com o pacote vencido; só iniciar outra Jornada sem rede depende dele.
 */
import type { QueueRecord } from "./offline-queue";
import { localDateInTimeZone } from "./visit-domain";

/** Pacote baixado há mais que isto não deixa iniciar Jornada sem conexão (2 dias, valor inicial a medir no ticket 17). */
export const PACKAGE_MAX_AGE_MS = 2 * 24 * 3_600_000;

/** "Rota de dd/mm às hh:mm" no fuso da Região; vazio se o instante não for legível. */
export function packageAgeLabel(generatedAt: string, timeZone: string): string {
  const instant = Date.parse(generatedAt);
  if (Number.isNaN(instant)) return "";
  const parts = new Intl.DateTimeFormat("pt-BR", { timeZone, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(instant);
  const part = (type: string) => parts.find((entry) => entry.type === type)?.value ?? "";
  return `Rota de ${part("day")}/${part("month")} às ${part("hour")}:${part("minute")}`;
}

export type JourneyStartInput = {
  online: boolean;
  /** Quando o pacote que está no aparelho foi baixado; `null` sem pacote salvo. */
  packageGeneratedAt: string | null;
  hasTodayRoute: boolean;
  /** O pacote marca hoje como "dia sem Rota". */
  dayOff?: boolean;
  now: Date;
  timeZone: string;
};
export type JourneyStartDecision = { allowed: boolean; reason: string };

/** Com conexão o servidor decide. Sem conexão: precisa de pacote de até 2 dias com a Rota de hoje (ou dia sem Rota). */
export function canStartJourney(input: JourneyStartInput): JourneyStartDecision {
  if (input.online) return { allowed: true, reason: "" };
  if (!input.packageGeneratedAt || Number.isNaN(Date.parse(input.packageGeneratedAt))) {
    return { allowed: false, reason: "Sem conexão e sem Rota salva neste aparelho. Conecte-se à internet para iniciar a Jornada." };
  }
  const age = input.now.getTime() - Date.parse(input.packageGeneratedAt);
  if (age > PACKAGE_MAX_AGE_MS) {
    return { allowed: false, reason: `${packageAgeLabel(input.packageGeneratedAt, input.timeZone)} é antiga demais para iniciar a Jornada sem conexão. Conecte-se à internet para atualizar.` };
  }
  if (!input.hasTodayRoute && !input.dayOff) {
    return { allowed: false, reason: "A Rota salva neste aparelho não tem a de hoje. Conecte-se à internet para atualizar e iniciar a Jornada." };
  }
  return { allowed: true, reason: "" };
}

/** Quantos registros que o envio ainda vai mandar (salvos ou em envio) foram feitos antes de hoje (dia local da Região). Recusados e "com problema" não entram: o envio não os reenvia. */
export function pendingFromEarlierDays(records: readonly QueueRecord[], today: string, timeZone: string): number {
  let count = 0;
  for (const record of records) {
    if (record.state !== "saved" && record.state !== "sending") continue;
    const day = localDateInTimeZone(record.correctedAt ?? record.rawAt, timeZone);
    if (day && day < today) count += 1;
  }
  return count;
}

export function previousDaysNotice(count: number): string {
  if (count <= 0) return "";
  const what = count === 1 ? "1 envio de dias anteriores" : `${count} envios de dias anteriores`;
  return `Você tem ${what} ainda não enviado${count === 1 ? "" : "s"}. Tentando enviar antes de iniciar a Jornada; se não der, a Jornada começa assim mesmo.`;
}
