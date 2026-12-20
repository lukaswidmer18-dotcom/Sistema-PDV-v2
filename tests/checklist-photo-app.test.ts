import { describe, expect, it } from "vitest";
import { itemListSummary, newEditorItem, normalizeItem, PHOTO_REQUIRED_HINT, toDraftPayload, validateEditorItem } from "../src/checklist-editor-model";
import { PHOTO_REQUIRED_MESSAGE, PHOTO_WITHOUT_ANSWER_MESSAGE } from "../src/visit-domain";
import { buildProgress, type ChecklistItemView, type PendingPhoto, type ServerPhoto, type VisitPhotosSnapshot } from "../src/visit-photos-model";
import { answerPhotoStatus } from "../src/visit-photo-attachment";

describe("editor: a resposta exige foto", () => {
  const yesNo = { ...newEditorItem("x"), label: "Ponto extra?", answerType: "yes_no" as const };

  it("o item novo não exige foto e a marca vai ao servidor só nos tipos que não são Foto", () => {
    expect(newEditorItem("x").photoRequired).toBe(false);
    const [first, second] = toDraftPayload([{ ...yesNo, photoRequired: true }, { ...newEditorItem("p"), label: "Foto", photoRequired: true }]).items;
    expect(first).toMatchObject({ answerType: "yes_no", photoRequired: true });
    expect(second).toMatchObject({ answerType: "photo" });
    expect(second).not.toHaveProperty("photoRequired");
  });

  it("trocar para Foto apaga a marca: a foto já é a resposta", () => {
    expect(normalizeItem({ ...yesNo, photoRequired: true, answerType: "photo" }).photoRequired).toBe(false);
    expect(normalizeItem({ ...yesNo, photoRequired: true }).photoRequired).toBe(true);
  });

  it("o item com a marca continua válido, e a lista diz que ele exige foto", () => {
    expect(validateEditorItem({ ...yesNo, photoRequired: true })).toBeNull();
    expect(itemListSummary({ ...yesNo, photoRequired: true })).toBe("Sim/Não · exige foto");
    expect(itemListSummary(yesNo)).toBe("Sim/Não");
    expect(itemListSummary({ ...yesNo, answerType: "multiple_choice", choices: ["A", "B"], photoRequired: true })).toBe("Múltipla escolha · 2 opções · exige foto");
    expect(itemListSummary({ ...newEditorItem("p"), required: true, minPhotos: 1, maxPhotos: 2 })).toBe("Mín. 1 · Máx. 2 fotos");
  });

  it("explica ao Admin a foto única e o que acontece no item opcional", () => {
    expect(PHOTO_REQUIRED_HINT).toMatch(/Uma foto/);
    expect(PHOTO_REQUIRED_HINT).toMatch(/opcional/);
  });
});

