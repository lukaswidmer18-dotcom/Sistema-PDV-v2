import { beforeEach, describe, expect, it } from "vitest";
import { checklistItemErrors, submittedAnswerErrors, type StoredChecklistItem } from "../src/checklist-answer-domain";
import { createWorld, type TestWorld } from "./photo-fixture";

let world: TestWorld;
beforeEach(async () => { world = await createWorld(); });

const photoItem = { label: "Exposição", required: true, active: true, minPhotos: 1, maxPhotos: 1 };
const yesNo = (label: string, extra: Record<string, unknown> = {}) => ({ label, required: true, active: true, answerType: "yes_no", ...extra });

async function publish(items: unknown[]) {
  expect((await world.request("a1", "PUT", "/checklist/draft", { items })).status).toBe(200);
  expect((await world.request("a1", "PATCH", "/checklist/draft/publish", {})).status).toBe(200);
}

/** Checklist de teste: Foto + Sim/Não obrigatório + Sim/Não opcional; devolve a Visita e os ids dos itens. */
async function setup() {
  await publish([photoItem, yesNo("Preço visível?"), yesNo("Ponto extra montado?", { required: false })]);
  const visit = await world.startVisit("p1");
  const [photo, price, extra] = await world.itemIds(visit.id);
  return { visit, photo, price, extra };
}

const answer = (visitId: string, itemId: string, value: unknown, clientId: string = crypto.randomUUID(), user = "p1") =>
  world.request(user, "POST", `/visits/${visitId}/checklist-answers`, { itemId, answer: value, clientId });
const rows = (visitId: string) => world.sqlite.prepare("SELECT checklist_item_id,answer_json FROM visit_checklist_answers WHERE visit_id=?").all(visitId) as Array<{ checklist_item_id: string; answer_json: string }>;
const events = (visitId: string, type: string) => (world.sqlite.prepare("SELECT COUNT(*) AS n FROM visit_events WHERE visit_id=? AND event_type=?").get(visitId, type) as { n: number }).n;
const finish = (visitId: string) => world.request("p1", "PATCH", `/visits/${visitId}/finish`, { boxesGenerated: 1, noProductsFound: true });

describe("editor: Sim/Não vira um tipo que o Admin pode publicar", () => {
  it("grava o item Sim/Não sem fotos nem opções e o devolve na configuração", async () => {
    expect((await world.request("a1", "PUT", "/checklist/draft", { items: [yesNo("Preço visível?")] })).status).toBe(200);
    expect(world.sqlite.prepare("SELECT answer_type,min_photos,max_photos,choices_json,required FROM checklist_items").all())
      .toEqual([{ answer_type: "yes_no", min_photos: null, max_photos: null, choices_json: null, required: 1 }]);
    const config = await world.json<{ items: Array<Record<string, unknown>>; unsupportedItems: number }>(await world.request("a1", "GET", "/checklist/config"));
    expect(config.unsupportedItems).toBe(0);
    expect(config.items).toMatchObject([{ label: "Preço visível?", answer_type: "yes_no", required: 1 }]);
  });

  it("recusa pergunta com mais de 240 caracteres", async () => {
    expect((await world.request("a1", "PUT", "/checklist/draft", { items: [yesNo("x".repeat(241))] })).status).toBe(400);
  });
});

