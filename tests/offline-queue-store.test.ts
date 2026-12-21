import { describe, expect, it } from "vitest";
import { MemoryQueueStorage, OfflineQueue, QueueRecordMissingError, QueueWriteError, type QueueStorage } from "../src/offline-queue-store";
import { QUEUE_FORMAT_VERSION, type ClockOffset, type QueueRecord } from "../src/offline-queue";

const T0 = new Date("2026-12-19T12:00:00.000Z");
let ids = 0;
const open = (storage: QueueStorage, userId = "u1", offset: ClockOffset | null = null, now: () => Date = () => T0) =>
  new OfflineQueue({ storage, userId, now, offset: () => offset, newId: () => `id-${++ids}` });

const validity = (visitId = "v1") => ({ visitId, kind: "form-record" as const, label: "Validade · Leite", payload: { kind: "validity", quantity: 2 } });
const bytes = (...values: number[]) => new Uint8Array(values).buffer;

describe("OfflineQueue: criar e reabrir", () => {
  it("guarda o registro com UUID, Visita, sequência, ordem, estado e instantes", async () => {
    const queue = open(new MemoryQueueStorage());
    const record = await queue.add(validity());
    expect(record).toMatchObject({ id: expect.any(String), userId: "u1", visitId: "v1", sequence: 1, order: 1, state: "saved", kind: "form-record", rawAt: T0.toISOString(), correctedAt: null });
  });

  it("numera por Visita e mantém uma ordem de criação única", async () => {
    const queue = open(new MemoryQueueStorage());
    const a = await queue.add(validity("v1"));
    const b = await queue.add(validity("v2"));
    const c = await queue.add(validity("v1"));
    expect([a.sequence, b.sequence, c.sequence]).toEqual([1, 1, 2]);
    expect([a.order, b.order, c.order]).toEqual([1, 2, 3]);
  });

  it("fechar e reabrir o app mantém todos os itens, a ordem e os estados", async () => {
    const storage = new MemoryQueueStorage();
    const first = open(storage);
    const a = await first.add(validity());
    const b = await first.add({ ...validity(), kind: "finish", label: "Encerramento", payload: { boxesGenerated: 1 } });
    await first.update(a.id, { state: "rejected", error: "Preencha o Lote" });

    const reopened = await open(storage).load();
    expect(reopened.corrupt).toEqual([]);
    expect(reopened.records.map((record) => [record.id, record.state, record.order])).toEqual([[a.id, "rejected", 1], [b.id, "saved", 2]]);
    expect(reopened.records[0].error).toBe("Preencha o Lote");
  });

  it("a sequência da Visita não volta atrás quando um item sai da fila", async () => {
    const queue = open(new MemoryQueueStorage());
    const first = await queue.add(validity());
    await queue.remove(first.id);
    expect((await queue.add(validity())).sequence).toBe(2);
  });

  it("cada usuário só vê a própria fila", async () => {
    const storage = new MemoryQueueStorage();
    await open(storage, "u1").add(validity());
    expect((await open(storage, "u2").load()).records).toEqual([]);
    expect((await open(storage, "u1").load()).records).toHaveLength(1);
  });

  it("vários registros ao mesmo tempo não repetem sequência nem ordem", async () => {
    const queue = open(new MemoryQueueStorage());
    const added = await Promise.all([queue.add(validity()), queue.add(validity()), queue.add(validity())]);
    expect(new Set(added.map((record) => record.sequence)).size).toBe(3);
    expect(new Set(added.map((record) => record.order)).size).toBe(3);
    expect((await queue.load()).records).toHaveLength(3);
  });
});

describe("OfflineQueue: relógio", () => {
  it("aplica a diferença do último contato com o servidor", async () => {
    const queue = open(new MemoryQueueStorage(), "u1", { offsetMs: 60_000, measuredAt: "2026-12-19T10:00:00.000Z" });
    expect((await queue.add(validity())).correctedAt).toBe("2026-12-19T12:01:00.000Z");
  });
});

