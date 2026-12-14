import { beforeEach, describe, expect, it, vi } from "vitest";
import { D1PhotoStorage, type SavePhotoInput } from "../src/photo-storage";
import { R2PhotoStorage, photoObjectKey } from "../src/photo-r2-storage";
import { migratePhotosToR2 } from "../src/photo-migration";
import { expireVisitPhotos } from "../src/scheduled-jobs";
import { createWorld, makeJpeg, sha256, type TestWorld } from "./photo-fixture";
import { createFakeR2, type FakeR2 } from "./r2-fake";

let world: TestWorld;
let bucket: FakeR2;
let visitId: string;
let itemId: string;

beforeEach(async () => {
  world = await createWorld();
  bucket = createFakeR2();
  await world.publishChecklist([{ label: "Exposição", required: true, minPhotos: 1, maxPhotos: 1 }]);
  visitId = (await world.startVisit("p1")).id;
  itemId = (await world.itemIds(visitId))[0];
});

function input(overrides: Partial<SavePhotoInput> = {}, seed = 1): SavePhotoInput {
  const bytes = overrides.bytes ?? makeJpeg(4000, seed);
  return { companyId: "c1", visitId, kind: "facade", checklistItemId: null, maxForTarget: 1, clientId: crypto.randomUUID(), sha256: sha256(bytes), bytes, capturedAtClient: null, ...overrides };
}
const row = (id: string) => world.sqlite.prepare("SELECT object_key,upload_state,byte_size,sha256 FROM visit_photos WHERE id=?").get(id) as { object_key: string; upload_state: string; byte_size: number; sha256: string };
const events = () => (world.sqlite.prepare("SELECT COUNT(*) AS n FROM visit_events WHERE event_type='photo_recorded'").get() as { n: number }).n;
const photoCount = () => (world.sqlite.prepare("SELECT COUNT(*) AS n FROM visit_photos").get() as { n: number }).n;

describe("R2PhotoStorage: gravação", () => {
  it("grava os bytes no R2 com chave opaca (Empresa, mês e id) e os metadados na D1, sem bytes na D1", async () => {
    const storage = new R2PhotoStorage(world.d1, bucket);
    const saved = await storage.save(input());
    if (saved.status !== "saved") throw new Error("setup");
    const { object_key: key } = row(saved.photo.id);
    expect(key).toBe(photoObjectKey("c1", saved.photo.capturedAt, saved.photo.id));
    expect(key).toMatch(/^c\/c1\/\d{4}-\d{2}\/[0-9a-f-]{36}$/);
    expect(key).not.toMatch(/Loja|Centro|Promotor|Campinas/i);
    expect(bucket.objects.get(key)?.contentType).toBe("image/jpeg");
    expect(world.sqlite.prepare("SELECT COUNT(*) AS n FROM visit_photo_blobs").get()).toEqual({ n: 0 });
  });

  it("o R2 recusa bytes que não batem com o hash, e nada fica na D1", async () => {
    const storage = new R2PhotoStorage(world.d1, bucket);
    const other = makeJpeg(4000, 99);
    await expect(storage.save(input({ sha256: sha256(other) }))).rejects.toThrow(/SHA-256/);
    expect({ objects: bucket.objects.size, photos: photoCount(), events: events() }).toEqual({ objects: 0, photos: 0, events: 0 });
  });

  it("falha do R2 ao gravar não deixa evento nem registro", async () => {
    const storage = new R2PhotoStorage(world.d1, bucket);
    bucket.failNext.put = new Error("R2 indisponível");
    await expect(storage.save(input())).rejects.toThrow("R2 indisponível");
    expect({ photos: photoCount(), events: events() }).toEqual({ photos: 0, events: 0 });
  });

  it("recusa por limite ou por Visita encerrada apaga o objeto recém-gravado e não deixa evento solto", async () => {
    const storage = new R2PhotoStorage(world.d1, bucket);
    expect((await storage.save(input())).status).toBe("saved");
    expect(await storage.save(input({}, 2))).toEqual({ status: "rejected", reason: "max_photos" });
    expect({ objects: bucket.objects.size, photos: photoCount(), events: events() }).toEqual({ objects: 1, photos: 1, events: 1 });
    await world.request("p1", "PATCH", `/visits/${visitId}/incomplete`, { reason: "Loja fechada" });
    expect(await storage.save(input({ kind: "checklist", checklistItemId: itemId }, 3))).toEqual({ status: "rejected", reason: "visit_closed" });
    expect({ objects: bucket.objects.size, photos: photoCount(), events: events() }).toEqual({ objects: 1, photos: 1, events: 1 });
  });

  it("reenviar a mesma foto (mesmo clientId) não grava outro objeto nem outro registro", async () => {
    const storage = new R2PhotoStorage(world.d1, bucket);
    const original = input({}, 5);
    expect((await storage.save(original)).status).toBe("saved");
    expect((await storage.save(original)).status).toBe("replay");
    expect((await storage.save({ ...original, clientId: crypto.randomUUID() })).status).toBe("duplicate_content");
    expect({ puts: bucket.puts.length, objects: bucket.objects.size, photos: photoCount() }).toEqual({ puts: 1, objects: 1, photos: 1 });
  });

  it("falha ao apagar o objeto descartado não esconde o motivo da recusa", async () => {
    const storage = new R2PhotoStorage(world.d1, bucket);
    await storage.save(input());
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    bucket.failNext.delete = new Error("delete falhou");
    expect(await storage.save(input({}, 2))).toEqual({ status: "rejected", reason: "max_photos" });
    expect(errors.mock.calls.join(" ")).toContain("visit_photo_object_discard_failed");
    errors.mockRestore();
  });

  it("não há teto de 1,5 GB por Empresa: o uso é informado sem limite prático", async () => {
    const storage = new R2PhotoStorage(world.d1, bucket);
    await storage.save(input());
    expect(await storage.usage("c1")).toEqual({ usedBytes: 4000, photoCount: 1, capBytes: Number.MAX_SAFE_INTEGER });
  });
});

