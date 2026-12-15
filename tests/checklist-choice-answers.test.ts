import { beforeEach, describe, expect, it } from "vitest";
import { checklistItemErrors, submittedAnswerErrors, type StoredChecklistItem } from "../src/checklist-answer-domain";
import { CHOICES_MAX, CHOICE_MAX_LENGTH, itemTypeHint } from "../src/checklist-item-types";
import { createWorld, type TestWorld } from "./photo-fixture";

let world: TestWorld;
beforeEach(async () => { world = await createWorld(); });

const photoItem = { label: "Exposição", required: true, active: true, minPhotos: 1, maxPhotos: 1 };
const choiceItem = (label: string, choices: unknown, extra: Record<string, unknown> = {}) => ({ label, required: true, active: true, answerType: "multiple_choice", choices, ...extra });
const GONDOLA = ["Cheia", "Parcial", "Vazia"];

const putDraft = (items: unknown[], user = "a1") => world.request(user, "PUT", "/checklist/draft", { items });
async function publish(items: unknown[]) {
  expect((await putDraft(items)).status).toBe(200);
  expect((await world.request("a1", "PATCH", "/checklist/draft/publish", {})).status).toBe(200);
}
/** Checklist de teste: Foto + escolha obrigatória + escolha opcional. */
async function setup() {
  await publish([photoItem, choiceItem("Situação da gôndola", GONDOLA), choiceItem("Posição", ["Frente", "Fundo"], { required: false })]);
  const visit = await world.startVisit("p1");
  const [photo, shelf, position] = await world.itemIds(visit.id);
  return { visit, photo, shelf, position };
}
const answer = (visitId: string, itemId: string, value: unknown, clientId: string = crypto.randomUUID(), user = "p1") =>
  world.request(user, "POST", `/visits/${visitId}/checklist-answers`, { itemId, answer: value, clientId });
const rows = (visitId: string) => world.sqlite.prepare("SELECT checklist_item_id,answer_json FROM visit_checklist_answers WHERE visit_id=?").all(visitId) as Array<{ checklist_item_id: string; answer_json: string }>;
const finish = (visitId: string) => world.request("p1", "PATCH", `/visits/${visitId}/finish`, { boxesGenerated: 1, noProductsFound: true });
const readPhotos = async (user: string, visitId: string) => world.json<{ answers: Array<{ itemId: string; answer: unknown }>; checklist: { items: Array<{ id: string; label: string; answer_type: string; choices: string[] | null }> } }>(await world.request(user, "GET", `/visits/${visitId}/photos`));

describe("editor: Múltipla escolha vira um tipo que o Admin pode publicar", () => {
  it("grava com 2 e com 10 opções e guarda a ordem do Admin", async () => {
    const ten = Array.from({ length: CHOICES_MAX }, (_, index) => `Opção ${index + 1}`);
    expect((await putDraft([choiceItem("Duas", ["Sim", "Não"]), choiceItem("Dez", ten)])).status).toBe(200);
    const stored = world.sqlite.prepare("SELECT answer_type,min_photos,max_photos,choices_json FROM checklist_items ORDER BY position").all();
    expect(stored).toEqual([
      { answer_type: "multiple_choice", min_photos: null, max_photos: null, choices_json: JSON.stringify(["Sim", "Não"]) },
      { answer_type: "multiple_choice", min_photos: null, max_photos: null, choices_json: JSON.stringify(ten) },
    ]);
    const config = await world.json<{ items: Array<Record<string, unknown>>; unsupportedItems: number }>(await world.request("a1", "GET", "/checklist/config"));
    expect(config.unsupportedItems).toBe(0);
    expect(config.items[1]).toMatchObject({ choices: ten });
  });

  it("recusa 1 opção, 11 opções, opção vazia, repetida (caixa e acento) e longa demais", async () => {
    const cases: Array<[string, unknown]> = [
      ["uma opção", ["Só uma"]],
      ["onze opções", Array.from({ length: CHOICES_MAX + 1 }, (_, index) => `O${index}`)],
      ["opção vazia", ["A", "  "]],
      ["repetida", ["Cheia", "cheia"]],
      ["repetida com acento", ["Média", "media"]],
      ["longa demais", ["A", "x".repeat(CHOICE_MAX_LENGTH + 1)]],
      ["sem lista", undefined],
      ["não é lista", "A,B"],
    ];
    for (const [name, choices] of cases) {
      const response = await putDraft([choiceItem("Gôndola", choices)]);
      expect(response.status, name).toBe(400);
    }
    expect(world.sqlite.prepare("SELECT COUNT(*) AS n FROM checklist_items").get()).toEqual({ n: 0 });
  });

  it("aparam os espaços das opções ao gravar", async () => {
    expect((await putDraft([choiceItem("Gôndola", ["  Cheia ", " Vazia"])])).status).toBe(200);
    expect(world.sqlite.prepare("SELECT choices_json FROM checklist_items").get()).toEqual({ choices_json: JSON.stringify(["Cheia", "Vazia"]) });
  });

  it("o editor explica o tipo e que a lista não muda depois de publicada", () => {
    expect(itemTypeHint("multiple_choice")).toMatch(/exatamente uma opção/);
    expect(itemTypeHint("multiple_choice")).toMatch(/rascunho novo/);
  });

  it("a lista é imutável com a versão publicada: o banco recusa alterá-la", async () => {
    await publish([choiceItem("Situação", GONDOLA)]);
    expect(() => world.sqlite.exec(`UPDATE checklist_items SET choices_json='["X","Y"]'`)).toThrow();
    expect(world.sqlite.prepare("SELECT choices_json FROM checklist_items").get()).toEqual({ choices_json: JSON.stringify(GONDOLA) });
  });
});