describe("OfflineQueue: gravação conferida", () => {
  it("se a leitura depois de gravar não confere, avisa e não finge que guardou", async () => {
    class LosingStorage extends MemoryQueueStorage { async put(_record: QueueRecord) { /* engole a gravação */ } }
    const queue = open(new LosingStorage());
    await expect(queue.add(validity())).rejects.toBeInstanceOf(QueueWriteError);
    expect((await queue.load()).records).toEqual([]);
  });

  it("se o aparelho recusa gravar (sem espaço), o erro vira aviso em português", async () => {
    class FullStorage extends MemoryQueueStorage { async put(): Promise<void> { throw new Error("QuotaExceededError"); } }
    await expect(open(new FullStorage()).add(validity())).rejects.toThrow(/neste aparelho/);
  });

  it("gravação que volta diferente do que foi escrito também é recusada", async () => {
    class AlteringStorage extends MemoryQueueStorage { async put(record: QueueRecord) { await super.put({ ...record, label: "outro" }); } }
    await expect(open(new AlteringStorage()).add(validity())).rejects.toBeInstanceOf(QueueWriteError);
  });

  it("depois de uma falha de gravação a fila segue funcionando e só guarda o que foi conferido", async () => {
    let fail = true;
    class FlakyStorage extends MemoryQueueStorage { async put(record: QueueRecord) { if (fail) throw new Error("falhou"); await super.put(record); } }
    const queue = open(new FlakyStorage());
    await expect(queue.add(validity())).rejects.toBeInstanceOf(QueueWriteError);
    fail = false;
    const record = await queue.add(validity());
    expect((await queue.load()).records.map((item) => item.id)).toEqual([record.id]);
  });
});

describe("OfflineQueue: troca e descarte", () => {
  it("se a troca de um registro de mesmo UUID não confere, o registro antigo continua guardado", async () => {
    let fail = false;
    class FlakyStorage extends MemoryQueueStorage { async put(record: QueueRecord) { if (fail) throw new Error("sem espaço"); await super.put(record); } }
    const queue = open(new FlakyStorage());
    const first = await queue.add({ ...validity(), id: "fixo", payload: { quantity: 1 } });
    fail = true;
    await expect(queue.add({ ...validity(), id: "fixo", payload: { quantity: 2 } })).rejects.toBeInstanceOf(QueueWriteError);
    const { records } = await queue.load();
    expect(records.map((record) => [record.id, record.payload.quantity])).toEqual([[first.id, 1]]);
  });

  it("responder de novo o mesmo item do Checklist deixa só a última resposta no disco", async () => {
    const storage = new MemoryQueueStorage();
    const queue = open(storage);
    await queue.add({ visitId: "v1", kind: "checklist-answer", label: "Checklist · Limpeza", payload: { itemId: "i1", answer: true } });
    const latest = await queue.add({ visitId: "v1", kind: "checklist-answer", label: "Checklist · Limpeza", payload: { itemId: "i1", answer: false } });
    expect((await queue.load()).records.map((record) => record.id)).toEqual([latest.id]);
    expect(storage.rawRecords()).toHaveLength(1);
  });

  it("descartar item que ainda não foi enviado o tira da fila, sem registro de remoção", async () => {
    const queue = open(new MemoryQueueStorage());
    const record = await queue.add(validity());
    await queue.discard(record.id);
    expect((await queue.load()).records).toEqual([]);
  });

  it("descartar item já enviado cria um registro de remoção apontando para ele", async () => {
    const queue = open(new MemoryQueueStorage());
    const record = await queue.add(validity());
    await queue.update(record.id, { state: "confirmed" });
    await queue.discard(record.id);
    const { records } = await queue.load();
    expect(records.map((item) => item.kind)).toEqual(["form-record", "remove"]);
    expect(records[1]).toMatchObject({ visitId: "v1", state: "saved", payload: { targetId: record.id, targetKind: "form-record" } });
  });
});

