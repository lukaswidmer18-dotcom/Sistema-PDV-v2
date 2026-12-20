/**
 * Ponte entre a fila única e as telas do Promotor (tarefa 01 da spec fila-offline): as telas ainda falam em `PendingItem`; aqui o
 * registro da fila vira esse item. O envio (`queue-sender.ts`) lê a fila direto e não passa por aqui.
 */
import { orderQueue, type QueueKind, type QueueRecord } from "./offline-queue";
import type { AddInput } from "./offline-queue-store";
import type { PendingItem, PendingKind } from "./promoter-drafts";

const TEXT_KINDS: readonly QueueKind[] = ["form-record", "checklist-answer", "finish", "incomplete"];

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

export type QueuedPhoto = { id: string; visitId: string; label: string; rejected: boolean; error?: string };

/** As fotos ainda não confirmadas, na ordem da fila; as recusadas ficam marcadas para a pessoa decidir descartar. */
export function pendingPhotos(records: readonly QueueRecord[]): QueuedPhoto[] {
  return orderQueue(records.filter((record) => record.kind === "photo" && record.state !== "confirmed")).map((record) => ({
    id: record.id, visitId: record.visitId, label: record.label, rejected: record.state === "rejected", ...(record.error ? { error: record.error } : {}),
  }));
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
