import { beforeEach, describe, expect, it } from "vitest";
import { Hono } from "hono";
import { createPhotoRoutes } from "../src/photo-routes";
import { D1PhotoStorage } from "../src/photo-storage";
import { PHOTO_MAX_BYTES, PHOTO_MIN_BYTES } from "../src/photo-domain";
import { createWorld, makeJpeg, sha256, type TestWorld } from "./photo-fixture";

/**
 * Foto em duas etapas (spec fila-offline, ticket 02): o registro (metadados e hash) chega primeiro e a foto fica `WAITING`; os bytes
 * sobem depois por outra rota e só então ela vira `RECEIVED`. O encerramento da Visita conta o registro, não os bytes.
 */
let world: TestWorld;
beforeEach(async () => { world = await createWorld(); });

type ErrorBody = { error: string; code: string };
type PhotoBody = { photo: { id: string; clientId: string; bytesReceived: boolean; byteSize: number; sha256: string; kind: string }; replay: boolean };
const errorOf = (response: Response) => world.json<ErrorBody>(response);
const count = (sql: string, ...args: string[]) => (world.sqlite.prepare(sql).get(...args) as { n: number }).n;
const stateOf = (clientId: string) => (world.sqlite.prepare("SELECT upload_state FROM visit_photos WHERE client_id=?").get(clientId) as { upload_state: string }).upload_state;

async function visitWithChecklist() {
  await world.publishChecklist([
    { label: "Exposição", required: false, minPhotos: 0, maxPhotos: 2 },
    { label: "Preço", required: false, minPhotos: 0, maxPhotos: 1 },
  ]);
  const visit = await world.startVisit("p1");
  const [exposure, price] = await world.itemIds(visit.id);
  return { visit, exposure, price };
}
const closeVisit = (visitId: string) => world.request("p1", "PATCH", `/visits/${visitId}/incomplete`, { reason: "Loja fechada" });

