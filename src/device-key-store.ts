/**
 * Guarda a chave do Aparelho (spec fila-offline, tarefa 03). O par ECDSA P-256 é gerado uma vez, na instalação, com a chave privada não
 * exportável, e vive no IndexedDB do PWA: `CryptoKey` não exportável sobrevive ao armazenamento estruturado sem nunca virar bytes legíveis.
 * Limpar os dados do site, reinstalar ou trocar de navegador apaga a chave, e o servidor passa a tratar o Aparelho como "não reconhecido"
 * (exige Liberação do Admin). Só o IndexedDB real se prova em navegador (E2E e aparelho do ticket 17); a lógica abaixo roda com `MemoryDeviceKeyStorage`.
 */
import { generateDeviceKeyPair, keyIdOf, type DeviceKeyPair, type PublicKeyJwk } from "./device-signature";

export type StoredDeviceKey = { privateKey: CryptoKey; publicKey: PublicKeyJwk; keyId: string };

export interface DeviceKeyStorage {
  read(): Promise<StoredDeviceKey | null>;
  /** Guarda a chave só se ainda não houver uma e devolve a que ficou: duas abas criando ao mesmo tempo terminam com a mesma chave. */
  addIfAbsent(key: StoredDeviceKey): Promise<StoredDeviceKey>;
}

export class MemoryDeviceKeyStorage implements DeviceKeyStorage {
  private stored: StoredDeviceKey | null = null;
  async read(): Promise<StoredDeviceKey | null> { return this.stored; }
  async addIfAbsent(key: StoredDeviceKey): Promise<StoredDeviceKey> { this.stored ??= key; return this.stored; }
}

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

/**
 * A chave do Aparelho: a que já está guardada, ou uma nova, gravada e conferida por leitura (o Safari já errou gravações de IndexedDB).
 * Lança se não conseguir guardar: uma chave que só existe na memória seria perdida no próximo uso e deixaria o Aparelho sem prova de quem é.
 */
export async function loadOrCreateDeviceKey(storage: DeviceKeyStorage, generate: () => Promise<DeviceKeyPair> = generateDeviceKeyPair): Promise<StoredDeviceKey> {
  const existing = await storage.read();
  if (existing) return existing;
  const pair = await generate();
  const stored = await storage.addIfAbsent({ privateKey: pair.privateKey, publicKey: pair.publicKey, keyId: await keyIdOf(pair.publicKey) });
  const confirmed = await storage.read();
  if (!confirmed || confirmed.keyId !== stored.keyId) throw new Error("A chave do Aparelho não ficou guardada neste aparelho");
  return confirmed;
}
