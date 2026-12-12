import { beforeEach, describe, expect, it } from "vitest";
import { Hono } from "hono";
import { createPhotoRoutes } from "../src/photo-routes";
import { D1PhotoStorage } from "../src/photo-storage";
import { PHOTO_MAX_BYTES } from "../src/photo-domain";
import { createWorld, makeJpeg, sha256, type TestWorld } from "./photo-fixture";

let world: TestWorld;
beforeEach(async () => { world = await createWorld(); });

type ErrorBody = { error: string; code: string };
const errorOf = async (response: Response) => world.json<ErrorBody>(response);

async function visitWithChecklist() {
  await world.publishChecklist([
    { label: "Exposição", required: true, minPhotos: 1, maxPhotos: 2 },
    { label: "Preço", required: false, minPhotos: 0, maxPhotos: 1 },
  ]);
  const visit = await world.startVisit("p1");
  const [exposure, price] = await world.itemIds(visit.id);
  return { visit, exposure, price };
}

describe("regras do envio de foto", () => {
  it("exige a fachada antes de qualquer item do checklist e aceita a fachada uma única vez", async () => {
    const { visit, exposure } = await visitWithChecklist();
    const early = await world.upload("p1", visit.id, { kind: "checklist", checklistItemId: exposure });
    expect(early.status).toBe(409);
    expect((await errorOf(early)).code).toBe("facade_required");

    expect((await world.upload("p1", visit.id, { kind: "facade" })).status).toBe(201);
    expect((await world.upload("p1", visit.id, { kind: "checklist", checklistItemId: exposure })).status).toBe(201);

    const second = await world.upload("p1", visit.id, { kind: "facade" });
    expect(second.status).toBe(409);
    expect((await errorOf(second)).code).toBe("max_photos");
  });

  it("respeita o máximo de fotos por item", async () => {
    const { visit, exposure, price } = await visitWithChecklist();
    await world.upload("p1", visit.id, { kind: "facade" });
    expect((await world.upload("p1", visit.id, { kind: "checklist", checklistItemId: exposure })).status).toBe(201);
    expect((await world.upload("p1", visit.id, { kind: "checklist", checklistItemId: exposure })).status).toBe(201);
    const third = await world.upload("p1", visit.id, { kind: "checklist", checklistItemId: exposure });
    expect(third.status).toBe(409);
    expect((await errorOf(third)).code).toBe("max_photos");
    expect((await world.upload("p1", visit.id, { kind: "checklist", checklistItemId: price })).status).toBe(201);
    expect(world.sqlite.prepare("SELECT COUNT(*) AS n FROM visit_photos WHERE visit_id=? AND checklist_item_id=?").get(visit.id, exposure)).toEqual({ n: 2 });
  });

  it("valida o JPEG pelos bytes e não pelo nome ou tipo declarado", async () => {
    const { visit } = await visitWithChecklist();
    const png = new Uint8Array(4096).fill(7);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const notJpeg = await world.upload("p1", visit.id, { kind: "facade", bytes: png, filename: "fachada.jpg" });
    expect(notJpeg.status).toBe(422);
    expect((await errorOf(notJpeg)).code).toBe("not_jpeg");

    const truncated = makeJpeg(4096, 3).slice(0, 3000);
    const cut = await world.upload("p1", visit.id, { kind: "facade", bytes: truncated });
    expect(cut.status).toBe(422);

    const tiny = await world.upload("p1", visit.id, { kind: "facade", bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]) });
    expect(tiny.status).toBe(422);
    expect(world.sqlite.prepare("SELECT COUNT(*) AS n FROM visit_photos").get()).toEqual({ n: 0 });
  });

  it("recusa foto acima do limite com mensagem clara, sem gravar nada", async () => {
    const { visit } = await visitWithChecklist();
    const response = await world.upload("p1", visit.id, { kind: "facade", bytes: makeJpeg(PHOTO_MAX_BYTES + 1, 5) });
    expect(response.status).toBe(413);
    const body = await errorOf(response);
    expect(body.code).toBe("too_large");
    expect(body.error).toContain("1,4 MB");
    expect(world.sqlite.prepare("SELECT COUNT(*) AS n FROM visit_photo_blobs").get()).toEqual({ n: 0 });
  });

  it("confere o checksum informado pelo aparelho", async () => {
    const { visit } = await visitWithChecklist();
    const response = await world.upload("p1", visit.id, { kind: "facade", sha256: "0".repeat(64) });
    expect(response.status).toBe(422);
    expect((await errorOf(response)).code).toBe("hash_mismatch");
  });

  it("é idempotente por clientId, mesmo com o item já no limite", async () => {
    const { visit, price } = await visitWithChecklist();
    await world.upload("p1", visit.id, { kind: "facade" });
    const bytes = makeJpeg(5000, 9);
    const clientId = crypto.randomUUID();
    const first = await world.upload("p1", visit.id, { kind: "checklist", checklistItemId: price, clientId, bytes });
    expect(first.status).toBe(201);
    const firstBody = await world.json<{ photo: { id: string }; replay: boolean }>(first);
    expect(firstBody.replay).toBe(false);

    const again = await world.upload("p1", visit.id, { kind: "checklist", checklistItemId: price, clientId, bytes });
    expect(again.status).toBe(200);
    const againBody = await world.json<{ photo: { id: string }; replay: boolean }>(again);
    expect(againBody).toMatchObject({ replay: true, photo: { id: firstBody.photo.id } });
    expect(world.sqlite.prepare("SELECT COUNT(*) AS n FROM visit_photos WHERE client_id=?").get(clientId)).toEqual({ n: 1 });
    expect(world.sqlite.prepare("SELECT COUNT(*) AS n FROM visit_events WHERE event_type='photo_recorded'").get()).toEqual({ n: 2 });

    const conflict = await world.upload("p1", visit.id, { kind: "checklist", checklistItemId: price, clientId, bytes: makeJpeg(5000, 10) });
    expect(conflict.status).toBe(409);
    expect((await errorOf(conflict)).code).toBe("client_conflict");
  });

  it("recusa os mesmos bytes com outro clientId na mesma Visita", async () => {
    const { visit, exposure } = await visitWithChecklist();
    const bytes = makeJpeg(5000, 11);
    await world.upload("p1", visit.id, { kind: "facade", bytes });
    const response = await world.upload("p1", visit.id, { kind: "checklist", checklistItemId: exposure, bytes });
    expect(response.status).toBe(409);
    expect((await errorOf(response)).code).toBe("duplicate_photo");
  });

  it("só aceita item da versão do checklist fixada na Visita e que esteja ativo", async () => {
    const { visit } = await visitWithChecklist();
    await world.upload("p1", visit.id, { kind: "facade" });
    const unknown = await world.upload("p1", visit.id, { kind: "checklist", checklistItemId: crypto.randomUUID() });
    expect(unknown.status).toBe(422);
    expect((await errorOf(unknown)).code).toBe("item_not_found");

    // Nova versão publicada depois: o item da versão nova não vale para a Visita que começou com a antiga.
    await world.publishChecklist([{ label: "Outro item", required: true, minPhotos: 1, maxPhotos: 1 }]);
    const newest = world.sqlite.prepare("SELECT i.id FROM checklist_items i JOIN checklist_versions v ON v.id=i.checklist_version_id WHERE v.is_current=1").get() as { id: string };
    const wrongVersion = await world.upload("p1", visit.id, { kind: "checklist", checklistItemId: newest.id });
    expect(wrongVersion.status).toBe(422);

    await world.publishChecklist([{ label: "Desligado", required: false, minPhotos: 0, maxPhotos: 1, active: false }]);
    const second = await world.startVisit("p2");
    await world.upload("p2", second.id, { kind: "facade" });
    const [inactive] = await world.itemIds(second.id);
    const response = await world.upload("p2", second.id, { kind: "checklist", checklistItemId: inactive });
    expect(response.status).toBe(422);
    expect((await errorOf(response)).code).toBe("item_inactive");
  });

  it("Visita sem checklist publicado aceita a fachada e recusa item de checklist", async () => {
    const visit = await world.startVisit("p1");
    expect(visit.checklistVersionId).toBeNull();
    expect((await world.upload("p1", visit.id, { kind: "facade" })).status).toBe(201);
    const response = await world.upload("p1", visit.id, { kind: "checklist", checklistItemId: crypto.randomUUID() });
    expect(response.status).toBe(409);
    expect((await errorOf(response)).code).toBe("no_checklist");
  });

  it("registra a hora do servidor, o hash e a prova de integridade", async () => {
    const { visit } = await visitWithChecklist();
    const bytes = makeJpeg(6000, 21);
    const before = Date.now();
    const clientTime = "2026-12-12T10:00:00.000Z";
    const form = world.photoForm({ kind: "facade", bytes });
    form.set("capturedAt", clientTime);
    const response = await world.request("p1", "POST", `/visits/${visit.id}/photos`, form);
    expect(response.status).toBe(201);
    const row = world.sqlite.prepare("SELECT sha256,byte_size,captured_at,captured_at_client,object_key,upload_state,watermark_version,metadata_signature FROM visit_photos").get() as Record<string, unknown>;
    expect(row).toMatchObject({ sha256: sha256(bytes), byte_size: 6000, captured_at_client: clientTime, upload_state: "RECEIVED", watermark_version: 1 });
    expect(Date.parse(String(row.captured_at))).toBeGreaterThanOrEqual(before - 1000);
    expect(String(row.object_key)).toMatch(/^d1:visit-photo:/);
    expect(String(row.metadata_signature)).toMatch(/^unsigned-v1:[0-9a-f]{64}$/);
    expect(world.sqlite.prepare("SELECT event_type,sequence_number FROM visit_events WHERE visit_id=?").all(visit.id)).toContainEqual({ event_type: "photo_recorded", sequence_number: 1 });
  });
});