describe("progresso do app com a foto que a resposta exige", () => {
  const view = (id: string, position: number, over: Partial<ChecklistItemView> = {}): ChecklistItemView => ({
    id, position, label: `Item ${id}`, answer_type: "yes_no", required: 1, min_photos: null, max_photos: null, photo_required: 1, active: 1, choices: null, ...over,
  });
  const photo = (id: string, item: string | null, kind: ServerPhoto["kind"] = "checklist"): ServerPhoto => ({
    id, kind, checklistItemId: item, byteSize: 1, sha256: id, capturedAt: "2026-12-12T12:00:00Z", createdAt: "2026-12-12T12:00:00Z", clientId: null,
  });
  const facade = photo("f", null, "facade");
  const answered = (itemId: string, answer: unknown = true) => ({ itemId, answer, answeredAt: "2026-12-12T12:00:00Z" });
  const snapshot = (items: ChecklistItemView[], answers: ReturnType<typeof answered>[] = [], photos: ServerPhoto[] = [facade]): VisitPhotosSnapshot => ({
    visit: { id: "v1", status: "IN_PROGRESS" }, checklist: { id: "cv", version: 1, items }, photos, answers, removedCount: 0,
  });
  const waiting = (item: string, state: PendingPhoto["state"] = "queued"): PendingPhoto => ({ clientId: `c-${item}`, kind: "checklist", checklistItemId: item, state, message: null });

  it("o item que exige foto traz a captura no mesmo cartão: uma foto, travada até a fachada", () => {
    const progress = buildProgress(snapshot([view("a", 1)]), []);
    expect(progress.items).toEqual([]);
    expect(progress.answerItems[0]!.photo).toMatchObject({ key: "a", kind: "checklist", checklistItemId: "a", min: 1, max: 1, confirmed: 0, locked: false, canAdd: true, complete: false });
    expect(buildProgress(snapshot([view("a", 1)], [], []), []).answerItems[0]!.photo).toMatchObject({ locked: true });
    expect(buildProgress(snapshot([view("a", 1, { photo_required: 0 })]), []).answerItems[0]!.photo).toBeNull();
  });

  it("obrigatório sem resposta pede só a resposta; respondido sem foto pede a foto", () => {
    expect(buildProgress(snapshot([view("a", 1)]), []).missing).toEqual(["Item a: sem resposta"]);
    const noPhoto = buildProgress(snapshot([view("a", 1)], [answered("a")]), []);
    expect(noPhoto.missing).toEqual([`Item a: ${PHOTO_REQUIRED_MESSAGE}`]);
    expect(noPhoto.ready).toBe(false);
    const done = buildProgress(snapshot([view("a", 1)], [answered("a")], [facade, photo("p1", "a")]), []);
    expect(done.missing).toEqual([]);
    expect(done.ready).toBe(true);
    expect(done.answerItems[0]!.photo).toMatchObject({ confirmed: 1, complete: true, canAdd: false });
  });

  it("opcional: sem resposta nada trava; respondido pede a foto; foto solta pede a resposta", () => {
    const optional = view("o", 1, { required: 0, answer_type: "text" });
    expect(buildProgress(snapshot([optional]), []).ready).toBe(true);
    expect(buildProgress(snapshot([optional], [answered("o", "Obs")]), []).missing).toEqual([`Item o: ${PHOTO_REQUIRED_MESSAGE}`]);
    expect(buildProgress(snapshot([optional], [answered("o", "Obs")], [facade, photo("p1", "o")]), []).ready).toBe(true);
    expect(buildProgress(snapshot([optional], [], [facade, photo("p1", "o")]), []).missing).toEqual([`Item o: ${PHOTO_WITHOUT_ANSWER_MESSAGE}`]);
  });

  it("obrigatório sem resposta e com foto solta pede só a resposta", () => {
    expect(buildProgress(snapshot([view("a", 1)], [], [facade, photo("p1", "a")]), []).missing).toEqual(["Item a: sem resposta"]);
  });

  it("foto esperando envio já vale para a resposta: não repete o aviso do item nem segura o encerramento", () => {
    const progress = buildProgress(snapshot([view("a", 1)], [answered("a")]), [waiting("a")]);
    expect(progress.answerItems[0]!.photo).toMatchObject({ confirmed: 0, queued: 1, waiting: 1, complete: true, canAdd: false });
    expect(progress.missing).toEqual([]);
    expect(progress.ready).toBe(true);
  });

  it("foto recusada não vale para a resposta: o aviso volta junto com o da recusa", () => {
    const progress = buildProgress(snapshot([view("a", 1)], [answered("a")]), [waiting("a", "rejected")]);
    expect(progress.answerItems[0]!.photo).toMatchObject({ queued: 0, waiting: 1, complete: false });
    expect(progress.missing).toEqual(["1 foto recusada pelo servidor: descarte e tire outra"]);
  });

  it("foto na fila sem resposta é foto solta, como a confirmada", () => {
    const optional = view("o", 1, { required: 0, answer_type: "text" });
    expect(buildProgress(snapshot([optional]), [waiting("o")]).missing).toEqual([`Item o: ${PHOTO_WITHOUT_ANSWER_MESSAGE}`]);
  });

  it("a resposta guardada no aparelho conta como respondida e então a foto é cobrada", () => {
    const progress = buildProgress(snapshot([view("a", 1)]), [], { a: true });
    expect(progress.answerItems[0]).toMatchObject({ answered: true, queued: true });
    expect(progress.missing).toEqual([`Item a: ${PHOTO_REQUIRED_MESSAGE}`]);
  });

  it("segue a ordem do Checklist e a múltipla escolha também exige foto", () => {
    const progress = buildProgress(snapshot([view("m", 2, { answer_type: "multiple_choice", choices: ["A", "B"] }), view("y", 1)], [answered("m", "A"), answered("y")]), []);
    expect(progress.missing).toEqual([`Item y: ${PHOTO_REQUIRED_MESSAGE}`, `Item m: ${PHOTO_REQUIRED_MESSAGE}`]);
  });

  it("o item de tipo que o app não responde não pede foto", () => {
    const progress = buildProgress(snapshot([view("n", 1, { answer_type: "nota", required: 0 })], [], [facade, photo("p1", "n")]), []);
    expect(progress.missing).toEqual([]);
  });

  it("o estado da foto da resposta aparece em texto", () => {
    const status = (items: ChecklistItemView[], answers: ReturnType<typeof answered>[], photos: ServerPhoto[], pending: PendingPhoto[] = []) =>
      answerPhotoStatus(buildProgress(snapshot(items, answers, photos), pending).answerItems[0]!);
    expect(status([view("a", 1)], [], [facade])).toBe("Esta resposta exige foto. Responda e tire a foto.");
    expect(status([view("a", 1)], [answered("a")], [facade])).toBe("Foto da resposta: falta tirar a foto.");
    expect(status([view("a", 1)], [answered("a")], [facade], [waiting("a")])).toBe("Foto da resposta: aguardando envio.");
    expect(status([view("a", 1)], [answered("a")], [facade], [waiting("a", "rejected")])).toBe("Foto da resposta: recusada pelo servidor. Descarte e tire outra.");
    expect(status([view("a", 1)], [answered("a")], [facade, photo("p1", "a")])).toBe("Foto da resposta: enviada.");
    expect(answerPhotoStatus(buildProgress(snapshot([view("a", 1, { photo_required: 0 })]), []).answerItems[0]!)).toBe("");
  });
});