describe("R2PhotoStorage: leitura e remoção", () => {
  it("lê do R2 e detecta objeto adulterado, tamanho trocado ou ausente", async () => {
    const storage = new R2PhotoStorage(world.d1, bucket);
    const saved = await storage.save(input());
    if (saved.status !== "saved") throw new Error("setup");
    const key = row(saved.photo.id).object_key;
    expect((await storage.read("c1", visitId, saved.photo.id)).status).toBe("ok");
    bucket.objects.set(key, { bytes: makeJpeg(4000, 77), contentType: "image/jpeg" });
    expect((await storage.read("c1", visitId, saved.photo.id)).status).toBe("corrupt");
    bucket.objects.delete(key);
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect((await storage.read("c1", visitId, saved.photo.id)).status).toBe("missing");
    expect(errors.mock.calls.join(" ")).toContain("visit_photo_object_missing");
    errors.mockRestore();
  });

  it("outra Empresa não lê nem remove, e o objeto continua lá", async () => {
    const storage = new R2PhotoStorage(world.d1, bucket);
    const saved = await storage.save(input());
    if (saved.status !== "saved") throw new Error("setup");
    expect((await storage.read("c2", visitId, saved.photo.id)).status).toBe("missing");
    expect(await storage.remove("c2", visitId, saved.photo.id)).toBe(false);
    expect(bucket.objects.size).toBe(1);
  });

  it("remover a foto de uma Visita em andamento apaga o objeto e mantém o registro como REJECTED", async () => {
    const storage = new R2PhotoStorage(world.d1, bucket);
    const saved = await storage.save(input());
    if (saved.status !== "saved") throw new Error("setup");
    expect(await storage.remove("c1", visitId, saved.photo.id)).toBe(true);
    expect(bucket.objects.size).toBe(0);
    expect(row(saved.photo.id).upload_state).toBe("REJECTED");
    expect(world.sqlite.prepare("SELECT COUNT(*) AS n FROM visit_events WHERE event_type='record_removed'").get()).toEqual({ n: 1 });
  });

  it("Visita encerrada: a foto é imutável e o objeto continua", async () => {
    const storage = new R2PhotoStorage(world.d1, bucket);
    const saved = await storage.save(input());
    if (saved.status !== "saved") throw new Error("setup");
    await world.request("p1", "PATCH", `/visits/${visitId}/incomplete`, { reason: "Loja fechada" });
    expect(await storage.remove("c1", visitId, saved.photo.id)).toBe(false);
    expect(bucket.objects.size).toBe(1);
    expect(row(saved.photo.id).upload_state).toBe("RECEIVED");
  });
});