describe("POST /visits/:id/photo-records: registrar a foto antes dos bytes", () => {
  it("aceita o registro, deixa a foto esperando os bytes e conta evento e metadados, sem guardar bytes", async () => {
    const { visit } = await visitWithChecklist();
    const { response, clientId, bytes } = await world.registerPhoto("p1", visit.id, { kind: "facade" });
    expect(response.status).toBe(201);
    const body = await world.json<PhotoBody>(response);
    expect(body).toMatchObject({ replay: false, photo: { clientId, kind: "facade", byteSize: bytes.length, sha256: sha256(bytes), bytesReceived: false } });
    expect(stateOf(clientId)).toBe("WAITING");
    expect(count("SELECT COUNT(*) AS n FROM visit_photo_blobs")).toBe(0);
    expect(count("SELECT COUNT(*) AS n FROM visit_events WHERE visit_id=? AND event_type='photo_recorded'", visit.id)).toBe(1);
  });

  it("reenviar o mesmo registro devolve o original, sem linha nem evento novo, mesmo com a Visita já encerrada", async () => {
    const { visit } = await visitWithChecklist();
    const first = await world.registerPhoto("p1", visit.id, { kind: "facade" });
    const id = (await world.json<PhotoBody>(first.response)).photo.id;

    const again = await world.request("p1", "POST", `/visits/${visit.id}/photo-records`, first.body);
    expect(again.status).toBe(200);
    expect(await world.json<PhotoBody>(again)).toMatchObject({ replay: true, photo: { id } });

    expect((await closeVisit(visit.id)).status).toBe(200);
    const afterClose = await world.request("p1", "POST", `/visits/${visit.id}/photo-records`, first.body);
    expect(afterClose.status).toBe(200);
    expect(await world.json<PhotoBody>(afterClose)).toMatchObject({ replay: true, photo: { id } });
    expect(count("SELECT COUNT(*) AS n FROM visit_photos WHERE visit_id=?", visit.id)).toBe(1);
    expect(count("SELECT COUNT(*) AS n FROM visit_events WHERE visit_id=? AND event_type='photo_recorded'", visit.id)).toBe(1);
  });

  it("o mesmo clientId com outro hash é conflito; o mesmo hash com outro clientId é foto repetida", async () => {
    const { visit, exposure } = await visitWithChecklist();
    const first = await world.registerPhoto("p1", visit.id, { kind: "facade", bytes: makeJpeg(4000, 5) });
    const conflict = await world.request("p1", "POST", `/visits/${visit.id}/photo-records`, { ...first.body, sha256: sha256(makeJpeg(4000, 6)) });
    expect(conflict.status).toBe(409);
    expect((await errorOf(conflict)).code).toBe("client_conflict");

    const repeated = await world.registerPhoto("p1", visit.id, { kind: "checklist", checklistItemId: exposure, bytes: makeJpeg(4000, 5) });
    expect(repeated.response.status).toBe(409);
    expect((await errorOf(repeated.response)).code).toBe("duplicate_photo");
  });

  it("vale as mesmas regras do envio completo: fachada primeiro, uma só fachada, máximo por item e item do checklist da Visita", async () => {
    const { visit, exposure, price } = await visitWithChecklist();
    const early = await world.registerPhoto("p1", visit.id, { kind: "checklist", checklistItemId: exposure });
    expect(early.response.status).toBe(409);
    expect((await errorOf(early.response)).code).toBe("facade_required");

    expect((await world.registerPhoto("p1", visit.id, { kind: "facade" })).response.status).toBe(201);
    const secondFacade = await world.registerPhoto("p1", visit.id, { kind: "facade" });
    expect(secondFacade.response.status).toBe(409);
    expect((await errorOf(secondFacade.response)).code).toBe("max_photos");

    expect((await world.registerPhoto("p1", visit.id, { kind: "checklist", checklistItemId: price })).response.status).toBe(201);
    const overItem = await world.registerPhoto("p1", visit.id, { kind: "checklist", checklistItemId: price });
    expect(overItem.response.status).toBe(409);
    expect((await errorOf(overItem.response)).code).toBe("max_photos");

    const unknown = await world.registerPhoto("p1", visit.id, { kind: "checklist", checklistItemId: crypto.randomUUID() });
    expect(unknown.response.status).toBe(422);
    expect((await errorOf(unknown.response)).code).toBe("item_not_found");
    expect(count("SELECT COUNT(*) AS n FROM visit_photos WHERE visit_id=?", visit.id)).toBe(2);
  });

  it("recusa campo faltando ou fora do formato, tamanho absurdo e Visita encerrada, sem gravar nada", async () => {
    const { visit } = await visitWithChecklist();
    const base = world.photoRecordBody({ kind: "facade" }).body;
    const send = (patch: Record<string, unknown>) => world.request("p1", "POST", `/visits/${visit.id}/photo-records`, { ...base, ...patch });

    for (const patch of [{ sha256: undefined }, { sha256: "xyz" }, { byteSize: undefined }, { byteSize: "4096" }, { byteSize: 4096.5 }, { kind: "outra" }, { clientId: "nao-uuid" }, { capturedAt: "ontem" }]) {
      const response = await send(patch);
      expect(response.status, JSON.stringify(patch)).toBe(400);
    }
    const tiny = await send({ byteSize: PHOTO_MIN_BYTES - 1 });
    expect(tiny.status).toBe(422);
    expect((await errorOf(tiny)).code).toBe("too_small");
    const huge = await send({ byteSize: PHOTO_MAX_BYTES + 1 });
    expect(huge.status).toBe(413);
    expect((await errorOf(huge)).code).toBe("too_large");
    expect(count("SELECT COUNT(*) AS n FROM visit_photos")).toBe(0);

    await closeVisit(visit.id);
    const closed = await send({});
    expect(closed.status).toBe(409);
    expect((await errorOf(closed)).code).toBe("visit_closed");
    expect(count("SELECT COUNT(*) AS n FROM visit_photos")).toBe(0);
  });

  it("só o Promotor dono da Visita registra: sem sessão 401, outro perfil 403, outro Promotor e outra Empresa 404", async () => {
    const { visit } = await visitWithChecklist();
    const body = world.photoRecordBody({ kind: "facade" }).body;
    const post = (user: string | null) => world.request(user, "POST", `/visits/${visit.id}/photo-records`, body);
    expect((await post(null)).status).toBe(401);
    expect((await post("a1")).status).toBe(403);
    expect((await post("s1")).status).toBe(403);
    expect((await post("p2")).status).toBe(404);
    expect((await post("p3")).status).toBe(404);
    expect(count("SELECT COUNT(*) AS n FROM visit_photos")).toBe(0);
  });

  it("a Visita pode ser encerrada só com os registros: a fachada esperando os bytes já conta", async () => {
    const { visit } = await visitWithChecklist();
    const withoutFacade = await world.request("p1", "PATCH", `/visits/${visit.id}/finish`, { boxesGenerated: 1, noProductsFound: true });
    expect(withoutFacade.status).toBe(422);

    await world.registerPhoto("p1", visit.id, { kind: "facade" });
    const finished = await world.request("p1", "PATCH", `/visits/${visit.id}/finish`, { boxesGenerated: 1, noProductsFound: true });
    expect(finished.status).toBe(200);
    expect(count("SELECT COUNT(*) AS n FROM visit_photos WHERE visit_id=? AND upload_state='WAITING'", visit.id)).toBe(1);
  });

  it("a lista da Visita traz só fotos com bytes em `photos`; a que espera os bytes vai em `waitingPhotos`, e a leitura dela diz que não existe ainda", async () => {
    const { visit } = await visitWithChecklist();
    const { response, clientId, bytes } = await world.registerPhoto("p1", visit.id, { kind: "facade" });
    const id = (await world.json<PhotoBody>(response)).photo.id;
    type Listing = { photos: Array<{ clientId: string; bytesReceived: boolean }>; waitingPhotos: Array<{ clientId: string; bytesReceived: boolean }> };
    const list = await world.json<Listing>(await world.request("p1", "GET", `/visits/${visit.id}/photos`));
    expect(list.photos).toEqual([]);
    expect(list.waitingPhotos).toEqual([expect.objectContaining({ clientId, bytesReceived: false })]);
    const read = await world.request("p1", "GET", `/visits/${visit.id}/photos/${id}`);
    expect(read.status).toBe(404);
    expect((await errorOf(read)).code).toBe("photo_not_found");

    expect((await world.putBytes("p1", visit.id, clientId, bytes)).status).toBe(200);
    const after = await world.json<Listing>(await world.request("p1", "GET", `/visits/${visit.id}/photos`));
    expect(after.photos).toEqual([expect.objectContaining({ clientId, bytesReceived: true })]);
    expect(after.waitingPhotos).toEqual([]);
  });
});

