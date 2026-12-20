import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../src/api-client";
import { ENCODE_STEPS, PhotoCaptureError, encodeWithinBudget, isStaleCameraFile } from "../src/photo-capture";
import { newOutboxEntry, sortForUpload, type OutboxEntry } from "../src/photo-outbox";
import { OFFLINE_MESSAGE, SESSION_MESSAGE, classifyUploadError, uploadPhotoBytes, type SendRequest } from "../src/photo-upload";

const VISIT = "11111111-1111-4111-8111-111111111111";
const ITEM = "22222222-2222-4222-8222-222222222222";

function entry(clientId: string, over: Partial<OutboxEntry> = {}): OutboxEntry {
  return { ...newOutboxEntry({ clientId, visitId: VISIT, kind: "checklist", checklistItemId: ITEM, bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]).buffer, sha256: "a".repeat(64), byteSize: 4, capturedAtClient: "2026-12-12T12:00:00.000Z" }, new Date("2026-12-12T12:00:01.000Z")), ...over };
}

describe("classifyUploadError", () => {
  it("trata falha de rede como tentar de novo", () => {
    expect(classifyUploadError(new TypeError("Failed to fetch"))).toEqual({ status: "retry", reason: "offline", message: OFFLINE_MESSAGE });
  });

  it("trata 401 como sessão expirada, sem perder a foto", () => {
    expect(classifyUploadError(new ApiError("Sessão", 401))).toEqual({ status: "retry", reason: "session", message: SESSION_MESSAGE });
  });

  it("Aparelho barrado (403 com código de Aparelho) espera a Liberação com a foto guardada, em vez de recusar de vez", () => {
    for (const code of ["device_sync_only", "device_not_authorized", "password_change_required", "mfa_setup_required"]) {
      expect(classifyUploadError(new ApiError("Peça a Liberação.", 403, [], code))).toEqual({ status: "retry", reason: "device", message: "Peça a Liberação." });
    }
    // Um 403 que não é do Aparelho continua sendo recusa definitiva.
    expect(classifyUploadError(new ApiError("Sem acesso", 403, [], "forbidden"))).toMatchObject({ status: "rejected", code: "forbidden" });
  });

  it("trata armazenamento cheio (507) e erro do servidor como tentar de novo", () => {
    expect(classifyUploadError(new ApiError("Cheio", 507, [], "storage_full"))).toMatchObject({ status: "retry", reason: "storage_full", message: "Cheio" });
    expect(classifyUploadError(new ApiError("Falhou", 503))).toMatchObject({ status: "retry", reason: "server" });
    // Bytes que chegaram diferentes do que o registro diz (cortados no caminho): os mesmos bytes, mandados de novo, podem chegar inteiros.
    expect(classifyUploadError(new ApiError("Tamanho", 422, [], "size_mismatch"))).toMatchObject({ status: "retry", reason: "server" });
    expect(classifyUploadError(new ApiError("Hash", 422, [], "hash_mismatch"))).toMatchObject({ status: "retry", reason: "server" });
  });

  it("trata recusa definitiva do servidor como descartar", () => {
    expect(classifyUploadError(new ApiError("Grande", 413, [], "too_large"))).toEqual({ status: "rejected", message: "Grande", code: "too_large" });
    expect(classifyUploadError(new ApiError("Máximo", 409, [], "max_photos"))).toMatchObject({ status: "rejected", code: "max_photos" });
    expect(classifyUploadError(new ApiError("Encerrada", 409, [], "visit_closed"))).toMatchObject({ status: "rejected" });
    expect(classifyUploadError(new ApiError("Não é JPEG", 422, [], "not_jpeg"))).toMatchObject({ status: "rejected" });
    // O servidor não tem (mais) o registro desta foto: não há para onde mandar os bytes.
    expect(classifyUploadError(new ApiError("Foto não encontrada ou já removida.", 404, [], "photo_not_found"))).toMatchObject({ status: "rejected", code: "photo_not_found" });
  });
});

