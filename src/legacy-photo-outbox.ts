/**
 * Leitura da caixa antiga de fotos (IndexedDB `primor-photo-outbox`), só para a conversão para a fila única
 * (`offline-queue-migration.ts`). Sai do código quando nenhum aparelho em campo tiver mais a caixa antiga.
 *
 * Abrir um banco que não existe o cria vazio; aqui a criação é abortada de propósito para não deixar um banco novo
 * em aparelhos que nunca tiveram fotos na caixa antiga.
 */
import type { LegacyPhotoSource } from "./offline-queue-migration";
import type { OutboxEntry } from "./photo-outbox";
import type { VisitPhotosSnapshot } from "./visit-photos-model";

const DATABASE = "primor-photo-outbox";
const PHOTOS = "photos";
const SNAPSHOTS = "snapshots";

/** `null` só quando o banco antigo não existe (a criação abortada de propósito acaba em `AbortError`); outro erro é falha de leitura. */
function openExisting(): Promise<IDBDatabase | null> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => { request.transaction?.abort(); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = (event) => {
      event.preventDefault();
      if (request.error?.name === "AbortError") resolve(null);
      else reject(request.error ?? new Error("Não foi possível abrir a caixa antiga de fotos"));
    };
    request.onblocked = () => reject(new Error("A caixa antiga de fotos está em uso por outra aba do Primor"));
  });
}

function transact<T>(database: IDBDatabase, store: string, mode: IDBTransactionMode, work: (objectStore: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const transaction = database.transaction(store, mode);
    const request = work(transaction.objectStore(store));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onerror = () => reject(transaction.error ?? new Error("Não foi possível ler a caixa antiga de fotos"));
    transaction.onabort = () => reject(transaction.error ?? new Error("Leitura da caixa antiga de fotos cancelada"));
  });
}

/** Um cursor devolve uma foto por vez: os bytes de cada uma são descartados logo, sem juntar a caixa inteira na memória. */
function listMeta(database: IDBDatabase): Promise<unknown[]> {
  return new Promise<unknown[]>((resolve, reject) => {
    const transaction = database.transaction(PHOTOS, "readonly");
    const metas: unknown[] = [];
    const cursor = transaction.objectStore(PHOTOS).openCursor();
    cursor.onsuccess = () => {
      const position = cursor.result;
      if (!position) return;
      const value: unknown = position.value;
      metas.push(typeof value === "object" && value !== null ? (({ bytes: _bytes, ...meta }) => meta)(value as Record<string, unknown>) : value);
      position.continue();
    };
    transaction.oncomplete = () => resolve(metas);
    transaction.onerror = () => reject(transaction.error ?? new Error("Não foi possível ler a caixa antiga de fotos"));
    transaction.onabort = () => reject(transaction.error ?? new Error("Leitura da caixa antiga de fotos cancelada"));
  });
}

/** `null` quando o aparelho não tem IndexedDB ou nunca teve a caixa antiga de fotos. Rejeita se a caixa existe mas não abriu. */
export async function openLegacyPhotoSource(): Promise<LegacyPhotoSource | null> {
  if (typeof indexedDB === "undefined") return null;
  const database = await openExisting();
  if (!database) return null;
  if (!database.objectStoreNames.contains(PHOTOS)) { database.close(); return null; }
  return {
    listPhotoMeta: () => listMeta(database),
    readPhotoBytes: async (clientId) => {
      const row = await transact<Pick<OutboxEntry, "bytes"> | undefined>(database, PHOTOS, "readonly", (store) => store.get(clientId));
      return row?.bytes;
    },
    removePhoto: async (clientId) => { await transact(database, PHOTOS, "readwrite", (store) => store.delete(clientId)); },
    listSnapshots: async () => {
      if (!database.objectStoreNames.contains(SNAPSHOTS)) return [];
      const rows = await transact<{ visitId: string; snapshot: VisitPhotosSnapshot }[]>(database, SNAPSHOTS, "readonly", (store) => store.getAll());
      return rows.map((row) => row.snapshot);
    },
    removeSnapshot: async (visitId) => { await transact(database, SNAPSHOTS, "readwrite", (store) => store.delete(visitId)); },
    // Esvaziada, a caixa antiga é apagada; com sobra (item que não passou), fica como está para a próxima abertura.
    finish: async () => {
      const photos = await transact<number>(database, PHOTOS, "readonly", (store) => store.count());
      const snapshots = database.objectStoreNames.contains(SNAPSHOTS) ? await transact<number>(database, SNAPSHOTS, "readonly", (store) => store.count()) : 0;
      database.close();
      if (photos === 0 && snapshots === 0) indexedDB.deleteDatabase(DATABASE);
    },
  };
}
