import { describe, expect, it } from "vitest";
import { generateDeviceKeyPair, keyIdOf, parsePublicKey, signRecord, type DeviceKeyPair } from "../src/device-signature";
import type { BatchRecord } from "../src/queue-batch";
import { PREVIOUS_FORMAT_ACCEPTED_UNTIL, SIGNED_FORMAT_VERSION, UNSIGNED_ACCEPTED_UNTIL, judgeRecord, retiredCutoffIso, type DeviceView } from "../src/queue-signature";

const NOW = new Date("2026-12-22T12:00:00.000Z");
const base = (overrides: Partial<BatchRecord> = {}): BatchRecord => ({
  id: "6f1b6d3e-8a52-4d1f-9c4b-2a7e5c0d9f11", kind: "form-record", visitId: "visita-1", sequence: 1, formatVersion: SIGNED_FORMAT_VERSION,
  rawAt: "2026-12-22T11:00:00.000Z", correctedAt: "2026-12-22T11:00:02.000Z", payload: { kind: "validity" }, ...overrides,
});

async function device(overrides: Partial<DeviceView> = {}): Promise<{ view: DeviceView; pair: DeviceKeyPair; keyId: string }> {
  const pair = await generateDeviceKeyPair();
  const keyId = await keyIdOf(pair.publicKey);
  const parsed = (await parsePublicKey(pair.publicKey))!;
  return { pair, keyId, view: { keyId, key: parsed.key, retiredAt: null, deactivatedAt: null, requireSignature: false, ...overrides } };
}

const signed = async (record: BatchRecord, pair: DeviceKeyPair, keyId: string): Promise<BatchRecord> => ({ ...record, signature: await signRecord(pair.privateKey, keyId, { ...record, sequence: record.sequence ?? 0 }) });

describe("judgeRecord: Aparelho com chave", () => {
  it("aceita registro com assinatura válida", async () => {
    const { view, pair, keyId } = await device();
    expect(await judgeRecord(await signed(base(), pair, keyId), view, NOW)).toBeNull();
  });

  it("recusa assinatura adulterada, com código e motivo em português", async () => {
    const { view, pair, keyId } = await device();
    const record = await signed(base(), pair, keyId);
    const verdict = await judgeRecord({ ...record, payload: { kind: "validity", quantity: 99 } }, view, NOW);
    expect(verdict).toMatchObject({ id: record.id, outcome: "refused", code: "signature_invalid" });
    expect(verdict?.message).toMatch(/assinatura/i);
  });

  it("recusa assinatura de outro Aparelho", async () => {
    const mine = await device();
    const other = await generateDeviceKeyPair();
    const record = await signed(base(), other, mine.keyId);
    expect(await judgeRecord(record, mine.view, NOW)).toMatchObject({ outcome: "refused", code: "signature_invalid" });
  });

  it("recusa registro novo sem assinatura", async () => {
    const { view } = await device();
    expect(await judgeRecord(base(), view, NOW)).toMatchObject({ outcome: "refused", code: "signature_missing" });
  });

  it("aceita sem assinatura o formato antigo, só até o fim da transição declarada", async () => {
    const { view } = await device();
    const legacy = base({ formatVersion: SIGNED_FORMAT_VERSION - 1 });
    expect(await judgeRecord(legacy, view, new Date(Date.parse(UNSIGNED_ACCEPTED_UNTIL) - 1000))).toBeNull();
    // Passada a janela, a idade do formato é julgada antes da assinatura: o motivo útil ao Promotor é "atualize o aplicativo".
    expect(await judgeRecord(legacy, view, new Date(Date.parse(UNSIGNED_ACCEPTED_UNTIL) + 1000))).toMatchObject({ outcome: "retry_later", code: "format_too_old" });
  });

  it("registro do formato antigo que vem assinado é conferido como qualquer outro", async () => {
    const { view, pair, keyId } = await device();
    const legacy = await signed(base({ formatVersion: SIGNED_FORMAT_VERSION - 1 }), pair, keyId);
    expect(await judgeRecord(legacy, view, NOW)).toBeNull();
    expect(await judgeRecord({ ...legacy, visitId: "outra" }, view, NOW)).toMatchObject({ code: "signature_invalid" });
  });
});

describe("judgeRecord: Aparelho sem chave (vínculo anterior)", () => {
  it("aceita como antes, assinado ou não, porque o servidor não tem com o que conferir", async () => {
    const { pair, keyId } = await device();
    const view: DeviceView = { keyId: null, key: null, retiredAt: null, deactivatedAt: null, requireSignature: false };
    expect(await judgeRecord(base({ formatVersion: 1 }), view, NOW)).toBeNull();
    expect(await judgeRecord(await signed(base(), pair, keyId), view, NOW)).toBeNull();
  });
});

describe("judgeRecord: envio sem sessão exige assinatura em tudo", () => {
  it("recusa o registro do formato antigo sem assinatura, mesmo dentro da transição", async () => {
    const { view } = await device({ requireSignature: true });
    expect(await judgeRecord(base({ formatVersion: 1 }), view, NOW)).toMatchObject({ outcome: "refused", code: "signature_missing" });
  });
});

