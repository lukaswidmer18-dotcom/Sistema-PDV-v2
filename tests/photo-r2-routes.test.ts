import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import app from "../src/index";
import { D1PhotoStorage } from "../src/photo-storage";
import { R2PhotoStorage } from "../src/photo-r2-storage";
import { expireVisitPhotos } from "../src/scheduled-jobs";
import { createWorld, makeJpeg, sha256, type TestWorld } from "./photo-fixture";
import { createFakeR2, type FakeR2 } from "./r2-fake";

/** As rotas de foto com o bucket ligado ao Worker (binding PHOTOS): mesmas regras de acesso, bytes no R2. */
let world: TestWorld;
let bucket: FakeR2;
let visitId: string;

beforeEach(async () => {
  world = await createWorld();
  bucket = createFakeR2();
  (world.env as Record<string, unknown>).PHOTOS = bucket;
  await world.publishChecklist([{ label: "Exposição", required: true, minPhotos: 1, maxPhotos: 2 }]);
  visitId = (await world.startVisit("p1")).id;
});

async function uploadFacade() {
  const response = await world.upload("p1", visitId, { kind: "facade" });
  expect(response.status).toBe(201);
  return (await world.json<{ photo: { id: string } }>(response)).photo.id;
}
const objectKeyOf = (id: string) => (world.sqlite.prepare("SELECT object_key FROM visit_photos WHERE id=?").get(id) as { object_key: string }).object_key;

describe("rotas de foto com R2", () => {
  it("o app envia a foto, o Worker grava os bytes no R2 e o registro na D1", async () => {
    const id = await uploadFacade();
    expect(bucket.objects.has(objectKeyOf(id))).toBe(true);
    expect(world.sqlite.prepare("SELECT COUNT(*) AS n FROM visit_photo_blobs").get()).toEqual({ n: 0 });
    expect(world.sqlite.prepare("SELECT upload_state,mime_type FROM visit_photos WHERE id=?").get(id)).toEqual({ upload_state: "RECEIVED", mime_type: "image/jpeg" });
  });

  it("recusa foto de tipo diferente de JPEG, com hash que não confere ou grande demais, sem tocar no R2", async () => {
    const notJpeg = new Uint8Array(4096).fill(7);
    expect((await world.upload("p1", visitId, { kind: "facade", bytes: notJpeg })).status).toBe(422);
    const bytes = makeJpeg(4096, 3);
    expect((await world.upload("p1", visitId, { kind: "facade", bytes, sha256: sha256(makeJpeg(4096, 4)) })).status).toBe(422);
    expect(bucket.puts).toEqual([]);
  });

  it("devolve os mesmos bytes, só pelo Worker, com private, no-store e sem URL pública", async () => {
    const bytes = makeJpeg(5000, 11);
    const sent = await world.upload("p1", visitId, { kind: "facade", bytes });
    const id = (await world.json<{ photo: { id: string } }>(sent)).photo.id;
    const read = await world.request("a1", "GET", `/visits/${visitId}/photos/${id}`);
    expect(read.status).toBe(200);
    expect(read.headers.get("cache-control")).toBe("private, no-store");
    expect(read.headers.get("location")).toBeNull();
    expect(Buffer.from(await read.arrayBuffer()).equals(Buffer.from(bytes))).toBe(true);
    const listed = JSON.stringify(await (await world.request("a1", "GET", `/visits/${visitId}/photos`)).json());
    expect(listed).not.toContain("c/c1/");
    expect(listed).not.toContain(objectKeyOf(id));
  });

  it("Admin da Empresa, Supervisor da Região e Promotor dono leem; outro Promotor, outra Região e outra Empresa recebem 'não encontrado'", async () => {
    const id = await uploadFacade();
    const path = `/visits/${visitId}/photos/${id}`;
    for (const user of ["a1", "s1", "p1"]) expect((await world.request(user, "GET", path)).status, user).toBe(200);
    for (const user of ["p2", "s2", "a2", "p3"]) {
      const refused = await world.request(user, "GET", path);
      expect(refused.status, user).toBe(404);
      expect(refused.headers.get("cache-control")).toBe("private, no-store");
    }
    expect((await world.request("d1", "GET", path)).status).toBe(403);
  });

  it("remover a foto de uma Visita em andamento apaga o objeto do R2", async () => {
    const id = await uploadFacade();
    const key = objectKeyOf(id);
    expect((await world.request("p1", "DELETE", `/visits/${visitId}/photos/${id}`)).status).toBe(200);
    expect(bucket.objects.has(key)).toBe(false);
    expect(world.sqlite.prepare("SELECT upload_state FROM visit_photos WHERE id=?").get(id)).toEqual({ upload_state: "REJECTED" });
  });

  it("objeto adulterado no bucket vira erro 500 'corrompida', nunca bytes errados", async () => {
    const id = await uploadFacade();
    bucket.objects.set(objectKeyOf(id), { bytes: makeJpeg(4096, 50), contentType: "image/jpeg" });
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const read = await world.request("a1", "GET", `/visits/${visitId}/photos/${id}`);
    errors.mockRestore();
    expect(read.status).toBe(500);
    expect(await world.json(read)).toMatchObject({ code: "photo_corrupt" });
  });

  it("depois de 12 meses o detalhe da Visita mostra 'foto expirada' e a leitura devolve 410, não erro", async () => {
    const old = new Date(); old.setUTCMonth(old.getUTCMonth() - 13);
    const saved = await new R2PhotoStorage(world.d1, bucket, { now: () => old }).save({
      companyId: "c1", visitId, kind: "facade", checklistItemId: null, maxForTarget: 1, clientId: crypto.randomUUID(), sha256: sha256(makeJpeg(4096, 9)), bytes: makeJpeg(4096, 9), capturedAtClient: null,
    });
    if (saved.status !== "saved") throw new Error("setup");
    await expireVisitPhotos(world.d1, "c1", new Date());
    const read = await world.request("a1", "GET", `/visits/${visitId}/photos/${saved.photo.id}`);
    expect(read.status).toBe(410);
    expect(await world.json(read)).toMatchObject({ code: "photo_expired", error: expect.stringMatching(/expirada/i) });
    const detail = await world.json<{ photos: unknown[]; expiredPhotos: Array<{ id: string }> }>(await world.request("a1", "GET", `/visits/${visitId}/photos`));
    expect(detail.photos).toEqual([]);
    expect(detail.expiredPhotos.map((photo) => photo.id)).toEqual([saved.photo.id]);
  });

  it("sem o binding PHOTOS o Worker continua gravando na D1 (nada muda até o bucket existir)", async () => {
    delete (world.env as Record<string, unknown>).PHOTOS;
    const id = await uploadFacade();
    expect(objectKeyOf(id)).toMatch(/^d1:/);
    expect(world.sqlite.prepare("SELECT COUNT(*) AS n FROM visit_photo_blobs").get()).toEqual({ n: 1 });
    expect(bucket.puts).toEqual([]);
  });
});