describe("expiração de 12 meses com o R2", () => {
  const thirteenMonthsAgo = () => { const date = new Date(); date.setUTCMonth(date.getUTCMonth() - 13); return date; };

  it("o Cron só muda o estado: a foto vira EXPIRED, a leitura devolve 'expirada' e o registro fica", async () => {
    const old = new R2PhotoStorage(world.d1, bucket, { now: thirteenMonthsAgo });
    const saved = await old.save(input());
    if (saved.status !== "saved") throw new Error("setup");
    expect(await expireVisitPhotos(world.d1, "c1", new Date())).toMatchObject({ purged: 1 });
    expect(row(saved.photo.id)).toMatchObject({ upload_state: "EXPIRED", sha256: saved.photo.sha256, byte_size: 4000 });
    const storage = new R2PhotoStorage(world.d1, bucket);
    expect((await storage.read("c1", visitId, saved.photo.id)).status).toBe("expired");
    expect(await storage.listExpired("c1", visitId)).toEqual([{ id: saved.photo.id, kind: "facade", checklistItemId: null, capturedAt: saved.photo.capturedAt }]);
    expect(await storage.list("c1", visitId)).toEqual([]);
  });

  it("objeto já apagado pela regra do bucket, antes do Cron, aparece como expirada e não como erro", async () => {
    const old = new R2PhotoStorage(world.d1, bucket, { now: thirteenMonthsAgo });
    const saved = await old.save(input());
    if (saved.status !== "saved") throw new Error("setup");
    bucket.objects.clear();
    expect((await new R2PhotoStorage(world.d1, bucket).read("c1", visitId, saved.photo.id)).status).toBe("expired");
  });
});

describe("fotos antigas (bytes na D1) com o R2 ligado", () => {
  it("o R2PhotoStorage ainda lê e remove a foto antiga, sem tocar no bucket", async () => {
    const legacy = new D1PhotoStorage(world.d1);
    const saved = await legacy.save(input());
    if (saved.status !== "saved") throw new Error("setup");
    const storage = new R2PhotoStorage(world.d1, bucket);
    expect((await storage.read("c1", visitId, saved.photo.id)).status).toBe("ok");
    expect(await storage.remove("c1", visitId, saved.photo.id)).toBe(true);
    expect(bucket.deletes).toEqual([]);
    expect(world.sqlite.prepare("SELECT COUNT(*) AS n FROM visit_photo_blobs").get()).toEqual({ n: 0 });
  });
});

