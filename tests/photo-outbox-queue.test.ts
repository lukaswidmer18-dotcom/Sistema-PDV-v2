import { describe, expect, it } from "vitest";
import { MemoryQueueStorage, OfflineQueue } from "../src/offline-queue-store";
import { countToSend } from "../src/offline-queue";
import { newOutboxEntry, QueueOutboxStore, type OutboxEntry } from "../src/photo-outbox";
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

  it("lê da fila o que o envio gravou: tentativas, último erro e se o servidor recusou de vez", async () => {
    const { store, queue } = setup();
    await store.put(entry());
    await queue.update("p1", { attempts: 2, error: "Sem conexão" });
    expect((await store.list("v1"))[0]).toMatchObject({ attempts: 2, lastError: "Sem conexão", permanent: false });
    await queue.update("p1", { state: "rejected", error: "Formato inválido" });
    expect((await store.list("v1"))[0]).toMatchObject({ lastError: "Formato inválido", permanent: true });
  });

  it("descartar foto que o servidor recusou a tira do aparelho, com os bytes e sem pedido de remoção", async () => {
    const { store, queue } = setup();
    await store.put(entry());
    await queue.update("p1", { state: "rejected", error: "Tire primeiro a foto da fachada." });
    await store.discard("p1");
    expect(await store.list("v1")).toEqual([]);
    expect((await queue.load()).records).toEqual([]);
    expect(await queue.blob("p1")).toBeUndefined();
  });

  it("descartar foto salva tira a foto e os bytes do aparelho, e deixa o pedido de remoção: o registro pode ter chegado sem a resposta chegar", async () => {
    const { store, queue } = setup();
    await store.put(entry());
    await store.discard("p1");
    expect(await store.list("v1")).toEqual([]);
    expect(await queue.blob("p1")).toBeUndefined();
    expect((await queue.load()).records).toEqual([expect.objectContaining({ kind: "remove", payload: { targetId: "p1", targetKind: "photo" } })]);
  });

  it("foto recusada porque os bytes sumiram do aparelho continua na lista, sem bytes, para a pessoa descartar", async () => {
    const { store, queue, storage } = setup();
    await store.put(entry());
    await queue.update("p1", { registered: true, state: "rejected", error: "Os bytes desta foto não estão mais neste aparelho. Descarte a foto e tire outra." });
    await storage.removeBlob("p1");
    const [read] = await store.list("v1");
    expect(read).toMatchObject({ clientId: "p1", permanent: true, lastError: expect.stringContaining("Descarte a foto") });
    expect(read.bytes.byteLength).toBe(0);
  });

  it("foto salva sem os bytes (que não é recusada) não entra na lista: não há o que mostrar nem enviar", async () => {
    const { store, storage } = setup();
    await store.put(entry());
    await storage.removeBlob("p1");
    expect(await store.list("v1")).toEqual([]);
  });

  it("descartar foto que o servidor já registrou tira a foto e os bytes do aparelho e deixa o pedido de remoção na fila", async () => {
    const { store, queue } = setup();
    await store.put(entry());
    await queue.update("p1", { registered: true });
    await store.discard("p1");
    expect(await store.list("v1")).toEqual([]);
    expect(await queue.blob("p1")).toBeUndefined();
    expect((await queue.load()).records).toEqual([expect.objectContaining({ kind: "remove", visitId: "v1", payload: { targetId: "p1", targetKind: "photo" } })]);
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
