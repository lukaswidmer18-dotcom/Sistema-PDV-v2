/**
 * Guarda a chave do Aparelho (spec fila-offline, tarefa 03). O par ECDSA P-256 é gerado uma vez, na instalação, com a chave privada não
 * exportável, e vive no IndexedDB do PWA: `CryptoKey` não exportável sobrevive ao armazenamento estruturado sem nunca virar bytes legíveis.
 * Limpar os dados do site, reinstalar ou trocar de navegador apaga a chave, e o servidor passa a tratar o Aparelho como "não reconhecido"
 * (exige Liberação do Admin). O IndexedDB real vive em `device-key-idb.ts` e só se prova em navegador (E2E e aparelho do ticket 17); a lógica abaixo roda com `MemoryDeviceKeyStorage`.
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
