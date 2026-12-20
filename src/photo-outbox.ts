/**
 * Fila local de fotos (outbox): a foto fica guardada no aparelho até o servidor confirmar o recebimento, para que
 * queda de sinal, aba fechada ou sessão expirada não percam a foto. Também guarda a última visão da Visita
 * (checklist e fotos já enviadas) para a tela abrir sem rede.
 *
 * `OutboxStore` é a interface; `QueueOutboxStore` roda em cima da fila única (IndexedDB no navegador, memória quando o
 * aparelho não tem IndexedDB: a foto então vive só enquanto a aba estiver aberta, e a tela avisa). Quem envia é o ciclo da fila
 * (`queue-sender.ts`): aqui a tela só guarda a foto, lê o que está esperando e descarta.
 */
import type { OfflineQueue, QueueStorage } from "./offline-queue-store";
import { isPhotoKind, type PhotoKind } from "./photo-domain";
import type { VisitPhotosSnapshot } from "./visit-photos-model";

export type OutboxEntry = {
  clientId: string;
  visitId: string;
  kind: PhotoKind;
  checklistItemId: string | null;
  bytes: ArrayBuffer;
  sha256: string;
  byteSize: number;
  capturedAtClient: string;
  createdAt: string;
  attempts: number;
  lastError: string | null;
  /** O servidor recusou de forma definitiva; só resta descartar e tirar outra foto. */
  permanent: boolean;
};

export interface OutboxStore {
  readonly persistent: boolean;
  /** Guarda uma foto nova (ainda sem registro no servidor) ao final da fila. */
  put(entry: OutboxEntry): Promise<void>;
  list(visitId: string): Promise<OutboxEntry[]>;
  /** Descarta a foto: tira da fila e do aparelho; se o servidor já registrou a foto, a fila ganha o pedido para ele a remover. */
  discard(clientId: string): Promise<void>;
  putSnapshot(snapshot: VisitPhotosSnapshot): Promise<void>;
  getSnapshot(visitId: string): Promise<VisitPhotosSnapshot | null>;
  /** Avisa quando a fila muda por outro caminho (outro envio, outra tela). Só a fila durável avisa. */
  subscribe?(listener: () => void): () => void;
}

/** Fachada primeiro, depois a ordem em que as fotos foram tiradas: a ordem em que a tela as mostra. */
export function sortForUpload(entries: readonly OutboxEntry[]): OutboxEntry[] {
  return entries.slice().sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "facade" ? -1 : 1;
    return a.createdAt.localeCompare(b.createdAt) || a.clientId.localeCompare(b.clientId);
  });
}

/**
 * A fila de fotos em cima da fila única (`offline-queue-store.ts`): o registro da foto (metadados e hash) é um item da fila e
 * os bytes ficam em armazenamento próprio ligado a ele. Foto cujos bytes o servidor recebeu sai do aparelho (o ciclo de envio a tira).
 */
export class QueueOutboxStore implements OutboxStore {
  private readonly queue: OfflineQueue;
  private readonly storage: QueueStorage;
  private readonly whenReady: () => Promise<unknown>;

  /** `whenReady` segura toda leitura e gravação até a conversão das caixas antigas terminar, para a tela não ver a fila pela metade. */
  constructor(queue: OfflineQueue, storage: QueueStorage, whenReady: () => Promise<unknown> = () => Promise.resolve()) {
    this.queue = queue;
    this.storage = storage;
    this.whenReady = whenReady;
  }

  get persistent(): boolean { return this.queue.persistent; }

  async put(entry: OutboxEntry): Promise<void> {
    await this.whenReady();
    await this.queue.add({
      id: entry.clientId, visitId: entry.visitId, kind: "photo", label: entry.kind === "facade" ? "Foto · Fachada" : "Foto · Checklist",
      payload: { photoKind: entry.kind, checklistItemId: entry.checklistItemId, sha256: entry.sha256, byteSize: entry.byteSize, capturedAtClient: entry.capturedAtClient },
      blob: entry.bytes,
    });
  }

  async list(visitId: string): Promise<OutboxEntry[]> {
    await this.whenReady();
    const { records } = await this.queue.load();
    const rows: OutboxEntry[] = [];
    for (const record of records) {
      if (record.kind !== "photo" || record.visitId !== visitId) continue;
      const { photoKind, checklistItemId, sha256, byteSize, capturedAtClient } = record.payload;
      // Registro sem metadados legíveis, ou sem bytes e ainda por enviar, não tem como subir: fica na fila, mas não entra na lista. A foto recusada
      // entra mesmo sem os bytes (o envio a recusa quando eles somem): sem isso a Visita acusaria falta da foto e a pessoa não acharia como descartá-la.
      const stored = await this.queue.blob(record.id);
      const rejected = record.state === "rejected";
      if ((!stored && !rejected) || !isPhotoKind(photoKind) || typeof sha256 !== "string" || typeof capturedAtClient !== "string") continue;
      const bytes = stored ?? new ArrayBuffer(0);
      rows.push({
        clientId: record.id, visitId: record.visitId, kind: photoKind, checklistItemId: typeof checklistItemId === "string" ? checklistItemId : null,
        bytes, sha256, byteSize: typeof byteSize === "number" ? byteSize : bytes.byteLength, capturedAtClient, createdAt: record.rawAt,
        attempts: record.attempts, lastError: record.error ?? null, permanent: rejected,
      });
    }
    return sortForUpload(rows);
  }

  subscribe(listener: () => void): () => void { return this.queue.subscribe(listener); }
  async discard(clientId: string): Promise<void> { await this.whenReady(); await this.queue.discard(clientId); }
  async putSnapshot(snapshot: VisitPhotosSnapshot): Promise<void> { await this.whenReady(); await this.storage.putSnapshot(snapshot.visit.id, snapshot); }
  async getSnapshot(visitId: string): Promise<VisitPhotosSnapshot | null> { await this.whenReady(); return ((await this.storage.getSnapshot(visitId)) as VisitPhotosSnapshot | undefined) ?? null; }
}

export function newOutboxEntry(input: Pick<OutboxEntry, "clientId" | "visitId" | "kind" | "checklistItemId" | "bytes" | "sha256" | "byteSize" | "capturedAtClient">, now: Date = new Date()): OutboxEntry {
  return { ...input, createdAt: now.toISOString(), attempts: 0, lastError: null, permanent: false };
}
