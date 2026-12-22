import { describe, expect, it } from "vitest";
import { buildProgress, progressLabel, waitingBlockMessage, type ChecklistItemView, type PendingPhoto, type ServerPhoto, type VisitPhotosSnapshot } from "../src/visit-photos-model";

function item(id: string, over: Partial<ChecklistItemView> = {}): ChecklistItemView {
  return { id, position: 1, label: `Item ${id}`, answer_type: "photo", required: 1, min_photos: 1, max_photos: 2, photo_required: 1, active: 1, ...over };
}

function photo(id: string, itemId: string | null): ServerPhoto {
  return { id, kind: itemId ? "checklist" : "facade", checklistItemId: itemId, byteSize: 1000, sha256: id, capturedAt: "2026-12-12T12:00:00Z", createdAt: "2026-12-12T12:00:00Z", clientId: null };
}

function snapshot(items: ChecklistItemView[], photos: ServerPhoto[] = [], withChecklist = true): VisitPhotosSnapshot {
  return { visit: { id: "v1", status: "IN_PROGRESS" }, checklist: withChecklist ? { id: "cv", version: 3, items } : null, photos, removedCount: 0 };
}

function pending(kind: "facade" | "checklist", itemId: string | null, state: PendingPhoto["state"] = "queued"): PendingPhoto {
  return { clientId: `c-${kind}-${itemId}-${state}`, kind, checklistItemId: itemId, state, message: null };
}

describe("waitingBlockMessage (por que não dá para tirar outra foto agora)", () => {
  it("foto que ainda vai subir: aguardar o envio", () => {
    expect(waitingBlockMessage({ waiting: 1, queued: 1 })).toBe("Aguarde o envio da foto.");
  });

  it("foto recusada pelo servidor não vai subir: a pessoa precisa descartá-la, e a mensagem diz isso", () => {
    expect(waitingBlockMessage({ waiting: 1, queued: 0 })).toBe("Descarte a foto recusada para tirar outra.");
    expect(waitingBlockMessage({ waiting: 2, queued: 1 })).toBe("Descarte a foto recusada para tirar outra.");
  });
});

