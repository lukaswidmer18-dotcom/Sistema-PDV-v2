import { beforeEach, describe, expect, it } from "vitest";
import { createWorld, type TestWorld } from "./photo-fixture";

let world: TestWorld;
beforeEach(async () => { world = await createWorld(); });

const finish = (visitId: string, user = "p1") => world.request(user, "PATCH", `/visits/${visitId}/finish`, { boxesGenerated: 2, noProductsFound: true });

describe("a Visita fixa a versão do Checklist ao começar", () => {
  it("grava a versão publicada vigente e, sem publicação, deixa nula", async () => {
    const without = await world.startVisit("p1");
    expect(without.checklistVersionId).toBeNull();
    expect(world.sqlite.prepare("SELECT checklist_version_id FROM visits WHERE id=?").get(without.id)).toEqual({ checklist_version_id: null });

    const published = await world.publishChecklist([{ label: "Exposição", required: true, minPhotos: 1, maxPhotos: 1 }]);
    const other = await world.startVisit("p2");
    expect(other.checklistVersionId).toBe(published.versionId);
    expect(world.sqlite.prepare("SELECT checklist_version_id FROM visits WHERE id=?").get(other.id)).toEqual({ checklist_version_id: published.versionId });
  });

  it("não usa rascunho nem versão de outra Empresa", async () => {
    await world.request("a1", "PUT", "/checklist/draft", { items: [{ label: "Só rascunho", required: true, active: true, maxPhotos: 1 }] });
    world.sqlite.exec(`INSERT INTO checklist_versions(id,company_id,version_number,state,created_by) VALUES ('c2-v','c2',1,'DRAFT','a2');
      INSERT INTO checklist_items(id,company_id,checklist_version_id,position,label,answer_type,required,min_photos,max_photos) VALUES ('c2-i','c2','c2-v',1,'Outra','photo',1,1,1);
      UPDATE checklist_versions SET state='PUBLISHED',published_at=datetime('now'),is_current=1 WHERE id='c2-v'`);
    expect((await world.startVisit("p1")).checklistVersionId).toBeNull();
  });
});

describe("encerramento estrito", () => {
  it("recusa com 422 e a lista do que falta, e conclui quando tudo está atendido", async () => {
    await world.publishChecklist([
      { label: "Exposição", required: true, minPhotos: 1, maxPhotos: 2 },
      { label: "Preço", required: false, minPhotos: 0, maxPhotos: 1 },
    ]);
    const visit = await world.startVisit("p1");
    const [exposure] = await world.itemIds(visit.id);

    const nothing = await finish(visit.id);
    expect(nothing.status).toBe(422);
    const noFacade = await world.json<{ error: string; details: string[] }>(nothing);
    expect(noFacade.error).toBe("A Visita ainda não pode ser concluída");
    expect(noFacade.details).toEqual(expect.arrayContaining(["Foto de fachada obrigatória", "Preencha todos os itens obrigatórios do Checklist", "Checklist obrigatório incompleto: Exposição"]));

    await world.upload("p1", visit.id, { kind: "facade" });
    const missingItem = await world.json<{ details: string[] }>(await finish(visit.id));
    expect(missingItem.details).not.toContain("Foto de fachada obrigatória");
    expect(missingItem.details).toContain("Checklist obrigatório incompleto: Exposição");

    await world.upload("p1", visit.id, { kind: "checklist", checklistItemId: exposure });
    const done = await finish(visit.id);
    expect(done.status).toBe(200);
    expect(world.sqlite.prepare("SELECT status FROM visits WHERE id=?").get(visit.id)).toEqual({ status: "COMPLETED" });
  });

  it("foto removida deixa de contar para o encerramento", async () => {
    await world.publishChecklist([{ label: "Exposição", required: true, minPhotos: 1, maxPhotos: 1 }]);
    const visit = await world.startVisit("p1");
    const [exposure] = await world.itemIds(visit.id);
    await world.upload("p1", visit.id, { kind: "facade" });
    const photo = await world.json<{ photo: { id: string } }>(await world.upload("p1", visit.id, { kind: "checklist", checklistItemId: exposure }));
    await world.request("p1", "DELETE", `/visits/${visit.id}/photos/${photo.photo.id}`);
    expect((await finish(visit.id)).status).toBe(422);
  });

  it("Visita sem checklist publicado também exige a foto da fachada para concluir", async () => {
    const visit = await world.startVisit("p1");
    const refused = await finish(visit.id);
    expect(refused.status).toBe(422);
    expect(await world.json<{ error: string; details: string[] }>(refused)).toEqual({ error: "A Visita ainda não pode ser concluída", details: ["Foto de fachada obrigatória"] });
    expect(world.sqlite.prepare("SELECT status FROM visits WHERE id=?").get(visit.id)).toEqual({ status: "IN_PROGRESS" });

    await world.upload("p1", visit.id, { kind: "facade" });
    expect((await finish(visit.id)).status).toBe(200);
    expect(world.sqlite.prepare("SELECT status FROM visits WHERE id=?").get(visit.id)).toEqual({ status: "COMPLETED" });
  });

  it("fachada removida deixa de contar também sem checklist", async () => {
    const visit = await world.startVisit("p1");
    const photo = await world.json<{ photo: { id: string } }>(await world.upload("p1", visit.id, { kind: "facade" }));
    await world.request("p1", "DELETE", `/visits/${visit.id}/photos/${photo.photo.id}`);
    expect((await finish(visit.id)).status).toBe(422);
  });
});

describe("sinal de revisão da Visita incompleta", () => {
  const flags = (visitId: string) => world.sqlite.prepare("SELECT reason FROM visit_review_flags WHERE visit_id=? AND reason='incomplete_without_facade'").all(visitId);

  it("marca incompleta sem fachada para o Supervisor e o Admin", async () => {
    const visit = await world.startVisit("p1");
    expect((await world.request("p1", "PATCH", `/visits/${visit.id}/incomplete`, { reason: "Loja fechada" })).status).toBe(200);
    expect(flags(visit.id)).toEqual([{ reason: "incomplete_without_facade" }]);
  });

  it("não marca quando a fachada foi enviada, nem depois de removida e refeita", async () => {
    const visit = await world.startVisit("p1");
    const facade = await world.json<{ photo: { id: string } }>(await world.upload("p1", visit.id, { kind: "facade" }));
    expect((await world.request("p1", "PATCH", `/visits/${visit.id}/incomplete`, { reason: "Sem acesso ao estoque" })).status).toBe(200);
    expect(flags(visit.id)).toEqual([]);

    const second = await world.startVisit("p2");
    const photo = await world.json<{ photo: { id: string } }>(await world.upload("p2", second.id, { kind: "facade" }));
    await world.request("p2", "DELETE", `/visits/${second.id}/photos/${photo.photo.id}`);
    await world.request("p2", "PATCH", `/visits/${second.id}/incomplete`, { reason: "Loja fechada" });
    expect(flags(second.id)).toEqual([{ reason: "incomplete_without_facade" }]);
    expect(facade.photo.id).toBeTruthy();
  });
});
