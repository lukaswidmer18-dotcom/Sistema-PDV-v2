import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it } from "vitest";
import { countVisitPhotos, type PhotoRequirementItem, type SentPhotoGroup } from "../src/visit-photo-counts";
import { VisitPhotoCountCell } from "../src/visit-photo-count-cell";
import { createWorld, type TestWorld } from "./photo-fixture";

const item = (id: string, extra: Partial<PhotoRequirementItem> = {}): PhotoRequirementItem =>
  ({ id, answerType: "photo", required: true, minPhotos: null, photoRequired: false, answered: false, ...extra });
const sent = (itemId: string | null, count = 1, waiting = 0): SentPhotoGroup => ({ itemId, count, waiting });

describe("conta de fotos da Visita", () => {
  it("sem Checklist, só a fachada é exigida", () => {
    expect(countVisitPhotos([], [])).toEqual({ required: 1, met: 0, extra: 0, waiting: 0 });
    expect(countVisitPhotos([], [sent(null)])).toEqual({ required: 1, met: 1, extra: 0, waiting: 0 });
  });

  it("item de Foto obrigatório exige o mínimo; o opcional não exige nada", () => {
    const items = [item("a", { minPhotos: 2 }), item("b"), item("c", { required: false, minPhotos: 3 })];
    expect(countVisitPhotos(items, []).required).toBe(4);
  });

  it("resposta que pede foto exige uma quando o item é obrigatório ou já foi respondido", () => {
    const answer = (id: string, extra: Partial<PhotoRequirementItem>) => item(id, { answerType: "yes_no", photoRequired: true, ...extra });
    const items = [answer("a", {}), answer("b", { required: false }), answer("c", { required: false, answered: true }), item("d", { answerType: "text" })];
    expect(countVisitPhotos(items, []).required).toBe(3);
  });

  it("foto a mais não compensa item faltando", () => {
    const items = [item("a"), item("b")];
    expect(countVisitPhotos(items, [sent(null), sent("a", 4)])).toEqual({ required: 3, met: 2, extra: 3, waiting: 0 });
  });

  it("foto registrada que ainda não chegou conta e é avisada", () => {
    expect(countVisitPhotos([], [sent(null, 1, 1)])).toEqual({ required: 1, met: 1, extra: 0, waiting: 1 });
  });
});

describe("célula Fotos", () => {
  const render = (photos: { required: number; met: number; extra: number; waiting: number } | undefined, finished: boolean) =>
    renderToStaticMarkup(createElement(VisitPhotoCountCell, { photos, finished }));

  it("mostra atendidas de exigidas e acusa a falta só na Visita encerrada", () => {
    const photos = { required: 4, met: 3, extra: 0, waiting: 0 };
    expect(render(photos, true)).toContain("3 de 4");
    expect(render(photos, true)).toContain("Falta 1");
    expect(render(photos, false)).not.toContain("Falta");
  });

  it("avisa fotos extras e a chegar", () => {
    const markup = render({ required: 1, met: 1, extra: 2, waiting: 1 }, true);
    expect(markup).toContain("+2 extras");
    expect(markup).toContain("1 a chegar");
    expect(render({ required: 1, met: 1, extra: 1, waiting: 0 }, true)).toContain("+1 extra<");
  });

  it("sem a conta, mostra traço", () => {
    expect(render(undefined, true)).toBe("—");
  });
});

type Listed = { id: string; photos?: { required: number; met: number; extra: number; waiting: number } };

describe("GET /api/visits: fotos de cada Visita no painel", () => {
  let world: TestWorld;
  beforeEach(async () => { world = await createWorld(); });

  const list = async (user: string, query = "?page=1&pageSize=100") => (await world.json<{ visits: Listed[] }>(await world.request(user, "GET", `/visits${query}`))).visits;

  async function visitWithChecklist() {
    const draft = await world.request("a1", "PUT", "/checklist/draft", { items: [
      { label: "Exposição", required: true, active: true, minPhotos: 2, maxPhotos: 3 },
      { label: "Ponto extra?", required: true, active: true, answerType: "yes_no", photoRequired: true },
    ] });
    expect(draft.status).toBe(200);
    expect((await world.request("a1", "PATCH", "/checklist/draft/publish", {})).status).toBe(200);
    const visit = await world.startVisit("p1");
    await world.upload("p1", visit.id, { kind: "facade" });
    const [exposure, extra] = await world.itemIds(visit.id);
    await world.upload("p1", visit.id, { kind: "checklist", checklistItemId: exposure });
    return { visit, exposure, extra };
  }

  it("conta pelo Checklist fixado na Visita, para Admin e Supervisor da Região", async () => {
    const { visit } = await visitWithChecklist();
    for (const user of ["a1", "s1"]) {
      expect((await list(user)).find((row) => row.id === visit.id)?.photos).toEqual({ required: 4, met: 2, extra: 0, waiting: 0 });
    }
  });

  it("foto registrada sem os bytes aparece a chegar; a expirada continua contando", async () => {
    const { visit, exposure } = await visitWithChecklist();
    expect((await world.registerPhoto("p1", visit.id, { kind: "checklist", checklistItemId: exposure })).response.status).toBe(201);
    expect((await list("a1"))[0].photos).toEqual({ required: 4, met: 3, extra: 0, waiting: 1 });
    world.sqlite.prepare("UPDATE visit_photos SET upload_state='EXPIRED' WHERE visit_id=? AND photo_type='facade'").run(visit.id);
    expect((await list("a1"))[0].photos).toEqual({ required: 4, met: 3, extra: 0, waiting: 1 });
  });

  it("foto removida pelo Promotor deixa de contar", async () => {
    const { visit } = await visitWithChecklist();
    const facade = world.sqlite.prepare("SELECT id FROM visit_photos WHERE visit_id=? AND photo_type='facade'").get(visit.id) as { id: string };
    expect((await world.request("p1", "DELETE", `/visits/${visit.id}/photos/${facade.id}`)).status).toBeLessThan(300);
    expect((await list("a1"))[0].photos?.met).toBe(1);
  });

  it("o Promotor não recebe a conta na lista dele, e a Visita de outra Empresa não entra", async () => {
    await visitWithChecklist();
    for (const row of await list("p1", "")) expect(row).not.toHaveProperty("photos");
    expect(await list("a2")).toEqual([]);
  });
});
