import { describe, expect, it } from "vitest";
import { MAX_BATCH_RECORDS, outcomeFor, parseBatch, processBatch, refusalCopyOf, requestFor, type BatchOutcome, type BatchRecord, type DispatchResult } from "../src/queue-batch";

const ID = "6f1b6d3e-8a52-4d1f-9c4b-2a7e5c0d9f11";
const VISIT = "visita-1";
const JOURNEY = "jornada-1";

const record = (overrides: Partial<BatchRecord> = {}): BatchRecord => ({
  id: ID, kind: "form-record", visitId: VISIT, formatVersion: 1,
  rawAt: "2026-12-20T12:00:00.000Z", correctedAt: "2026-12-20T12:00:02.000Z", payload: { kind: "validity", productId: "p" }, ...overrides,
});

describe("requestFor: Justificativa de PDV não visitado", () => {
  const JUSTIFICATION = "7d1f2a9e-4b3c-4d5e-8f60-123456789abc";
  it("vira POST /justifications com o UUID do registro como clientId, sem confiar no clientId do conteúdo", () => {
    const request = requestFor(record({ kind: "stop-justification", visitId: JUSTIFICATION, payload: { pdvId: "p1", routeDate: "2026-12-21", text: "Loja fechada hoje", clientId: "outro" } }));
    expect(request).toMatchObject({ method: "POST", path: "/justifications", body: { pdvId: "p1", routeDate: "2026-12-21", text: "Loja fechada hoje", clientId: JUSTIFICATION } });
  });
  it("identificador que não serve de caminho não vira chamada", () => {
    expect(requestFor(record({ kind: "stop-justification", visitId: "../x", payload: {} }))).toBeNull();
  });
});

describe("requestFor: Jornada e Visita (tarefa 06)", () => {
  it("início de Jornada e de Visita levam o UUID do fato como identificador, para o reenvio devolver o original", () => {
    expect(requestFor(record({ kind: "journey-start", visitId: JOURNEY, payload: { latitude: -23.5 } })))
      .toEqual({ method: "POST", path: "/journeys", body: { latitude: -23.5, clientId: JOURNEY }, recordId: ID });
    expect(requestFor(record({ kind: "visit-start", visitId: VISIT, payload: { pdvId: "pdv-1", justification: "Fora da ordem" } })))
      .toEqual({ method: "POST", path: "/visits", body: { pdvId: "pdv-1", justification: "Fora da ordem", clientId: VISIT }, recordId: ID });
  });

  it("o conteúdo não escolhe o identificador: o `clientId` que viesse nele é trocado pelo do registro", () => {
    expect(requestFor(record({ kind: "journey-start", visitId: JOURNEY, payload: { clientId: "outro" } }))?.body.clientId).toBe(JOURNEY);
    expect(requestFor(record({ kind: "visit-start", visitId: VISIT, payload: { clientId: "outro" } }))?.body.clientId).toBe(VISIT);
  });

  it("fim de Jornada chama a rota da própria Jornada, e identificador fora do formato não vira chamada", () => {
    expect(requestFor(record({ kind: "journey-finish", visitId: JOURNEY, payload: {} }))).toEqual({ method: "PATCH", path: `/journeys/${JOURNEY}/finish`, body: {}, recordId: ID });
    expect(requestFor(record({ kind: "journey-finish", visitId: "../x" }))).toBeNull();
  });

  it("o lote entrega à rota o instante do fato do registro (bruto e corrigido)", async () => {
    const seenFact: unknown[] = [];
    await processBatch([record({ kind: "journey-start", visitId: JOURNEY, payload: {} })], async (request) => { seenFact.push(request.fact); return { status: 201, body: {} }; });
    expect(seenFact).toEqual([{ rawAt: "2026-12-20T12:00:00.000Z", correctedAt: "2026-12-20T12:00:02.000Z" }]);
  });

  it("registro sem correção entrega só o bruto", async () => {
    const seenFact: unknown[] = [];
    await processBatch([record({ correctedAt: null })], async (request) => { seenFact.push(request.fact); return { status: 201, body: {} }; });
    expect(seenFact).toEqual([{ rawAt: "2026-12-20T12:00:00.000Z", correctedAt: null }]);
  });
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

  it("registro de foto vira o registro sem bytes, com o UUID do registro como identificador da foto e só os campos que a rota conhece", () => {
    const payload = { photoKind: "checklist", checklistItemId: "item-1", sha256: "a".repeat(64), byteSize: 4096, capturedAtClient: "2026-12-20T12:00:00.000Z", clientId: "outro", companyId: "c2" };
    expect(requestFor(record({ kind: "photo", payload }))).toEqual({
      method: "POST", path: `/visits/${VISIT}/photo-records`, recordId: ID,
      body: { kind: "checklist", checklistItemId: "item-1", sha256: "a".repeat(64), byteSize: 4096, capturedAt: "2026-12-20T12:00:00.000Z", clientId: ID },
    });
  });

  it("registro de foto incompleto segue para a rota, que o recusa com o motivo; os bytes nunca vão no lote", () => {
    const request = requestFor(record({ kind: "photo", payload: { photoKind: "facade", bytes: "AAAA" } }));
    expect(request?.body).toEqual({ kind: "facade", clientId: ID });
    expect(JSON.stringify(request?.body)).not.toContain("AAAA");
  });

  it("remoção de foto aponta a foto pelo UUID que o aparelho deu a ela", () => {
    expect(requestFor(record({ kind: "remove", payload: { targetId: "alvo", targetKind: "photo" } })))
      .toEqual({ method: "DELETE", path: `/visits/${VISIT}/photo-records/alvo`, body: {}, recordId: ID });
  });

  it("não monta chamada para o que o lote ainda não aceita (remoção de outra coisa, tipo novo) nem com Visita ou alvo fora do formato", () => {
    expect(requestFor(record({ kind: "justification" }))).toBeNull();
    expect(requestFor(record({ kind: "remove", payload: { targetId: "alvo", targetKind: "checklist-answer" } }))).toBeNull();
    expect(requestFor(record({ kind: "remove", payload: { targetId: "../x", targetKind: "photo" } }))).toBeNull();
    expect(requestFor(record({ visitId: "a/b" }))).toBeNull();
    expect(requestFor(record({ kind: "remove", payload: { targetId: "../x", targetKind: "form-record" } }))).toBeNull();
    expect(requestFor(record({ kind: "remove", payload: { targetKind: "form-record" } }))).toBeNull();
  });
});

