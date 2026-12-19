import { describe, expect, it, vi } from "vitest";
import { MemoryQueueStorage, OfflineQueue, type QueueStorage } from "../src/offline-queue-store";
import { migrateLegacyQueues, settleWithin, type LegacyPhotoSource } from "../src/offline-queue-migration";
import { createMemoryStorage, outboxKey, type PendingItem, type StorageLike } from "../src/promoter-drafts";
import type { OutboxEntry } from "../src/photo-outbox";
import type { QueueRecord } from "../src/offline-queue";

const USER = "u1";
const NOW = new Date("2026-12-19T15:00:00.000Z");
/** Armazenamento que se comporta como o IndexedDB: só com ele a conversão pode apagar as caixas antigas. */
const durable = () => new MemoryQueueStorage({ persistent: true });
let ids = 0;
const queueOver = (storage: QueueStorage) => new OfflineQueue({ storage, userId: USER, now: () => NOW, newId: () => `novo-${++ids}` });

const text = (overrides: Partial<PendingItem> = {}): PendingItem => ({
  id: "c1", kind: "form-record", visitId: "v1", createdAt: "2026-12-19T10:00:00.000Z", label: "Validade · Leite", payload: { kind: "validity", clientId: "c1" }, attempts: 0, ...overrides,
});
const writeLegacyText = (storage: StorageLike, items: unknown[]) => storage.setItem(outboxKey(USER), JSON.stringify({ version: 1, items }));
const legacyTextLeft = (storage: StorageLike): unknown[] => {
  const raw = storage.getItem(outboxKey(USER));
  return raw ? (JSON.parse(raw) as { items: unknown[] }).items : [];
};

const photoEntry = (overrides: Partial<OutboxEntry> = {}): OutboxEntry => ({
  clientId: "p1", visitId: "v1", kind: "facade", checklistItemId: null, bytes: new Uint8Array([1, 2, 3, 4]).buffer, sha256: "abc", byteSize: 4,
  capturedAtClient: "2026-12-19T10:30:00.000Z", createdAt: "2026-12-19T10:30:05.000Z", attempts: 0, lastError: null, permanent: false, ...overrides,
});

class FakeLegacyPhotos implements LegacyPhotoSource {
  finished = false;
  constructor(public photos: unknown[] = [], public snapshots: { visit: { id: string } }[] = []) {}
  /** Como a caixa real: só os metadados, sem os bytes. */
  async listPhotoMeta() { return this.photos.map((photo) => (typeof photo === "object" && photo !== null ? (({ bytes: _bytes, ...meta }) => meta)(photo as OutboxEntry) : photo)); }
  async readPhotoBytes(clientId: string) { return (this.photos.find((photo) => (photo as OutboxEntry | null)?.clientId === clientId) as OutboxEntry | undefined)?.bytes; }
  async removePhoto(clientId: string) { this.photos = this.photos.filter((photo) => (photo as OutboxEntry | null)?.clientId !== clientId); }
  async listSnapshots() { return [...this.snapshots] as never; }
  async removeSnapshot(visitId: string) { this.snapshots = this.snapshots.filter((snapshot) => snapshot.visit.id !== visitId); }
  async finish() { this.finished = true; }
}

const run = (storage: QueueStorage, legacyText: StorageLike, photos: LegacyPhotoSource | null) =>
  migrateLegacyQueues({ userId: USER, queue: queueOver(storage), storage, legacyText, legacyPhotos: photos, now: () => NOW });

