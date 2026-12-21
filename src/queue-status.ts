/**
 * Tela "Envios" e limites de armazenamento (spec fila-offline, tarefa 05). Lógica pura: o que cada estado da fila diz ao Promotor,
 * se a Visita já chegou inteira ao servidor, quando foi o último envio e quanto espaço a fila ocupa no aparelho.
 * Os limites de espaço são constantes únicas: o ticket 17 mede em aparelho real e ajusta aqui.
 */
import type { QueueRecord, QueueState } from "./offline-queue";
import type { StorageLike } from "./promoter-drafts";
import { localDateInTimeZone } from "./visit-domain";

/** 1 MB, para os limites e para o texto (1024 x 1024 bytes). */
export const BYTES_PER_MB = 1024 * 1024;
/** Daqui para cima o app avisa que a fila está grande (valor inicial a medir no ticket 17). */
export const QUEUE_WARN_BYTES = 150 * BYTES_PER_MB;
/** Daqui para cima o app não deixa iniciar Visita nova; a que está em andamento continua (valor inicial a medir no ticket 17). */
export const QUEUE_BLOCK_BYTES = 300 * BYTES_PER_MB;

const textEncoder = new TextEncoder();

/**
 * Bytes que o registro ocupa no aparelho: o registro em si (JSON, em UTF-8) mais os bytes da foto guardados à parte.
 * Os bytes da foto vêm do tamanho medido quando ela foi guardada (`payload.byteSize`), porque lê-los do disco a cada tela custaria o próprio
 * armazenamento que se quer medir. Foto sem tamanho legível conta só o registro.
 */
export function recordBytes(record: QueueRecord): number {
  const own = textEncoder.encode(JSON.stringify(record)).length;
  const photo = record.kind === "photo" && typeof record.payload.byteSize === "number" && Number.isFinite(record.payload.byteSize) && record.payload.byteSize > 0 ? record.payload.byteSize : 0;
  return own + photo;
}

export const queueBytes = (records: readonly QueueRecord[]): number => records.reduce((total, record) => total + recordBytes(record), 0);

export type StorageLevel = "ok" | "warn" | "blocked";
export type StorageNotice = { level: StorageLevel; bytes: number; message: string };

/** "12,3 MB", com uma casa. */
export const formatMegabytes = (bytes: number): string => `${(Math.max(0, bytes) / BYTES_PER_MB).toFixed(1).replace(".", ",")} MB`;

export const storageLevel = (bytes: number): StorageLevel => (bytes >= QUEUE_BLOCK_BYTES ? "blocked" : bytes >= QUEUE_WARN_BYTES ? "warn" : "ok");

/** O aviso de espaço, com o que fazer. Abaixo do primeiro limite a mensagem é vazia. */
export function storageNotice(bytes: number): StorageNotice {
  const level = storageLevel(bytes);
  const warnMb = QUEUE_WARN_BYTES / BYTES_PER_MB;
  const blockMb = QUEUE_BLOCK_BYTES / BYTES_PER_MB;
  if (level === "blocked") {
    return { level, bytes, message: `A fila guardada neste aparelho chegou a ${formatMegabytes(bytes)} (limite de ${blockMb} MB). Não dá para iniciar nova Visita até enviar: conecte-se à internet e deixe o app aberto. Você continua registrando na Visita em andamento.` };
  }
  if (level === "warn") {
    return { level, bytes, message: `A fila guardada neste aparelho está com ${formatMegabytes(bytes)} (aviso a partir de ${warnMb} MB). Conecte-se à internet e deixe o app aberto para enviar; a partir de ${blockMb} MB não dá para iniciar nova Visita.` };
  }
  return { level, bytes, message: "" };
}

export type SendIcon = "clock" | "cloud" | "check" | "alert";

const STATE_INFO: Record<QueueState, { icon: SendIcon; text: string }> = {
  saved: { icon: "clock", text: "Salvo no aparelho" },
  sending: { icon: "cloud", text: "Enviando" },
  confirmed: { icon: "check", text: "Confirmado" },
  rejected: { icon: "alert", text: "Recusado pelo servidor" },
  problem: { icon: "alert", text: "Com problema, fora da fila" },
};

/** O ícone e o texto de cada estado do item na tela "Envios". */
export const sendStateInfo = (state: QueueState): { icon: SendIcon; text: string } => STATE_INFO[state];

