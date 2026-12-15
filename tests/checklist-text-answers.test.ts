import { beforeEach, describe, expect, it } from "vitest";
import { checklistItemErrors, normalizeSubmittedAnswer, submittedAnswerErrors, type StoredChecklistItem } from "../src/checklist-answer-domain";
import { TEXT_ANSWER_MAX, itemTypeHint, textAnswerLength, textAnswerProblem, textCounterLabel } from "../src/checklist-item-types";
import { createWorld, type TestWorld } from "./photo-fixture";

let world: TestWorld;
beforeEach(async () => { world = await createWorld(); });

const photoItem = { label: "Exposição", required: true, active: true, minPhotos: 1, maxPhotos: 1 };
const textItem = (label: string, extra: Record<string, unknown> = {}) => ({ label, required: true, active: true, answerType: "text", ...extra });

async function publish(items: unknown[]) {
  expect((await world.request("a1", "PUT", "/checklist/draft", { items })).status).toBe(200);
  expect((await world.request("a1", "PATCH", "/checklist/draft/publish", {})).status).toBe(200);
}

/** Checklist de teste: Foto + Texto obrigatório + Texto opcional. */
async function setup() {
  await publish([photoItem, textItem("Observação sobre a gôndola"), textItem("Comentário livre", { required: false })]);
  const visit = await world.startVisit("p1");
  const [photo, note, free] = await world.itemIds(visit.id);
  return { visit, photo, note, free };
}

const answer = (visitId: string, itemId: string, value: unknown, clientId: string = crypto.randomUUID(), user = "p1") =>
  world.request(user, "POST", `/visits/${visitId}/checklist-answers`, { itemId, answer: value, clientId });
const rows = (visitId: string) => world.sqlite.prepare("SELECT checklist_item_id,answer_json FROM visit_checklist_answers WHERE visit_id=?").all(visitId) as Array<{ checklist_item_id: string; answer_json: string }>;
const finish = (visitId: string) => world.request("p1", "PATCH", `/visits/${visitId}/finish`, { boxesGenerated: 1, noProductsFound: true });
const errorOf = async (response: Response) => (await world.json<{ error: string; code?: string }>(response));

describe("editor: Texto curto vira um tipo que o Admin pode publicar", () => {
  it("grava o item sem fotos nem opções e o devolve na configuração como suportado", async () => {
    expect((await world.request("a1", "PUT", "/checklist/draft", { items: [textItem("Observação")] })).status).toBe(200);
    expect(world.sqlite.prepare("SELECT answer_type,min_photos,max_photos,choices_json,required FROM checklist_items").all())
      .toEqual([{ answer_type: "text", min_photos: null, max_photos: null, choices_json: null, required: 1 }]);
    const config = await world.json<{ items: Array<Record<string, unknown>>; unsupportedItems: number }>(await world.request("a1", "GET", "/checklist/config"));
    expect(config.unsupportedItems).toBe(0);
    expect(config.items).toMatchObject([{ label: "Observação", answer_type: "text", required: 1 }]);
  });

  it("o editor explica o limite ao Admin e avisa que texto não pontua", () => {
    expect(itemTypeHint("text")).toMatch(/500 caracteres/);
    expect(itemTypeHint("text")).toMatch(/nunca pontua/i);
  });

  it("texto não aceita opções", async () => {
    expect((await world.request("a1", "PUT", "/checklist/draft", { items: [textItem("Observação", { choices: ["a", "b"] })] })).status).toBe(400);
  });
});

