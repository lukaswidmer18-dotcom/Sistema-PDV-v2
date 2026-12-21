/**
 * IndexedDB real da chave do Aparelho (spec fila-offline, tarefa 03). Só se prova em navegador (E2E e aparelho do ticket 17);
 * a lógica de criar, guardar e conferir a chave está em `device-key-store.ts`, coberta com `MemoryDeviceKeyStorage`.
 */
import type { DeviceKeyStorage, StoredDeviceKey } from "./device-key-store";

const DATABASE = "primor-device-key";
const STORE = "keys";
const ROW = "device";

type Row = StoredDeviceKey & { id: string };

export class IndexedDbDeviceKeyStorage implements DeviceKeyStorage {
  private connection: Promise<IDBDatabase> | null = null;

  private open(): Promise<IDBDatabase> {
    this.connection ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(DATABASE, 1);
      request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE, { keyPath: "id" }); };
      request.onsuccess = () => {
        const database = request.result;
        database.onversionchange = () => { database.close(); this.connection = null; };
        database.onclose = () => { this.connection = null; };
        resolve(database);
      };
      request.onerror = () => { this.connection = null; reject(request.error ?? new Error("Não foi possível abrir o armazenamento da chave do Aparelho")); };
      request.onblocked = () => { this.connection = null; reject(new Error("Feche outra aba do Primor para atualizar o armazenamento da chave")); };
    });
    return this.connection;
  }

  private transact<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore, setResult: (value: T) => void) => void): Promise<T> {
    return this.open().then((database) => new Promise<T>((resolve, reject) => {
      let result: T;
      const transaction = database.transaction(STORE, mode, mode === "readwrite" ? { durability: "strict" } : undefined);
      work(transaction.objectStore(STORE), (value) => { result = value; });
      transaction.oncomplete = () => resolve(result);
      transaction.onerror = () => reject(transaction.error ?? new Error("Não foi possível gravar a chave do Aparelho"));
      transaction.onabort = () => reject(transaction.error ?? new Error("Gravação da chave do Aparelho cancelada"));
    }));
  }

  read(): Promise<StoredDeviceKey | null> {
    return this.transact<StoredDeviceKey | null>("readonly", (store, setResult) => {
      const request = store.get(ROW);
      request.onsuccess = () => setResult(readRow(request.result));
    });
  }

  addIfAbsent(key: StoredDeviceKey): Promise<StoredDeviceKey> {
    // Ler e gravar na mesma transação: outra aba não consegue gravar entre as duas.
    return this.transact<StoredDeviceKey>("readwrite", (store, setResult) => {
      const request = store.get(ROW);
      request.onsuccess = () => {
        const existing = readRow(request.result);
        if (existing) { setResult(existing); return; }
        store.add({ id: ROW, ...key } satisfies Row);
        setResult(key);
      };
    });
  }
}

function readRow(value: unknown): StoredDeviceKey | null {
  if (typeof value !== "object" || value === null) return null;
  const { privateKey, publicKey, keyId } = value as Partial<StoredDeviceKey>;
  return privateKey && publicKey && typeof keyId === "string" ? { privateKey, publicKey, keyId } : null;
}

/** O armazenamento da chave deste aparelho: IndexedDB quando existe; sem ele não há como guardar a chave e o app segue sem assinar. */
export function getDeviceKeyStorage(): DeviceKeyStorage | null {
  return typeof indexedDB === "undefined" ? null : new IndexedDbDeviceKeyStorage();
}