/** Os itens e as fotos da tela carregam o estado em marcas; isto as devolve ao estado da fila. */
export function itemSendState(item: { rejected?: boolean; problem?: boolean; sending?: boolean }): QueueState {
  if (item.rejected) return "rejected";
  if (item.problem) return "problem";
  return item.sending ? "sending" : "saved";
}

const plural = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`;

export type VisitSendStatus = { sent: boolean; label: string };

type SendItem = { visitId: string; rejected?: boolean; problem?: boolean };

/**
 * A Visita só aparece como "Enviada" quando nenhum registro e nenhuma foto dela ficou no aparelho. Antes disso diz o que falta:
 * "N itens a enviar", "N fotos a chegar" e, para o que parou (recusado pelo servidor ou "com problema"), que o aviso espera na tela "Envios".
 */
export function visitSendStatus(items: readonly SendItem[], photos: readonly SendItem[], visitId: string): VisitSendStatus {
  const own = [...items, ...photos].filter((entry) => entry.visitId === visitId);
  const moving = (entry: SendItem) => !entry.rejected && !entry.problem;
  const toSend = items.filter((item) => item.visitId === visitId && moving(item)).length;
  const arriving = photos.filter((photo) => photo.visitId === visitId && moving(photo)).length;
  const refused = own.filter((entry) => entry.rejected).length;
  const problems = own.filter((entry) => !entry.rejected && entry.problem).length;
  const parts: string[] = [];
  if (toSend > 0) parts.push(`${plural(toSend, "item", "itens")} a enviar`);
  if (arriving > 0) parts.push(`${plural(arriving, "foto", "fotos")} a chegar`);
  if (refused > 0) parts.push(`${plural(refused, "recusado", "recusados")} (veja em Envios)`);
  if (problems > 0) parts.push(`${plural(problems, "com problema", "com problema")} (veja em Envios)`);
  return parts.length ? { sent: false, label: parts.join(" · ") } : { sent: true, label: "Enviada" };
}

/** Quantos registros o envio ainda vai mandar (salvos ou em envio): recusados e "com problema" ficam parados e não contam. */
export const countSendable = (records: readonly QueueRecord[]): number => records.filter((record) => record.state === "saved" || record.state === "sending").length;

/** "Último envio às hh:mm" (hoje) ou "Último envio em dd/mm às hh:mm", no fuso da Região; vazio se o instante não for legível. */
export function lastSendLabel(lastSentAt: string | null, now: Date, timeZone: string): string {
  if (!lastSentAt) return "";
  const instant = Date.parse(lastSentAt);
  if (Number.isNaN(instant)) return "";
  const parts = new Intl.DateTimeFormat("pt-BR", { timeZone, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(instant);
  const part = (type: string) => parts.find((entry) => entry.type === type)?.value ?? "";
  const time = `${part("hour")}:${part("minute")}`;
  const sameDay = localDateInTimeZone(new Date(instant).toISOString(), timeZone) === localDateInTimeZone(now.toISOString(), timeZone);
  return sameDay ? `Último envio às ${time}` : `Último envio em ${part("day")}/${part("month")} às ${time}`;
}

/** Depois de encerrar a Jornada com envios pendentes: quantos faltam e o que fazer. Não exige fila vazia. Vazio sem pendência. */
export function journeyEndPendingNotice(count: number): string {
  if (count <= 0) return "";
  return `Ainda há ${plural(count, "item", "itens")} a enviar. Abra o app com internet para ${count === 1 ? "ele chegar" : "eles chegarem"} ao servidor.`;
}

export const lastSendKey = (userId: string): string => `primor:last-send:v1:${userId}`;

/** O último envio que chegou ao servidor neste aparelho, guardado por usuário; `null` se nunca houve ou o dado não se lê. */
export function readLastSend(storage: StorageLike, userId: string): string | null {
  try {
    const value = storage.getItem(lastSendKey(userId));
    return value && !Number.isNaN(Date.parse(value)) ? value : null;
  } catch { return null; }
}

export function writeLastSend(storage: StorageLike, userId: string, at: Date): string {
  const value = at.toISOString();
  try { storage.setItem(lastSendKey(userId), value); } catch { /* sem onde lembrar: a tela só não mostra o horário depois de reabrir */ }
  return value;
}
