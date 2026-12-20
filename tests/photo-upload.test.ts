import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../src/api-client";
import { ENCODE_STEPS, PhotoCaptureError, encodeWithinBudget, isStaleCameraFile } from "../src/photo-capture";
import { MemoryOutboxStore, newOutboxEntry, sortForUpload, type OutboxEntry } from "../src/photo-outbox";
import { OFFLINE_MESSAGE, SESSION_MESSAGE, buildUploadForm, classifyUploadError, flushOutbox, uploadPhoto, type SendRequest } from "../src/photo-upload";

const VISIT = "11111111-1111-4111-8111-111111111111";
const ITEM = "22222222-2222-4222-8222-222222222222";

function entry(clientId: string, over: Partial<OutboxEntry> = {}): OutboxEntry {
  return { ...newOutboxEntry({ clientId, visitId: VISIT, kind: "checklist", checklistItemId: ITEM, bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]).buffer, sha256: "a".repeat(64), byteSize: 4, capturedAtClient: "2026-12-12T12:00:00.000Z" }, new Date("2026-12-12T12:00:01.000Z")), ...over };
}

function serverPhoto(clientId: string) {
  return { id: `p-${clientId}`, kind: "checklist" as const, checklistItemId: ITEM, byteSize: 4, sha256: "a".repeat(64), capturedAt: "2026-12-12T12:00:02.000Z", createdAt: "2026-12-12T12:00:02.000Z", clientId };
}

const okSend: SendRequest = async <T,>(_url: string, init?: RequestInit) => {
  const clientId = String((init?.body as FormData).get("clientId"));
  return { photo: serverPhoto(clientId), replay: false } as T;
};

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

  it("para o envio de todas as fotos quando o Aparelho está barrado, e nenhuma vira recusada", async () => {
    const store = new MemoryOutboxStore();
    await store.put(entry("a", { createdAt: "2026-12-12T12:00:01.000Z" }));
    await store.put(entry("b", { createdAt: "2026-12-12T12:00:02.000Z" }));
    const send = vi.fn(async () => { throw new ApiError("Peça a Liberação.", 403, [], "device_not_authorized"); });
    expect(await flushOutbox(store, VISIT, send as unknown as SendRequest)).toEqual({ sent: 0, failed: 1, stoppedBy: "device" });
    expect(send).toHaveBeenCalledTimes(1);
    expect((await store.list(VISIT)).map((item) => item.permanent)).toEqual([false, false]);
  });

  it("trata armazenamento cheio (507) e erro do servidor como tentar de novo", () => {
    expect(classifyUploadError(new ApiError("Cheio", 507, [], "storage_full"))).toMatchObject({ status: "retry", reason: "storage_full", message: "Cheio" });
    expect(classifyUploadError(new ApiError("Falhou", 503))).toMatchObject({ status: "retry", reason: "server" });
    expect(classifyUploadError(new ApiError("Fachada", 409, [], "facade_required"))).toMatchObject({ status: "retry", reason: "server" });
  });

  it("trata recusa definitiva do servidor como descartar", () => {
    expect(classifyUploadError(new ApiError("Grande", 413, [], "too_large"))).toEqual({ status: "rejected", message: "Grande", code: "too_large" });
    expect(classifyUploadError(new ApiError("Máximo", 409, [], "max_photos"))).toMatchObject({ status: "rejected", code: "max_photos" });
    expect(classifyUploadError(new ApiError("Encerrada", 409, [], "visit_closed"))).toMatchObject({ status: "rejected" });
    expect(classifyUploadError(new ApiError("Não é JPEG", 422, [], "not_jpeg"))).toMatchObject({ status: "rejected" });
  });
});

describe("uploadPhoto", () => {
  it("envia multipart com os campos que o servidor espera", async () => {
    const send = vi.fn(okSend);
    const outcome = await uploadPhoto(entry("c1"), send as SendRequest);
    expect(outcome).toMatchObject({ status: "sent", replay: false });
    const [url, init] = send.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`/api/visits/${VISIT}/photos`);
    expect(init.method).toBe("POST");
    const form = init.body as FormData;
    expect(form.get("kind")).toBe("checklist");
    expect(form.get("checklistItemId")).toBe(ITEM);
    expect(form.get("clientId")).toBe("c1");
    expect(form.get("sha256")).toBe("a".repeat(64));
    expect(form.get("capturedAt")).toBe("2026-12-12T12:00:00.000Z");
    const file = form.get("photo") as File;
    expect(file.type).toBe("image/jpeg");
    expect(file.size).toBe(4);
  });

  it("não manda checklistItemId na foto da fachada", () => {
    const form = buildUploadForm(entry("c2", { kind: "facade", checklistItemId: null }));
    expect(form.get("kind")).toBe("facade");
    expect(form.has("checklistItemId")).toBe(false);
  });
});

