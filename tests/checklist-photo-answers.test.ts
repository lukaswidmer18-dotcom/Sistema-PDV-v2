import { beforeEach, describe, expect, it } from "vitest";
import { checklistItemErrors, isPhotoPairingError, submittedAnswerErrors, type StoredChecklistItem } from "../src/checklist-answer-domain";
import { PHOTO_REQUIRED_MESSAGE, PHOTO_WITHOUT_ANSWER_MESSAGE } from "../src/visit-domain";
import { createWorld, type TestWorld } from "./photo-fixture";

let world: TestWorld;
beforeEach(async () => { world = await createWorld(); });

const photoItem = { label: "Exposição", required: true, active: true, minPhotos: 1, maxPhotos: 1 };
const yesNo = (label: string, extra: Record<string, unknown> = {}) => ({ label, required: true, active: true, answerType: "yes_no", ...extra });
const text = (label: string, extra: Record<string, unknown> = {}) => ({ label, required: true, active: true, answerType: "text", ...extra });
const choice = (label: string, extra: Record<string, unknown> = {}) => ({ label, required: true, active: true, answerType: "multiple_choice", choices: ["Sim, com foto", "Não"], ...extra });

const putDraft = (items: unknown[], user = "a1") => world.request(user, "PUT", "/checklist/draft", { items });
async function publish(items: unknown[]) {
  expect((await putDraft(items)).status).toBe(200);
  expect((await world.request("a1", "PATCH", "/checklist/draft/publish", {})).status).toBe(200);
}
/** Checklist de teste: Foto, Sim/Não obrigatório que exige foto, Texto opcional que exige foto, Sim/Não obrigatório sem foto. */
async function setup() {
  await publish([
    photoItem,
    yesNo("Ponto extra montado?", { photoRequired: true }),
    text("Observação", { required: false, photoRequired: true }),
    yesNo("Preço visível?"),
  ]);
  const visit = await world.startVisit("p1");
  await world.upload("p1", visit.id, { kind: "facade" });
  const [photo, extra, note, plain] = await world.itemIds(visit.id);
  return { visit, photo, extra, note, plain };
}
const answer = (visitId: string, itemId: string, value: unknown, clientId: string = crypto.randomUUID()) =>
  world.request("p1", "POST", `/visits/${visitId}/checklist-answers`, { itemId, answer: value, clientId });
const itemPhoto = (visitId: string, itemId: string) => world.upload("p1", visitId, { kind: "checklist", checklistItemId: itemId });
const finish = (visitId: string) => world.request("p1", "PATCH", `/visits/${visitId}/finish`, { boxesGenerated: 1, noProductsFound: true });
const errorOf = async (response: Response) => world.json<{ code?: string; error?: string }>(response);
const detailsOf = async (response: Response) => (await world.json<{ details: string[] }>(response)).details;
const itemPhotoCount = (itemId: string) => (world.sqlite.prepare("SELECT COUNT(*) AS n FROM visit_photos WHERE checklist_item_id=? AND removed_at IS NULL").get(itemId) as { n: number }).n;

describe("editor: a resposta exige foto", () => {
  it("grava e publica a marca nos tipos que não são Foto, e o item de Foto a ignora", async () => {
    expect((await putDraft([photoItem, yesNo("Ponto extra?", { photoRequired: true }), text("Obs", { photoRequired: true }), choice("Gôndola", { photoRequired: true }), yesNo("Sem foto")])).status).toBe(200);
    expect(world.sqlite.prepare("SELECT answer_type,photo_required FROM checklist_items ORDER BY position").all()).toEqual([
      { answer_type: "photo", photo_required: 0 }, { answer_type: "yes_no", photo_required: 1 }, { answer_type: "text", photo_required: 1 },
      { answer_type: "multiple_choice", photo_required: 1 }, { answer_type: "yes_no", photo_required: 0 },
    ]);
    expect((await putDraft([{ ...photoItem, photoRequired: true }])).status).toBe(200);
    expect(world.sqlite.prepare("SELECT photo_required FROM checklist_items").get()).toEqual({ photo_required: 0 });
  });

  it("recusa a marca que não é verdadeiro ou falso", async () => {
    const response = await putDraft([yesNo("Ponto extra?", { photoRequired: "sim" })]);
    expect(response.status).toBe(400);
  });

  it("a leitura do Checklist e o pacote do dia entregam a marca de cada item", async () => {
    const { extra, plain } = await setup();
    const config = await world.json<{ items: Array<{ id: string; photo_required: number }> }>(await world.request("a1", "GET", "/checklist/config"));
    expect(config.items.map((item) => item.photo_required)).toEqual([0, 1, 1, 0]);
    const pack = await world.json<{ checklist: { items: Array<{ id: string; photo_required: number }> } }>(await world.request("p1", "GET", "/field/package"));
    expect(pack.checklist.items.find((item) => item.id === extra)?.photo_required).toBe(1);
    expect(pack.checklist.items.find((item) => item.id === plain)?.photo_required).toBe(0);
  });
});

