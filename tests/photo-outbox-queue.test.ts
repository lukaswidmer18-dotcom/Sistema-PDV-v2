import { describe, expect, it } from "vitest";
import { MemoryQueueStorage, OfflineQueue } from "../src/offline-queue-store";
import { countToSend } from "../src/offline-queue";
import { newOutboxEntry, QueueOutboxStore, type OutboxEntry } from "../src/photo-outbox";
import { flushOutbox } from "../src/photo-upload";
import type { VisitPhotosSnapshot } from "../src/visit-photos-model";

let clock = Date.parse("2026-12-19T12:00:00.000Z");
const setup = () => {
  const storage = new MemoryQueueStorage();
  const queue = new OfflineQueue({ storage, userId: "u1", now: () => new Date((clock += 1000)) });
  return { storage, queue, store: new QueueOutboxStore(queue, storage) };
};
const entry = (overrides: Partial<Parameters<typeof newOutboxEntry>[0]> = {}): OutboxEntry => newOutboxEntry({
  clientId: "p1", visitId: "v1", kind: "facade", checklistItemId: null, bytes: new Uint8Array([1, 2, 3]).buffer, sha256: "abc", byteSize: 3, capturedAtClient: "2026-12-19T12:00:00.000Z", ...overrides,
});

describe("QueueOutboxStore (fotos na fila única)", () => {
  it("guarda a foto na fila e devolve a mesma foto, com os bytes, na leitura", async () => {
    const { store } = setup();
    await store.put(entry());
    const [read] = await store.list("v1");
    expect(read).toMatchObject({ clientId: "p1", visitId: "v1", kind: "facade", checklistItemId: null, sha256: "abc", byteSize: 3, attempts: 0, lastError: null, permanent: false });
    expect(Array.from(new Uint8Array(read.bytes))).toEqual([1, 2, 3]);
  });

  it("a foto conta no 'N a enviar' junto com os demais registros", async () => {
    const { store, queue } = setup();
    await store.put(entry());
    await store.put(entry({ clientId: "p2", kind: "checklist", checklistItemId: "i1" }));
    expect(countToSend((await queue.load()).records)).toBe(2);
  });

  it("lista só as fotos da Visita pedida, com a fachada primeiro", async () => {
    const { store } = setup();
    await store.put(entry({ clientId: "a", kind: "checklist", checklistItemId: "i1" }));
    await store.put(entry({ clientId: "b", visitId: "v2" }));
    await store.put(entry({ clientId: "c", kind: "facade" }));
    expect((await store.list("v1")).map((photo) => photo.clientId)).toEqual(["c", "a"]);
  });

  it("registrar a falha de uma tentativa atualiza o registro sem regravar os bytes", async () => {
    let blobWrites = 0;
    class Counting extends MemoryQueueStorage { async putBlob(id: string, bytes: ArrayBuffer) { blobWrites += 1; await super.putBlob(id, bytes); } }
    const storage = new Counting();
    const queue = new OfflineQueue({ storage, userId: "u1" });
    const store = new QueueOutboxStore(queue, storage);
    const first = entry();
    await store.put(first);
    await store.put({ ...first, attempts: 1, lastError: "Sem conexão" });
    expect(blobWrites).toBe(1);
    expect((await store.list("v1"))[0]).toMatchObject({ attempts: 1, lastError: "Sem conexão", permanent: false });
  });

  it("recusa definitiva do servidor vira estado 'recusado' e continua guardada", async () => {
    const { store, queue } = setup();
    const first = entry();
    await store.put(first);
    await store.put({ ...first, attempts: 1, lastError: "Formato inválido", permanent: true });
    expect((await store.list("v1"))[0].permanent).toBe(true);
    expect((await queue.load()).records[0].state).toBe("rejected");
  });

  it("foto confirmada (removida) sai da fila e do aparelho", async () => {
    const { store, queue } = setup();
    await store.put(entry());
    await store.remove("p1");
    expect(await store.list("v1")).toEqual([]);
    expect((await queue.load()).records).toEqual([]);
    expect(await queue.blob("p1")).toBeUndefined();
  });

  it("guarda e devolve a última visão da Visita para abrir sem rede", async () => {
    const { store } = setup();
    const snapshot = { visit: { id: "v1", status: "IN_PROGRESS" }, checklist: null, photos: [], removedCount: 0 } as VisitPhotosSnapshot;
    expect(await store.getSnapshot("v1")).toBeNull();
    await store.putSnapshot(snapshot);
    expect(await store.getSnapshot("v1")).toEqual(snapshot);
  });

  it("se o aparelho não confirma a gravação, a foto não entra na fila e o erro explica", async () => {
    class Full extends MemoryQueueStorage { async put(): Promise<void> { throw new Error("cheio"); } }
    const storage = new Full();
    const store = new QueueOutboxStore(new OfflineQueue({ storage, userId: "u1" }), storage);
    await expect(store.put(entry())).rejects.toThrow(/neste aparelho/);
    expect(await store.list("v1")).toEqual([]);
  });

  it("o envio das fotos continua funcionando em cima da fila: enviada sai, falha de rede fica", async () => {
    const { store, queue } = setup();
    await store.put(entry({ clientId: "ok" }));
    await store.put(entry({ clientId: "falha", kind: "checklist", checklistItemId: "i1" }));
    const send = (async (_url: string, init?: RequestInit) => {
      const form = init?.body as FormData;
      if (form.get("clientId") === "falha") throw new TypeError("Failed to fetch");
      return { photo: { id: "srv1", kind: "facade", checklistItemId: null, capturedAt: "2026-12-19T12:00:00.000Z" } };
    }) as never;
    const summary = await flushOutbox(store, "v1", send);
    expect(summary).toMatchObject({ sent: 1, failed: 1 });
    expect((await queue.load()).records.map((record) => [record.id, record.state, record.attempts])).toEqual([["falha", "saved", 1]]);
  });

  it("informa se a fila é durável", () => {
    expect(setup().store.persistent).toBe(false);
  });

  it("espera a fila ficar pronta (conversão das caixas antigas) antes de ler ou gravar", async () => {
    const storage = new MemoryQueueStorage();
    const queue = new OfflineQueue({ storage, userId: "u1" });
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const store = new QueueOutboxStore(queue, storage, () => gate);
    // Uma foto vinda da caixa antiga entra na fila enquanto a tela já pergunta pelas fotos da Visita.
    const reading = store.list("v1");
    let settled = false;
    void reading.then(() => { settled = true; });
    await Promise.resolve();
    expect(settled).toBe(false);
    await queue.add({ id: "antiga", visitId: "v1", kind: "photo", label: "Foto · Fachada", payload: { photoKind: "facade", checklistItemId: null, sha256: "abc", byteSize: 3, capturedAtClient: "2026-12-19T12:00:00.000Z" }, blob: new Uint8Array([1, 2, 3]).buffer });
    release();
    expect((await reading).map((photo) => photo.clientId)).toEqual(["antiga"]);
  });

  it("registrar a falha de uma foto que acabou de ser confirmada e removida não a recoloca na fila", async () => {
    const { store, queue } = setup();
    const first = entry();
    await store.put(first);
    await store.remove("p1"); // outro envio da mesma foto já foi confirmado
    await store.put({ ...first, attempts: 1, lastError: "Visita já tem foto", permanent: true });
    expect(await store.list("v1")).toEqual([]);
    expect((await queue.load()).records).toEqual([]);
  });

  it("avisa quem olha as fotos quando a fila muda por outro caminho", async () => {
    const { store, queue } = setup();
    let notices = 0;
    const stop = store.subscribe(() => { notices += 1; });
    await store.put(entry());
    await queue.remove("p1");
    expect(notices).toBe(2);
    stop();
    await store.put(entry({ clientId: "p2" }));
    expect(notices).toBe(2);
  });
});