describe("PUT /visits/:id/photos/:clientId/bytes: os bytes de uma foto já registrada", () => {
  it("grava os bytes, a foto passa a recebida e a leitura devolve os mesmos bytes", async () => {
    const { visit } = await visitWithChecklist();
    const { response, clientId, bytes } = await world.registerPhoto("p1", visit.id, { kind: "facade", bytes: makeJpeg(30_000, 9) });
    const id = (await world.json<PhotoBody>(response)).photo.id;

    const sent = await world.putBytes("p1", visit.id, clientId, bytes);
    expect(sent.status).toBe(200);
    expect(await world.json<PhotoBody>(sent)).toMatchObject({ replay: false, photo: { id, bytesReceived: true } });
    expect(stateOf(clientId)).toBe("RECEIVED");
    expect(count("SELECT COUNT(*) AS n FROM visit_photo_blobs")).toBe(1);

    const read = await world.request("a1", "GET", `/visits/${visit.id}/photos/${id}`);
    expect(read.status).toBe(200);
    expect(Buffer.from(await read.arrayBuffer()).equals(Buffer.from(bytes))).toBe(true);
    expect(count("SELECT COUNT(*) AS n FROM visit_events WHERE visit_id=? AND event_type='photo_recorded'", visit.id)).toBe(1);
  });

  it("enviar os bytes de novo devolve o resultado original, sem gravar de novo", async () => {
    const { visit } = await visitWithChecklist();
    const { clientId, bytes } = await world.registerPhoto("p1", visit.id, { kind: "facade" });
    await world.putBytes("p1", visit.id, clientId, bytes);
    const again = await world.putBytes("p1", visit.id, clientId, bytes);
    expect(again.status).toBe(200);
    expect(await world.json<PhotoBody>(again)).toMatchObject({ replay: true, photo: { bytesReceived: true } });
    expect(count("SELECT COUNT(*) AS n FROM visit_photo_blobs")).toBe(1);
  });

  it("a Visita encerrada não impede os bytes: a foto foi registrada antes do encerramento", async () => {
    const { visit } = await visitWithChecklist();
    const { clientId, bytes } = await world.registerPhoto("p1", visit.id, { kind: "facade" });
    expect((await closeVisit(visit.id)).status).toBe(200);
    const sent = await world.putBytes("p1", visit.id, clientId, bytes);
    expect(sent.status).toBe(200);
    expect(stateOf(clientId)).toBe("RECEIVED");
  });

  it("confere o que foi registrado: hash, tamanho e formato; a foto segue esperando", async () => {
    const { visit } = await visitWithChecklist();
    const { clientId, bytes } = await world.registerPhoto("p1", visit.id, { kind: "facade", bytes: makeJpeg(5000, 3) });

    const otherSameSize = await world.putBytes("p1", visit.id, clientId, makeJpeg(5000, 4));
    expect(otherSameSize.status).toBe(422);
    expect((await errorOf(otherSameSize)).code).toBe("hash_mismatch");

    const shorter = await world.putBytes("p1", visit.id, clientId, makeJpeg(4500, 3));
    expect(shorter.status).toBe(422);
    expect((await errorOf(shorter)).code).toBe("size_mismatch");

    const notJpeg = new Uint8Array(bytes.length).fill(7);
    const garbage = await world.putBytes("p1", visit.id, clientId, notJpeg);
    expect(garbage.status).toBe(422);
    expect((await errorOf(garbage)).code).toBe("not_jpeg");

    expect(stateOf(clientId)).toBe("WAITING");
    expect(count("SELECT COUNT(*) AS n FROM visit_photo_blobs")).toBe(0);
    expect((await world.putBytes("p1", visit.id, clientId, bytes)).status).toBe(200);
  });

  it("recusa corpo grande demais antes de ler, e corpo vazio", async () => {
    const { visit } = await visitWithChecklist();
    const { clientId } = await world.registerPhoto("p1", visit.id, { kind: "facade" });
    const big = await world.putBytes("p1", visit.id, clientId, new Uint8Array(10), { "content-length": String(PHOTO_MAX_BYTES + 10 * 64 * 1024) });
    expect(big.status).toBe(413);
    expect((await errorOf(big)).code).toBe("too_large");
    const empty = await world.putBytes("p1", visit.id, clientId, new Uint8Array(0));
    expect(empty.status).toBe(422);
    expect(stateOf(clientId)).toBe("WAITING");
  });

  it("foto não registrada, removida, de outra Visita, de outro Promotor ou de outra Empresa é 'não encontrada'", async () => {
    const { visit } = await visitWithChecklist();
    const { clientId, bytes } = await world.registerPhoto("p1", visit.id, { kind: "facade" });
    const unknown = await world.putBytes("p1", visit.id, crypto.randomUUID(), bytes);
    expect(unknown.status).toBe(404);
    expect((await errorOf(unknown)).code).toBe("photo_not_found");
    expect((await world.putBytes("p2", visit.id, clientId, bytes)).status).toBe(404);
    expect((await world.putBytes("p3", visit.id, clientId, bytes)).status).toBe(404);
    expect((await world.putBytes("p1", crypto.randomUUID(), clientId, bytes)).status).toBe(404);
    expect((await world.putBytes("p1", visit.id, "nao-uuid", bytes)).status).toBe(404);

    expect((await world.request("p1", "DELETE", `/visits/${visit.id}/photo-records/${clientId}`)).status).toBe(200);
    const removed = await world.putBytes("p1", visit.id, clientId, bytes);
    expect(removed.status).toBe(404);
    expect(count("SELECT COUNT(*) AS n FROM visit_photo_blobs")).toBe(0);
  });

  it("sem sessão é 401 e só o Promotor envia bytes", async () => {
    const { visit } = await visitWithChecklist();
    const { clientId, bytes } = await world.registerPhoto("p1", visit.id, { kind: "facade" });
    expect((await world.putBytes(null, visit.id, clientId, bytes)).status).toBe(401);
    expect((await world.putBytes("a1", visit.id, clientId, bytes)).status).toBe(403);
    expect(stateOf(clientId)).toBe("WAITING");
  });

  it("o teto de armazenamento da Empresa vale quando os bytes chegam: 507 e a foto segue esperando", async () => {
    const { visit, exposure } = await visitWithChecklist();
    const photoApp = new Hono().basePath("/api");
    photoApp.route("/", createPhotoRoutes({
      requireUser: async (c: never) => { const id = (c as { req: { header(name: string): string | undefined } }).req.header("x-user"); return id ? world.sqlite.prepare("SELECT id,company_id,role FROM users WHERE id=?").get(id) as { id: string; company_id: string; role: string } : null; },
      operationDatabase: () => world.d1,
      roleIsAdmin: (role: string) => role === "admin" || role === "admin_terceiro",
      roleIsPromoter: (role: string) => role === "promotor" || role === "promotor_terceiro",
      createStorage: (db) => new D1PhotoStorage(db, { capBytes: 9000 }),
    }));
    const facade = await world.registerPhoto("p1", visit.id, { kind: "facade", bytes: makeJpeg(5000, 1) });
    const item = await world.registerPhoto("p1", visit.id, { kind: "checklist", checklistItemId: exposure, bytes: makeJpeg(5000, 2) });
    const put = (clientId: string, bytes: Uint8Array) => photoApp.request(`http://localhost/api/visits/${visit.id}/photos/${clientId}/bytes`, { method: "PUT", headers: { "x-user": "p1", "content-type": "image/jpeg" }, body: bytes as BodyInit });

    expect((await put(facade.clientId, facade.bytes)).status).toBe(200);
    const full = await put(item.clientId, item.bytes);
    expect(full.status).toBe(507);
    expect((await errorOf(full)).code).toBe("storage_full");
    expect(stateOf(item.clientId)).toBe("WAITING");
    expect(count("SELECT COUNT(*) AS n FROM visit_photo_blobs")).toBe(1);
  });
  it("corpo sem content-length é lido só até o tamanho registrado: corpo maior é recusado sem ser lido inteiro", async () => {
    const { visit } = await visitWithChecklist();
    const { clientId, bytes } = await world.registerPhoto("p1", visit.id, { kind: "facade" });
    let pulled = 0;
    const chunk = new Uint8Array(8 * 1024);
    const endless = new ReadableStream<Uint8Array>({ pull(controller) { pulled += 1; if (pulled > 5000) controller.close(); else controller.enqueue(chunk); } });
    const response = await world.putBytes("p1", visit.id, clientId, endless);
    expect(response.status).toBe(422);
    expect((await errorOf(response)).code).toBe("size_mismatch");
    expect(pulled).toBeLessThan(100);
    expect(stateOf(clientId)).toBe("WAITING");
    expect((await world.putBytes("p1", visit.id, clientId, bytes)).status).toBe(200);
  });

  it("foto que não existe é 404 sem ler o corpo", async () => {
    const { visit } = await visitWithChecklist();
    let pulled = 0;
    const body = new ReadableStream<Uint8Array>({ pull(controller) { pulled += 1; controller.enqueue(new Uint8Array(1024)); if (pulled > 50) controller.close(); } });
    const response = await world.putBytes("p1", visit.id, crypto.randomUUID(), body);
    expect(response.status).toBe(404);
    expect(pulled).toBeLessThanOrEqual(1);
  });
});