const result = (status: number, body: Record<string, unknown> = {}): DispatchResult => ({ status, body });

describe("outcomeFor: app velho demais", () => {
  it("426 app_outdated é tente depois: o fato já aconteceu, o registro fica guardado e nunca é recusado", () => {
    const outdated = { error: "Atualize o aplicativo", code: "app_outdated" };
    expect(outcomeFor(record({ kind: "visit-start" }), result(426, outdated))).toEqual({ id: ID, outcome: "retry_later", code: "app_outdated", message: "Atualize o aplicativo" });
  });
});

describe("outcomeFor: o que a resposta da rota quer dizer para o registro", () => {
  it("2xx é aceito; 2xx marcado como repetição é duplicado", () => {
    expect(outcomeFor(record(), result(201, { id: ID }))).toEqual({ id: ID, outcome: "accepted" });
    expect(outcomeFor(record(), result(200, { id: ID, duplicate: true }))).toEqual({ id: ID, outcome: "duplicate" });
    expect(outcomeFor(record({ kind: "finish" }), result(200, { ok: true, duplicate: true }))).toEqual({ id: ID, outcome: "duplicate" });
  });

  it("remoção de algo que já não existe é duplicado: o efeito pedido já aconteceu", () => {
    const removal = record({ kind: "remove", payload: { targetId: "a", targetKind: "form-record" } });
    expect(outcomeFor(removal, result(404, { error: "Registro não encontrado; atualize a lista", code: "record_not_found" }))).toEqual({ id: ID, outcome: "duplicate" });
    const photoRemoval = record({ kind: "remove", payload: { targetId: "a", targetKind: "photo" } });
    expect(outcomeFor(photoRemoval, result(404, { error: "Foto não encontrada ou já removida.", code: "record_not_found" }))).toEqual({ id: ID, outcome: "duplicate" });
  });

  it("registro de foto repetido (replay) é duplicado e a recusa da foto traz o código e o motivo da rota", () => {
    const photo = record({ kind: "photo", payload: { photoKind: "facade" } });
    expect(outcomeFor(photo, result(200, { photo: {}, replay: true }))).toEqual({ id: ID, outcome: "duplicate" });
    expect(outcomeFor(photo, result(201, { photo: {}, replay: false }))).toEqual({ id: ID, outcome: "accepted" });
    expect(outcomeFor(photo, result(409, { error: "Tire primeiro a foto da fachada", code: "facade_required" })))
      .toEqual({ id: ID, outcome: "refused", code: "facade_required", message: "Tire primeiro a foto da fachada" });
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
    // Só o erro do servidor (5xx) é culpa dele; "muitas requisições" e "tempo esgotado" são o servidor ocupado e não contam tentativa do registro.
    for (const status of [500, 502, 503]) expect(outcomeFor(record(), result(status, { error: "x" })).code).toBe("server");
    for (const status of [408, 429]) expect(outcomeFor(record(), result(status, { error: "x" })).code).toBe("busy");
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

  it("registro de tipo que o lote ainda não aceita volta como 'não suportado', sem chamar rota e sem parar o lote: não é recusa, o app não pode descartá-lo", async () => {
    seen.length = 0;
    const out = await processBatch([ok("a", { kind: "justification" }), ok("b")], dispatchFrom({}));
    expect(out[0]).toMatchObject({ id: "a", outcome: "unsupported", code: "unsupported_record" });
    expect(out[0]?.message).toMatch(/não/i);
    expect(out[1]).toEqual({ id: "b", outcome: "accepted" });
    expect(seen).toEqual(["b"]);
  });

  it("se a chamada em si quebra (exceção), o registro fica para depois e a causa vai ao log, sem o conteúdo do registro", async () => {
    const logged: Array<{ event: string; recordId: string; name: string; message: string }> = [];
    const out = await processBatch([ok("a", { payload: { observation: "dado do Promotor" } }), ok("b")], async () => { throw new Error("falhou"); }, new Map(), undefined, (entry) => logged.push(entry));
    expect(out.map((entry) => entry.outcome)).toEqual(["retry_later", "retry_later"]);
    expect(logged).toEqual([{ event: "queue_batch_dispatch_failed", recordId: "a", name: "Error", message: "falhou" }]);
    expect(JSON.stringify(logged)).not.toContain("dado do Promotor");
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

describe("processBatch: o app só pode tirar da fila o que o servidor guardou", () => {
  const refuseB = async (request: { recordId: string }): Promise<DispatchResult> => ({ status: request.recordId === "b" ? 422 : 201, body: request.recordId === "b" ? { error: "Recusado.", code: "invalid_record" } : {} });
  const records = [record({ id: "a" }), record({ id: "b" }), record({ id: "c" })];

  it("guarda a cópia de cada recusa nova, na hora e na ordem, e só dela: aceito, duplicado e já guardado não passam por aqui", async () => {
    const saved: string[] = [];
    const known = new Map<string, BatchOutcome>([["c", { id: "c", outcome: "refused", code: "x", message: "y" }]]);
    const out = await processBatch(records, refuseB, known, async (copy) => { saved.push(`${copy.record.id}:${copy.outcome.code}`); });
    expect(out.map((entry) => entry.outcome)).toEqual(["accepted", "refused", "refused"]);
    expect(saved).toEqual(["b:invalid_record"]);
  });

  it("sem armazenamento a recusa passa direto (uso puro)", async () => {
    expect((await processBatch(records, refuseB)).map((entry) => entry.outcome)).toEqual(["accepted", "refused", "accepted"]);
  });

  it("se não deu para guardar a recusa, ela vira 'tente depois' e a fila para ali: os seguintes nem são processados", async () => {
    const seenIds: string[] = [];
    const dispatch = async (request: { recordId: string }): Promise<DispatchResult> => { seenIds.push(request.recordId); return refuseB(request); };
    const logged: Array<{ event: string; recordId: string }> = [];
    const out = await processBatch(records, dispatch, new Map(), async () => { throw new Error("banco fora"); }, (entry) => logged.push(entry));
    expect(out[0]).toEqual({ id: "a", outcome: "accepted" });
    // Código próprio: o app espera sem culpar o registro (a falha é de guardar a cópia, não dele).
    expect(out[1]).toMatchObject({ id: "b", outcome: "retry_later", code: "refusal_not_saved" });
    expect(out[2]).toMatchObject({ id: "c", outcome: "retry_later", code: "after_failure" });
    expect(seenIds).toEqual(["a", "b"]);
    expect(logged).toEqual([expect.objectContaining({ event: "queue_batch_refusal_not_saved", recordId: "b", message: "banco fora" })]);
  });

  it("registro marcado com defeito pelo parser é recusado sem chamar rota, e a cópia é guardada", async () => {
    const saved: string[] = [];
    const calls: string[] = [];
    const dispatch = async (request: { recordId: string }): Promise<DispatchResult> => { calls.push(request.recordId); return { status: 201, body: {} }; };
    const out = await processBatch([record({ id: "a", problem: "Instante do registro inválido" }), record({ id: "b" })], dispatch, new Map(), async (copy) => { saved.push(copy.record.id); });
    expect(out[0]).toEqual({ id: "a", outcome: "refused", code: "invalid_record", message: "Instante do registro inválido" });
    expect(out[1]).toEqual({ id: "b", outcome: "accepted" });
    expect(saved).toEqual(["a"]);
    expect(calls).toEqual(["b"]);
  });
});

describe("parseBatch: o corpo do lote", () => {
  const valid = { id: ID, kind: "form-record", visitId: VISIT, formatVersion: 1, rawAt: "2026-12-20T12:00:00.000Z", correctedAt: null, payload: {} };

  it("aceita a lista de registros e completa o instante corrigido ausente", () => {
    expect(parseBatch({ records: [valid] })).toEqual({ ok: true, records: [valid] });
    expect(parseBatch({ records: [{ ...valid, correctedAt: undefined }] })).toMatchObject({ ok: true, records: [{ correctedAt: null }] });
  });

  it("recusa o corpo inteiro quando a lista falta, está vazia ou passa do máximo por lote", () => {
    for (const body of [{}, { records: "x" }, { records: [] }, { records: Array.from({ length: MAX_BATCH_RECORDS + 1 }, () => valid) }]) {
      expect(parseBatch(body)).toMatchObject({ ok: false });
    }
    expect(parseBatch({ records: Array.from({ length: MAX_BATCH_RECORDS }, (_, index) => ({ ...valid, id: `${ID.slice(0, -2)}${String(index).padStart(2, "0")}` })) }).ok).toBe(true);
  });

  it("o máximo por lote é pequeno: cada registro dispara a rota inteira (sessão, Empresa e consultas), e o limite de subchamadas do Worker é finito", () => {
    expect(MAX_BATCH_RECORDS).toBeLessThanOrEqual(25);
  });

  it("guarda o UUID em minúsculas, como as rotas de formulário, e trata maiúscula e minúscula como o mesmo registro", () => {
    expect(parseBatch({ records: [{ ...valid, id: ID.toUpperCase() }] })).toMatchObject({ ok: true, records: [{ id: ID }] });
    expect(parseBatch({ records: [{ ...valid, id: ID.toUpperCase() }, valid] })).toMatchObject({ ok: false });
  });

  it("Visita e instantes têm formato e tamanho fixos: valor livre iria inteiro para a cópia da recusa e, daí, para a tela do Admin", () => {
    const hostile = [
      { ...valid, visitId: "x".repeat(65) }, { ...valid, visitId: "<script>alert(1)</script>" }, { ...valid, visitId: "a/b" },
      { ...valid, rawAt: `${"x".repeat(1_500_000)} 2026-12-20` }, { ...valid, rawAt: "<script>alert(1)</script> 2026-12-20" },
      { ...valid, rawAt: "2026-12-20" }, { ...valid, correctedAt: "20/12/2026 10:00" }, { ...valid, correctedAt: "x".repeat(100) },
    ];
    for (const bad of hostile) {
      const parsed = parseBatch({ records: [bad] });
      expect(parsed).toMatchObject({ ok: true, records: [{ id: ID, problem: expect.any(String) }] });
      if (parsed.ok) expect(JSON.stringify(parsed.records)).not.toMatch(/script|x{20}|20\/12/);
    }
    for (const rawAt of ["2026-12-20T12:00:00Z", "2026-12-20T12:00:00.123Z", "2026-12-20T09:00:00-03:00"]) {
      expect(parseBatch({ records: [{ ...valid, rawAt }] })).not.toHaveProperty("records.0.problem");
    }
  });

  it("sem UUID válido, ou com UUID repetido no mesmo lote, não há como responder por registro: recusa o lote inteiro", () => {
    for (const bad of [{ ...valid, id: "nao-uuid" }, { ...valid, id: undefined }, null, "texto"]) {
      expect(parseBatch({ records: [bad] })).toMatchObject({ ok: false });
    }
    expect(parseBatch({ records: [valid, valid] })).toMatchObject({ ok: false });
  });

  it("defeito de um registro (tipo malformado, sem Visita, conteúdo que não é objeto, instante ruim) marca só ele em `problem`, com valores seguros no lugar", () => {
    for (const [bad, problem] of [
      [{ ...valid, kind: "Outro Tipo!" }, "Tipo de registro inválido"], [{ ...valid, visitId: "" }, "Registro sem Visita válida"],
      [{ ...valid, payload: [] }, "Conteúdo do registro inválido"], [{ ...valid, payload: null }, "Conteúdo do registro inválido"],
      [{ ...valid, rawAt: "ontem" }, "Instante do registro inválido"], [{ ...valid, formatVersion: 0 }, "Versão do formato inválida"],
    ] as const) {
      expect(parseBatch({ records: [bad, { ...valid, id: "11111111-1111-4111-8111-111111111111" }] })).toMatchObject({ ok: true, records: [{ id: ID, problem }, { id: "11111111-1111-4111-8111-111111111111" }] });
    }
  });

  it("tipo bem formado que o servidor não conhece (app mais novo) não é defeito: passa e volta como 'não suportado'", () => {
    expect(parseBatch({ records: [{ ...valid, kind: "justification" }] })).toMatchObject({ ok: true, records: [{ kind: "justification" }] });
    expect(parseBatch({ records: [{ ...valid, kind: "justification" }] })).not.toHaveProperty("records.0.problem");
  });

  it("conteúdo grande demais vira defeito só daquele registro, sem o conteúdo: a cópia de uma recusa não pode encher o banco da Empresa", () => {
    const big = parseBatch({ records: [{ ...valid, payload: { texto: "x".repeat(70_000) } }] });
    expect(big).toMatchObject({ ok: true, records: [{ problem: "Conteúdo do registro grande demais", payload: {} }] });
    expect(parseBatch({ records: [{ ...valid, payload: { texto: "x".repeat(60_000) } }] })).not.toHaveProperty("records.0.problem");
  });
});

describe("refusalCopyOf: o que fica guardado de um registro recusado", () => {
  const finish = record({ kind: "finish", payload: { boxesGenerated: 2, noProductsFound: false, latitude: -23.5, longitude: -46.6, accuracy: 12, observation: "Loja cheia" } });

  it("tira a localização: o servidor só guarda coordenadas com o consentimento do Promotor, e a cópia não passa pela rota que confere isso", () => {
    const copy = refusalCopyOf(finish, true);
    expect(copy.payload).toEqual({ boxesGenerated: 2, noProductsFound: false, observation: "Loja cheia" });
    expect(JSON.stringify(copy)).not.toMatch(/latitude|longitude|accuracy|-23\.5|-46\.6/);
  });

  it("não altera o registro original", () => {
    refusalCopyOf(finish, true);
    expect(finish.payload).toMatchObject({ latitude: -23.5, longitude: -46.6, accuracy: 12 });
  });

  it("cópia sem conteúdo (cota do dia estourada ou conteúdo grande): fica o essencial para investigar, e a marca diz que o conteúdo foi omitido", () => {
    const copy = refusalCopyOf(finish, false);
    expect(copy).toMatchObject({ id: finish.id, kind: "finish", visitId: finish.visitId, formatVersion: 1, payload: {}, payloadOmitted: true });
    const big = refusalCopyOf(record({ payload: { texto: "x".repeat(20_000) } }), true);
    expect(big).toMatchObject({ payload: {}, payloadOmitted: true });
  });

  it("conteúdo pequeno e dentro da cota é guardado inteiro, sem a marca de omissão", () => {
    expect(refusalCopyOf(record({ payload: { texto: "ok" } }), true)).toEqual({ ...record({ payload: { texto: "ok" } }) });
  });
});