describe("migrateLegacyQueues: caixa de texto", () => {
  it("converte cada item para um registro da fila, sem perder conteúdo, estado nem instante original", async () => {
    const storage = durable();
    const legacy = createMemoryStorage();
    writeLegacyText(legacy, [
      text(),
      text({ id: "checklist-answer:v1:i9", kind: "checklist-answer", createdAt: "2026-12-19T10:05:00.000Z", label: "Checklist · Limpeza", payload: { itemId: "i9", answer: true, clientId: "ans-1" }, attempts: 2, error: "Sem conexão" }),
      text({ id: "finish:v1", kind: "finish", createdAt: "2026-12-19T10:10:00.000Z", label: "Encerramento · Loja", payload: { boxesGenerated: 2 }, rejected: true, error: "Visita já encerrada" }),
    ]);
    const result = await run(storage, legacy, null);
    expect(result).toMatchObject({ migrated: 3, failed: [], corrupt: [] });

    const { records } = await queueOver(storage).load();
    expect(records.map((record: QueueRecord) => [record.kind, record.state, record.id === "c1" || record.id === "ans-1" || /^[0-9a-f]{8}-[0-9a-f]{4}-5/.test(record.id)])).toEqual([
      ["form-record", "saved", true], ["checklist-answer", "saved", true], ["finish", "rejected", true],
    ]);
    expect(records[0]).toMatchObject({ id: "c1", rawAt: "2026-12-19T10:00:00.000Z", correctedAt: null, label: "Validade · Leite", payload: { kind: "validity", clientId: "c1" } });
    expect(records[1]).toMatchObject({ id: "ans-1", attempts: 2, error: "Sem conexão", payload: { itemId: "i9", answer: true } });
    expect(records[2]).toMatchObject({ state: "rejected", error: "Visita já encerrada", legacyId: "finish:v1" });
    expect(records.map((record) => record.sequence)).toEqual([1, 2, 3]);
  });

  it("só apaga a caixa antiga depois de conferir a leitura da nova", async () => {
    const storage = durable();
    const legacy = createMemoryStorage();
    writeLegacyText(legacy, [text()]);
    await run(storage, legacy, null);
    expect(legacy.getItem(outboxKey(USER))).toBeNull();
    expect((await queueOver(storage).load()).records).toHaveLength(1);
  });

  it("item que a fila nova não conseguiu gravar continua na caixa antiga; os outros passam", async () => {
    class PickyStorage extends MemoryQueueStorage { async put(record: QueueRecord) { if (record.id === "c2") throw new Error("sem espaço"); await super.put(record); } }
    const storage = new PickyStorage({ persistent: true });
    const legacy = createMemoryStorage();
    writeLegacyText(legacy, [text(), text({ id: "c2", payload: { kind: "validity", clientId: "c2" } })]);
    const result = await run(storage, legacy, null);
    expect(result.migrated).toBe(1);
    expect(result.failed).toEqual([expect.objectContaining({ id: "c2" })]);
    expect(legacyTextLeft(legacy)).toEqual([expect.objectContaining({ id: "c2" })]);
  });

  it("item corrompido não é convertido nem apagado: fica na caixa antiga e é reportado", async () => {
    const storage = durable();
    const legacy = createMemoryStorage();
    writeLegacyText(legacy, [text(), { id: "ruim", kind: "inventado", visitId: "v1" }, "texto solto"]);
    const result = await run(storage, legacy, null);
    expect(result.migrated).toBe(1);
    expect(result.corrupt).toHaveLength(2);
    expect(legacyTextLeft(legacy)).toHaveLength(2);
  });

  it("rodar de novo não duplica: item já convertido cuja origem sobrou (queda no meio) só tem a origem apagada", async () => {
    const storage = durable();
    const legacy = createMemoryStorage();
    writeLegacyText(legacy, [text({ id: "finish:v1", kind: "finish", payload: { boxesGenerated: 1 } })]);
    await run(storage, legacy, null);
    writeLegacyText(legacy, [text({ id: "finish:v1", kind: "finish", payload: { boxesGenerated: 1 } })]); // a apagada "voltou"
    const again = await run(storage, legacy, null);
    expect(again.migrated).toBe(0);
    expect((await queueOver(storage).load()).records).toHaveLength(1);
    expect(legacy.getItem(outboxKey(USER))).toBeNull();
  });

  it("sem nada nas caixas antigas não faz nada", async () => {
    const storage = durable();
    const result = await run(storage, createMemoryStorage(), new FakeLegacyPhotos());
    expect(result).toEqual({ migrated: 0, failed: [], corrupt: [] });
    expect((await queueOver(storage).load()).records).toEqual([]);
  });
});