describe("POST /visits/:id/photos (envio completo) sobre uma foto já registrada", () => {
  it("mesmo clientId e mesmos bytes de uma foto esperando: grava os bytes em vez de só confirmar", async () => {
    const { visit } = await visitWithChecklist();
    const { clientId, bytes } = await world.registerPhoto("p1", visit.id, { kind: "facade" });
    expect(stateOf(clientId)).toBe("WAITING");

    const sent = await world.upload("p1", visit.id, { kind: "facade", clientId, bytes });
    expect(sent.status).toBe(200);
    expect(await world.json<PhotoBody>(sent)).toMatchObject({ photo: { clientId, bytesReceived: true } });
    expect(stateOf(clientId)).toBe("RECEIVED");
    expect(count("SELECT COUNT(*) AS n FROM visit_photo_blobs")).toBe(1);

    const again = await world.upload("p1", visit.id, { kind: "facade", clientId, bytes });
    expect(again.status).toBe(200);
    expect(await world.json<PhotoBody>(again)).toMatchObject({ replay: true });
    expect(count("SELECT COUNT(*) AS n FROM visit_photo_blobs")).toBe(1);
  });
});

describe("DELETE /visits/:id/photo-records/:clientId: remover a foto pelo identificador do aparelho", () => {
  it("remove a foto que espera os bytes, libera o item e registra o evento de remoção", async () => {
    const { visit } = await visitWithChecklist();
    const { clientId } = await world.registerPhoto("p1", visit.id, { kind: "facade" });
    const removed = await world.request("p1", "DELETE", `/visits/${visit.id}/photo-records/${clientId}`);
    expect(removed.status).toBe(200);
    expect(stateOf(clientId)).toBe("REJECTED");
    expect(count("SELECT COUNT(*) AS n FROM visit_events WHERE visit_id=? AND event_type='record_removed'", visit.id)).toBe(1);
    expect((await world.registerPhoto("p1", visit.id, { kind: "facade" })).response.status).toBe(201);
  });

  it("remove também a foto que já recebeu os bytes, e os bytes saem", async () => {
    const { visit } = await visitWithChecklist();
    const { clientId, bytes } = await world.registerPhoto("p1", visit.id, { kind: "facade" });
    await world.putBytes("p1", visit.id, clientId, bytes);
    expect((await world.request("p1", "DELETE", `/visits/${visit.id}/photo-records/${clientId}`)).status).toBe(200);
    expect(count("SELECT COUNT(*) AS n FROM visit_photo_blobs")).toBe(0);
  });

  it("foto que não existe ou já foi removida é 404 'record_not_found' (o lote trata como já feito)", async () => {
    const { visit } = await visitWithChecklist();
    const { clientId } = await world.registerPhoto("p1", visit.id, { kind: "facade" });
    await world.request("p1", "DELETE", `/visits/${visit.id}/photo-records/${clientId}`);
    for (const id of [clientId, crypto.randomUUID()]) {
      const response = await world.request("p1", "DELETE", `/visits/${visit.id}/photo-records/${id}`);
      expect(response.status).toBe(404);
      expect((await errorOf(response)).code).toBe("record_not_found");
    }
  });

  it("Visita encerrada não deixa remover; outro Promotor e outra Empresa não alcançam a foto", async () => {
    const { visit } = await visitWithChecklist();
    const { clientId } = await world.registerPhoto("p1", visit.id, { kind: "facade" });
    expect((await world.request("p2", "DELETE", `/visits/${visit.id}/photo-records/${clientId}`)).status).toBe(404);
    expect((await world.request("p3", "DELETE", `/visits/${visit.id}/photo-records/${clientId}`)).status).toBe(404);
    expect((await world.request("a1", "DELETE", `/visits/${visit.id}/photo-records/${clientId}`)).status).toBe(403);
    expect((await world.request(null, "DELETE", `/visits/${visit.id}/photo-records/${clientId}`)).status).toBe(401);
    await closeVisit(visit.id);
    const closed = await world.request("p1", "DELETE", `/visits/${visit.id}/photo-records/${clientId}`);
    expect(closed.status).toBe(409);
    expect((await errorOf(closed)).code).toBe("visit_closed");
    expect(stateOf(clientId)).toBe("WAITING");
  });
});