describe("gravar a resposta", () => {
  it("grava Sim e Não ligados a um evento checklist_answered", async () => {
    const { visit, price, extra } = await setup();
    const first = await answer(visit.id, price, true);
    expect(first.status).toBe(201);
    expect(await world.json(first)).toMatchObject({ replaced: false });
    expect((await answer(visit.id, extra, false)).status).toBe(201);
    expect(rows(visit.id)).toEqual(expect.arrayContaining([{ checklist_item_id: price, answer_json: "true" }, { checklist_item_id: extra, answer_json: "false" }]));
    expect(events(visit.id, "checklist_answered")).toBe(2);
  });

  it("reenviar o mesmo identificador devolve o mesmo resultado sem duplicar", async () => {
    const { visit, price } = await setup();
    const clientId = crypto.randomUUID();
    expect((await answer(visit.id, price, true, clientId)).status).toBe(201);
    const again = await answer(visit.id, price, true, clientId);
    expect(again.status).toBe(200);
    expect(await world.json(again)).toMatchObject({ duplicate: true, eventId: clientId });
    expect(rows(visit.id)).toHaveLength(1);
    expect(events(visit.id, "checklist_answered")).toBe(1);
  });

  it("refazer substitui a resposta: a anterior sai com um registro de remoção e a trilha guarda as duas", async () => {
    const { visit, price } = await setup();
    await answer(visit.id, price, true);
    const redo = await answer(visit.id, price, false);
    expect(redo.status).toBe(201);
    expect(await world.json(redo)).toMatchObject({ replaced: true });
    expect(rows(visit.id)).toEqual([{ checklist_item_id: price, answer_json: "false" }]);
    expect(events(visit.id, "checklist_answered")).toBe(2);
    expect(events(visit.id, "record_removed")).toBe(1);
    const sequences = world.sqlite.prepare("SELECT sequence_number FROM visit_events WHERE visit_id=? ORDER BY sequence_number").all(visit.id) as Array<{ sequence_number: number }>;
    expect(sequences.map((row) => row.sequence_number)).toEqual(sequences.map((_, index) => index + 1));
  });

  it("o reenvio atrasado de uma resposta antiga não desfaz a resposta nova", async () => {
    const { visit, price } = await setup();
    const oldId = crypto.randomUUID();
    await answer(visit.id, price, true, oldId);
    await answer(visit.id, price, false);
    const stale = await answer(visit.id, price, true, oldId);
    expect(stale.status).toBe(200);
    expect(rows(visit.id)).toEqual([{ checklist_item_id: price, answer_json: "false" }]);
  });

  it("recusa resposta que não é Sim ou Não, vazia ou sem identificador", async () => {
    const { visit, price } = await setup();
    for (const value of ["sim", 1, null, "", { a: 1 }]) {
      const response = await answer(visit.id, price, value);
      expect(response.status, JSON.stringify(value)).toBe(422);
      expect((await world.json<{ code: string }>(response)).code).toBe("checklist_answer_invalid");
    }
    expect((await world.request("p1", "POST", `/visits/${visit.id}/checklist-answers`, { itemId: price, clientId: crypto.randomUUID() })).status).toBe(400);
    expect((await world.request("p1", "POST", `/visits/${visit.id}/checklist-answers`, { itemId: price, answer: true })).status).toBe(400);
    expect((await world.request("p1", "POST", `/visits/${visit.id}/checklist-answers`, { itemId: "não é uuid", answer: true, clientId: crypto.randomUUID() })).status).toBe(400);
    expect(rows(visit.id)).toEqual([]);
  });

  it("o item de Foto não recebe resposta", async () => {
    const { visit, photo } = await setup();
    const response = await answer(visit.id, photo, true);
    expect(response.status).toBe(422);
    expect((await world.json<{ error: string }>(response)).error).toMatch(/foto/i);
  });

  it("recusa item de outra versão, de outra Empresa, desativado ou que não existe", async () => {
    await publish([photoItem, yesNo("Ativa"), yesNo("Desativada", { active: false })]);
    const visit = await world.startVisit("p1");
    // A versão guarda também o item desativado; só o ativo recebe resposta.
    const all = world.sqlite.prepare("SELECT i.id,i.label FROM checklist_items i JOIN visits v ON v.checklist_version_id=i.checklist_version_id WHERE v.id=? ORDER BY i.position").all(visit.id) as Array<{ id: string; label: string }>;
    const inactive = all.find((item) => item.label === "Desativada")!.id;
    expect((await answer(visit.id, inactive, true)).status).toBe(422);

    // Nova versão publicada depois do início da Visita: o item novo não pertence à versão fixada nela.
    await publish([yesNo("Pergunta da versão 2")]);
    const newer = world.sqlite.prepare("SELECT i.id FROM checklist_items i JOIN checklist_versions v ON v.id=i.checklist_version_id WHERE v.version_number=2").get() as { id: string };
    expect((await answer(visit.id, newer.id, true)).status).toBe(422);

    world.sqlite.exec(`INSERT INTO checklist_versions(id,company_id,version_number,state,created_by) VALUES ('c2-v','c2',1,'DRAFT','a2');
      INSERT INTO checklist_items(id,company_id,checklist_version_id,position,label,answer_type,required) VALUES ('22222222-aaaa-4aaa-8aaa-000000000001','c2','c2-v',1,'Outra Empresa','yes_no',1)`);
    expect((await answer(visit.id, "22222222-aaaa-4aaa-8aaa-000000000001", true)).status).toBe(422);
    expect((await answer(visit.id, crypto.randomUUID(), true)).status).toBe(422);
    expect(rows(visit.id)).toEqual([]);
  });

  it("Visita sem Checklist publicado recusa a resposta", async () => {
    const bare = await world.startVisit("p1");
    expect((await answer(bare.id, crypto.randomUUID(), true)).status).toBe(422);
  });

  it("Visita encerrada recusa a resposta", async () => {
    const { visit, price } = await setup();
    expect((await world.request("p1", "PATCH", `/visits/${visit.id}/incomplete`, { reason: "Loja fechada no horário combinado" })).status).toBe(200);
    const closed = await answer(visit.id, price, true);
    expect(closed.status).toBe(404);
    expect((await world.json<{ code: string }>(closed)).code).toBe("visit_closed");
  });

  it("só o Promotor dono responde: Admin, Supervisor, Diretoria, outro Promotor e anônimo são recusados", async () => {
    const { visit, price } = await setup();
    expect((await answer(visit.id, price, true, undefined, "a1")).status).toBe(403);
    expect((await answer(visit.id, price, true, undefined, "s1")).status).toBe(403);
    expect((await answer(visit.id, price, true, undefined, "d1")).status).toBe(403);
    expect((await answer(visit.id, price, true, undefined, "p2")).status).toBe(404);
    expect((await world.request(null, "POST", `/visits/${visit.id}/checklist-answers`, { itemId: price, answer: true, clientId: crypto.randomUUID() })).status).toBe(401);
    expect(rows(visit.id)).toEqual([]);
  });
});