describe("OfflineQueue: fotos", () => {
  const photo = { visitId: "v1", kind: "photo" as const, label: "Foto · Fachada", payload: { photoKind: "facade", sha256: "abc", byteSize: 3 } };

  it("o tamanho da foto no registro é o dos bytes guardados quando quem guardou não o informou ou informou lixo (limite de armazenamento)", async () => {
    const queue = open(new MemoryQueueStorage());
    const { byteSize: _omitted, ...withoutSize } = photo.payload;
    expect((await queue.add({ ...photo, payload: withoutSize, blob: bytes(1, 2, 3, 4) })).payload.byteSize).toBe(4);
    expect((await queue.add({ ...photo, payload: { ...withoutSize, byteSize: -1 }, blob: bytes(1, 2) })).payload.byteSize).toBe(2);
    expect((await queue.add({ ...photo, payload: { ...withoutSize, byteSize: "grande" }, blob: bytes(1) })).payload.byteSize).toBe(1);
  });

  it("tamanho informado e válido é mantido, e registro sem bytes não ganha tamanho", async () => {
    const queue = open(new MemoryQueueStorage());
    expect((await queue.add({ ...photo, payload: { ...photo.payload, byteSize: 400_000 }, blob: bytes(1, 2, 3) })).payload.byteSize).toBe(400_000);
    expect((await queue.add({ ...validity(), payload: { kind: "validity" } })).payload).not.toHaveProperty("byteSize");
  });

  it("guarda os bytes à parte, ligados ao registro, e devolve-os na leitura", async () => {
    const storage = new MemoryQueueStorage();
    const queue = open(storage);
    const record = await queue.add({ ...photo, blob: bytes(1, 2, 3) });
    expect(record.payload).not.toHaveProperty("bytes");
    expect(Array.from(new Uint8Array((await open(storage).blob(record.id))!))).toEqual([1, 2, 3]);
  });

  it("foto confirmada sai do aparelho: registro e bytes", async () => {
    const storage = new MemoryQueueStorage();
    const queue = open(storage);
    const record = await queue.add({ ...photo, blob: bytes(1, 2, 3) });
    await queue.remove(record.id);
    expect(await queue.blob(record.id)).toBeUndefined();
    expect(storage.rawRecords()).toEqual([]);
  });

  it("descartar foto ainda não enviada apaga também os bytes e deixa a remoção, porque o registro pode ter chegado sem a fila saber", async () => {
    const queue = open(new MemoryQueueStorage());
    const record = await queue.add({ ...photo, blob: bytes(9, 9) });
    await queue.discard(record.id);
    expect(await queue.blob(record.id)).toBeUndefined();
    const { records } = await queue.load();
    expect(records.map((entry) => entry.kind)).toEqual(["remove"]);
    expect(records[0].payload).toMatchObject({ targetId: record.id, targetKind: "photo" });
  });

  it("descartar foto que o servidor recusou só a tira da fila", async () => {
    const queue = open(new MemoryQueueStorage());
    const record = await queue.add({ ...photo, blob: bytes(9, 9) });
    await queue.update(record.id, { state: "rejected", error: "Tire primeiro a foto da fachada." });
    await queue.discard(record.id);
    expect(await queue.blob(record.id)).toBeUndefined();
    expect((await queue.load()).records).toEqual([]);
  });

  it("marcar a foto como registrada no servidor muda só o registro e sobrevive a reabrir o app", async () => {
    const storage = new MemoryQueueStorage();
    const queue = open(storage);
    const record = await queue.add({ ...photo, blob: bytes(1, 2, 3) });
    await queue.update(record.id, { registered: true, error: null, attempts: 0 });
    const [reopened] = (await open(storage).load()).records;
    expect(reopened).toMatchObject({ id: record.id, registered: true, state: "saved" });
    expect(Array.from(new Uint8Array((await queue.blob(record.id))!))).toEqual([1, 2, 3]);
    await queue.update(record.id, { error: "Sem conexão" });
    expect((await queue.load()).records[0]).toMatchObject({ registered: true, error: "Sem conexão" });
  });

  it("descartar foto já registrada no servidor: some o registro e os bytes, e a fila ganha a remoção da foto", async () => {
    const queue = open(new MemoryQueueStorage());
    const record = await queue.add({ ...photo, blob: bytes(7, 7) });
    await queue.update(record.id, { registered: true });
    await queue.discard(record.id);
    const { records } = await queue.load();
    expect(await queue.blob(record.id)).toBeUndefined();
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ kind: "remove", state: "saved", visitId: "v1", payload: { targetId: record.id, targetKind: "photo" } });
  });

  it("se os bytes gravados não conferem, a foto não entra na fila", async () => {
    class BadBlobStorage extends MemoryQueueStorage { async putBlob(id: string, data: ArrayBuffer) { await super.putBlob(id, data.slice(0, 1)); } }
    const queue = open(new BadBlobStorage());
    await expect(queue.add({ ...photo, blob: bytes(1, 2, 3) })).rejects.toBeInstanceOf(QueueWriteError);
    expect((await queue.load()).records).toEqual([]);
  });

  it("regravar o registro da foto (tentativa falhou) não mexe nos bytes", async () => {
    let blobWrites = 0;
    class CountingStorage extends MemoryQueueStorage { async putBlob(id: string, data: ArrayBuffer) { blobWrites += 1; await super.putBlob(id, data); } }
    const queue = open(new CountingStorage());
    const record = await queue.add({ ...photo, blob: bytes(1, 2, 3) });
    await queue.update(record.id, { error: "Sem conexão", attempts: 1 });
    expect(blobWrites).toBe(1);
  });
});