describe("DELETE /visits/:id/photo-records/:clientId: corrida com o encerramento", () => {
  it("se a remoção não pega porque a Visita encerrou no meio, a foto continua e a resposta não diz 'já removida'", async () => {
    const { visit } = await visitWithChecklist();
    const { clientId } = await world.registerPhoto("p1", visit.id, { kind: "facade" });
    const photoApp = new Hono().basePath("/api");
    photoApp.route("/", createPhotoRoutes({
      requireUser: async () => world.sqlite.prepare("SELECT id,company_id,role FROM users WHERE id='p1'").get() as { id: string; company_id: string; role: string },
      operationDatabase: () => world.d1,
      roleIsAdmin: (role: string) => role === "admin" || role === "admin_terceiro",
      roleIsPromoter: (role: string) => role === "promotor" || role === "promotor_terceiro",
      // A Visita encerra entre a conferência da rota e a escrita: a remoção não altera nada.
      createStorage: (db) => { const storage = new D1PhotoStorage(db); storage.remove = async () => false; return storage; },
    }));
    const response = await photoApp.request(`http://localhost/api/visits/${visit.id}/photo-records/${clientId}`, { method: "DELETE" });
    expect(response.status).toBe(409);
    expect((await errorOf(response)).code).toBe("visit_closed");
    expect(stateOf(clientId)).toBe("WAITING");
  });
});