describe("encerramento", () => {
  it("sem resposta ao item obrigatório volta 422 com o nome do item; opcional sem resposta não trava", async () => {
    const { visit, photo, price } = await setup();
    await world.upload("p1", visit.id, { kind: "facade" });
    await world.upload("p1", visit.id, { kind: "checklist", checklistItemId: photo });
    const blocked = await finish(visit.id);
    expect(blocked.status).toBe(422);
    expect((await world.json<{ details: string[] }>(blocked)).details).toContain("Checklist obrigatório incompleto: Preço visível?");
    expect((await answer(visit.id, price, false)).status).toBe(201);
    expect((await finish(visit.id)).status).toBe(200);
    expect(world.sqlite.prepare("SELECT status FROM visits WHERE id=?").get(visit.id)).toEqual({ status: "COMPLETED" });
  });

  it("a resposta Não também cobre o item obrigatório (Não é uma resposta, não falta de resposta)", async () => {
    const { visit, photo, price } = await setup();
    await world.upload("p1", visit.id, { kind: "facade" });
    await world.upload("p1", visit.id, { kind: "checklist", checklistItemId: photo });
    await answer(visit.id, price, false);
    expect((await finish(visit.id)).status).toBe(200);
  });
});

describe("leitura", () => {
  it("Admin, Supervisor da Região e o Promotor dono leem a pergunta e a resposta; os demais não", async () => {
    const { visit, price } = await setup();
    await answer(visit.id, price, true);
    for (const user of ["a1", "s1", "p1"]) {
      const response = await world.request(user, "GET", `/visits/${visit.id}/photos`);
      expect(response.status, user).toBe(200);
      const body = await world.json<{ answers: Array<{ itemId: string; answer: unknown }>; checklist: { items: Array<{ id: string; label: string; answer_type: string }> } }>(response);
      expect(body.answers).toMatchObject([{ itemId: price, answer: true }]);
      expect(body.checklist.items.find((item) => item.id === price)).toMatchObject({ label: "Preço visível?", answer_type: "yes_no" });
    }
    expect((await world.request("s2", "GET", `/visits/${visit.id}/photos`)).status).toBe(404);
    expect((await world.request("p2", "GET", `/visits/${visit.id}/photos`)).status).toBe(404);
    expect((await world.request("a2", "GET", `/visits/${visit.id}/photos`)).status).toBe(404);
    expect((await world.request("d1", "GET", `/visits/${visit.id}/photos`)).status).toBe(403);
  });

  it("item sem resposta não aparece em `answers` (a tela mostra 'sem resposta')", async () => {
    const { visit, price, extra } = await setup();
    await answer(visit.id, price, true);
    const body = await world.json<{ answers: Array<{ itemId: string }> }>(await world.request("a1", "GET", `/visits/${visit.id}/photos`));
    expect(body.answers.map((entry) => entry.itemId)).toEqual([price]);
    expect(body.answers.map((entry) => entry.itemId)).not.toContain(extra);
  });

  it("mudar a pergunta numa versão nova não altera o que a Visita anterior lê", async () => {
    const { visit, price } = await setup();
    await answer(visit.id, price, true);
    await publish([yesNo("Pergunta reescrita")]);
    const body = await world.json<{ checklist: { version: number; items: Array<{ id: string; label: string }> }; answers: Array<{ itemId: string }> }>(await world.request("a1", "GET", `/visits/${visit.id}/photos`));
    expect(body.checklist.version).toBe(1);
    expect(body.checklist.items.find((item) => item.id === price)?.label).toBe("Preço visível?");
    expect(body.answers).toHaveLength(1);
  });

  it("o pacote do dia entrega a pergunta e o tipo, a resposta já gravada, e nada de pontuação", async () => {
    const { visit, price } = await setup();
    await answer(visit.id, price, true);
    const pack = await world.json<{ checklist: { items: Array<Record<string, unknown>> }; checklistAnswers: Array<{ itemId: string; answer: unknown }> }>(await world.request("p1", "GET", "/field/package"));
    expect(pack.checklistAnswers).toMatchObject([{ itemId: price, answer: true }]);
    const item = pack.checklist.items.find((entry) => entry.id === price);
    expect(item).toMatchObject({ label: "Preço visível?", answer_type: "yes_no", required: 1 });
    expect(Object.keys(item ?? {}).filter((key) => /pontu|correct|certa|score/i.test(key))).toEqual([]);
  });
});

