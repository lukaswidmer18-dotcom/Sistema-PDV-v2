import { beforeEach, describe, expect, it } from "vitest";
import { createWorld, makeJpeg, sha256, type TestWorld } from "./photo-fixture";

let world: TestWorld;
beforeEach(async () => { world = await createWorld(); });

async function visitWithPhotos() {
  await world.publishChecklist([{ label: "Exposição", required: true, minPhotos: 1, maxPhotos: 2 }, { label: "Preço", required: false, minPhotos: 0, maxPhotos: 1 }]);
  const visit = await world.startVisit("p1");
  const [exposure] = await world.itemIds(visit.id);
  const facadeBytes = makeJpeg(5000, 41);
  const facade = await world.json<{ photo: { id: string } }>(await world.upload("p1", visit.id, { kind: "facade", bytes: facadeBytes }));
  const item = await world.json<{ photo: { id: string } }>(await world.upload("p1", visit.id, { kind: "checklist", checklistItemId: exposure, bytes: makeJpeg(6000, 42) }));
  return { visit, exposure, facadeBytes, facade: facade.photo.id, item: item.photo.id };
}

describe("leitura das fotos", () => {
  it("Admin, Supervisor da Região e Promotor dono leem a lista e os bytes", async () => {
    const { visit, facade, facadeBytes } = await visitWithPhotos();
    for (const reader of ["a1", "s1", "p1"]) {
      const list = await world.request(reader, "GET", `/visits/${visit.id}/photos`);
      expect(list.status, reader).toBe(200);
      const body = await world.json<{ photos: Array<{ id: string; kind: string }>; checklist: { version: number; items: Array<{ label: string }> } }>(list);
      expect(body.photos).toHaveLength(2);
      expect(body.checklist.items.map((item) => item.label)).toEqual(["Exposição", "Preço"]);

      const image = await world.request(reader, "GET", `/visits/${visit.id}/photos/${facade}`);
      expect(image.status, reader).toBe(200);
      expect(image.headers.get("content-type")).toBe("image/jpeg");
      expect(sha256(new Uint8Array(await image.arrayBuffer()))).toBe(sha256(facadeBytes));
    }
  });

  it("devolve cabeçalhos privados e sem sniffing", async () => {
    const { visit, facade } = await visitWithPhotos();
    const image = await world.request("a1", "GET", `/visits/${visit.id}/photos/${facade}`);
    expect(image.headers.get("cache-control")).toBe("private, no-store");
    expect(image.headers.get("x-content-type-options")).toBe("nosniff");
    expect(image.headers.get("content-security-policy")).toContain("default-src 'none'");
    const list = await world.request("a1", "GET", `/visits/${visit.id}/photos`);
    expect(list.headers.get("cache-control")).toBe("private, no-store");
  });

  it("nega Supervisor de outra Região, outro Promotor, outra Empresa, Diretoria e anônimo", async () => {
    const { visit, facade } = await visitWithPhotos();
    expect((await world.request("s2", "GET", `/visits/${visit.id}/photos`)).status).toBe(403);
    expect((await world.request("s2", "GET", `/visits/${visit.id}/photos/${facade}`)).status).toBe(403);
    expect((await world.request("p2", "GET", `/visits/${visit.id}/photos`)).status).toBe(404);
    expect((await world.request("p2", "GET", `/visits/${visit.id}/photos/${facade}`)).status).toBe(404);
    expect((await world.request("a2", "GET", `/visits/${visit.id}/photos`)).status).toBe(404);
    expect((await world.request("a2", "GET", `/visits/${visit.id}/photos/${facade}`)).status).toBe(404);
    expect((await world.request("p3", "GET", `/visits/${visit.id}/photos/${facade}`)).status).toBe(404);
    expect((await world.request("d1", "GET", `/visits/${visit.id}/photos`)).status).toBe(403);
    expect((await world.request(null, "GET", `/visits/${visit.id}/photos`)).status).toBe(401);
  });

  it("não serve foto de outra Visita pelo id da foto", async () => {
    const { visit, facade } = await visitWithPhotos();
    const other = await world.startVisit("p2");
    expect((await world.request("a1", "GET", `/visits/${other.id}/photos/${facade}`)).status).toBe(404);
    expect((await world.request("a1", "GET", `/visits/${visit.id}/photos/${crypto.randomUUID()}`)).status).toBe(404);
    expect((await world.request("a1", "GET", `/visits/${visit.id}/photos/nao-e-uuid`)).status).toBe(404);
  });

  it("detecta bytes adulterados no armazenamento em vez de servi-los", async () => {
    const { visit, facade } = await visitWithPhotos();
    world.sqlite.exec("DROP TRIGGER visit_photo_blobs_no_update");
    world.sqlite.prepare("UPDATE visit_photo_blobs SET data_base64=? WHERE photo_id=?").run(Buffer.from(makeJpeg(5000, 99)).toString("base64"), facade);
    const image = await world.request("a1", "GET", `/visits/${visit.id}/photos/${facade}`);
    expect(image.status).toBe(500);
  });
});