describe("migrateLegacyQueues: caixa de fotos", () => {
  it("converte a foto para registro com metadados e hash, com os bytes à parte, e a tira da caixa antiga", async () => {
    const storage = durable();
    const photos = new FakeLegacyPhotos([photoEntry(), photoEntry({ clientId: "p2", kind: "checklist", checklistItemId: "i1", permanent: true, lastError: "Formato inválido", attempts: 3, createdAt: "2026-12-19T10:40:00.000Z" })]);
    const result = await run(storage, createMemoryStorage(), photos);
    expect(result.migrated).toBe(2);
    expect(photos.photos).toEqual([]);

    const queue = queueOver(storage);
    const { records } = await queue.load();
    expect(records[0]).toMatchObject({ id: "p1", kind: "photo", state: "saved", rawAt: "2026-12-19T10:30:05.000Z", payload: { photoKind: "facade", checklistItemId: null, sha256: "abc", byteSize: 4, capturedAtClient: "2026-12-19T10:30:00.000Z" } });
    expect(records[0].payload).not.toHaveProperty("bytes");
    expect(records[1]).toMatchObject({ id: "p2", state: "rejected", error: "Formato inválido", attempts: 3, payload: { photoKind: "checklist", checklistItemId: "i1" } });
    expect(Array.from(new Uint8Array((await queue.blob("p1"))!))).toEqual([1, 2, 3, 4]);
  });

  it("foto que não coube na fila nova continua na caixa antiga", async () => {
    class NoPhotos extends MemoryQueueStorage { async putBlob(): Promise<void> { throw new Error("sem espaço"); } }
    const photos = new FakeLegacyPhotos([photoEntry()]);
    const result = await run(new NoPhotos({ persistent: true }), createMemoryStorage(), photos);
    expect(result.migrated).toBe(0);
    expect(result.failed).toEqual([expect.objectContaining({ id: "p1" })]);
    expect(photos.photos).toHaveLength(1);
  });

  it("mantém texto e foto juntos na ordem em que foram criados", async () => {
    const storage = durable();
    const legacy = createMemoryStorage();
    writeLegacyText(legacy, [text({ createdAt: "2026-12-19T10:20:00.000Z" })]);
    const photos = new FakeLegacyPhotos([photoEntry({ createdAt: "2026-12-19T10:10:00.000Z" }), photoEntry({ clientId: "p2", createdAt: "2026-12-19T10:30:00.000Z" })]);
    await run(storage, legacy, photos);
    expect((await queueOver(storage).load()).records.map((record) => record.id)).toEqual(["p1", "c1", "p2"]);
  });

  it("copia a última visão da Visita guardada para abrir sem rede", async () => {
    const storage = durable();
    const photos = new FakeLegacyPhotos([], [{ visit: { id: "v1" } }]);
    await run(storage, createMemoryStorage(), photos);
    expect(await storage.getSnapshot("v1")).toEqual({ visit: { id: "v1" } });
    expect(photos.snapshots).toEqual([]);
  });

  it("funciona sem a caixa de fotos (aparelho sem IndexedDB)", async () => {
    const legacy = createMemoryStorage();
    writeLegacyText(legacy, [text()]);
    expect((await run(durable(), legacy, null)).migrated).toBe(1);
  });
});

describe("migrateLegacyQueues: itens que não podem travar a conversão", () => {
  it("foto ilegível na caixa antiga é reportada e não impede as outras de passarem", async () => {
    const storage = durable();
    const photos = new FakeLegacyPhotos([
      photoEntry({ clientId: "ruim", bytes: undefined as never, createdAt: "2026-12-19T10:00:00.000Z" }),
      null,
      { visitId: "v1" },
      photoEntry({ clientId: "p2", createdAt: "2026-12-19T10:30:00.000Z" }),
      photoEntry({ clientId: "p3", createdAt: "2026-12-19T10:40:00.000Z" }),
    ]);
    const result = await run(storage, createMemoryStorage(), photos);
    expect(result.migrated).toBe(2);
    expect(result.corrupt.map((entry) => entry.id).sort()).toEqual(["ruim", null, null].sort());
    expect((await queueOver(storage).load()).records.map((record) => record.id)).toEqual(["p2", "p3"]);
    expect(photos.photos).toHaveLength(3); // as ilegíveis continuam na caixa antiga
  });

  it("data de criação inválida no item antigo: converte usando o momento da conversão", async () => {
    const storage = durable();
    const legacy = createMemoryStorage();
    writeLegacyText(legacy, [text({ createdAt: "ontem à tarde" })]);
    const photos = new FakeLegacyPhotos([photoEntry({ createdAt: "não sei" })]);
    const result = await run(storage, legacy, photos);
    expect(result).toMatchObject({ migrated: 2, failed: [] });
    expect((await queueOver(storage).load()).records.map((record) => record.rawAt)).toEqual([NOW.toISOString(), NOW.toISOString()]);
    expect(legacy.getItem(outboxKey(USER))).toBeNull();
  });

  it("não lê os bytes de todas as fotos de uma vez: lista só os metadados e lê uma foto por vez", async () => {
    const photos = new FakeLegacyPhotos([photoEntry(), photoEntry({ clientId: "p2" }), photoEntry({ clientId: "p3" })]);
    let reading = 0;
    let peak = 0;
    const original = photos.readPhotoBytes.bind(photos);
    photos.readPhotoBytes = async (clientId: string) => { reading += 1; peak = Math.max(peak, reading); const bytes = await original(clientId); reading -= 1; return bytes; };
    await run(durable(), createMemoryStorage(), photos);
    expect(peak).toBe(1);
    expect(photos.photos).toEqual([]);
  });
});

