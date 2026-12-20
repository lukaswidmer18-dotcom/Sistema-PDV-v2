/**
 * Fila única em IndexedDB (spec fila-offline, tarefa 01). Só roda no navegador: a lógica está em `offline-queue.ts` e
 * `offline-queue-store.ts`, que os testes cobrem com `MemoryQueueStorage`. Esta parte só se prova em navegador real
 * (E2E da spec `infra-e-entrega` e teste em aparelho do ticket 17).
 *
 * Quatro lojas: `records` (um registro por fato), `blobs` (bytes das fotos, ligados ao registro pelo mesmo UUID),
 * `counters` (sequência por Visita e ordem por usuário, que só crescem) e `snapshots` (última visão da Visita, não é fila).
 */
import { MemoryQueueStorage, type QueueStorage } from "./offline-queue-store";
import type { QueueRecord } from "./offline-queue";

const DATABASE = "primor-queue";
const VERSION = 1;
const RECORDS = "records";
const BLOBS = "blobs";
const COUNTERS = "counters";
const SNAPSHOTS = "snapshots";

export class IndexedDbQueueStorage implements QueueStorage {
  readonly persistent = true;
  private connection: Promise<IDBDatabase> | null = null;

  private open(): Promise<IDBDatabase> {
    this.connection ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(DATABASE, VERSION);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(RECORDS)) database.createObjectStore(RECORDS, { keyPath: "id" }).createIndex("userId", "userId");
        if (!database.objectStoreNames.contains(BLOBS)) database.createObjectStore(BLOBS, { keyPath: "id" });
        if (!database.objectStoreNames.contains(COUNTERS)) database.createObjectStore(COUNTERS, { keyPath: "name" });
        if (!database.objectStoreNames.contains(SNAPSHOTS)) database.createObjectStore(SNAPSHOTS, { keyPath: "visitId" });
      };
      request.onsuccess = () => {
        const database = request.result;
        // Outra aba atualizando o banco, ou o navegador fechando a conexão: a próxima operação abre de novo.
        database.onversionchange = () => { database.close(); this.connection = null; };
        database.onclose = () => { this.connection = null; };
        resolve(database);
      };
      request.onerror = () => { this.connection = null; reject(request.error ?? new Error("Não foi possível abrir o armazenamento deste aparelho")); };
      request.onblocked = () => { this.connection = null; reject(new Error("Feche outra aba do Primor para atualizar o armazenamento deste aparelho")); };
    });
    return this.connection;
  }

  /** Uma transação; o resultado só vale depois de ela terminar (`oncomplete`), não quando o pedido responde. */
  private async run<T>(stores: string | string[], mode: IDBTransactionMode, work: (transaction: IDBTransaction, setResult: (value: T) => void) => void): Promise<T> {
    const database = await this.open();
    return new Promise<T>((resolve, reject) => {
      let result: T;
      // `strict`: a gravação só vale depois de o aparelho confirmar que foi para o disco (o navegador que não conhece a opção a ignora).
      const transaction = database.transaction(stores, mode, mode === "readwrite" ? { durability: "strict" } : undefined);
      work(transaction, (value) => { result = value; });
      transaction.oncomplete = () => resolve(result);
      transaction.onerror = () => reject(transaction.error ?? new Error("Não foi possível gravar neste aparelho"));
      transaction.onabort = () => reject(transaction.error ?? new Error("Gravação neste aparelho cancelada (o aparelho pode estar sem espaço)"));
    });
  }

  private read<T>(store: string, request: (objectStore: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    return this.run<T>(store, "readonly", (transaction, setResult) => {
      const pending = request(transaction.objectStore(store));
      pending.onsuccess = () => setResult(pending.result);
    });
  }

  private write(store: string, request: (objectStore: IDBObjectStore) => IDBRequest): Promise<void> {
    return this.run<void>(store, "readwrite", (transaction) => { request(transaction.objectStore(store)); });
  }

  getAll(userId: string): Promise<unknown[]> { return this.read<unknown[]>(RECORDS, (store) => store.index("userId").getAll(userId)); }
  get(id: string): Promise<unknown | undefined> { return this.read<unknown | undefined>(RECORDS, (store) => store.get(id)); }
  put(record: QueueRecord): Promise<void> { return this.write(RECORDS, (store) => store.put(record)); }
  remove(id: string): Promise<void> { return this.write(RECORDS, (store) => store.delete(id)); }

  putBlob(id: string, bytes: ArrayBuffer): Promise<void> { return this.write(BLOBS, (store) => store.put({ id, bytes })); }
  async getBlob(id: string): Promise<ArrayBuffer | undefined> {
    const row = await this.read<{ id: string; bytes: ArrayBuffer } | undefined>(BLOBS, (store) => store.get(id));
    return row?.bytes;
  }
  removeBlob(id: string): Promise<void> { return this.write(BLOBS, (store) => store.delete(id)); }

  nextCounter(name: string): Promise<number> {
    return this.run<number>(COUNTERS, "readwrite", (transaction, setResult) => {
      const store = transaction.objectStore(COUNTERS);
      const current = store.get(name);
      current.onsuccess = () => {
        const next = Number((current.result as { value?: number } | undefined)?.value ?? 0) + 1;
        store.put({ name, value: next });
        setResult(next);
      };
    });
  }

  putSnapshot(visitId: string, snapshot: unknown): Promise<void> { return this.write(SNAPSHOTS, (store) => store.put({ visitId, snapshot })); }
  async getSnapshot(visitId: string): Promise<unknown | undefined> {
    const row = await this.read<{ visitId: string; snapshot: unknown } | undefined>(SNAPSHOTS, (store) => store.get(visitId));
    return row?.snapshot;
  }
}

let shared: QueueStorage | undefined;
/**
 * O armazenamento da fila deste aparelho: IndexedDB quando existe, senão memória (a fila então só vive com a aba aberta e
 * a tela avisa). É um só por página para a fila de texto e a de fotos enxergarem as mesmas coisas.
 */
export function getQueueStorage(): QueueStorage {
  shared ??= typeof indexedDB !== "undefined" ? new IndexedDbQueueStorage() : new MemoryQueueStorage();
  return shared;
}
