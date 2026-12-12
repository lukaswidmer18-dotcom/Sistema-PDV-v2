import { describe, expect, it } from "vitest";
import { buildProgress, progressLabel, type ChecklistItemView, type PendingPhoto, type ServerPhoto, type VisitPhotosSnapshot } from "../src/visit-photos-model";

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

describe("buildProgress", () => {
  it("bloqueia os itens até a fachada ser confirmada pelo servidor", () => {
    const progress = buildProgress(snapshot([item("a")]), [pending("facade", null)]);
    expect(progress.facade).toMatchObject({ confirmed: 0, waiting: 1, complete: false, canAdd: false });
    expect(progress.items[0]).toMatchObject({ locked: true });
    expect(progress.ready).toBe(false);
    expect(progress.missing).toEqual(["Foto da fachada (ainda não enviada)", "Item a: 0 de 1 foto", "1 foto ainda não foi enviada"]);
  });

  it("libera os itens e pede o mínimo de fotos de cada item obrigatório", () => {
    const progress = buildProgress(snapshot([item("a", { min_photos: 2, max_photos: 3 })], [photo("f", null), photo("p1", "a")]), []);
    expect(progress.items[0]).toMatchObject({ locked: false, confirmed: 1, min: 2, max: 3, complete: false, canAdd: true });
    expect(progress.missing).toEqual(["Item a: 1 de 2 fotos"]);
    expect(progressLabel(progress.items[0]!)).toBe("1/2 fotos");
  });

  it("pronto quando fachada e todos os obrigatórios estão confirmados e nada está na fila", () => {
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

  it("foto parada na fila bloqueia o encerramento mesmo com o mínimo confirmado", () => {
    const progress = buildProgress(snapshot([item("a")], [photo("f", null), photo("p1", "a")]), [pending("checklist", "a", "failed")]);
    expect(progress.ready).toBe(false);
    expect(progress.missing).toEqual(["1 foto ainda não foi enviada"]);
  });

  it("não deixa tirar mais fotos que o máximo contando as que esperam envio", () => {
    const progress = buildProgress(snapshot([item("a", { max_photos: 2 })], [photo("f", null), photo("p1", "a")]), [pending("checklist", "a")]);
    expect(progress.items[0]).toMatchObject({ confirmed: 1, waiting: 1, canAdd: false });
  });

  it("sem checklist publicado a fachada é opcional e não bloqueia", () => {
    const progress = buildProgress(snapshot([], [], false), []);
    expect(progress.hasChecklist).toBe(false);
    expect(progress.facade.required).toBe(false);
    expect(progress.ready).toBe(true);
  });

  it("item obrigatório sem min_photos explícito vale no mínimo uma foto", () => {
    const progress = buildProgress(snapshot([item("a", { min_photos: null, max_photos: null })], [photo("f", null)]), []);
    expect(progress.items[0]).toMatchObject({ min: 1, max: 1 });
    expect(progress.ready).toBe(false);
  });
});