describe("quem pode enviar", () => {
  it("só o Promotor dono da Visita em andamento", async () => {
    const { visit } = await visitWithChecklist();
    expect((await world.upload(null as unknown as string, visit.id, { kind: "facade" })).status).toBe(401);
    expect((await world.upload("a1", visit.id, { kind: "facade" })).status).toBe(403);
    expect((await world.upload("s1", visit.id, { kind: "facade" })).status).toBe(403);
    expect((await world.upload("p2", visit.id, { kind: "facade" })).status).toBe(404);
    expect((await world.upload("p3", visit.id, { kind: "facade" })).status).toBe(404);
    expect(world.sqlite.prepare("SELECT COUNT(*) AS n FROM visit_photos").get()).toEqual({ n: 0 });
  });

  it("recusa foto depois que a Visita foi encerrada", async () => {
    const { visit } = await visitWithChecklist();
    expect((await world.request("p1", "PATCH", `/visits/${visit.id}/incomplete`, { reason: "Loja fechada" })).status).toBe(200);
    const response = await world.upload("p1", visit.id, { kind: "facade" });
    expect(response.status).toBe(409);
    expect((await errorOf(response)).code).toBe("visit_closed");
  });
});

describe("teto de armazenamento da Empresa", () => {
  function appWithCap(capBytes: number) {
    const photoApp = new Hono().basePath("/api");
    photoApp.route("/", createPhotoRoutes({
      requireUser: async (c: never) => { const id = (c as { req: { header(name: string): string | undefined } }).req.header("x-user"); return id ? world.sqlite.prepare("SELECT id,company_id,role FROM users WHERE id=?").get(id) as { id: string; company_id: string; role: string } : null; },
      operationDatabase: () => world.d1,
      roleIsAdmin: (role: string) => role === "admin" || role === "admin_terceiro",
      roleIsPromoter: (role: string) => role === "promotor" || role === "promotor_terceiro",
      createStorage: (db) => new D1PhotoStorage(db, { capBytes }),
    }));
    return photoApp;
  }

  it("recusa com mensagem explícita ao atingir o teto e não grava nada pela metade", async () => {
    const { visit } = await visitWithChecklist();
    const photoApp = appWithCap(9000);
    const send = (bytes: Uint8Array, kind = "facade") => photoApp.request(`http://localhost/api/visits/${visit.id}/photos`, { method: "POST", headers: { "x-user": "p1" }, body: world.photoForm({ kind, bytes }) });
    expect((await send(makeJpeg(5000, 1))).status).toBe(201);
    const full = await send(makeJpeg(5000, 2), "facade");
    expect(full.status).toBe(409);
    // A fachada já existe; o segundo teste de teto usa outro alvo.
    const exposure = (await world.itemIds(visit.id))[0];
    const overflow = await photoApp.request(`http://localhost/api/visits/${visit.id}/photos`, { method: "POST", headers: { "x-user": "p1" }, body: world.photoForm({ kind: "checklist", checklistItemId: exposure, bytes: makeJpeg(5000, 3) }) });
    expect(overflow.status).toBe(507);
    const body = await errorOf(overflow);
    expect(body.code).toBe("storage_full");
    expect(body.error).toContain("cheio");
    expect(world.sqlite.prepare("SELECT COUNT(*) AS n FROM visit_photos").get()).toEqual({ n: 1 });
    expect(world.sqlite.prepare("SELECT COUNT(*) AS n FROM visit_photo_blobs").get()).toEqual({ n: 1 });
    expect(world.sqlite.prepare("SELECT COUNT(*) AS n FROM visit_events WHERE event_type='photo_recorded'").get()).toEqual({ n: 1 });
  });
});
