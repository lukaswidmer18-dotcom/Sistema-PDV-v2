import { describe, expect, it } from "vitest";
import { outcomeFor, parseBatch, persistRefusals, processBatch, requestFor, type BatchOutcome, type BatchRecord, type DispatchResult } from "../src/queue-batch";

const ID = "6f1b6d3e-8a52-4d1f-9c4b-2a7e5c0d9f11";
const VISIT = "visita-1";

const record = (overrides: Partial<BatchRecord> = {}): BatchRecord => ({
  id: ID, kind: "form-record", visitId: VISIT, formatVersion: 1,
  rawAt: "2026-12-20T12:00:00.000Z", correctedAt: "2026-12-20T12:00:02.000Z", payload: { kind: "validity", productId: "p" }, ...overrides,
});

describe("requestFor: cada tipo de registro vira a chamada da rota que já existe", () => {
  it("formulário e resposta do Checklist usam o UUID do registro como identificador do envio", () => {
    expect(requestFor(record())).toEqual({ method: "POST", path: `/visits/${VISIT}/form-records`, body: { kind: "validity", productId: "p", clientId: ID }, recordId: ID });
    expect(requestFor(record({ kind: "checklist-answer", payload: { itemId: "i", answer: true } })))
      .toEqual({ method: "POST", path: `/visits/${VISIT}/checklist-answers`, body: { itemId: "i", answer: true, clientId: ID }, recordId: ID });
  });

  it("o UUID do registro vence qualquer clientId que o conteúdo traga", () => {
    expect(requestFor(record({ payload: { kind: "validity", clientId: "outro" } }))?.body.clientId).toBe(ID);
  });

  it("encerramento completo e incompleto são PATCH na Visita, com o conteúdo como veio", () => {
    expect(requestFor(record({ kind: "finish", payload: { boxesGenerated: 2, noProductsFound: true } })))
      .toEqual({ method: "PATCH", path: `/visits/${VISIT}/finish`, body: { boxesGenerated: 2, noProductsFound: true }, recordId: ID });
    expect(requestFor(record({ kind: "incomplete", payload: { reason: "Loja fechada" } })))
      .toEqual({ method: "PATCH", path: `/visits/${VISIT}/incomplete`, body: { reason: "Loja fechada" }, recordId: ID });
  });

  it("remoção de formulário aponta o registro pelo UUID que o aparelho deu a ele", () => {
    expect(requestFor(record({ kind: "remove", payload: { targetId: "alvo", targetKind: "form-record" } })))
      .toEqual({ method: "DELETE", path: `/visits/${VISIT}/form-records/alvo`, body: {}, recordId: ID });
  });

  it("não monta chamada para o que o lote ainda não aceita (foto, remoção de outra coisa) nem com Visita ou alvo fora do formato", () => {
    expect(requestFor(record({ kind: "photo" }))).toBeNull();
    expect(requestFor(record({ kind: "remove", payload: { targetId: "alvo", targetKind: "photo" } }))).toBeNull();
    expect(requestFor(record({ kind: "remove", payload: { targetId: "alvo", targetKind: "checklist-answer" } }))).toBeNull();
    expect(requestFor(record({ visitId: "a/b" }))).toBeNull();
    expect(requestFor(record({ kind: "remove", payload: { targetId: "../x", targetKind: "form-record" } }))).toBeNull();
    expect(requestFor(record({ kind: "remove", payload: { targetKind: "form-record" } }))).toBeNull();
  });
});

const result = (status: number, body: Record<string, unknown> = {}): DispatchResult => ({ status, body });

