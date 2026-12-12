/**
 * Fila local de fotos (outbox): a foto fica guardada no aparelho até o servidor confirmar o recebimento, para que
 * queda de sinal, aba fechada ou sessão expirada não percam a foto. Também guarda a última visão da Visita
 * (checklist e fotos já enviadas) para a tela abrir sem rede.
 *
 * `OutboxStore` é a interface; `IndexedDbOutboxStore` roda no navegador e `MemoryOutboxStore` nos testes e quando o
 * aparelho não tem IndexedDB (a foto então vive só enquanto a aba estiver aberta, e a tela avisa).
 */
import type { PhotoKind } from "./photo-domain";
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

const DATABASE = "primor-photo-outbox";
const PHOTOS = "photos";
const SNAPSHOTS = "snapshots";

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(PHOTOS)) database.createObjectStore(PHOTOS, { keyPath: "clientId" }).createIndex("visitId", "visitId");
      if (!database.objectStoreNames.contains(SNAPSHOTS)) database.createObjectStore(SNAPSHOTS, { keyPath: "visitId" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Não foi possível abrir o armazenamento de fotos deste aparelho"));
    request.onblocked = () => reject(new Error("Feche outra aba do Primor para atualizar o armazenamento de fotos"));
  });
}

async function withStore<T>(storeName: string, mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await openDatabase();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(storeName, mode);
      const request = work(transaction.objectStore(storeName));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error ?? new Error("Não foi possível gravar a foto neste aparelho"));
      transaction.onabort = () => reject(transaction.error ?? new Error("Gravação da foto neste aparelho cancelada (o aparelho pode estar sem espaço)"));
    });
  } finally {
    database.close();
  }
}

export class IndexedDbOutboxStore implements OutboxStore {
  readonly persistent = true;

  async put(entry: OutboxEntry): Promise<void> { await withStore(PHOTOS, "readwrite", (store) => store.put(entry)); }
  async list(visitId: string): Promise<OutboxEntry[]> {
    const rows = await withStore<OutboxEntry[]>(PHOTOS, "readonly", (store) => store.index("visitId").getAll(visitId));
    return sortForUpload(rows);
  }
  async remove(clientId: string): Promise<void> { await withStore(PHOTOS, "readwrite", (store) => store.delete(clientId)); }
  async putSnapshot(snapshot: VisitPhotosSnapshot): Promise<void> { await withStore(SNAPSHOTS, "readwrite", (store) => store.put({ visitId: snapshot.visit.id, snapshot })); }
  async getSnapshot(visitId: string): Promise<VisitPhotosSnapshot | null> {
    const row = await withStore<{ visitId: string; snapshot: VisitPhotosSnapshot } | undefined>(SNAPSHOTS, "readonly", (store) => store.get(visitId));
    return row?.snapshot ?? null;
  }
}

/** IndexedDB quando existe; senão memória. */
export function createOutboxStore(): OutboxStore {
  return typeof indexedDB !== "undefined" ? new IndexedDbOutboxStore() : new MemoryOutboxStore();
}

export function newOutboxEntry(input: Pick<OutboxEntry, "clientId" | "visitId" | "kind" | "checklistItemId" | "bytes" | "sha256" | "byteSize" | "capturedAtClient">, now: Date = new Date()): OutboxEntry {
  return { ...input, createdAt: now.toISOString(), attempts: 0, lastError: null, permanent: false };
}