describe("gravar a resposta de texto", () => {
  it("grava o texto, sem espaços nas pontas, ligado a um evento checklist_answered", async () => {
    const { visit, note } = await setup();
    const response = await answer(visit.id, note, "  Gôndola com vazio no meio  ");
    expect(response.status).toBe(201);
    expect(rows(visit.id)).toEqual([{ checklist_item_id: note, answer_json: JSON.stringify("Gôndola com vazio no meio") }]);
    const event = world.sqlite.prepare("SELECT payload_json FROM visit_events WHERE visit_id=? AND event_type='checklist_answered'").get(visit.id) as { payload_json: string };
    expect(JSON.parse(event.payload_json).answer).toBe("Gôndola com vazio no meio");
  });

  it("aceita exatamente 500 caracteres e recusa 501 com motivo em português", async () => {
    const { visit, note } = await setup();
    expect((await answer(visit.id, note, "a".repeat(TEXT_ANSWER_MAX))).status).toBe(201);
    const over = await answer(visit.id, note, "a".repeat(TEXT_ANSWER_MAX + 1));
    expect(over.status).toBe(422);
    expect(await errorOf(over)).toMatchObject({ code: "checklist_answer_invalid", error: expect.stringMatching(/passou de 500 caracteres/) });
    expect(rows(visit.id)[0]?.answer_json).toBe(JSON.stringify("a".repeat(TEXT_ANSWER_MAX)));
  });

  it("o limite conta os espaços das pontas fora e emoji como um caractere", async () => {
    const { visit, note } = await setup();
    expect((await answer(visit.id, note, ` ${"é".repeat(TEXT_ANSWER_MAX)} `)).status).toBe(201);
    expect((await answer(visit.id, note, "😀".repeat(TEXT_ANSWER_MAX))).status).toBe(201);
    expect((await answer(visit.id, note, "😀".repeat(TEXT_ANSWER_MAX + 1))).status).toBe(422);
  });

  it("recusa texto vazio, só espaços e valor que não é texto", async () => {
    const { visit, note } = await setup();
    for (const value of ["", "   ", "\n\t ", 12, true, ["a"], { a: 1 }, null]) {
      const response = await answer(visit.id, note, value);
      expect(response.status, JSON.stringify(value)).toBe(422);
    }
    // Depois de aparar, "   " é texto vazio: o servidor o trata como resposta que não veio.
    expect((await errorOf(await answer(visit.id, note, "   "))).error).toBe("Resposta obrigatória");
    expect(rows(visit.id)).toEqual([]);
  });

  it("reenviar o mesmo identificador não duplica e refazer troca o texto", async () => {
    const { visit, note } = await setup();
    const clientId = crypto.randomUUID();
    expect((await answer(visit.id, note, "primeiro", clientId)).status).toBe(201);
    const again = await answer(visit.id, note, "primeiro", clientId);
    expect(again.status).toBe(200);
    expect(await world.json(again)).toMatchObject({ duplicate: true });
    const redo = await answer(visit.id, note, "segundo");
    expect(redo.status).toBe(201);
    expect(await world.json(redo)).toMatchObject({ replaced: true });
    expect(rows(visit.id)).toEqual([{ checklist_item_id: note, answer_json: JSON.stringify("segundo") }]);
    expect(world.sqlite.prepare("SELECT COUNT(*) AS n FROM visit_events WHERE visit_id=? AND event_type='record_removed'").get(visit.id)).toEqual({ n: 1 });
  });

  it("só o Promotor dono responde: Admin e Supervisor recebem 403", async () => {
    const { visit, note } = await setup();
    expect((await answer(visit.id, note, "x", crypto.randomUUID(), "a1")).status).toBe(403);
    expect((await answer(visit.id, note, "x", crypto.randomUUID(), "s1")).status).toBe(403);
    expect((await answer(visit.id, note, "x", crypto.randomUUID(), "p2")).status).toBe(404);
  });
});

describe("encerramento com texto", () => {
  it("item obrigatório sem texto trava com o nome do item; opcional sem texto não trava", async () => {
    const { visit, photo, note } = await setup();
    await world.upload("p1", visit.id, { kind: "facade" });
    await world.upload("p1", visit.id, { kind: "checklist", checklistItemId: photo });
    const blocked = await finish(visit.id);
    expect(blocked.status).toBe(422);
    expect((await world.json<{ details: string[] }>(blocked)).details).toContain("Checklist obrigatório incompleto: Observação sobre a gôndola");
    expect((await answer(visit.id, note, "Tudo certo")).status).toBe(201);
    expect((await finish(visit.id)).status).toBe(200);
  });
});