describe("outcomeFor: o que a resposta da rota quer dizer para o registro", () => {
  it("2xx é aceito; 2xx marcado como repetição é duplicado", () => {
    expect(outcomeFor(record(), result(201, { id: ID }))).toEqual({ id: ID, outcome: "accepted" });
    expect(outcomeFor(record(), result(200, { id: ID, duplicate: true }))).toEqual({ id: ID, outcome: "duplicate" });
    expect(outcomeFor(record({ kind: "finish" }), result(200, { ok: true, duplicate: true }))).toEqual({ id: ID, outcome: "duplicate" });
  });

  it("remoção de algo que já não existe é duplicado: o efeito pedido já aconteceu", () => {
    const removal = record({ kind: "remove", payload: { targetId: "a", targetKind: "form-record" } });
    expect(outcomeFor(removal, result(404, { error: "Registro não encontrado; atualize a lista", code: "record_not_found" }))).toEqual({ id: ID, outcome: "duplicate" });
  });

  it("4xx é recusa definitiva, com o código e o motivo em português que o servidor deu", () => {
    expect(outcomeFor(record(), result(422, { error: "Produto não vinculado a este PDV", code: "product_not_linked" })))
      .toEqual({ id: ID, outcome: "refused", code: "product_not_linked", message: "Produto não vinculado a este PDV" });
    expect(outcomeFor(record(), result(404, { error: "Visita não encontrada ou encerrada", code: "visit_closed" })))
      .toEqual({ id: ID, outcome: "refused", code: "visit_closed", message: "Visita não encontrada ou encerrada" });
  });

  it("recusa sem código usa um código genérico e guarda os detalhes (o que falta para encerrar)", () => {
    expect(outcomeFor(record({ kind: "finish" }), result(422, { error: "A Visita ainda não pode ser concluída", details: ["Foto de fachada obrigatória", 7, ""] })))
      .toEqual({ id: ID, outcome: "refused", code: "invalid_record", message: "A Visita ainda não pode ser concluída", details: ["Foto de fachada obrigatória"] });
    expect(outcomeFor(record(), result(409, {}))).toEqual({ id: ID, outcome: "refused", code: "invalid_record", message: "O servidor recusou este registro." });
  });

  it("falha passageira (5xx, 408, 429, envio simultâneo) manda tentar depois e não recusa", () => {
    for (const status of [500, 502, 503, 408, 429]) expect(outcomeFor(record(), result(status, { error: "x" })).outcome).toBe("retry_later");
    expect(outcomeFor(record(), result(409, { error: "Dois envios chegaram ao mesmo tempo", code: "concurrent_submit" })))
      .toEqual({ id: ID, outcome: "retry_later", code: "concurrent_submit", message: "Dois envios chegaram ao mesmo tempo" });
  });

  it("sessão, Aparelho e primeiro acesso não são culpa do registro: tentar depois, com o código para o app pausar a fila", () => {
    expect(outcomeFor(record(), result(401, { error: "Não autenticado" })).code).toBe("session");
    for (const code of ["device_sync_only", "device_not_authorized", "password_change_required", "mfa_setup_required"]) {
      expect(outcomeFor(record(), result(403, { error: "x", code }))).toMatchObject({ outcome: "retry_later", code });
    }
  });

  it("403 de permissão comum é recusa", () => {
    expect(outcomeFor(record(), result(403, { error: "Somente Promotores registram formulários" })).outcome).toBe("refused");
  });
});

describe("processBatch: um por vez, na ordem, e a falha passageira não deixa o seguinte furar a fila", () => {
  const ok = (id: string, over: Partial<BatchRecord> = {}) => record({ id, ...over });
  const seen: string[] = [];
  const dispatchFrom = (answers: Record<string, DispatchResult>) => async (request: { recordId: string }): Promise<DispatchResult> => {
    seen.push(request.recordId);
    return answers[request.recordId] ?? result(201);
  };

  it("devolve um resultado por registro, na mesma ordem, e uma recusa não impede os seguintes", async () => {
    seen.length = 0;
    const out = await processBatch([ok("a"), ok("b"), ok("c")], dispatchFrom({ b: result(422, { error: "Produto inválido", code: "x" }) }));
    expect(out.map((entry) => [entry.id, entry.outcome])).toEqual([["a", "accepted"], ["b", "refused"], ["c", "accepted"]]);
    expect(seen).toEqual(["a", "b", "c"]);
  });

  it("depois da primeira falha passageira os demais ficam para depois, sem serem processados", async () => {
    seen.length = 0;
    const out = await processBatch([ok("a"), ok("b"), ok("c")], dispatchFrom({ b: result(503, { error: "indisponível" }) }));
    expect(out.map((entry) => [entry.id, entry.outcome])).toEqual([["a", "accepted"], ["b", "retry_later"], ["c", "retry_later"]]);
    expect(out[2]).toMatchObject({ code: "after_failure" });
    expect(seen).toEqual(["a", "b"]);
  });

  it("registro de tipo que o lote ainda não aceita é recusado sem chamar rota nenhuma", async () => {
    seen.length = 0;
    const out = await processBatch([ok("a", { kind: "photo" }), ok("b")], dispatchFrom({}));
    expect(out[0]).toMatchObject({ id: "a", outcome: "refused", code: "unsupported_record" });
    expect(out[0]?.message).toMatch(/não/i);
    expect(out[1]).toEqual({ id: "b", outcome: "accepted" });
    expect(seen).toEqual(["b"]);
  });

  it("se a chamada em si quebra (exceção), o registro fica para depois", async () => {
    const out = await processBatch([ok("a"), ok("b")], async () => { throw new Error("falhou"); });
    expect(out.map((entry) => entry.outcome)).toEqual(["retry_later", "retry_later"]);
  });
});

