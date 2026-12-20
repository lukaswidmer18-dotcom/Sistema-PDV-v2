/**
 * Fila local de fotos (outbox): a foto fica guardada no aparelho até o servidor confirmar o recebimento, para que
 * queda de sinal, aba fechada ou sessão expirada não percam a foto. Também guarda a última visão da Visita
 * (checklist e fotos já enviadas) para a tela abrir sem rede.
 *
 * `OutboxStore` é a interface; `QueueOutboxStore` roda em cima da fila única (IndexedDB no navegador, memória quando o
 * aparelho não tem IndexedDB: a foto então vive só enquanto a aba estiver aberta, e a tela avisa) e `MemoryOutboxStore`
 * serve a testes do envio.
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
  put(entry: OutboxEntry): Promise<void>;
  list(visitId: string): Promise<OutboxEntry[]>;
  remove(clientId: string): Promise<void>;
  putSnapshot(snapshot: VisitPhotosSnapshot): Promise<void>;
  getSnapshot(visitId: string): Promise<VisitPhotosSnapshot | null>;
  /** Avisa quando a fila muda por outro caminho (outro envio, outra tela). Só a fila durável avisa. */
  subscribe?(listener: () => void): () => void;
}

/** Fachada primeiro (libera o resto da Visita no servidor), depois a ordem em que as fotos foram tiradas. */
export function sortForUpload(entries: readonly OutboxEntry[]): OutboxEntry[] {
  return entries.slice().sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "facade" ? -1 : 1;
    return a.createdAt.localeCompare(b.createdAt) || a.clientId.localeCompare(b.clientId);
  });
}

export class MemoryOutboxStore implements OutboxStore {
  readonly persistent = false;
  private readonly entries = new Map<string, OutboxEntry>();
  private readonly snapshots = new Map<string, VisitPhotosSnapshot>();

  async put(entry: OutboxEntry): Promise<void> { this.entries.set(entry.clientId, entry); }
  async list(visitId: string): Promise<OutboxEntry[]> { return sortForUpload([...this.entries.values()].filter((entry) => entry.visitId === visitId)); }
  async remove(clientId: string): Promise<void> { this.entries.delete(clientId); }
  async putSnapshot(snapshot: VisitPhotosSnapshot): Promise<void> { this.snapshots.set(snapshot.visit.id, snapshot); }
  async getSnapshot(visitId: string): Promise<VisitPhotosSnapshot | null> { return this.snapshots.get(visitId) ?? null; }
}

/**
 * A fila de fotos em cima da fila única (`offline-queue-store.ts`): o registro da foto (metadados e hash) é um item da fila e
 * os bytes ficam em armazenamento próprio ligado a ele. Foto confirmada pelo servidor sai do aparelho (`remove`).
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
    const state = entry.permanent ? "rejected" : "saved";
    const { records } = await this.queue.load();
    const existing = records.find((record) => record.id === entry.clientId && record.kind === "photo");
    // Tentativa que falhou: só o registro muda; os bytes já estão gravados e conferidos.
    if (existing) { await this.queue.update(existing.id, { state, attempts: entry.attempts, error: entry.lastError }); return; }
    // Foto que já foi tentada e não está mais na fila saiu dela enquanto esta tentativa rodava (outro envio a confirmou): não a recoloca.
    if (entry.attempts > 0) return;
    await this.queue.add({
      id: entry.clientId, visitId: entry.visitId, kind: "photo", label: entry.kind === "facade" ? "Foto · Fachada" : "Foto · Checklist",
      payload: { photoKind: entry.kind, checklistItemId: entry.checklistItemId, sha256: entry.sha256, byteSize: entry.byteSize, capturedAtClient: entry.capturedAtClient },
      blob: entry.bytes, state, attempts: entry.attempts, ...(entry.lastError ? { error: entry.lastError } : {}),
    });
  }

  async list(visitId: string): Promise<OutboxEntry[]> {
    await this.whenReady();
    const { records } = await this.queue.load();
    const rows: OutboxEntry[] = [];
    for (const record of records) {
      if (record.kind !== "photo" || record.visitId !== visitId) continue;
      const { photoKind, checklistItemId, sha256, byteSize, capturedAtClient } = record.payload;
      // Registro sem bytes ou sem metadados legíveis não tem como subir: fica na fila, mas não entra na lista de envio.
      const bytes = await this.queue.blob(record.id);
      if (!bytes || !isPhotoKind(photoKind) || typeof sha256 !== "string" || typeof capturedAtClient !== "string") continue;
      rows.push({
        clientId: record.id, visitId: record.visitId, kind: photoKind, checklistItemId: typeof checklistItemId === "string" ? checklistItemId : null,
        bytes, sha256, byteSize: typeof byteSize === "number" ? byteSize : bytes.byteLength, capturedAtClient, createdAt: record.rawAt,
        attempts: record.attempts, lastError: record.error ?? null, permanent: record.state === "rejected",
      });
    }
    return sortForUpload(rows);
  }

  subscribe(listener: () => void): () => void { return this.queue.subscribe(listener); }
  async remove(clientId: string): Promise<void> { await this.whenReady(); await this.queue.remove(clientId); }
  async putSnapshot(snapshot: VisitPhotosSnapshot): Promise<void> { await this.whenReady(); await this.storage.putSnapshot(snapshot.visit.id, snapshot); }
  async getSnapshot(visitId: string): Promise<VisitPhotosSnapshot | null> { await this.whenReady(); return ((await this.storage.getSnapshot(visitId)) as VisitPhotosSnapshot | undefined) ?? null; }
}

export function newOutboxEntry(input: Pick<OutboxEntry, "clientId" | "visitId" | "kind" | "checklistItemId" | "bytes" | "sha256" | "byteSize" | "capturedAtClient">, now: Date = new Date()): OutboxEntry {
  return { ...input, createdAt: now.toISOString(), attempts: 0, lastError: null, permanent: false };
}
