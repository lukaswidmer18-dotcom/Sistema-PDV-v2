import { beforeEach, describe, expect, it } from "vitest";
import { D1PhotoStorage, type PhotoStorage, type SavePhotoInput } from "../src/photo-storage";
import { R2PhotoStorage } from "../src/photo-r2-storage";
import { createWorld, makeJpeg, sha256, type TestWorld } from "./photo-fixture";
import { createFakeR2, type FakeR2 } from "./r2-fake";

/**
 * Mesma suíte de contrato para as duas implementações da interface `PhotoStorage`: bytes na D1 (piloto) e bytes no R2.
 * O que muda de uma para outra é só onde os bytes ficam; o comportamento visível tem de ser igual.
 */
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
const counts = () => ({
  photos: (world.sqlite.prepare("SELECT COUNT(*) AS n FROM visit_photos").get() as { n: number }).n,
  blobs: (world.sqlite.prepare("SELECT COUNT(*) AS n FROM visit_photo_blobs").get() as { n: number }).n + bucket.objects.size,
  events: (world.sqlite.prepare("SELECT COUNT(*) AS n FROM visit_events WHERE event_type='photo_recorded'").get() as { n: number }).n,
});

const IMPLEMENTATIONS: Array<{ name: string; make: (options?: { capBytes?: number }) => PhotoStorage; capped: boolean }> = [
  { name: "D1PhotoStorage", make: (options) => new D1PhotoStorage(world.d1, options), capped: true },
  { name: "R2PhotoStorage", make: () => new R2PhotoStorage(world.d1, bucket), capped: false },
];

describe.each(IMPLEMENTATIONS)("$name.save", ({ make, capped }) => {
  it("grava evento, metadados e bytes juntos e devolve os mesmos bytes ao ler", async () => {
    const storage = make();
    const bytes = makeJpeg(300_000, 7);
    const saved = await storage.save(input({ bytes, sha256: sha256(bytes) }));
    expect(saved.status).toBe("saved");
    if (saved.status !== "saved") return;
    expect(counts()).toEqual({ photos: 1, blobs: 1, events: 1 });
    const read = await storage.read("c1", visitId, saved.photo.id);
    expect(read.status).toBe("ok");
    if (read.status === "ok") expect(Buffer.from(read.bytes).equals(Buffer.from(bytes))).toBe(true);
    expect(await storage.usage("c1")).toEqual({ usedBytes: 300_000, photoCount: 1, capBytes: expect.any(Number) });
    expect(await storage.count("c1", visitId, { kind: "facade" })).toBe(1);
  });

  it("o limite por alvo vale dentro do batch: o segundo envio não passa e nada fica pela metade", async () => {
    const storage = make();
    expect((await storage.save(input())).status).toBe("saved");
    const second = await storage.save(input({}, 2));
    expect(second).toEqual({ status: "rejected", reason: "max_photos" });
    expect(counts()).toEqual({ photos: 1, blobs: 1, events: 1 });
  });

  it.skipIf(!capped)("o teto da Empresa vale dentro do batch e é exato no limite", async () => {
    const storage = make({ capBytes: 8000 });
    expect((await storage.save(input({ kind: "facade" }, 1))).status).toBe("saved");
    expect((await storage.save(input({ kind: "checklist", checklistItemId: itemId, maxForTarget: 1 }, 2))).status).toBe("saved");
    expect(await storage.usage("c1")).toMatchObject({ usedBytes: 8000 });
    expect(await storage.save(input({ kind: "checklist", checklistItemId: itemId, maxForTarget: 5 }, 3))).toEqual({ status: "rejected", reason: "storage_full" });
    expect(counts()).toEqual({ photos: 2, blobs: 2, events: 2 });
  });

  it("não grava em Visita encerrada", async () => {
    await world.request("p1", "PATCH", `/visits/${visitId}/incomplete`, { reason: "Loja fechada" });
    const storage = make();
    expect(await storage.save(input())).toEqual({ status: "rejected", reason: "visit_closed" });
    expect(counts()).toEqual({ photos: 0, blobs: 0, events: 0 });
  });

  it("reenvio com o mesmo clientId é idempotente; bytes diferentes com o mesmo id conflitam; mesmos bytes com outro id duplicam", async () => {
    const storage = make();
    const original = input({}, 5);
    const first = await storage.save(original);
    expect(await storage.save(original)).toMatchObject({ status: "replay", photo: { id: first.status === "saved" ? first.photo.id : "" } });
    expect(await storage.save({ ...original, ...(() => { const bytes = makeJpeg(4000, 6); return { bytes, sha256: sha256(bytes) }; })() })).toEqual({ status: "client_conflict" });
    expect(await storage.save({ ...original, clientId: crypto.randomUUID() })).toMatchObject({ status: "duplicate_content" });
    expect(counts()).toEqual({ photos: 1, blobs: 1, events: 1 });
  });

  it("sequência de eventos da Visita cresce sem colisão", async () => {
    const storage = make();
    await storage.save(input({ kind: "facade" }, 1));
    await storage.save(input({ kind: "checklist", checklistItemId: itemId }, 2));
    expect(world.sqlite.prepare("SELECT sequence_number FROM visit_events WHERE visit_id=? ORDER BY sequence_number").all(visitId)).toEqual([{ sequence_number: 1 }, { sequence_number: 2 }]);
  });
});

describe.each(IMPLEMENTATIONS)("$name isolamento e remoção", ({ make }) => {
  it("não lê, conta nem remove foto de outra Empresa", async () => {
    const storage = make();
    const saved = await storage.save(input());
    if (saved.status !== "saved") throw new Error("setup");
    expect((await storage.read("c2", visitId, saved.photo.id)).status).toBe("missing");
    expect(await storage.list("c2", visitId)).toEqual([]);
    expect(await storage.count("c2", visitId)).toBe(0);
    expect((await storage.usage("c2")).usedBytes).toBe(0);
    expect(await storage.remove("c2", visitId, saved.photo.id)).toBe(false);
    expect(await storage.findByClientId("c2", visitId, saved.photo.clientId!)).toBeNull();
    expect(counts()).toEqual({ photos: 1, blobs: 1, events: 1 });
  });

  it("remover libera o espaço e o item, e o hash pode ser enviado de novo", async () => {
    const storage = make();
    const bytes = makeJpeg(4000, 8);
    const saved = await storage.save(input({ bytes, sha256: sha256(bytes) }));
    if (saved.status !== "saved") throw new Error("setup");
    expect(await storage.remove("c1", visitId, saved.photo.id)).toBe(true);
    expect(await storage.remove("c1", visitId, saved.photo.id)).toBe(false);
    expect(await storage.count("c1", visitId)).toBe(0);
    expect((await storage.usage("c1")).usedBytes).toBe(0);
    expect((await storage.read("c1", visitId, saved.photo.id)).status).toBe("missing");
    expect((await storage.save(input({ bytes, sha256: sha256(bytes) }))).status).toBe("saved");
  });
});