describe("OfflineQueue: leitura corrompida", () => {
  it("item inválido é ignorado e reportado; os outros ficam", async () => {
    const storage = new MemoryQueueStorage();
    const queue = open(storage);
    const good = await queue.add(validity());
    storage.injectRaw({ id: "quebrado", userId: "u1", kind: "inventado" });
    const loaded = await queue.load();
    expect(loaded.records.map((record) => record.id)).toEqual([good.id]);
    expect(loaded.corrupt).toEqual([expect.objectContaining({ id: "quebrado" })]);
  });
});

describe("OfflineQueue: avisar quem está olhando a fila", () => {
  it("avisa depois de cada mudança gravada (criar, atualizar, descartar, tirar) e para de avisar depois de cancelar", async () => {
    const queue = open(new MemoryQueueStorage());
    let notices = 0;
    const stop = queue.subscribe(() => { notices += 1; });
    const record = await queue.add(validity());
    await queue.update(record.id, { attempts: 1 });
    await queue.discard(record.id);
    const second = await queue.add(validity());
    await queue.remove(second.id);
    expect(notices).toBe(5);
    stop();
    await queue.add(validity());
    expect(notices).toBe(5);
  });

  it("não avisa quando a gravação falha, porque nada mudou", async () => {
    class FullStorage extends MemoryQueueStorage { async put(): Promise<void> { throw new Error("cheio"); } }
    const queue = open(new FullStorage());
    let notices = 0;
    queue.subscribe(() => { notices += 1; });
    await expect(queue.add(validity())).rejects.toBeInstanceOf(QueueWriteError);
    expect(notices).toBe(0);
  });

  it("quem escuta a fila de outra aba do mesmo armazenamento também é avisado", async () => {
    const storage = new MemoryQueueStorage();
    const a = open(storage);
    const b = open(storage);
    let noticesB = 0;
    b.subscribe(() => { noticesB += 1; });
    await a.add(validity());
    expect(noticesB).toBe(1);
  });
});

describe("OfflineQueue: troca de foto com o mesmo UUID", () => {
  const photo = { id: "p", visitId: "v1", kind: "photo" as const, label: "Foto · Fachada", payload: { photoKind: "facade", sha256: "abc", byteSize: 3 } };

  it("os bytes de um UUID não mudam: regravar o registro mantém os bytes originais", async () => {
    const queue = open(new MemoryQueueStorage());
    await queue.add({ ...photo, blob: bytes(1, 2, 3) });
    await queue.add({ ...photo, label: "Foto · Fachada (de novo)", blob: bytes(9, 9) });
    expect(Array.from(new Uint8Array((await queue.blob("p"))!))).toEqual([1, 2, 3]);
    expect((await queue.load()).records.map((record) => record.label)).toEqual(["Foto · Fachada (de novo)"]);
  });

  it("se a troca do registro falha, o registro e os bytes antigos continuam intactos", async () => {
    let fail = false;
    class Flaky extends MemoryQueueStorage { async put(record: QueueRecord) { if (fail) throw new Error("sem espaço"); await super.put(record); } }
    const queue = open(new Flaky());
    await queue.add({ ...photo, blob: bytes(1, 2, 3) });
    fail = true;
    await expect(queue.add({ ...photo, blob: bytes(9, 9) })).rejects.toBeInstanceOf(QueueWriteError);
    expect(Array.from(new Uint8Array((await queue.blob("p"))!))).toEqual([1, 2, 3]);
    expect((await queue.load()).records).toHaveLength(1);
  });

  it("se a releitura da troca não confere, o registro antigo é restaurado", async () => {
    let alter = false;
    class Altering extends MemoryQueueStorage {
      // Só a primeira gravação depois de ligar sai alterada; a restauração do registro antigo grava direito.
      async put(record: QueueRecord) { const altered = alter; alter = false; await super.put(altered ? { ...record, label: "adulterado" } : record); }
    }
    const queue = open(new Altering());
    await queue.add({ ...photo, label: "original", blob: bytes(1, 2, 3) });
    alter = true;
    await expect(queue.add({ ...photo, label: "novo" })).rejects.toBeInstanceOf(QueueWriteError);
    expect((await queue.load()).records.map((record) => record.label)).toEqual(["original"]);
  });
});