describe("envio da foto de uma resposta", () => {
  it("aceita uma foto no item que a exige, só pela rota de fotos, e recusa a segunda com a mensagem do limite", async () => {
    const { visit, extra } = await setup();
    const first = await itemPhoto(visit.id, extra);
    expect(first.status).toBe(201);
    const second = await itemPhoto(visit.id, extra);
    expect(second.status).toBe(409);
    expect(await errorOf(second)).toMatchObject({ code: "max_photos", error: "Este item aceita no máximo 1 foto." });
    expect(itemPhotoCount(extra)).toBe(1);
  });

  it("recusa foto ligada a um item que não pede foto", async () => {
    const { visit, plain } = await setup();
    const response = await itemPhoto(visit.id, plain);
    expect(response.status).toBe(422);
    expect(await errorOf(response)).toMatchObject({ code: "item_no_photo", error: "Este item não pede foto." });
    expect(itemPhotoCount(plain)).toBe(0);
  });

  it("a foto continua travada até a fachada", async () => {
    await publish([yesNo("Ponto extra?", { photoRequired: true })]);
    const visit = await world.startVisit("p1");
    const [extra] = await world.itemIds(visit.id);
    const response = await itemPhoto(visit.id, extra);
    expect(response.status).toBe(409);
    expect((await errorOf(response)).code).toBe("facade_required");
  });

  it("item inativo e item de outra versão continuam recusados", async () => {
    await publish([yesNo("Ponto extra?", { photoRequired: true, active: false })]);
    const visit = await world.startVisit("p1");
    await world.upload("p1", visit.id, { kind: "facade" });
    const [inactive] = await world.itemIds(visit.id);
    expect((await errorOf(await itemPhoto(visit.id, inactive))).code).toBe("item_inactive");

    await publish([yesNo("Ponto extra novo?", { photoRequired: true })]);
    const newest = world.sqlite.prepare("SELECT i.id FROM checklist_items i JOIN checklist_versions v ON v.id=i.checklist_version_id WHERE v.is_current=1").get() as { id: string };
    const wrongVersion = await itemPhoto(visit.id, newest.id);
    expect(wrongVersion.status).toBe(422);
    expect((await errorOf(wrongVersion)).code).toBe("item_not_found");
  });

  it("a foto da resposta conta no armazenamento de fotos da Empresa", async () => {
    const { visit, extra } = await setup();
    const before = await world.json<{ photoStorage: { photoCount: number; usedBytes: number } }>(await world.request("a1", "GET", "/checklist/config"));
    expect((await itemPhoto(visit.id, extra)).status).toBe(201);
    const after = await world.json<{ photoStorage: { photoCount: number; usedBytes: number } }>(await world.request("a1", "GET", "/checklist/config"));
    expect(after.photoStorage.photoCount).toBe(before.photoStorage.photoCount + 1);
    expect(after.photoStorage.usedBytes).toBeGreaterThan(before.photoStorage.usedBytes);
  });

  it("reenviar o mesmo identificador de foto não duplica", async () => {
    const { visit, extra } = await setup();
    const clientId = crypto.randomUUID();
    const bytes = new Uint8Array(await (await world.photoForm({ kind: "checklist", checklistItemId: extra, clientId }).get("photo") as File).arrayBuffer());
    const send = () => world.upload("p1", visit.id, { kind: "checklist", checklistItemId: extra, clientId, bytes });
    expect((await send()).status).toBe(201);
    expect((await send()).status).toBe(200);
    expect(itemPhotoCount(extra)).toBe(1);
  });
});