describe("leitura do texto", () => {
  it("Admin, Supervisor da Região e o Promotor leem a pergunta e o texto; Diretoria e outros não", async () => {
    const { visit, note } = await setup();
    await answer(visit.id, note, "Gôndola 3 sem etiqueta");
    for (const user of ["a1", "s1", "p1"]) {
      const response = await world.request(user, "GET", `/visits/${visit.id}/photos`);
      expect(response.status, user).toBe(200);
      const body = await world.json<{ answers: Array<{ itemId: string; answer: unknown }>; checklist: { items: Array<{ id: string; label: string; answer_type: string }> } }>(response);
      expect(body.answers).toMatchObject([{ itemId: note, answer: "Gôndola 3 sem etiqueta" }]);
      expect(body.checklist.items.find((item) => item.id === note)).toMatchObject({ label: "Observação sobre a gôndola", answer_type: "text" });
    }
    expect((await world.request("s2", "GET", `/visits/${visit.id}/photos`)).status).toBe(404);
    expect((await world.request("d1", "GET", `/visits/${visit.id}/photos`)).status).toBe(403);
  });

  it("texto com marcação ou HTML é guardado e devolvido como texto simples, sem alteração", async () => {
    const { visit, note } = await setup();
    const malicious = `<script>alert(1)</script><img src=x onerror=alert(2)> ' OR 1=1; DROP TABLE visit_checklist_answers;--`;
    expect((await answer(visit.id, note, malicious)).status).toBe(201);
    const response = await world.request("a1", "GET", `/visits/${visit.id}/photos`);
    expect(response.headers.get("content-type")).toMatch(/application\/json/);
    const body = await world.json<{ answers: Array<{ answer: unknown }> }>(response);
    expect(body.answers[0]?.answer).toBe(malicious);
    expect(world.sqlite.prepare("SELECT COUNT(*) AS n FROM visit_checklist_answers").get()).toEqual({ n: 1 });
  });

  it("o pacote do dia entrega a pergunta e o tipo, nunca marca de pontuação", async () => {
    const { note } = await setup();
    const pack = await world.json<{ checklist: { items: Array<Record<string, unknown>> } }>(await world.request("p1", "GET", "/field/package"));
    const item = pack.checklist.items.find((entry) => entry.id === note);
    expect(item).toMatchObject({ label: "Observação sobre a gôndola", answer_type: "text" });
    expect(Object.keys(item ?? {}).join(",")).not.toMatch(/pontua|score|correct/i);
  });
});

describe("validação única do texto (lógica pura)", () => {
  const item = (extra: Partial<StoredChecklistItem> = {}): StoredChecklistItem => ({
    id: "i", label: "Item", answer_type: "text", required: 1, min_photos: null, max_photos: null, choices_json: null, photo_required: 0, ...extra,
  });

  it("limites: 1 a 500 caracteres depois de aparar", () => {
    expect(textAnswerProblem("a")).toBeNull();
    expect(textAnswerProblem("a".repeat(500))).toBeNull();
    expect(textAnswerProblem(`  ${"a".repeat(500)}  `)).toBeNull();
    expect(textAnswerProblem("")).toBe("Escreva a resposta.");
    expect(textAnswerProblem("   ")).toBe("Escreva a resposta.");
    expect(textAnswerProblem("a".repeat(501))).toBe("A resposta passou de 500 caracteres (tem 501). Encurte o texto.");
  });

  it("o contador mostra os caracteres do texto aparado", () => {
    expect(textAnswerLength("  ola  ")).toBe(3);
    expect(textAnswerLength("😀😀")).toBe(2);
    expect(textCounterLabel("a".repeat(120))).toBe("120 de 500");
    expect(textCounterLabel("")).toBe("0 de 500");
  });

  it("a gravação e o encerramento concordam sobre o texto", () => {
    expect(submittedAnswerErrors(item(), "ok")).toEqual([]);
    expect(submittedAnswerErrors(item(), "   ")).toEqual(["Escreva a resposta."]);
    expect(submittedAnswerErrors(item(), normalizeSubmittedAnswer(item(), "   "))).toEqual(["Resposta obrigatória"]);
    expect(submittedAnswerErrors(item(), 5)).toEqual(["Resposta deve ser texto"]);
    expect(checklistItemErrors(item(), undefined, 0)).toEqual(["Resposta obrigatória"]);
    expect(checklistItemErrors(item({ required: 0 }), undefined, 0)).toEqual([]);
    expect(checklistItemErrors(item({ required: 0 }), "a".repeat(501), 0)).toHaveLength(1);
  });

  it("só o texto é aparado ao gravar; os outros tipos seguem como chegaram", () => {
    expect(normalizeSubmittedAnswer(item(), "  oi  ")).toBe("oi");
    expect(normalizeSubmittedAnswer(item({ answer_type: "yes_no" }), true)).toBe(true);
    expect(normalizeSubmittedAnswer(item(), 7)).toBe(7);
  });
});