describe("gravar a escolha", () => {
  it("grava uma das opções, ligada a um evento checklist_answered", async () => {
    const { visit, shelf } = await setup();
    const response = await answer(visit.id, shelf, "Parcial");
    expect(response.status).toBe(201);
    expect(rows(visit.id)).toEqual([{ checklist_item_id: shelf, answer_json: JSON.stringify("Parcial") }]);
    const event = world.sqlite.prepare("SELECT payload_json FROM visit_events WHERE visit_id=? AND event_type='checklist_answered'").get(visit.id) as { payload_json: string };
    expect(JSON.parse(event.payload_json).answer).toBe("Parcial");
  });

  it("recusa opção que não existe, com outra caixa, com espaço extra ou que não é texto", async () => {
    const { visit, shelf } = await setup();
    for (const value of ["Meio cheia", "cheia", " Cheia", 1, true, ["Cheia"], { a: 1 }, "", null]) {
      const response = await answer(visit.id, shelf, value);
      expect(response.status, JSON.stringify(value)).toBe(422);
    }
    const refused = await answer(visit.id, shelf, "Meio cheia");
    expect(await world.json(refused)).toMatchObject({ code: "checklist_answer_invalid", error: "Escolha uma opção válida" });
    expect(rows(visit.id)).toEqual([]);
  });

  it("uma opção de outro item da mesma Visita não vale", async () => {
    const { visit, shelf } = await setup();
    expect((await answer(visit.id, shelf, "Frente")).status).toBe(422);
  });

  it("a opção de uma versão mais nova ou mais antiga é recusada: vale a lista da versão fixada na Visita", async () => {
    const { visit, shelf } = await setup();
    // A versão 2, publicada depois da Visita, troca "Vazia" por "Sem produto".
    await publish([choiceItem("Situação da gôndola", ["Cheia", "Parcial", "Sem produto"])]);
    const fromNewer = await answer(visit.id, shelf, "Sem produto");
    expect(fromNewer.status).toBe(422);
    expect(await world.json(fromNewer)).toMatchObject({ error: "Escolha uma opção válida" });
    expect((await answer(visit.id, shelf, "Vazia")).status).toBe(201);
  });

  it("reenviar o mesmo identificador não duplica e refazer troca a opção", async () => {
    const { visit, shelf } = await setup();
    const clientId = crypto.randomUUID();
    expect((await answer(visit.id, shelf, "Cheia", clientId)).status).toBe(201);
    const again = await answer(visit.id, shelf, "Cheia", clientId);
    expect(again.status).toBe(200);
    expect(await world.json(again)).toMatchObject({ duplicate: true, eventId: clientId });
    const redo = await answer(visit.id, shelf, "Vazia");
    expect(redo.status).toBe(201);
    expect(await world.json(redo)).toMatchObject({ replaced: true });
    expect(rows(visit.id)).toEqual([{ checklist_item_id: shelf, answer_json: JSON.stringify("Vazia") }]);
    expect(world.sqlite.prepare("SELECT COUNT(*) AS n FROM visit_events WHERE visit_id=? AND event_type='record_removed'").get(visit.id)).toEqual({ n: 1 });
  });

  it("só o Promotor dono responde", async () => {
    const { visit, shelf } = await setup();
    expect((await answer(visit.id, shelf, "Cheia", crypto.randomUUID(), "a1")).status).toBe(403);
    expect((await answer(visit.id, shelf, "Cheia", crypto.randomUUID(), "s1")).status).toBe(403);
    expect((await answer(visit.id, shelf, "Cheia", crypto.randomUUID(), "p2")).status).toBe(404);
  });
});