describe("migração das fotos da D1 para o R2", () => {
  async function legacyPhotos(count: number) {
    const legacy = new D1PhotoStorage(world.d1);
    const ids: string[] = [];
    const [first] = [await legacy.save(input({ kind: "facade" }, 1))];
    if (first.status !== "saved") throw new Error("setup");
    ids.push(first.photo.id);
    for (let index = 1; index < count; index += 1) {
      const next = await legacy.save(input({ kind: "checklist", checklistItemId: itemId, maxForTarget: 10 }, index + 10));
      if (next.status !== "saved") throw new Error("setup");
      ids.push(next.photo.id);
    }
    return ids;
  }

  it("lê da D1, grava no R2, confere e só então troca a chave; os bytes da D1 ficam até o 'contrair'", async () => {
    const ids = await legacyPhotos(3);
    const result = await migratePhotosToR2(world.d1, bucket, "c1");
    expect(result).toEqual({ migrated: 3, divergent: [], next: null, remaining: 0 });
    for (const id of ids) {
      expect(row(id).object_key).toBe(bucket.puts.find((key) => key.endsWith(id)));
      expect(bucket.objects.has(row(id).object_key)).toBe(true);
    }
    expect(world.sqlite.prepare("SELECT COUNT(*) AS n FROM visit_photo_blobs").get()).toEqual({ n: 3 });
    const storage = new R2PhotoStorage(world.d1, bucket);
    for (const id of ids) expect((await storage.read("c1", visitId, id)).status).toBe("ok");
  });

  it("pode ser reexecutada sem duplicar objeto nem registro", async () => {
    await legacyPhotos(2);
    await migratePhotosToR2(world.d1, bucket, "c1");
    const puts = bucket.puts.length;
    expect(await migratePhotosToR2(world.d1, bucket, "c1")).toEqual({ migrated: 0, divergent: [], next: null, remaining: 0 });
    expect({ puts: bucket.puts.length, objects: bucket.objects.size, photos: photoCount() }).toEqual({ puts, objects: 2, photos: 2 });
  });

  it("foto com checksum divergente fica listada, continua na D1 e nunca é descartada", async () => {
    const ids = await legacyPhotos(2);
    // adultera os bytes da D1 de uma foto: o gatilho de imutabilidade é desligado só no teste, para simular dado corrompido
    world.sqlite.exec("DROP TRIGGER visit_photo_blobs_no_update");
    const forged = Buffer.from(makeJpeg(4000, 123)).toString("base64");
    world.sqlite.prepare("UPDATE visit_photo_blobs SET data_base64=? WHERE photo_id=?").run(forged, ids[0]);
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const result = await migratePhotosToR2(world.d1, bucket, "c1");
    errors.mockRestore();
    expect(result.migrated).toBe(1);
    expect(result.divergent).toEqual([{ id: ids[0], reason: "hash_mismatch" }]);
    expect(result.remaining).toBe(1);
    expect(row(ids[0]).object_key).toBe(`d1:visit-photo:${ids[0]}`);
    expect(bucket.objects.size).toBe(1);
    expect(world.sqlite.prepare("SELECT COUNT(*) AS n FROM visit_photo_blobs WHERE photo_id=?").get(ids[0])).toEqual({ n: 1 });
  });

  it("falha do R2 numa foto não derruba a rodada: a foto é listada e as outras seguem", async () => {
    const ids = await legacyPhotos(2);
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    bucket.failNext.put = new Error("R2 fora do ar");
    const result = await migratePhotosToR2(world.d1, bucket, "c1");
    errors.mockRestore();
    expect(result.divergent).toEqual([{ id: [...ids].sort()[0], reason: "write_failed" }]);
    expect(result.migrated).toBe(1);
    expect((await migratePhotosToR2(world.d1, bucket, "c1")).remaining).toBe(0);
  });

  it("pagina por lotes e continua do último id", async () => {
    await legacyPhotos(3);
    const first = await migratePhotosToR2(world.d1, bucket, "c1", { limit: 2 });
    expect(first).toMatchObject({ migrated: 2, remaining: 1 });
    expect(first.next).not.toBeNull();
    expect(await migratePhotosToR2(world.d1, bucket, "c1", { limit: 2, after: first.next! })).toMatchObject({ migrated: 1, remaining: 0, next: null });
  });

  it("a troca de chave é a única mudança permitida numa foto recebida", async () => {
    const [id] = await legacyPhotos(1);
    expect(() => world.sqlite.prepare("UPDATE visit_photos SET object_key='c/c1/2026-12/outra' WHERE id=?").run(id)).not.toThrow();
    expect(() => world.sqlite.prepare("UPDATE visit_photos SET object_key='d1:volta' WHERE id=?").run(id)).toThrow(/immutable/);
    expect(() => world.sqlite.prepare("UPDATE visit_photos SET object_key='c/c1/2026-12/terceira' WHERE id=?").run(id)).toThrow(/immutable/);
    expect(() => world.sqlite.prepare("UPDATE visit_photos SET sha256='x' WHERE id=?").run(id)).toThrow(/immutable/);
  });

  it("não migra foto de outra Empresa", async () => {
    await legacyPhotos(1);
    expect(await migratePhotosToR2(world.d1, bucket, "c2")).toEqual({ migrated: 0, divergent: [], next: null, remaining: 0 });
    expect(bucket.objects.size).toBe(0);
  });
});