describe("processBatch: recusa que o servidor já guardou", () => {
  it("devolve a recusa original sem chamar rota e sem parar o lote", async () => {
    const calls: string[] = [];
    const original: BatchOutcome = { id: "a", outcome: "refused", code: "product_not_linked", message: "Produto não vinculado a este PDV" };
    const dispatch = async (request: { recordId: string }): Promise<DispatchResult> => { calls.push(request.recordId); return { status: 201, body: {} }; };
    const out = await processBatch([record({ id: "a" }), record({ id: "b" })], dispatch, new Map([["a", original]]));
    expect(out).toEqual([original, { id: "b", outcome: "accepted" }]);
    expect(calls).toEqual(["b"]);
  });

  it("depois de uma falha passageira a recusa já guardada continua sendo devolvida, e o resto espera", async () => {
    const original: BatchOutcome = { id: "c", outcome: "refused", code: "x", message: "y" };
    const dispatch = async (request: { recordId: string }): Promise<DispatchResult> => ({ status: request.recordId === "a" ? 503 : 201, body: {} });
    const out = await processBatch([record({ id: "a" }), record({ id: "c" }), record({ id: "d" })], dispatch, new Map([["c", original]]));
    expect(out.map((entry) => entry.outcome)).toEqual(["retry_later", "refused", "retry_later"]);
  });
});

describe("persistRefusals: o app só pode tirar da fila o que o servidor guardou", () => {
  const refused = (id: string): BatchOutcome => ({ id, outcome: "refused", code: "invalid_record", message: "Recusado." });
  const records = [record({ id: "a" }), record({ id: "b" }), record({ id: "c" })];

  it("grava só as recusas novas, com a cópia do registro, e deixa o resto como está", async () => {
    const saved: Array<{ id: string; outcome: BatchOutcome }> = [];
    const outcomes: BatchOutcome[] = [{ id: "a", outcome: "accepted" }, refused("b"), refused("c")];
    const result = await persistRefusals(records, outcomes, new Map([["c", refused("c")]]), async (entries) => { saved.push(...entries.map((entry) => ({ id: entry.record.id, outcome: entry.outcome }))); });
    expect(result).toEqual(outcomes);
    expect(saved).toEqual([{ id: "b", outcome: refused("b") }]);
  });

  it("sem recusa nova, não chama o armazenamento", async () => {
    let calls = 0;
    await persistRefusals(records, [{ id: "a", outcome: "accepted" }], new Map(), async () => { calls += 1; });
    expect(calls).toBe(0);
  });

  it("se não deu para guardar a recusa, ela vira 'tente depois': nada some da fila sem cópia no servidor", async () => {
    const result = await persistRefusals(records, [refused("a"), { id: "b", outcome: "accepted" }], new Map(), async () => { throw new Error("banco fora"); });
    expect(result[0]).toMatchObject({ id: "a", outcome: "retry_later", code: "server" });
    expect(result[1]).toEqual({ id: "b", outcome: "accepted" });
  });
});

describe("parseBatch: o corpo do lote", () => {
  const valid = { id: ID, kind: "form-record", visitId: VISIT, formatVersion: 1, rawAt: "2026-12-20T12:00:00.000Z", correctedAt: null, payload: {} };

  it("aceita a lista de registros e completa o instante corrigido ausente", () => {
    expect(parseBatch({ records: [valid] })).toEqual({ ok: true, records: [valid] });
    expect(parseBatch({ records: [{ ...valid, correctedAt: undefined }] })).toMatchObject({ ok: true, records: [{ correctedAt: null }] });
  });

  it("recusa o corpo inteiro quando a lista falta, está vazia ou passa de 50", () => {
    for (const body of [{}, { records: "x" }, { records: [] }, { records: Array.from({ length: 51 }, () => valid) }]) {
      expect(parseBatch(body)).toMatchObject({ ok: false });
    }
    expect(parseBatch({ records: Array.from({ length: 50 }, (_, index) => ({ ...valid, id: `${ID.slice(0, -2)}${String(index).padStart(2, "0")}` })) }).ok).toBe(true);
  });

  it("recusa registro sem UUID, de tipo desconhecido, sem Visita ou com conteúdo que não é objeto, e UUID repetido no mesmo lote", () => {
    for (const bad of [{ ...valid, id: "nao-uuid" }, { ...valid, kind: "outro" }, { ...valid, visitId: "" }, { ...valid, payload: [] }, { ...valid, payload: null }, { ...valid, rawAt: "ontem" }]) {
      expect(parseBatch({ records: [bad] })).toMatchObject({ ok: false });
    }
    expect(parseBatch({ records: [valid, valid] })).toMatchObject({ ok: false });
  });

  it("recusa conteúdo grande demais: a cópia de uma recusa não pode encher o banco da Empresa", () => {
    expect(parseBatch({ records: [{ ...valid, payload: { texto: "x".repeat(70_000) } }] })).toMatchObject({ ok: false });
    expect(parseBatch({ records: [{ ...valid, payload: { texto: "x".repeat(60_000) } }] }).ok).toBe(true);
  });
});