describe("remover a própria foto", () => {
  it("o Promotor remove enquanto a Visita está em andamento, com evento de remoção e bytes apagados", async () => {
    const { visit, item, exposure } = await visitWithPhotos();
    const response = await world.request("p1", "DELETE", `/visits/${visit.id}/photos/${item}`);
    expect(response.status).toBe(200);
    expect(world.sqlite.prepare("SELECT upload_state,removed_at IS NOT NULL AS removed FROM visit_photos WHERE id=?").get(item)).toEqual({ upload_state: "REJECTED", removed: 1 });
    expect(world.sqlite.prepare("SELECT COUNT(*) AS n FROM visit_photo_blobs WHERE photo_id=?").get(item)).toEqual({ n: 0 });
    expect(world.sqlite.prepare("SELECT COUNT(*) AS n FROM visit_events WHERE visit_id=? AND event_type='record_removed'").get(visit.id)).toEqual({ n: 1 });
    const list = await world.json<{ photos: unknown[]; removedCount: number }>(await world.request("a1", "GET", `/visits/${visit.id}/photos`));
    expect(list).toMatchObject({ removedCount: 1 });
    expect(list.photos).toHaveLength(1);
    // Refazer: a foto nova entra normalmente e o item volta a contar.
    expect((await world.upload("p1", visit.id, { kind: "checklist", checklistItemId: exposure })).status).toBe(201);
    expect((await world.request("p1", "DELETE", `/visits/${visit.id}/photos/${item}`)).status).toBe(404);
  });

  it("nega remoção por Admin, Supervisor, outro Promotor ou depois de encerrar a Visita", async () => {
    const { visit, item } = await visitWithPhotos();
    expect((await world.request("a1", "DELETE", `/visits/${visit.id}/photos/${item}`)).status).toBe(403);
    expect((await world.request("s1", "DELETE", `/visits/${visit.id}/photos/${item}`)).status).toBe(403);
    expect((await world.request("p2", "DELETE", `/visits/${visit.id}/photos/${item}`)).status).toBe(404);
    expect((await world.request("p1", "PATCH", `/visits/${visit.id}/incomplete`, { reason: "Loja fechada" })).status).toBe(200);
    expect((await world.request("p1", "DELETE", `/visits/${visit.id}/photos/${item}`)).status).toBe(409);
    expect(world.sqlite.prepare("SELECT upload_state FROM visit_photos WHERE id=?").get(item)).toEqual({ upload_state: "RECEIVED" });
  });

  it("o banco impede apagar ou trocar foto guardada", async () => {
    const { facade } = await visitWithPhotos();
    expect(() => world.sqlite.prepare("DELETE FROM visit_photos WHERE id=?").run(facade)).toThrow(/never deleted/);
    expect(() => world.sqlite.prepare("DELETE FROM visit_photo_blobs WHERE photo_id=?").run(facade)).toThrow(/cannot be deleted/);
    expect(() => world.sqlite.prepare("UPDATE visit_photo_blobs SET data_base64='AAAA' WHERE photo_id=?").run(facade)).toThrow(/immutable/);
    expect(() => world.sqlite.prepare("UPDATE visit_photos SET sha256=? WHERE id=?").run("0".repeat(64), facade)).toThrow(/immutable/);
    expect(() => world.sqlite.prepare("UPDATE visit_photos SET byte_size=10 WHERE id=?").run(facade)).toThrow(/immutable/);
  });
});