describe("flushOutbox", () => {
  it("envia a fachada primeiro e tira da fila o que o servidor confirmou", async () => {
    const store = new MemoryOutboxStore();
    await store.put(entry("item-1", { createdAt: "2026-12-12T12:00:01.000Z" }));
    await store.put(entry("facade", { kind: "facade", checklistItemId: null, createdAt: "2026-12-12T12:00:05.000Z" }));
    const order: string[] = [];
    const summary = await flushOutbox(store, VISIT, okSend, { onSent: (sent) => order.push(sent.clientId) });
    expect(order).toEqual(["facade", "item-1"]);
    expect(summary).toEqual({ sent: 2, failed: 0, stoppedBy: null });
    expect(await store.list(VISIT)).toEqual([]);
  });

  it("para na primeira falha de rede e mantém todas as fotos na fila", async () => {
    const store = new MemoryOutboxStore();
    await store.put(entry("a", { createdAt: "2026-12-12T12:00:01.000Z" }));
    await store.put(entry("b", { createdAt: "2026-12-12T12:00:02.000Z" }));
    const send = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    const summary = await flushOutbox(store, VISIT, send as SendRequest);
    expect(send).toHaveBeenCalledTimes(1);
    expect(summary).toEqual({ sent: 0, failed: 1, stoppedBy: "offline" });
    const left = await store.list(VISIT);
    expect(left.map((item) => item.clientId)).toEqual(["a", "b"]);
    expect(left[0]).toMatchObject({ attempts: 1, lastError: OFFLINE_MESSAGE, permanent: false });
  });

  it("marca como definitiva a foto recusada e segue com as outras", async () => {
    const store = new MemoryOutboxStore();
    await store.put(entry("ruim", { createdAt: "2026-12-12T12:00:01.000Z" }));
    await store.put(entry("boa", { createdAt: "2026-12-12T12:00:02.000Z" }));
    const send = vi.fn(async (_url: string, init?: RequestInit) => {
      if ((init?.body as FormData).get("clientId") === "ruim") throw new ApiError("Este item aceita no máximo 1 foto.", 409, [], "max_photos");
      return { photo: serverPhoto("boa"), replay: false };
    });
    const summary = await flushOutbox(store, VISIT, send as unknown as SendRequest);
    expect(summary).toEqual({ sent: 1, failed: 1, stoppedBy: null });
    const left = await store.list(VISIT);
    expect(left).toHaveLength(1);
    expect(left[0]).toMatchObject({ clientId: "ruim", permanent: true, lastError: "Este item aceita no máximo 1 foto." });
    // Rodada seguinte não reenvia a recusada.
    const second = vi.fn(okSend);
    await flushOutbox(store, VISIT, second as SendRequest);
    expect(second).not.toHaveBeenCalled();
  });

  it("dois envios ao mesmo tempo da mesma Visita não mandam a mesma foto duas vezes", async () => {
    const store = new MemoryOutboxStore();
    await store.put(entry("a", { createdAt: "2026-12-12T12:00:01.000Z" }));
    await store.put(entry("b", { createdAt: "2026-12-12T12:00:02.000Z" }));
    const uploads: string[] = [];
    const slowSend = (async (_url: string, init?: RequestInit) => {
      const clientId = (init?.body as FormData).get("clientId") as string;
      uploads.push(clientId);
      await new Promise((resolve) => setTimeout(resolve, 5));
      return { photo: serverPhoto(clientId), replay: false };
    }) as SendRequest;
    const [first, second] = await Promise.all([flushOutbox(store, VISIT, slowSend), flushOutbox(store, VISIT, slowSend)]);
    expect(uploads).toEqual(["a", "b"]);
    expect(first.sent + second.sent).toBe(2);
    expect(await store.list(VISIT)).toEqual([]);
  });

  it("Visitas diferentes continuam enviando em paralelo", async () => {
    const store = new MemoryOutboxStore();
    const other = "33333333-3333-4333-8333-333333333333";
    await store.put(entry("a"));
    await store.put(entry("b", { visitId: other }));
    let running = 0;
    let peak = 0;
    const send = (async (_url: string, init?: RequestInit) => {
      running += 1; peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running -= 1;
      return { photo: serverPhoto((init?.body as FormData).get("clientId") as string), replay: false };
    }) as SendRequest;
    await Promise.all([flushOutbox(store, VISIT, send), flushOutbox(store, other, send)]);
    expect(peak).toBe(2);
  });

  it("não mistura fotos de outra Visita", async () => {
    const store = new MemoryOutboxStore();
    await store.put(entry("minha"));
    await store.put(entry("alheia", { visitId: "33333333-3333-4333-8333-333333333333" }));
    expect((await store.list(VISIT)).map((item) => item.clientId)).toEqual(["minha"]);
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