describe("migração pelo Master", () => {
  const masterToken = "master-token-teste";
  const callMaster = (companyId: string, body?: unknown, token: string | null = masterToken) => app.request(`/api/master/companies/${companyId}/photos/migrate`, {
    method: "POST", headers: { "content-type": "application/json", ...(token ? { cookie: `master-session=${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body),
  }, world.env);

  beforeEach(() => {
    world.sqlite.prepare("INSERT INTO master_users(id,username,username_key,email,password_hash) VALUES ('m1','Master Teste','master teste','m@example.com','x')").run();
    world.sqlite.prepare("INSERT INTO master_sessions(id,master_user_id,token_hash,expires_at,mfa_verified) VALUES ('ms1','m1',?,datetime('now','+8 hours'),1)").run(createHash("sha256").update(masterToken).digest("base64"));
  });

  it("migra as fotos da Empresa, registra na auditoria e informa o que sobrou", async () => {
    const legacy = new D1PhotoStorage(world.d1);
    const bytes = makeJpeg(4096, 21);
    const saved = await legacy.save({ companyId: "c1", visitId, kind: "facade", checklistItemId: null, maxForTarget: 1, clientId: crypto.randomUUID(), sha256: sha256(bytes), bytes, capturedAtClient: null });
    if (saved.status !== "saved") throw new Error("setup");
    const response = await callMaster("c1", {});
    expect(response.status).toBe(200);
    expect(await world.json(response)).toEqual({ migrated: 1, divergent: [], next: null, remaining: 0 });
    expect(objectKeyOf(saved.photo.id)).toMatch(/^c\/c1\//);
    expect(world.sqlite.prepare("SELECT COUNT(*) AS n FROM master_audit_log WHERE action='company.photos.migrate'").get()).toEqual({ n: 1 });
  });

  it("exige o Master, a Empresa e o bucket ligado", async () => {
    expect((await callMaster("c1", {}, null)).status).toBe(401);
    expect((await callMaster("nao-existe", {})).status).toBe(404);
    delete (world.env as Record<string, unknown>).PHOTOS;
    expect((await callMaster("c1", {})).status).toBe(409);
  });
});

describe("foto em duas etapas com R2", () => {
  it("o registro não toca no bucket; os bytes sobem depois, vão para o R2 e a foto passa a recebida", async () => {
    const { response, clientId, bytes } = await world.registerPhoto("p1", visitId, { kind: "facade", bytes: makeJpeg(20_000, 12) });
    expect(response.status).toBe(201);
    expect(bucket.puts).toEqual([]);
    const id = (await world.json<{ photo: { id: string } }>(response)).photo.id;
    expect(world.sqlite.prepare("SELECT upload_state,object_key FROM visit_photos WHERE id=?").get(id)).toEqual({ upload_state: "WAITING", object_key: null });

    const sent = await world.putBytes("p1", visitId, clientId, bytes);
    expect(sent.status).toBe(200);
    expect(bucket.puts).toHaveLength(1);
    expect(bucket.objects.has(objectKeyOf(id))).toBe(true);
    expect(world.sqlite.prepare("SELECT COUNT(*) AS n FROM visit_photo_blobs").get()).toEqual({ n: 0 });
    expect(world.sqlite.prepare("SELECT upload_state FROM visit_photos WHERE id=?").get(id)).toEqual({ upload_state: "RECEIVED" });

    const read = await world.request("a1", "GET", `/visits/${visitId}/photos/${id}`);
    expect(Buffer.from(await read.arrayBuffer()).equals(Buffer.from(bytes))).toBe(true);
  });

  it("os bytes de outra foto, com o hash errado ou repetidos não gravam nada novo no bucket", async () => {
    const { clientId, bytes } = await world.registerPhoto("p1", visitId, { kind: "facade", bytes: makeJpeg(5000, 13) });
    expect((await world.putBytes("p1", visitId, clientId, makeJpeg(5000, 14))).status).toBe(422);
    expect(bucket.puts).toEqual([]);
    expect((await world.putBytes("p1", visitId, clientId, bytes)).status).toBe(200);
    expect((await world.putBytes("p1", visitId, clientId, bytes)).status).toBe(200);
    expect(bucket.puts).toHaveLength(1);
  });
});
