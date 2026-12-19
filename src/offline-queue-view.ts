/**
 * Ponte entre a fila única e o envio de hoje (tarefa 01 da spec fila-offline): as telas e o reenvio de `pending-sync.ts`
 * ainda falam em `PendingItem`; aqui o registro da fila vira esse item e o resultado do reenvio volta para a fila.
 * Some quando o envio novo (tarefa 02) passar a ler a fila direto.
 */
import { orderQueue, type QueueKind, type QueueRecord, type QueueState } from "./offline-queue";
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

export type ResendChanges = { remove: string[]; update: { id: string; state: QueueState; attempts: number; error: string }[] };

/** O que o reenvio mudou: o que sumiu do resultado foi enviado; o que ganhou tentativa, motivo ou recusa é atualizado. */
export function diffResend(before: readonly PendingItem[], after: readonly PendingItem[]): ResendChanges {
  const remaining = new Map(after.map((item) => [item.id, item]));
  const changes: ResendChanges = { remove: [], update: [] };
  for (const item of before) {
    const next = remaining.get(item.id);
    if (!next) { changes.remove.push(item.id); continue; }
    if (next.attempts === item.attempts && next.error === item.error && Boolean(next.rejected) === Boolean(item.rejected)) continue;
    changes.update.push({ id: item.id, state: next.rejected ? "rejected" : "saved", attempts: next.attempts, error: next.error ?? "" });
  }
  return changes;
}