describe("judgeRecord: Aparelho substituído e usuário desativado, pelo instante do fato", () => {
  it("aceita o que aconteceu antes da Liberação e recusa o que aconteceu depois", async () => {
    const { view, pair, keyId } = await device({ retiredAt: "2026-12-22T11:30:00.000Z" });
    const before = await signed(base({ correctedAt: "2026-12-22T11:00:00.000Z" }), pair, keyId);
    const after = await signed(base({ id: "7f1b6d3e-8a52-4d1f-9c4b-2a7e5c0d9f11", correctedAt: "2026-12-22T11:45:00.000Z" }), pair, keyId);
    expect(await judgeRecord(before, view, NOW)).toBeNull();
    expect(await judgeRecord(after, view, NOW)).toMatchObject({ outcome: "refused", code: "device_replaced" });
  });

  it("usa o instante bruto quando o registro não tem instante corrigido", async () => {
    const { view, pair, keyId } = await device({ retiredAt: "2026-12-22T11:30:00.000Z" });
    const early = await signed(base({ correctedAt: null, rawAt: "2026-12-22T10:00:00.000Z" }), pair, keyId);
    const late = await signed(base({ correctedAt: null, rawAt: "2026-12-22T12:00:00.000Z" }), pair, keyId);
    expect(await judgeRecord(early, view, NOW)).toBeNull();
    expect(await judgeRecord(late, view, NOW)).toMatchObject({ code: "device_replaced" });
  });

  it("usuário desativado: aceita o que veio antes da desativação e recusa o resto com o motivo \"usuário desativado\"", async () => {
    const { view, pair, keyId } = await device({ deactivatedAt: "2026-12-22T11:30:00.000Z" });
    const before = await signed(base({ correctedAt: "2026-12-22T11:00:00.000Z" }), pair, keyId);
    const after = await signed(base({ correctedAt: "2026-12-22T11:45:00.000Z" }), pair, keyId);
    expect(await judgeRecord(before, view, NOW)).toBeNull();
    const verdict = await judgeRecord(after, view, NOW);
    expect(verdict).toMatchObject({ outcome: "refused", code: "user_deactivated" });
    expect(verdict?.message).toMatch(/usuário desativado/i);
  });

  it("a assinatura é conferida antes do instante: registro adulterado nunca passa por 'anterior à Liberação'", async () => {
    const { view, pair, keyId } = await device({ retiredAt: "2026-12-22T11:30:00.000Z" });
    const record = await signed(base({ correctedAt: "2026-12-22T11:45:00.000Z" }), pair, keyId);
    const forged = { ...record, correctedAt: "2026-12-22T11:00:00.000Z" };
    expect(await judgeRecord(forged, view, NOW)).toMatchObject({ code: "signature_invalid" });
  });
});

describe("retiredCutoffIso", () => {
  it("converte o instante do D1 (UTC, sem fuso) para ISO e devolve null para ausente ou inválido", () => {
    expect(retiredCutoffIso("2026-12-22 11:30:00")).toBe("2026-12-22T11:30:00.000Z");
    expect(retiredCutoffIso(null)).toBeNull();
    expect(retiredCutoffIso("lixo")).toBeNull();
  });
});

describe("judgeRecord: janela do formato anterior", () => {
  const unkeyed = (): DeviceView => ({ keyId: null, key: null, retiredAt: null, deactivatedAt: null, requireSignature: false });
  const before = new Date(Date.parse(PREVIOUS_FORMAT_ACCEPTED_UNTIL) - 1000);
  const after = new Date(Date.parse(PREVIOUS_FORMAT_ACCEPTED_UNTIL) + 1000);

  it("a janela do formato anterior termina junto com a transição sem assinatura", () => {
    expect(PREVIOUS_FORMAT_ACCEPTED_UNTIL).toBe(UNSIGNED_ACCEPTED_UNTIL);
  });

  it("antes do fim da janela o formato anterior passa, mesmo de Aparelho sem chave", async () => {
    expect(await judgeRecord(base({ formatVersion: 1 }), unkeyed(), before)).toBeNull();
  });

  it("depois do fim da janela o formato anterior espera (tente depois, nunca recusa definitiva), com motivo claro, com ou sem chave", async () => {
    const verdict = await judgeRecord(base({ formatVersion: 1 }), unkeyed(), after);
    expect(verdict).toMatchObject({ outcome: "retry_later", code: "format_too_old" });
    expect(verdict && "message" in verdict ? verdict.message : "").toMatch(/atualize o aplicativo/i);
    const { view } = await device();
    expect(await judgeRecord(base({ formatVersion: 1 }), view, after)).toMatchObject({ outcome: "retry_later", code: "format_too_old" });
  });

  it("o formato atual nunca é recusado por idade", async () => {
    expect(await judgeRecord(base(), unkeyed(), after)).toBeNull();
  });
});
