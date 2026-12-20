import { beforeEach, describe, expect, it, vi } from "vitest";
import { D1PhotoStorage, type PhotoStorage, type ReceivePhotoInput, type RegisterPhotoInput, type SavePhotoInput } from "../src/photo-storage";
import { R2PhotoStorage, photoObjectKey } from "../src/photo-r2-storage";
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
function registration(overrides: Partial<RegisterPhotoInput> = {}, seed = 1): RegisterPhotoInput & { bytes: Uint8Array } {
  const bytes = makeJpeg(4000, seed);
  return { companyId: "c1", visitId, kind: "facade", checklistItemId: null, maxForTarget: 1, clientId: crypto.randomUUID(), sha256: sha256(bytes), byteSize: bytes.length, capturedAtClient: null, bytes, ...overrides };
}
const receipt = (registered: RegisterPhotoInput & { bytes: Uint8Array }, overrides: Partial<ReceivePhotoInput> = {}): ReceivePhotoInput =>
  ({ companyId: registered.companyId, visitId: registered.visitId, clientId: registered.clientId, bytes: registered.bytes, ...overrides });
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

describe.each(IMPLEMENTATIONS)("$name.register e receive: a foto em duas etapas", ({ name, make, capped }) => {
  it("register grava evento e metadados, deixa a foto esperando e não guarda bytes nem conta espaço", async () => {
    const storage = make();
    const registered = registration();
    const result = await storage.register(registered);
    expect(result.status).toBe("saved");
    if (result.status !== "saved") return;
    expect(result.photo).toMatchObject({ clientId: registered.clientId, state: "WAITING", byteSize: registered.byteSize, sha256: registered.sha256 });
    expect(counts()).toEqual({ photos: 1, blobs: 0, events: 1 });
    expect(await storage.count("c1", visitId, { kind: "facade" })).toBe(1);
    expect((await storage.list("c1", visitId)).map((photo) => photo.state)).toEqual(["WAITING"]);
    expect(await storage.usage("c1")).toMatchObject({ usedBytes: 0, photoCount: 0 });
    expect((await storage.read("c1", visitId, result.photo.id)).status).toBe("missing");
  });

  it("register respeita o limite por alvo e a Visita em andamento, e é idempotente por clientId", async () => {
    const storage = make();
    const first = registration({}, 1);
    const saved = await storage.register(first);
    expect(await storage.register(registration({}, 2))).toEqual({ status: "rejected", reason: "max_photos" });
    expect(await storage.register(first)).toMatchObject({ status: "replay", photo: { id: saved.status === "saved" ? saved.photo.id : "" } });
    expect(await storage.register({ ...first, sha256: sha256(makeJpeg(4000, 3)) })).toEqual({ status: "client_conflict" });
    expect(await storage.register({ ...first, clientId: crypto.randomUUID(), kind: "checklist", checklistItemId: itemId })).toMatchObject({ status: "duplicate_content" });
    expect(counts()).toEqual({ photos: 1, blobs: 0, events: 1 });

    await world.request("p1", "PATCH", `/visits/${visitId}/incomplete`, { reason: "Loja fechada" });
    expect(await storage.register(registration({ kind: "checklist", checklistItemId: itemId }, 4))).toEqual({ status: "rejected", reason: "visit_closed" });
    expect(counts()).toEqual({ photos: 1, blobs: 0, events: 1 });
  });

  it("receive grava os bytes, a foto passa a recebida, conta espaço e a leitura devolve os mesmos bytes", async () => {
    const storage = make();
    const bytes = makeJpeg(300_000, 7);
    const registered = registration({ bytes, sha256: sha256(bytes), byteSize: bytes.length });
    const saved = await storage.register(registered);
    if (saved.status !== "saved") throw new Error("setup");
    const received = await storage.receive(receipt(registered));
    expect(received).toMatchObject({ status: "received", photo: { id: saved.photo.id, state: "RECEIVED" } });
    expect(counts()).toEqual({ photos: 1, blobs: 1, events: 1 });
    expect(await storage.usage("c1")).toMatchObject({ usedBytes: 300_000, photoCount: 1 });
    const read = await storage.read("c1", visitId, saved.photo.id);
    expect(read.status).toBe("ok");
    if (read.status === "ok") expect(Buffer.from(read.bytes).equals(Buffer.from(bytes))).toBe(true);
  });

  it("receive de novo é repetição, e vale com a Visita já encerrada", async () => {
    const storage = make();
    const registered = registration();
    await storage.register(registered);
    await world.request("p1", "PATCH", `/visits/${visitId}/incomplete`, { reason: "Loja fechada" });
    expect((await storage.receive(receipt(registered))).status).toBe("received");
    expect((await storage.receive(receipt(registered))).status).toBe("replay");
    expect(counts()).toEqual({ photos: 1, blobs: 1, events: 1 });
  });

  it("receive confere o tamanho e o hash do registro e nada muda quando não batem", async () => {
    const storage = make();
    const registered = registration({}, 5);
    await storage.register(registered);
    expect(await storage.receive(receipt(registered, { bytes: makeJpeg(3000, 5) }))).toEqual({ status: "mismatch", reason: "size" });
    expect(await storage.receive(receipt(registered, { bytes: makeJpeg(4000, 6) }))).toEqual({ status: "mismatch", reason: "hash" });
    expect(counts()).toEqual({ photos: 1, blobs: 0, events: 1 });
    expect((await storage.list("c1", visitId))[0]?.state).toBe("WAITING");
  });

  it("receive de foto que não existe, foi removida ou é de outra Empresa ou Visita é 'não encontrada'", async () => {
    const storage = make();
    const registered = registration();
    const saved = await storage.register(registered);
    if (saved.status !== "saved") throw new Error("setup");
    expect(await storage.receive(receipt(registered, { clientId: crypto.randomUUID() }))).toEqual({ status: "not_found" });
    expect(await storage.receive(receipt(registered, { companyId: "c2" }))).toEqual({ status: "not_found" });
    expect(await storage.receive(receipt(registered, { visitId: crypto.randomUUID() }))).toEqual({ status: "not_found" });
    expect(await storage.remove("c1", visitId, saved.photo.id)).toBe(true);
    expect(await storage.receive(receipt(registered))).toEqual({ status: "not_found" });
    expect(counts()).toEqual({ photos: 1, blobs: 0, events: 1 });
  });

  it.skipIf(!capped)("o teto da Empresa vale quando os bytes chegam, é exato no limite e a foto segue esperando", async () => {
    const storage = make({ capBytes: 8000 });
    const first = registration({}, 1);
    const second = registration({ kind: "checklist", checklistItemId: itemId }, 2);
    const third = registration({ kind: "checklist", checklistItemId: itemId, maxForTarget: 5 }, 3);
    for (const registered of [first, second, third]) expect((await storage.register(registered)).status).toBe("saved");
    expect((await storage.receive(receipt(first))).status).toBe("received");
    expect((await storage.receive(receipt(second))).status).toBe("received");
    expect(await storage.usage("c1")).toMatchObject({ usedBytes: 8000 });
    expect(await storage.receive(receipt(third))).toEqual({ status: "rejected", reason: "storage_full" });
    expect(counts()).toEqual({ photos: 3, blobs: 2, events: 3 });
    expect((await storage.findByClientId("c1", visitId, third.clientId))?.state).toBe("WAITING");
  });

  it.skipIf(name !== "R2PhotoStorage")("falha ao gravar no R2 não muda a foto: ela segue esperando e a repetição funciona", async () => {
    const storage = make();
    const registered = registration();
    await storage.register(registered);
    bucket.failNext.put = new Error("R2 fora do ar");
    await expect(storage.receive(receipt(registered))).rejects.toThrow("R2 fora do ar");
    expect((await storage.findByClientId("c1", visitId, registered.clientId))?.state).toBe("WAITING");
    expect((await storage.receive(receipt(registered))).status).toBe("received");
    expect(bucket.objects.size).toBe(1);
  });

  it.skipIf(name !== "R2PhotoStorage")("foto removida enquanto os bytes subiam não deixa objeto sobrando no R2", async () => {
    const storage = make();
    const registered = registration();
    const saved = await storage.register(registered);
    if (saved.status !== "saved") throw new Error("setup");
    const put = bucket.put.bind(bucket);
    (bucket as { put: typeof bucket.put }).put = async (...args: Parameters<typeof bucket.put>) => {
      await storage.remove("c1", visitId, saved.photo.id);
      return put(...args);
    };
    expect(await storage.receive(receipt(registered))).toEqual({ status: "not_found" });
    expect(bucket.objects.size).toBe(0);
  });

  it.skipIf(name !== "R2PhotoStorage")("remover uma foto que ainda aparece esperando apaga o objeto que um envio cruzado já gravou", async () => {
    const storage = make();
    const registered = registration();
    const saved = await storage.register(registered);
    if (saved.status !== "saved") throw new Error("setup");
    // Um envio dos bytes gravou o objeto depois de a remoção ler a linha (ainda sem chave): a chave é a mesma de sempre.
    const key = photoObjectKey("c1", saved.photo.capturedAt, saved.photo.id);
    await bucket.put(key, registered.bytes);
    expect(bucket.objects.size).toBe(1);
    expect(await storage.remove("c1", visitId, saved.photo.id)).toBe(true);
    expect(bucket.objects.size).toBe(0);
  });

  it("dois registros do mesmo clientId ao mesmo tempo, com o item já cheio, voltam como repetição e não como 'máximo de fotos'", async () => {
    const storage = make();
    const registered = registration();
    const saved = await storage.register(registered);
    if (saved.status !== "saved") throw new Error("setup");
    // A retentativa passou pelas conferências de repetição antes de o primeiro registro gravar: aqui elas são simuladas como vazias.
    // O R2 delega o registro à implementação da D1 que ele guarda por dentro.
    const inner = (storage as unknown as { legacy?: D1PhotoStorage }).legacy ?? (storage as D1PhotoStorage);
    const byClient = vi.spyOn(inner, "findByClientId").mockResolvedValueOnce(null);
    const byHash = vi.spyOn(inner, "findActiveByHash").mockResolvedValueOnce(null);
    expect(await storage.register(registered)).toMatchObject({ status: "replay", photo: { id: saved.photo.id } });
    byClient.mockRestore();
    byHash.mockRestore();
    expect(counts()).toEqual({ photos: 1, blobs: 0, events: 1 });
  });
});