describe("OfflineQueue: limpeza depois da gravação", () => {
  it("se não der para apagar o registro trocado, o novo continua guardado e o aviso de mudança sai", async () => {
    let failRemove = false;
    class StubbornStorage extends MemoryQueueStorage { async remove(id: string) { if (failRemove) throw new Error("negado"); await super.remove(id); } }
    const queue = open(new StubbornStorage());
    let notices = 0;
    queue.subscribe(() => { notices += 1; });
    await queue.add({ visitId: "v1", kind: "checklist-answer", label: "Checklist", payload: { itemId: "i1", answer: true } });
    failRemove = true;
    const latest = await queue.add({ visitId: "v1", kind: "checklist-answer", label: "Checklist", payload: { itemId: "i1", answer: false } });
    expect(latest.payload.answer).toBe(false);
    expect((await queue.load()).records.map((record) => record.id)).toContain(latest.id);
    expect(notices).toBe(2);
  });
});

describe("OfflineQueue: várias abas", () => {
  it("usa o bloqueio entre abas do navegador quando existe, uma tarefa por vez", async () => {
    const events: string[] = [];
    let tail: Promise<unknown> = Promise.resolve();
    const lock = <T,>(work: () => Promise<T>): Promise<T> => {
      const run = tail.then(async () => { events.push("entra"); try { return await work(); } finally { events.push("sai"); } });
      tail = run.catch(() => undefined);
      return run;
    };
    const queue = new OfflineQueue({ storage: new MemoryQueueStorage(), userId: "u1", crossTabLock: lock });
    await Promise.all([queue.add(validity()), queue.add(validity())]);
    expect(events).toEqual(["entra", "sai", "entra", "sai"]);
  });
});

describe("MemoryQueueStorage", () => {
  it("por padrão não é durável; pode ser criado como durável para testar o que depende disso", () => {
    expect(new MemoryQueueStorage().persistent).toBe(false);
    expect(new MemoryQueueStorage({ persistent: true }).persistent).toBe(true);
  });
});

describe("OfflineQueue.update: item que sumiu e primeira falha (fila-offline/02)", () => {
  it("atualizar um registro que já não está na fila avisa com um erro próprio, que também é erro de gravação", async () => {
    const queue = open(new MemoryQueueStorage());
    const record = await queue.add(validity());
    await queue.remove(record.id);
    const failure = await queue.update(record.id, { attempts: 1 }).catch((cause: unknown) => cause);
    expect(failure).toBeInstanceOf(QueueRecordMissingError);
    expect(failure).toBeInstanceOf(QueueWriteError);
  });

  it("guarda a primeira falha, mantém quando o patch não a menciona e apaga com null", async () => {
    const queue = open(new MemoryQueueStorage());
    const record = await queue.add(validity());
    expect((await queue.update(record.id, { attempts: 1, firstFailedAt: "2026-12-19T10:00:00.000Z" })).firstFailedAt).toBe("2026-12-19T10:00:00.000Z");
    expect((await queue.update(record.id, { attempts: 2 })).firstFailedAt).toBe("2026-12-19T10:00:00.000Z");
    const cleared = await queue.update(record.id, { state: "saved", attempts: 0, firstFailedAt: null });
    expect(cleared).not.toHaveProperty("firstFailedAt");
    expect((await queue.load()).records[0]).not.toHaveProperty("firstFailedAt");
  });
});

