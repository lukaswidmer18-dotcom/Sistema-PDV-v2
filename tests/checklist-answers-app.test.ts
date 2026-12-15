import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../src/api-client";
import { itemTypeHint } from "../src/checklist-item-types";
import { checklistAnswerPendingId, createMemoryStorage, orderForSending, readOutbox, upsertPending, writeOutbox, type PendingItem } from "../src/promoter-drafts";
import { outcomeForFailure, sendPending, type RequestFn } from "../src/pending-sync";
import {
  buildProgress, describeAnswer, queuedAnswersFor, type ChecklistItemView, type ServerPhoto, type VisitPhotosSnapshot,
} from "../src/visit-photos-model";

const view = (id: string, over: Partial<ChecklistItemView> = {}): ChecklistItemView => ({
  id, position: 1, label: `Item ${id}`, answer_type: "photo", required: 1, min_photos: 1, max_photos: 1, photo_required: 0, active: 1, ...over,
});
const yesNo = (id: string, position: number, over: Partial<ChecklistItemView> = {}) => view(id, { position, answer_type: "yes_no", min_photos: null, max_photos: null, ...over });
const facade: ServerPhoto = { id: "f", kind: "facade", checklistItemId: null, byteSize: 1000, sha256: "f", capturedAt: "2026-12-12T12:00:00Z", createdAt: "2026-12-12T12:00:00Z", clientId: null };
const snapshot = (items: ChecklistItemView[], answers: VisitPhotosSnapshot["answers"] = [], photos: ServerPhoto[] = [facade]): VisitPhotosSnapshot => ({
  visit: { id: "v1", status: "IN_PROGRESS" }, checklist: { id: "cv", version: 1, items }, photos, answers, removedCount: 0,
});

describe("progresso com itens Sim/Não", () => {
  it("o item respondido sem foto trava até a fachada e fica na ordem do Checklist", () => {
    const locked = buildProgress(snapshot([view("a", { position: 1 }), yesNo("q", 2)], [], []), []);
    expect(locked.answerItems).toMatchObject([{ itemId: "q", locked: true, answered: false, supported: true }]);
    const progress = buildProgress(snapshot([yesNo("q", 1), view("a", { position: 2 }), yesNo("r", 3, { required: 0 })]), []);
    expect(progress.answerItems.map((step) => [step.itemId, step.locked])).toEqual([["q", false], ["r", false]]);
    expect(progress.missing).toEqual(["Item q: sem resposta", "Item a: 0 de 1 foto"]);
  });

  it("a resposta Não conta como resposta, e o item opcional sem resposta não trava", () => {
    const progress = buildProgress(snapshot(
      [yesNo("q", 1), yesNo("r", 2, { required: 0 })],
      [{ itemId: "q", answer: false, answeredAt: "2026-12-12T12:00:00Z" }],
    ), []);
    expect(progress.answerItems[0]).toMatchObject({ answered: true, value: false, queued: false });
    expect(progress.answerItems[1]).toMatchObject({ answered: false });
    expect(progress.ready).toBe(true);
    expect(progress.missing).toEqual([]);
  });

  it("a resposta guardada no aparelho conta como respondida e se sobrepõe à do servidor", () => {
    const progress = buildProgress(snapshot([yesNo("q", 1)], [{ itemId: "q", answer: true, answeredAt: "x" }]), [], { q: false });
    expect(progress.answerItems[0]).toMatchObject({ answered: true, value: false, queued: true });
    expect(progress.ready).toBe(true);
  });

  it("item inativo não aparece nem trava", () => {
    const progress = buildProgress(snapshot([yesNo("q", 1, { active: 0 })]), []);
    expect(progress.answerItems).toEqual([]);
    expect(progress.ready).toBe(true);
  });

  it("tipo que o app ainda não responde, se obrigatório, avisa em texto e não deixa encerrar", () => {
    const progress = buildProgress(snapshot([view("t", { answer_type: "multiple_choice", min_photos: null, max_photos: null })]), []);
    expect(progress.answerItems[0]).toMatchObject({ supported: false });
    expect(progress.ready).toBe(false);
    expect(progress.missing[0]).toMatch(/não pode ser respondido neste aparelho/);
  });

  it("o texto da etapa vem sempre por escrito, nunca só por cor", () => {
    expect(describeAnswer(true)).toBe("Sim");
    expect(describeAnswer(false)).toBe("Não");
    expect(describeAnswer(undefined)).toBe("Sem resposta");
    expect(describeAnswer("  ")).toBe("Sem resposta");
    expect(describeAnswer("Cheia")).toBe("Cheia");
  });
});

