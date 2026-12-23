/**
 * Ponte entre a fila única e as telas do Promotor (tarefa 01 da spec fila-offline): as telas ainda falam em `PendingItem`; aqui o
 * registro da fila vira esse item. O envio (`queue-sender.ts`) lê a fila direto e não passa por aqui.
 */
import { orderQueue, type QueueKind, type QueueRecord } from "./offline-queue";
import type { AddInput } from "./offline-queue-store";
import type { PendingItem, PendingKind } from "./promoter-drafts";

const TEXT_KINDS: readonly QueueKind[] = ["journey-start", "journey-finish", "visit-start", "form-record", "checklist-answer", "finish", "incomplete", "stop-justification"];

export function toPendingItem(record: QueueRecord): PendingItem | null {
  if (!TEXT_KINDS.includes(record.kind)) return null;
  return {
    id: record.id, kind: record.kind as PendingKind, visitId: record.visitId, createdAt: record.rawAt, label: record.label,
    payload: record.payload, attempts: record.attempts,
    ...(record.error ? { error: record.error } : {}),
    ...(record.state === "rejected" ? { rejected: true } : {}),
    ...(record.state === "problem" ? { problem: true } : {}),
  };
}

/** Os itens de texto ainda não confirmados, na ordem da fila. */
export function pendingItems(records: readonly QueueRecord[]): PendingItem[] {
  return orderQueue(records.filter((record) => record.state !== "confirmed")).flatMap((record) => toPendingItem(record) ?? []);
}

/** `registered`: o servidor já tem o registro da foto e faltam só os bytes. */
export type QueuedPhoto = { id: string; visitId: string; label: string; rejected: boolean; registered: boolean; problem: boolean; error?: string };

/** As fotos ainda não confirmadas, na ordem da fila; as recusadas ficam marcadas para a pessoa decidir descartar. */
export function pendingPhotos(records: readonly QueueRecord[]): QueuedPhoto[] {
  return orderQueue(records.filter((record) => record.kind === "photo" && record.state !== "confirmed")).map((record) => ({
    id: record.id, visitId: record.visitId, label: record.label, rejected: record.state === "rejected", registered: record.registered === true,
    problem: record.state === "problem",
    ...(record.error ? { error: record.error } : {}),
  }));
}

/** Pedido de remoção ainda não confirmado (nasce ao descartar o que o servidor pode já ter recebido); aparece na tela Envios para o chip bater com a lista. */
export type QueuedRemoval = { id: string; visitId: string; label: string; rejected: boolean; problem: boolean; error?: string };

export function pendingRemovals(records: readonly QueueRecord[]): QueuedRemoval[] {
  return orderQueue(records.filter((record) => record.kind === "remove" && record.state !== "confirmed")).map((record) => ({
    id: record.id, visitId: record.visitId, label: record.label, rejected: record.state === "rejected", problem: record.state === "problem",
    ...(record.error ? { error: record.error } : {}),
  }));
}

/** Fotos da Visita que ainda vão ao servidor (guardadas no aparelho e não recusadas): o "N fotos a chegar" de uma Visita encerrada. */
export const photosArriving = (photos: readonly QueuedPhoto[], visitId: string): number => photos.filter((photo) => photo.visitId === visitId && !photo.rejected).length;

/**
 * Encerrando direto pela rede, o servidor confere as respostas do Checklist e os registros das fotos: o que ainda está só no aparelho precisa
 * chegar antes. Foto com o registro aceito (faltam só os bytes) não precisa: o servidor encerra pelos registros.
 */
export function hasFactsToSendBeforeFinish(items: readonly PendingItem[], photos: readonly QueuedPhoto[], visitId: string): boolean {
  const answers = items.some((item) => item.visitId === visitId && item.kind === "checklist-answer" && !item.rejected && !item.problem);
  return answers || photos.some((photo) => photo.visitId === visitId && !photo.rejected && !photo.registered);
}

/** O aviso depois de encerrar a Visita; com fotos ainda a caminho, diz quantas. `base` é o começo da frase, sem o ponto final. */
export function finishedMessage(arriving: number, base = "Visita finalizada"): string {
  if (arriving <= 0) return `${base}.`;
  return `${base}, com ${arriving} ${arriving === 1 ? "foto" : "fotos"} a chegar ao servidor.`;
}

export type EnqueueInput = {
  /** UUID do fato (o identificador do envio, quando o item o tem). Sem ele, a fila gera um. */
  id?: string;
  kind: PendingKind;
  visitId: string;
  label: string;
  payload: Record<string, unknown>;
  error?: string;
};

export function toAddInput(input: EnqueueInput): AddInput {
  return {
    ...(input.id ? { id: input.id } : {}), visitId: input.visitId, kind: input.kind, label: input.label, payload: input.payload,
    ...(input.error ? { error: input.error } : {}),
  };
}