describe("OfflineQueue.upgradeFormats: o app novo converte a fila antes de usá-la (fila-offline/04)", () => {
  /** Um registro como o app anterior o guardou: o mesmo conteúdo, com o formato 1. */
  const asOldFormat = async (storage: QueueStorage, record: QueueRecord) => storage.put({ ...record, formatVersion: 1 });

  it("sobe para o formato atual o que está no formato anterior, sem mexer em conteúdo, ordem, estado ou bytes", async () => {
    const storage = new MemoryQueueStorage();
    const queue = open(storage);
    const first = await queue.add(validity());
    const photo = await queue.add({ visitId: "v1", kind: "photo", label: "Foto · Fachada", payload: { photoKind: "facade" }, blob: bytes(1, 2, 3) });
    const last = await queue.add({ visitId: "v1", kind: "finish", label: "Encerramento", payload: { boxesGenerated: 0 } });
    await queue.update(last.id, { state: "rejected", error: "Visita já encerrada" });
    for (const record of (await queue.load()).records) await asOldFormat(storage, record);
    const before = (await queue.load()).records;
    expect(before.map((record) => record.formatVersion)).toEqual([1, 1, 1]);

    expect(await queue.upgradeFormats()).toEqual({ upgraded: 3, failed: 0 });

    const after = (await queue.load()).records;
    expect(after.map((record) => record.formatVersion)).toEqual([QUEUE_FORMAT_VERSION, QUEUE_FORMAT_VERSION, QUEUE_FORMAT_VERSION]);
    expect(after.map(({ formatVersion: _version, ...rest }) => rest)).toEqual(before.map(({ formatVersion: _version, ...rest }) => rest));
    expect(after.map((record) => record.id)).toEqual([first.id, photo.id, last.id]);
    expect(new Uint8Array((await queue.blob(photo.id))!)).toEqual(new Uint8Array([1, 2, 3]));
  });

  it("repetir não muda nada: o que já está no formato atual fica como está", async () => {
    const queue = open(new MemoryQueueStorage());
    await queue.add(validity());
    expect(await queue.upgradeFormats()).toEqual({ upgraded: 0, failed: 0 });
    expect(await queue.upgradeFormats()).toEqual({ upgraded: 0, failed: 0 });
  });

  it("só toca nos registros do próprio usuário", async () => {
    const storage = new MemoryQueueStorage();
    const mine = open(storage, "u1");
    const theirs = open(storage, "u2");
    const record = await theirs.add(validity());
    await asOldFormat(storage, record);
    await mine.add(validity());
    expect(await mine.upgradeFormats()).toEqual({ upgraded: 0, failed: 0 });
    expect((await theirs.load()).records[0]?.formatVersion).toBe(1);
  });

  it("um registro que não grava fica no formato anterior e não impede os outros", async () => {
    const storage = new MemoryQueueStorage();
    const queue = open(storage);
    const stuck = await queue.add(validity("v1"));
    const fine = await queue.add(validity("v2"));
    for (const record of (await queue.load()).records) await asOldFormat(storage, record);
    const realPut = storage.put.bind(storage);
    storage.put = async (record) => { if (record.id === stuck.id) throw new Error("disco cheio"); return realPut(record); };
    expect(await queue.upgradeFormats()).toEqual({ upgraded: 1, failed: 1 });
    const byId = new Map((await queue.load()).records.map((record) => [record.id, record.formatVersion]));
    expect(byId.get(stuck.id)).toBe(1);
    expect(byId.get(fine.id)).toBe(QUEUE_FORMAT_VERSION);
  });
});

describe("a fila é presa ao usuário que a criou (fila-offline/04)", () => {
  it("outro usuário no mesmo aparelho não vê a fila do anterior, e o anterior a encontra intacta ao voltar", async () => {
    const storage = new MemoryQueueStorage();
    const ana = await open(storage, "ana").add(validity());
    expect((await open(storage, "bia").load()).records).toEqual([]);
    const bia = await open(storage, "bia").add(validity("v9"));
    expect((await open(storage, "ana").load()).records.map((record) => record.id)).toEqual([ana.id]);
    expect((await open(storage, "bia").load()).records.map((record) => record.id)).toEqual([bia.id]);
  });
});