describe("validação única (lógica pura)", () => {
  const item = (extra: Partial<StoredChecklistItem> = {}): StoredChecklistItem => ({
    id: "i", label: "Item", answer_type: "yes_no", required: 1, min_photos: null, max_photos: null, choices_json: null, photo_required: 0, ...extra,
  });

  it("a gravação e o encerramento concordam sobre Sim/Não", () => {
    expect(submittedAnswerErrors(item(), true)).toEqual([]);
    expect(submittedAnswerErrors(item(), false)).toEqual([]);
    expect(submittedAnswerErrors(item(), "sim")).not.toEqual([]);
    expect(checklistItemErrors(item(), undefined, 0)).toEqual(["Resposta obrigatória"]);
    expect(checklistItemErrors(item({ required: 0 }), undefined, 0)).toEqual([]);
    expect(checklistItemErrors(item(), false, 0)).toEqual([]);
  });

  it("ao gravar, item opcional também exige resposta (para não responder, basta não enviar)", () => {
    expect(submittedAnswerErrors(item({ required: 0 }), null)).not.toEqual([]);
  });

  it("a foto que a resposta exige é conferida no encerramento, não ao gravar", () => {
    expect(submittedAnswerErrors(item({ photo_required: 1 }), true)).toEqual([]);
    expect(checklistItemErrors(item({ photo_required: 1 }), true, 0)).toEqual(["Foto obrigatória para esta resposta"]);
  });

  it("opções inválidas gravadas no banco nunca derrubam a leitura", () => {
    expect(checklistItemErrors(item({ answer_type: "multiple_choice", choices_json: "isso não é json" }), "A", 0)).toEqual(["Escolha uma opção válida"]);
  });
});