describe("encerramento com escolha", () => {
  it("obrigatório sem escolha trava com o nome do item; opcional sem escolha não trava", async () => {
    const { visit, photo, shelf } = await setup();
    await world.upload("p1", visit.id, { kind: "facade" });
    await world.upload("p1", visit.id, { kind: "checklist", checklistItemId: photo });
    const blocked = await finish(visit.id);
    expect(blocked.status).toBe(422);
    expect((await world.json<{ details: string[] }>(blocked)).details).toContain("Checklist obrigatório incompleto: Situação da gôndola");
    expect((await answer(visit.id, shelf, "Vazia")).status).toBe(201);
    expect((await finish(visit.id)).status).toBe(200);
  });
});

describe("leitura da escolha", () => {
  it("Admin, Supervisor da Região e o Promotor leem a pergunta, as opções e a escolhida; Diretoria e outros não", async () => {
    const { visit, shelf } = await setup();
    await answer(visit.id, shelf, "Parcial");
    for (const user of ["a1", "s1", "p1"]) {
      const body = await readPhotos(user, visit.id);
      expect(body.answers, user).toMatchObject([{ itemId: shelf, answer: "Parcial" }]);
      expect(body.checklist.items.find((item) => item.id === shelf), user).toMatchObject({ label: "Situação da gôndola", answer_type: "multiple_choice", choices: GONDOLA });
    }
    expect((await world.request("s2", "GET", `/visits/${visit.id}/photos`)).status).toBe(404);
    expect((await world.request("a2", "GET", `/visits/${visit.id}/photos`)).status).toBe(404);
    expect((await world.request("d1", "GET", `/visits/${visit.id}/photos`)).status).toBe(403);
  });

  it("a Visita antiga continua lendo a opção escolhida mesmo depois de ela sumir numa versão nova", async () => {
    const { visit, shelf } = await setup();
    await answer(visit.id, shelf, "Vazia");
    await publish([choiceItem("Situação da gôndola", ["Cheia", "Sem produto"])]);
    const body = await readPhotos("a1", visit.id);
    expect(body.answers).toMatchObject([{ itemId: shelf, answer: "Vazia" }]);
    expect(body.checklist.items.find((item) => item.id === shelf)?.choices).toEqual(GONDOLA);
  });

  it("o pacote do dia entrega a pergunta, o tipo e as opções, nunca marca de pontuação nem opção certa", async () => {
    const { shelf } = await setup();
    const pack = await world.json<{ checklist: { items: Array<Record<string, unknown>> } }>(await world.request("p1", "GET", "/field/package"));
    const item = pack.checklist.items.find((entry) => entry.id === shelf);
    expect(item).toMatchObject({ label: "Situação da gôndola", answer_type: "multiple_choice" });
    expect(JSON.stringify(item)).toContain("Parcial");
    expect(Object.keys(item ?? {}).join(",")).not.toMatch(/pontua|score|correct|certa/i);
  });
});

describe("validação única da escolha (lógica pura)", () => {
  const item = (extra: Partial<StoredChecklistItem> = {}): StoredChecklistItem => ({
    id: "i", label: "Item", answer_type: "multiple_choice", required: 1, min_photos: null, max_photos: null, choices_json: JSON.stringify(GONDOLA), photo_required: 0, ...extra,
  });

  it("a gravação e o encerramento concordam sobre as opções", () => {
    expect(submittedAnswerErrors(item(), "Cheia")).toEqual([]);
    expect(submittedAnswerErrors(item(), "cheia")).toEqual(["Escolha uma opção válida"]);
    expect(checklistItemErrors(item(), undefined, 0)).toEqual(["Resposta obrigatória"]);
    expect(checklistItemErrors(item({ required: 0 }), undefined, 0)).toEqual([]);
    expect(checklistItemErrors(item({ required: 0 }), "Outra", 0)).toEqual(["Escolha uma opção válida"]);
  });

  it("opções ilegíveis no banco nunca derrubam a validação: nenhuma resposta vale", () => {
    expect(submittedAnswerErrors(item({ choices_json: "{quebrado" }), "Cheia")).toEqual(["Escolha uma opção válida"]);
    expect(submittedAnswerErrors(item({ choices_json: null }), "Cheia")).toEqual(["Escolha uma opção válida"]);
  });
});