describe("uploadPhotoBytes (bytes de uma foto já registrada)", () => {
  const photo = { visitId: VISIT, clientId: "c1", bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]).buffer };

  it("manda os bytes crus (JPEG) por PUT na rota da foto, com espera longa de envio", async () => {
    const send = vi.fn(async () => ({ photo: { id: "p" }, replay: false }));
    expect(await uploadPhotoBytes(photo, send as unknown as SendRequest)).toEqual({ status: "sent", replay: false });
    const [url, init] = send.mock.calls[0] as unknown as [string, RequestInit & { timeoutMs?: number }];
    expect(url).toBe(`/api/visits/${VISIT}/photos/c1/bytes`);
    expect(init.method).toBe("PUT");
    expect(new Headers(init.headers).get("Content-Type")).toBe("image/jpeg");
    expect(init.body).toBe(photo.bytes);
    expect(init.timeoutMs).toBeGreaterThanOrEqual(60_000);
  });

  it("diz quando o servidor já tinha os bytes (resposta repetida)", async () => {
    const send = (async () => ({ photo: { id: "p" }, replay: true })) as unknown as SendRequest;
    expect(await uploadPhotoBytes(photo, send)).toEqual({ status: "sent", replay: true });
  });

  it("traduz a falha com as mesmas regras do envio de fotos: rede, sessão, recusa de vez", async () => {
    const failing = (error: unknown) => (async () => { throw error; }) as unknown as SendRequest;
    expect(await uploadPhotoBytes(photo, failing(new TypeError("Failed to fetch")))).toEqual({ status: "retry", reason: "offline", message: OFFLINE_MESSAGE });
    expect(await uploadPhotoBytes(photo, failing(new ApiError("Sessão", 401)))).toMatchObject({ status: "retry", reason: "session" });
    expect(await uploadPhotoBytes(photo, failing(new ApiError("Grande", 413, [], "too_large")))).toMatchObject({ status: "rejected", code: "too_large" });
  });

  it("o identificador da foto e da Visita vão codificados no caminho", async () => {
    const send = vi.fn(async () => ({}));
    await uploadPhotoBytes({ ...photo, clientId: "a/b" }, send as unknown as SendRequest);
    expect((send.mock.calls[0] as unknown as [string])[0]).toBe(`/api/visits/${VISIT}/photos/a%2Fb/bytes`);
  });
});

describe("sortForUpload", () => {
  it("coloca a fachada antes e respeita a ordem de captura", () => {
    const sorted = sortForUpload([entry("b", { createdAt: "2026-12-12T12:00:02.000Z" }), entry("a", { createdAt: "2026-12-12T12:00:01.000Z" }), entry("f", { kind: "facade", checklistItemId: null, createdAt: "2026-12-12T12:09:00.000Z" })]);
    expect(sorted.map((item) => item.clientId)).toEqual(["f", "a", "b"]);
  });
});

describe("captura", () => {
  it("tenta a melhor qualidade primeiro e para quando cabe no alvo", async () => {
    const sizes = [900_000, 450_000, 300_000];
    const encode = vi.fn(async () => new Uint8Array(sizes.shift() ?? 1));
    const result = await encodeWithinBudget(encode);
    expect(result.bytes.length).toBe(450_000);
    expect(encode).toHaveBeenCalledTimes(2);
    expect(result.step).toEqual(ENCODE_STEPS[1]);
  });

  it("aceita a menor versão se nenhuma chegar ao alvo mas todas cabem no limite do servidor", async () => {
    const sizes = [1_300_000, 1_200_000, 1_100_000, 1_000_000, 900_000];
    const result = await encodeWithinBudget(async () => new Uint8Array(sizes.shift() ?? 1));
    expect(result.bytes.length).toBe(900_000);
  });

  it("recusa a foto que nem na menor escala cabe no limite", async () => {
    const error = await encodeWithinBudget(async () => new Uint8Array(1_500_000)).catch((cause: unknown) => cause);
    expect(error).toBeInstanceOf(PhotoCaptureError);
    expect(error).toMatchObject({ code: "too_large" });
  });

  it("reconhece arquivo antigo (galeria) e tolera aparelho que não informa a data", () => {
    const now = Date.parse("2026-12-12T12:00:00Z");
    expect(isStaleCameraFile(now - 30_000, now)).toBe(false);
    expect(isStaleCameraFile(now - 3 * 3_600_000, now)).toBe(true);
    expect(isStaleCameraFile(0, now)).toBe(false);
    expect(isStaleCameraFile(now + 60_000, now)).toBe(false);
  });
});