describe("encerramento com a foto que a resposta exige", () => {
  it("obrigatório respondido sem foto trava com a mensagem e o nome do item; com a foto encerra", async () => {
    const { visit, photo, extra, plain } = await setup();
    await itemPhoto(visit.id, photo);
    await answer(visit.id, plain, true);
    await answer(visit.id, extra, true);
    const blocked = await finish(visit.id);
    expect(blocked.status).toBe(422);
    const details = await detailsOf(blocked);
    expect(details).toContain(`${PHOTO_REQUIRED_MESSAGE}: Ponto extra montado?`);
    expect(details.join(" ")).not.toMatch(/Checklist obrigatório incompleto/);
    expect((await itemPhoto(visit.id, extra)).status).toBe(201);
    expect((await finish(visit.id)).status).toBe(200);
  });

  it("obrigatório sem resposta continua pedindo a resposta (sem cobrar foto avulsa)", async () => {
    const { visit, photo, plain } = await setup();
    await itemPhoto(visit.id, photo);
    await answer(visit.id, plain, true);
    const details = await detailsOf(await finish(visit.id));
    expect(details).toContain("Checklist obrigatório incompleto: Ponto extra montado?");
    expect(details.join(" ")).not.toContain(PHOTO_REQUIRED_MESSAGE);
  });

  it("item opcional que exige foto: sem resposta e sem foto nada trava", async () => {
    const { visit, photo, extra, plain } = await setup();
    await itemPhoto(visit.id, photo);
    await answer(visit.id, plain, false);
    await answer(visit.id, extra, false);
    await itemPhoto(visit.id, extra);
    expect((await finish(visit.id)).status).toBe(200);
  });

  it("item opcional que exige foto: respondeu sem foto trava; com a foto encerra", async () => {
    const { visit, photo, extra, note, plain } = await setup();
    await itemPhoto(visit.id, photo);
    await answer(visit.id, plain, true);
    await itemPhoto(visit.id, extra);
    await answer(visit.id, extra, true);
    await answer(visit.id, note, "Ponto extra ao lado do freezer");
    const blocked = await finish(visit.id);
    expect(blocked.status).toBe(422);
    expect(await detailsOf(blocked)).toEqual([`${PHOTO_REQUIRED_MESSAGE}: Observação`]);
    expect((await itemPhoto(visit.id, note)).status).toBe(201);
    expect((await finish(visit.id)).status).toBe(200);
  });

  it("foto sem resposta no item opcional não fica solta: trava até responder ou remover a foto", async () => {
    const { visit, photo, extra, note, plain } = await setup();
    await itemPhoto(visit.id, photo);
    await answer(visit.id, plain, true);
    await answer(visit.id, extra, true);
    await itemPhoto(visit.id, extra);
    const loose = await itemPhoto(visit.id, note);
    expect(loose.status).toBe(201);
    const photoId = (await world.json<{ photo: { id: string } }>(loose)).photo.id;
    const blocked = await finish(visit.id);
    expect(blocked.status).toBe(422);
    expect(await detailsOf(blocked)).toEqual([`${PHOTO_WITHOUT_ANSWER_MESSAGE}: Observação`]);
    expect((await world.request("p1", "DELETE", `/visits/${visit.id}/photos/${photoId}`)).status).toBe(200);
    expect((await finish(visit.id)).status).toBe(200);
  });

  it("refazer a resposta mantém a foto; remover a foto volta a travar", async () => {
    const { visit, photo, extra, plain } = await setup();
    await itemPhoto(visit.id, photo);
    await answer(visit.id, plain, true);
    await answer(visit.id, extra, true);
    const kept = await itemPhoto(visit.id, extra);
    const photoId = (await world.json<{ photo: { id: string } }>(kept)).photo.id;
    expect((await answer(visit.id, extra, false)).status).toBe(201);
    expect(itemPhotoCount(extra)).toBe(1);
    expect((await world.request("p1", "DELETE", `/visits/${visit.id}/photos/${photoId}`)).status).toBe(200);
    expect(await detailsOf(await finish(visit.id))).toContain(`${PHOTO_REQUIRED_MESSAGE}: Ponto extra montado?`);
    expect((await itemPhoto(visit.id, extra)).status).toBe(201);
    expect((await finish(visit.id)).status).toBe(200);
  });

  it("o item de resposta que não exige foto encerra sem foto, como antes", async () => {
    await publish([photoItem, yesNo("Preço visível?")]);
    const visit = await world.startVisit("p1");
    await world.upload("p1", visit.id, { kind: "facade" });
    const [photo, plain] = await world.itemIds(visit.id);
    await itemPhoto(visit.id, photo!);
    await answer(visit.id, plain!, true);
    expect((await finish(visit.id)).status).toBe(200);
  });
});