describe("respostas guardadas no aparelho", () => {
  const pending = (over: Partial<PendingItem> = {}): PendingItem => ({
    id: checklistAnswerPendingId("v1", "q"), kind: "checklist-answer", visitId: "v1", createdAt: "2026-12-12T10:00:00.000Z",
    label: "Checklist · Preço visível?", payload: { itemId: "q", answer: true, clientId: "c1" }, attempts: 0, ...over,
  });

  it("queuedAnswersFor devolve a resposta mais recente de cada item da Visita", () => {
    const older = pending({ id: "a", payload: { itemId: "q", answer: true, clientId: "c1" } });
    const newer = pending({ id: "b", createdAt: "2026-12-12T11:00:00.000Z", payload: { itemId: "q", answer: false, clientId: "c2" } });
    const other = pending({ id: "c", visitId: "v2", payload: { itemId: "z", answer: true, clientId: "c3" } });
    const form = pending({ id: "d", kind: "form-record", payload: { kind: "validity" } });
    expect(queuedAnswersFor([older, newer, other, form], "v1")).toEqual({ q: false });
  });

  it("responder de novo antes de enviar troca a resposta guardada em vez de empilhar", () => {
    const first = pending();
    const second = pending({ payload: { itemId: "q", answer: false, clientId: "c2" } });
    const items = upsertPending(upsertPending([], first), second);
    expect(items).toHaveLength(1);
    expect(items[0]?.payload.answer).toBe(false);
  });

  it("sobrevive a recarga: grava e lê da caixa de saída do aparelho", () => {
    const storage = createMemoryStorage();
    expect(writeOutbox(storage, "u1", [pending()])).toBe(true);
    expect(readOutbox(storage, "u1")).toMatchObject([{ kind: "checklist-answer", visitId: "v1", payload: { itemId: "q", answer: true } }]);
  });

  it("sai antes do encerramento, junto dos registros", () => {
    const closing: PendingItem = { id: "finish:v1", kind: "finish", visitId: "v1", createdAt: "2026-12-12T09:00:00.000Z", label: "Encerramento", payload: {}, attempts: 0 };
    expect(orderForSending([closing, pending()]).map((item) => item.kind)).toEqual(["checklist-answer", "finish"]);
  });

  it("é enviada ao endpoint da resposta, com o mesmo identificador do envio", async () => {
    const request = vi.fn().mockResolvedValue({});
    await sendPending(pending(), request as unknown as RequestFn);
    expect(`${request.mock.calls[0][1].method} ${request.mock.calls[0][0]}`).toBe("POST /api/visits/v1/checklist-answers");
    expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({ itemId: "q", answer: true, clientId: "c1" });
  });

  it("Visita encerrada recusa de vez; rede fora mantém para tentar depois; resposta inválida é recusa definitiva", () => {
    expect(outcomeForFailure(pending(), new ApiError("fora", { kind: "network" })).status).toBe("retry");
    expect(outcomeForFailure(pending(), new ApiError("Visita não encontrada ou encerrada", { status: 404, kind: "client", payload: null }))).toMatchObject({ status: "rejected" });
    expect(outcomeForFailure(pending(), new ApiError("Resposta deve ser Sim ou Não", { status: 422, kind: "client", payload: null })).status).toBe("rejected");
  });
});

describe("editor", () => {
  it("explica o que o Sim/Não significa para o Promotor", () => {
    expect(itemTypeHint("yes_no")).toMatch(/Sim ou Não/);
    expect(itemTypeHint("photo")).toBe("");
  });
});
