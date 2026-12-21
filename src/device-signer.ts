/**
 * Assinante do Aparelho (spec fila-offline, tarefa 03), lado do app: assina cada registro da fila com a chave do Aparelho na hora de enviar
 * e registra a chave pública no servidor, uma vez por abertura do app. Assinar no envio (e não ao guardar) cobre também os registros que já
 * estavam na fila antes de a chave existir: são assinados na primeira oportunidade, sem migração nem perda. A lógica de assinar está em
 * `device-signature.ts` e a guarda da chave em `device-key-store.ts`; este módulo só junta as duas com a rede.
 */
import { ApiError } from "./api-client";
import { signRecord, type SignableRecord } from "./device-signature";
import { loadOrCreateDeviceKey, type DeviceKeyStorage, type StoredDeviceKey } from "./device-key-store";
import type { QueueRecord } from "./offline-queue";
import { toWireRecord, type WireRecord } from "./queue-send-rules";

export type SignedWireRecord = WireRecord & { signature: string };
export type DeviceRequestFn = <T>(url: string, init?: RequestInit & { timeoutMs?: number }) => Promise<T>;

/** O servidor já tem outra chave para este Aparelho: a chave daqui não vale mais e só uma Liberação do Admin resolve. */
export class DeviceKeyMismatchError extends Error {
  constructor(message: string) { super(message); this.name = "DeviceKeyMismatchError"; }
}

/** Não foi possível ler ou criar a chave deste aparelho: o envio espera em vez de mandar registros sem assinatura. */
export class SigningUnavailableError extends Error {
  constructor(cause: unknown) { super("Não foi possível usar a chave deste Aparelho agora.", { cause }); this.name = "SigningUnavailableError"; }
}

export interface DeviceSigner {
  /** Os registros prontos para o envio, cada um com a assinatura da chave deste Aparelho. */
  sign(records: readonly QueueRecord[]): Promise<SignedWireRecord[]>;
  /** Identificador da chave, que o envio sem sessão manda para o servidor achar o Aparelho. */
  keyId(): Promise<string>;
  /** Registra a chave pública no vínculo, uma vez por abertura do app. Só `DeviceKeyMismatchError` sobe; qualquer outra falha é tentada de novo no próximo ciclo. */
  ensureRegistered(request: DeviceRequestFn): Promise<void>;
}

/** Os campos que a assinatura cobre, tirados do registro da fila. */
export function signableOf(record: QueueRecord): SignableRecord {
  return {
    id: record.id, kind: record.kind, visitId: record.visitId, sequence: record.sequence, formatVersion: record.formatVersion,
    rawAt: record.rawAt, correctedAt: record.correctedAt, payload: record.payload,
  };
}

export function createDeviceSigner(storage: DeviceKeyStorage): DeviceSigner {
  let loading: Promise<StoredDeviceKey> | null = null;
  let registered = false;

  const key = async (): Promise<StoredDeviceKey> => {
    loading ??= loadOrCreateDeviceKey(storage).catch((cause: unknown) => { loading = null; throw new SigningUnavailableError(cause); });
    return loading;
  };

  return {
    async sign(records) {
      const { privateKey, keyId } = await key();
      const signed: SignedWireRecord[] = [];
      for (const record of records) {
        try {
          signed.push({ ...toWireRecord(record), signature: await signRecord(privateKey, keyId, signableOf(record)) });
        } catch (cause) {
          throw new SigningUnavailableError(cause);
        }
      }
      return signed;
    },
    async keyId() { return (await key()).keyId; },
    async ensureRegistered(request) {
      if (registered) return;
      try {
        const { publicKey } = await key();
        await request("/api/device/key", { method: "PUT", body: JSON.stringify({ publicKey }) });
        registered = true;
      } catch (cause) {
        if (cause instanceof ApiError && cause.code === "device_key_mismatch") throw new DeviceKeyMismatchError(cause.message);
        // Sem rede, sessão restrita, Aparelho ainda sem vínculo: o servidor sem a chave aceita como antes, e o próximo ciclo tenta de novo.
      }
    },
  };
}