describe("leitura da resposta com a foto", () => {
  it("Admin, Supervisor da Região e o Promotor leem a resposta e a foto do mesmo item; outros não", async () => {
    const { visit, extra } = await setup();
    await answer(visit.id, extra, true);
    await itemPhoto(visit.id, extra);
    for (const user of ["a1", "s1", "p1"]) {
      const body = await world.json<{ answers: Array<{ itemId: string; answer: unknown }>; photos: Array<{ kind: string; checklistItemId: string | null }>; checklist: { items: Array<{ id: string; photo_required: number }> } }>(
        await world.request(user, "GET", `/visits/${visit.id}/photos`));
      expect(body.answers, user).toMatchObject([{ itemId: extra, answer: true }]);
      expect(body.photos.filter((entry) => entry.kind === "checklist"), user).toMatchObject([{ checklistItemId: extra }]);
      expect(body.checklist.items.find((item) => item.id === extra)?.photo_required, user).toBe(1);
    }
    expect((await world.request("s2", "GET", `/visits/${visit.id}/photos`)).status).toBe(404);
    expect((await world.request("a2", "GET", `/visits/${visit.id}/photos`)).status).toBe(404);
    expect((await world.request("d1", "GET", `/visits/${visit.id}/photos`)).status).toBe(403);
  });
});

describe("vínculo entre a resposta e a foto (lógica pura)", () => {
  const item = (over: Partial<StoredChecklistItem> = {}): StoredChecklistItem => ({
    id: "i", label: "Ponto extra?", answer_type: "yes_no", required: 1, min_photos: null, max_photos: null, choices_json: null, photo_required: 1, ...over,
  });

  it("resposta sem foto pede a foto; resposta com foto cobre o item", () => {
    expect(checklistItemErrors(item(), true, 0)).toEqual([PHOTO_REQUIRED_MESSAGE]);
    expect(checklistItemErrors(item(), true, 1)).toEqual([]);
    expect(checklistItemErrors(item(), false, 1)).toEqual([]);
  });

  it("sem resposta, o obrigatório pede a resposta (não a foto) e o opcional não pede nada", () => {
    expect(checklistItemErrors(item(), undefined, 0)).toEqual(["Resposta obrigatória"]);
    expect(checklistItemErrors(item({ required: 0 }), undefined, 0)).toEqual([]);
  });

  it("foto sem resposta é um erro de vínculo", () => {
    expect(checklistItemErrors(item({ required: 0 }), undefined, 1)).toEqual([PHOTO_WITHOUT_ANSWER_MESSAGE]);
    expect(checklistItemErrors(item({ photo_required: 0, required: 0 }), undefined, 1)).toEqual([]);
  });

  it("reconhece só os erros de vínculo", () => {
    expect(isPhotoPairingError(PHOTO_REQUIRED_MESSAGE)).toBe(true);
    expect(isPhotoPairingError(PHOTO_WITHOUT_ANSWER_MESSAGE)).toBe(true);
    expect(isPhotoPairingError("Resposta obrigatória")).toBe(false);
  });

  it("a gravação da resposta não cobra a foto: ela é conferida no encerramento", () => {
    expect(submittedAnswerErrors(item(), true)).toEqual([]);
    expect(submittedAnswerErrors(item({ answer_type: "photo" }), true)).toHaveLength(1);
  });
});
