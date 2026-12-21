import { describe, expect, it } from "vitest";
import { ApiError } from "../src/api-client";
import { MemoryDeviceKeyStorage, loadOrCreateDeviceKey, type DeviceKeyStorage, type StoredDeviceKey } from "../src/device-key-store";
import { DeviceKeyMismatchError, SigningUnavailableError, createDeviceSigner, signableOf, type DeviceRequestFn } from "../src/device-signer";
import { parsePublicKey, verifyRecord } from "../src/device-signature";
import { buildRecord } from "../src/offline-queue";

const record = (overrides: Partial<Parameters<typeof buildRecord>[0]> = {}) => buildRecord({
  id: "6f1b6d3e-8a52-4d1f-9c4b-2a7e5c0d9f11", userId: "u1", visitId: "v1", kind: "form-record", label: "Validade", payload: { kind: "validity", quantity: 2 },
  sequence: 4, order: 1, now: new Date("2026-12-22T12:00:00.000Z"), offset: { offsetMs: 2000, measuredAt: "2026-12-22T11:59:00.000Z" }, ...overrides,
});

describe("loadOrCreateDeviceKey: a chave nasce uma vez e fica", () => {
  it("cria na primeira vez, guarda e devolve a mesma chave nas seguintes", async () => {
    const storage = new MemoryDeviceKeyStorage();
    const first = await loadOrCreateDeviceKey(storage);
    const second = await loadOrCreateDeviceKey(storage);
    expect(second.keyId).toBe(first.keyId);
    expect(first.privateKey.extractable).toBe(false);
    expect(first.publicKey).toMatchObject({ kty: "EC", crv: "P-256" });
  });

  it("duas criações ao mesmo tempo terminam com a mesma chave", async () => {
    const storage = new MemoryDeviceKeyStorage();
    const [a, b] = await Promise.all([loadOrCreateDeviceKey(storage), loadOrCreateDeviceKey(storage)]);
    expect(a.keyId).toBe(b.keyId);
  });

  it("falha se a gravação não pôde ser conferida por leitura, em vez de usar uma chave que seria perdida", async () => {
    const lossy: DeviceKeyStorage = { read: async () => null, addIfAbsent: async (key: StoredDeviceKey) => key };
    await expect(loadOrCreateDeviceKey(lossy)).rejects.toThrow(/não ficou guardada/);
  });
});

describe("createDeviceSigner", () => {
  it("assina o registro com a chave do Aparelho e a assinatura confere com a chave pública, cobrindo o número do fato e o formato", async () => {
    const storage = new MemoryDeviceKeyStorage();
    const signer = createDeviceSigner(storage);
    const item = record();
    const [wire] = await signer.sign([item]);
    expect(wire).toMatchObject({ id: item.id, kind: "form-record", visitId: "v1", sequence: 4, formatVersion: item.formatVersion, correctedAt: item.correctedAt, payload: item.payload });
    const stored = (await storage.read())!;
    const parsed = (await parsePublicKey(stored.publicKey))!;
    expect(await verifyRecord(parsed.key, stored.keyId, signableOf(item), wire.signature)).toBe(true);
    expect(await verifyRecord(parsed.key, stored.keyId, { ...signableOf(item), sequence: 5 }, wire.signature)).toBe(false);
    expect(await signer.keyId()).toBe(stored.keyId);
  });

  it("assina também o registro do formato antigo que já estava na fila, sem mudar o formato dele", async () => {
    const signer = createDeviceSigner(new MemoryDeviceKeyStorage());
    const legacy = { ...record(), formatVersion: 1 };
    const [wire] = await signer.sign([legacy]);
    expect(wire.formatVersion).toBe(1);
    expect(wire.signature).toBeTruthy();
  });

  it("sem conseguir usar a chave, não manda nada sem assinatura: lança SigningUnavailableError", async () => {
    const broken: DeviceKeyStorage = { read: async () => { throw new Error("IndexedDB indisponível"); }, addIfAbsent: async (key) => key };
    await expect(createDeviceSigner(broken).sign([record()])).rejects.toBeInstanceOf(SigningUnavailableError);
  });

  it("registra a chave pública no servidor uma vez por abertura e nunca manda a privada", async () => {
    const signer = createDeviceSigner(new MemoryDeviceKeyStorage());
    const calls: Array<{ url: string; method: string; body: string }> = [];
    const request = (async (url: string, init?: RequestInit) => { calls.push({ url, method: String(init?.method), body: String(init?.body) }); return { ok: true }; }) as DeviceRequestFn;
    await signer.ensureRegistered(request);
    await signer.ensureRegistered(request);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ url: "/api/device/key", method: "PUT" });
    expect(Object.keys(JSON.parse(calls[0].body).publicKey).sort()).toEqual(["crv", "kty", "x", "y"]);
  });

  it("falha de rede ou de sessão no registro não é erro: tenta de novo no ciclo seguinte", async () => {
    const signer = createDeviceSigner(new MemoryDeviceKeyStorage());
    let attempts = 0;
    const request = (async () => { attempts += 1; if (attempts === 1) throw new ApiError("Sem conexão", { kind: "network" }); return { ok: true }; }) as DeviceRequestFn;
    await expect(signer.ensureRegistered(request)).resolves.toBeUndefined();
    await signer.ensureRegistered(request);
    expect(attempts).toBe(2);
  });

  it("o servidor já ter outra chave para este Aparelho vira DeviceKeyMismatchError", async () => {
    const signer = createDeviceSigner(new MemoryDeviceKeyStorage());
    const request = (async () => { throw new ApiError("Este Aparelho já tem outra chave registrada.", 409, [], "device_key_mismatch"); }) as DeviceRequestFn;
    await expect(signer.ensureRegistered(request)).rejects.toBeInstanceOf(DeviceKeyMismatchError);
  });
});