describe("buildProgress", () => {
  it("sem fachada nenhuma, os itens ficam bloqueados e a fachada é a primeira coisa que falta", () => {
    const progress = buildProgress(snapshot([item("a")]), []);
    expect(progress.facade).toMatchObject({ confirmed: 0, queued: 0, waiting: 0, complete: false, canAdd: true });
    expect(progress.items[0]).toMatchObject({ locked: true });
    expect(progress.missing).toEqual(["Foto da fachada", "Item a: 0 de 1 foto"]);
  });

  it("fachada na fila do aparelho já vale e libera os itens: o registro dela segue antes de qualquer outra foto", () => {
    const progress = buildProgress(snapshot([item("a")]), [pending("facade", null)]);
    expect(progress.facade).toMatchObject({ confirmed: 0, queued: 1, waiting: 1, complete: true, canAdd: false });
    expect(progress.items[0]).toMatchObject({ locked: false });
    expect(progress.ready).toBe(false);
    expect(progress.missing).toEqual(["Item a: 0 de 1 foto"]);
  });

  it("fachada recusada pelo servidor não vale: os itens continuam bloqueados até descartá-la", () => {
    const progress = buildProgress(snapshot([item("a")]), [pending("facade", null, "rejected")]);
    expect(progress.facade).toMatchObject({ confirmed: 0, queued: 0, waiting: 1, complete: false });
    expect(progress.items[0]).toMatchObject({ locked: true });
    expect(progress.missing).toEqual(["Foto da fachada", "Item a: 0 de 1 foto", "1 foto recusada pelo servidor: descarte e tire outra"]);
  });

  it("libera os itens e pede o mínimo de fotos de cada item obrigatório", () => {
    const progress = buildProgress(snapshot([item("a", { min_photos: 2, max_photos: 3 })], [photo("f", null), photo("p1", "a")]), []);
    expect(progress.items[0]).toMatchObject({ locked: false, confirmed: 1, min: 2, max: 3, complete: false, canAdd: true });
    expect(progress.missing).toEqual(["Item a: 1 de 2 fotos"]);
    expect(progressLabel(progress.items[0]!)).toBe("1/2 fotos");
  });

  it("foto na fila do aparelho conta para o mínimo e para o progresso do item, ao lado das confirmadas", () => {
    const progress = buildProgress(snapshot([item("a", { min_photos: 2, max_photos: 3 })], [photo("f", null), photo("p1", "a")]), [pending("checklist", "a")]);
    expect(progress.items[0]).toMatchObject({ confirmed: 1, queued: 1, waiting: 1, complete: true, canAdd: true });
    expect(progressLabel(progress.items[0]!)).toBe("2/2 fotos");
    expect(progress.missing).toEqual([]);
  });

  it("pronto quando fachada e todos os obrigatórios estão confirmados ou na fila do aparelho", () => {
    const progress = buildProgress(snapshot([item("a"), item("b", { position: 2, required: 0, min_photos: 0, photo_required: 0 })], [photo("f", null), photo("p1", "a")]), []);
    expect(progress.ready).toBe(true);
    expect(progress.missing).toEqual([]);
  });

  it("item opcional não bloqueia o encerramento", () => {
    const progress = buildProgress(snapshot([item("b", { required: 0, min_photos: 0, photo_required: 0 })], [photo("f", null)]), []);
    expect(progress.items[0]).toMatchObject({ required: false, min: 0, complete: true });
    expect(progress.ready).toBe(true);
  });

  it("ignora itens desativados e itens que não são de foto", () => {
    const progress = buildProgress(snapshot([item("a", { active: 0 }), item("t", { answer_type: "text" }), item("c", { position: 3 })], [photo("f", null)]), []);
    expect(progress.items.map((step) => step.key)).toEqual(["c"]);
  });

  it("foto esperando envio (na fila, falhando ou subindo) não segura o encerramento: a Visita fecha com as fotos a chegar", () => {
    for (const state of ["queued", "uploading", "failed"] as const) {
      const progress = buildProgress(snapshot([item("a")], [photo("f", null), photo("p1", "a")]), [pending("checklist", "a", state)]);
      expect(progress.ready).toBe(true);
      expect(progress.missing).toEqual([]);
    }
  });

  it("foto recusada pelo servidor não conta e segura o encerramento até ser descartada", () => {
    const progress = buildProgress(snapshot([item("a")], [photo("f", null)]), [pending("checklist", "a", "rejected")]);
    expect(progress.items[0]).toMatchObject({ confirmed: 0, queued: 0, waiting: 1, complete: false });
    expect(progress.ready).toBe(false);
    expect(progress.missing).toEqual(["Item a: 0 de 1 foto", "1 foto recusada pelo servidor: descarte e tire outra"]);
    const two = buildProgress(snapshot([item("a", { max_photos: 3 })], [photo("f", null), photo("p1", "a")]), [pending("checklist", "a", "rejected"), { ...pending("checklist", "a", "rejected"), clientId: "outra" }]);
    expect(two.missing).toEqual(["2 fotos recusadas pelo servidor: descarte e tire outra"]);
  });

  it("não deixa tirar mais fotos que o máximo contando as que esperam envio", () => {
    const progress = buildProgress(snapshot([item("a", { max_photos: 2 })], [photo("f", null), photo("p1", "a")]), [pending("checklist", "a")]);
    expect(progress.items[0]).toMatchObject({ confirmed: 1, waiting: 1, canAdd: false });
  });

  it("sem checklist publicado a fachada continua obrigatória e trava o encerramento", () => {
    const progress = buildProgress(snapshot([], [], false), []);
    expect(progress.hasChecklist).toBe(false);
    expect(progress.facade).toMatchObject({ required: true, complete: false });
    expect(progress.missing).toEqual(["Foto da fachada"]);
    expect(progress.ready).toBe(false);
  });

  it("sem checklist publicado, com a fachada tirada, a Visita fica pronta", () => {
    const progress = buildProgress(snapshot([], [photo("f", null)], false), []);
    expect(progress.facade.complete).toBe(true);
    expect(progress.ready).toBe(true);
  });

  it("a fachada guardada na fila do aparelho já conta (abre o trabalho sem rede)", () => {
    const progress = buildProgress(snapshot([], [], false), [pending("facade", null, "queued")]);
    expect(progress.facade.complete).toBe(true);
  });

  it("item obrigatório sem min_photos explícito vale no mínimo uma foto", () => {
    const progress = buildProgress(snapshot([item("a", { min_photos: null, max_photos: null })], [photo("f", null)]), []);
    expect(progress.items[0]).toMatchObject({ min: 1, max: 1 });
    expect(progress.ready).toBe(false);
  });
});