describe("migrateLegacyQueues: identificadores", () => {
  const closing = () => text({ id: "finish:v1", kind: "finish", payload: { boxesGenerated: 1 } });

  it("encerramento antigo recebe sempre o mesmo UUID, em qualquer conversão e aparelho do mesmo usuário", async () => {
    const idsSeen: string[] = [];
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const storage = durable();
      const legacy = createMemoryStorage();
      writeLegacyText(legacy, [closing()]);
      await run(storage, legacy, null);
      idsSeen.push((await queueOver(storage).load()).records[0].id);
    }
    expect(idsSeen[0]).toBe(idsSeen[1]);
    expect(idsSeen[0]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it("itens diferentes recebem UUIDs diferentes", async () => {
    const storage = durable();
    const legacy = createMemoryStorage();
    writeLegacyText(legacy, [closing(), text({ id: "finish:v2", kind: "finish", visitId: "v2", payload: { boxesGenerated: 1 } })]);
    await run(storage, legacy, null);
    const [first, second] = (await queueOver(storage).load()).records;
    expect(first.id).not.toBe(second.id);
  });
});

describe("migrateLegacyQueues: item antigo não passa por cima de um mais novo", () => {
  it("resposta antiga que sobrou na caixa não troca a resposta mais nova do mesmo item na fila", async () => {
    const storage = durable();
    const queue = queueOver(storage); // agora = 15:00
    await queue.add({ id: "nova", visitId: "v1", kind: "checklist-answer", label: "Checklist · Limpeza", payload: { itemId: "i9", answer: false, clientId: "nova" } });
    const legacy = createMemoryStorage();
    writeLegacyText(legacy, [text({ id: "checklist-answer:v1:i9", kind: "checklist-answer", createdAt: "2026-12-19T10:05:00.000Z", label: "Checklist · Limpeza", payload: { itemId: "i9", answer: true, clientId: "velha" } })]);
    const result = await run(storage, legacy, null);
    expect(result).toMatchObject({ migrated: 0, failed: [] });
    expect((await queue.load()).records.map((record) => [record.id, record.payload.answer])).toEqual([["nova", false]]);
    expect(legacy.getItem(outboxKey(USER))).toBeNull(); // a antiga já não vale: sai da caixa
  });

  it("encerramento antigo não troca um encerramento mais novo da mesma Visita", async () => {
    const storage = durable();
    const queue = queueOver(storage);
    await queue.add({ visitId: "v1", kind: "incomplete", label: "Não consegui concluir", payload: { reason: "loja fechada" } });
    const legacy = createMemoryStorage();
    writeLegacyText(legacy, [text({ id: "finish:v1", kind: "finish", createdAt: "2026-12-19T09:00:00.000Z", payload: { boxesGenerated: 1 } })]);
    await run(storage, legacy, null);
    expect((await queue.load()).records.map((record) => record.kind)).toEqual(["incomplete"]);
  });

  it("resposta antiga ainda vale quando a da fila é de outro item", async () => {
    const storage = durable();
    await queueOver(storage).add({ visitId: "v1", kind: "checklist-answer", label: "Checklist", payload: { itemId: "outro", answer: true, clientId: "x" } });
    const legacy = createMemoryStorage();
    writeLegacyText(legacy, [text({ id: "checklist-answer:v1:i9", kind: "checklist-answer", createdAt: "2026-12-19T10:05:00.000Z", payload: { itemId: "i9", answer: true, clientId: "velha" } })]);
    expect((await run(storage, legacy, null)).migrated).toBe(1);
  });
});

describe("migrateLegacyQueues: armazenamento sem durabilidade", () => {
  it("sem IndexedDB a fila só vive na aba: as caixas antigas ficam como estão, para a próxima abertura", async () => {
    const storage = new MemoryQueueStorage(); // persistent: false
    const legacy = createMemoryStorage();
    writeLegacyText(legacy, [text()]);
    const photos = new FakeLegacyPhotos([photoEntry()], [{ visit: { id: "v1" } }]);
    const result = await run(storage, legacy, photos);
    expect(result).toMatchObject({ migrated: 2, failed: [] });
    expect((await queueOver(storage).load()).records).toHaveLength(2); // a tela enxerga os itens
    expect(legacyTextLeft(legacy)).toHaveLength(1);
    expect(photos.photos).toHaveLength(1);
    expect(photos.snapshots).toHaveLength(1);
    expect(photos.finished).toBe(false);
  });
});

describe("settleWithin", () => {
  it("devolve o resultado quando o trabalho termina a tempo", async () => {
    await expect(settleWithin(Promise.resolve("ok"), 1000, "demorou")).resolves.toBe("ok");
  });

  it("devolve o valor de reserva quando o trabalho passa do prazo, sem travar quem espera", async () => {
    vi.useFakeTimers();
    try {
      const never = new Promise<string>(() => undefined);
      const waiting = settleWithin(never, 15_000, "demorou");
      await vi.advanceTimersByTimeAsync(15_000);
      await expect(waiting).resolves.toBe("demorou");
    } finally {
      vi.useRealTimers();
    }
  });

  it("não deixa um temporizador pendente quando o trabalho termina a tempo", async () => {
    vi.useFakeTimers();
    try {
      await settleWithin(Promise.resolve(1), 15_000, 0);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

