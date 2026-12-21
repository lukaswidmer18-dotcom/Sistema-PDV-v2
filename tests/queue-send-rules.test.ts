import { describe, expect, it } from "vitest";
import { ApiError } from "../src/api-client";
import { buildRecord, type QueueKind, type QueueRecord } from "../src/offline-queue";
import {
  BACKOFF_MAX_MS, DEVICE_CODES, PROBLEM_MIN_ATTEMPTS, UNSUPPORTED_MESSAGE, backoffDelayMs, classifyFailure, photoStop, planResults,
  readResults, selectForBatch, selectPhotoBytes, toWireRecord,
} from "../src/queue-send-rules";

const NOW = new Date("2026-12-20T12:00:00.000Z");
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

let counter = 0;
const make = (overrides: Partial<QueueRecord> & { kind?: QueueKind } = {}): QueueRecord => {
  counter += 1;
  return { ...buildRecord({
    id: uuid(counter), userId: "u1", visitId: "v1", kind: "form-record", label: "Validade · Leite 1 L", payload: { kind: "validity" },
    sequence: counter, order: counter, now: new Date("2026-12-20T10:00:00.000Z"), offset: null,
  }), ...overrides };
};

describe("selectForBatch (o que entra no lote, em que ordem)", () => {
  it("manda tudo o que está salvo, na ordem de criação no aparelho", () => {
    const late = make({ order: 9 });
    const early = make({ order: 2 });
    expect(selectForBatch([late, early], new Set()).batch.map((record) => record.id)).toEqual([early.id, late.id]);
  });

  it("não manda recusado, com problema nem confirmado", () => {
    const records = [make({ kind: "photo", state: "rejected" }), make({ state: "rejected" }), make({ state: "problem" }), make({ state: "confirmed" }), make()];
    expect(selectForBatch(records, new Set()).batch).toEqual([records[4]]);
  });

  it("o registro da foto vai no lote, na ordem da fila com os outros registros; os bytes sobem depois, por rota própria", () => {
    const form = make({ order: 1 });
    const photo = make({ kind: "photo", order: 2 });
    const answer = make({ kind: "checklist-answer", order: 3 });
    expect(selectForBatch([answer, photo, form], new Set()).batch.map((record) => record.id)).toEqual([form.id, photo.id, answer.id]);
  });

  describe("a fachada vai antes das outras fotos da mesma Visita", () => {
    const facade = (order: number, extra: Partial<QueueRecord> = {}) => make({ kind: "photo", order, payload: { photoKind: "facade" }, ...extra });
    const checklistPhoto = (order: number, extra: Partial<QueueRecord> = {}) => make({ kind: "photo", order, payload: { photoKind: "checklist", checklistItemId: "i1" }, ...extra });
    const ids = (records: readonly QueueRecord[], skip = new Set<string>()) => selectForBatch(records, skip).batch.map((record) => record.id);

    it("foto do Checklist que ficou antes da fachada espera: a fachada refeita (depois de descartar a primeira) vai primeiro", () => {
      const early = checklistPhoto(2);
      const retaken = facade(3);
      const form = make({ order: 4 });
      expect(ids([early, retaken, form])).toEqual([retaken.id, form.id]);
    });

    it("no ciclo seguinte, com a fachada já registrada, a foto do Checklist entra", () => {
      const early = checklistPhoto(2);
      const retaken = facade(3, { registered: true });
      expect(ids([early, retaken])).toEqual([early.id]);
    });

    it("fachada antes da foto do Checklist: a ordem da fila já basta", () => {
      const first = facade(1);
      const second = checklistPhoto(2);
      expect(ids([second, first])).toEqual([first.id, second.id]);
    });

    it("só vale dentro da mesma Visita: a fachada de outra Visita não segura a foto", () => {
      const mine = checklistPhoto(2);
      const other = facade(3, { visitId: "v2" });
      expect(ids([mine, other])).toEqual([mine.id, other.id]);
    });

    it("fachada recusada ou com problema não segura mais ninguém: o servidor julga a foto do Checklist", () => {
      const early = checklistPhoto(2);
      expect(ids([early, facade(3, { state: "rejected" })])).toEqual([early.id]);
      expect(ids([early, facade(3, { state: "problem" })])).toEqual([early.id]);
    });

    it("os outros registros não esperam a fachada", () => {
      const answer = make({ kind: "checklist-answer", order: 1 });
      const early = checklistPhoto(2);
      const retaken = facade(3);
      expect(ids([answer, early, retaken])).toEqual([answer.id, retaken.id]);
    });
  });

  it("foto que o servidor já registrou não volta ao lote: só faltam os bytes", () => {
    const registered = make({ kind: "photo", registered: true });
    const next = make({ kind: "photo" });
    expect(selectForBatch([registered, next], new Set()).batch).toEqual([next]);
  });

  it("repete o que ficou em 'enviando' porque o app fechou no meio de um envio", () => {
    const interrupted = make({ state: "sending" });
    expect(selectForBatch([interrupted], new Set()).batch).toEqual([interrupted]);
  });

  it("pula o que o servidor já disse que não trata (não suportado), sem tirar da fila", () => {
    const skipped = make();
    const normal = make();
    expect(selectForBatch([skipped, normal], new Set([skipped.id])).batch).toEqual([normal]);
  });

  it("separa quem não tem UUID: derrubaria o lote inteiro", () => {
    const odd = make({ id: "incomplete:v1" });
    const normal = make();
    const selection = selectForBatch([odd, normal], new Set());
    expect(selection.batch).toEqual([normal]);
    expect(selection.invalid).toEqual([odd]);
  });

  it("o encerramento da Visita não espera mais as fotos dela: o registro da foto vem antes dele na fila e os bytes chegam depois", () => {
    const photo = make({ kind: "photo", order: 1 });
    const finish = make({ kind: "finish", order: 2 });
    const incomplete = make({ kind: "incomplete", visitId: "v2", order: 3 });
    const photoOfOther = make({ kind: "photo", visitId: "v2", order: 0, registered: true });
    expect(selectForBatch([finish, photo, incomplete, photoOfOther], new Set()).batch.map((record) => record.id)).toEqual([photo.id, finish.id, incomplete.id]);
  });
});

describe("selectPhotoBytes (as fotos registradas que esperam os bytes)", () => {
  it("só as fotos com registro aceito, na ordem da fila, prontas para tentar", () => {
    const second = make({ kind: "photo", registered: true, order: 5 });
    const first = make({ kind: "photo", registered: true, order: 2, state: "sending" });
    const notRegistered = make({ kind: "photo", order: 1 });
    const rejected = make({ kind: "photo", registered: true, state: "rejected", order: 3 });
    const confirmed = make({ kind: "photo", registered: true, state: "confirmed", order: 4 });
    const text = make({ registered: true, order: 0 });
    expect(selectPhotoBytes([second, notRegistered, rejected, confirmed, text, first]).map((record) => record.id)).toEqual([first.id, second.id]);
  });
});

describe("toWireRecord", () => {
  it("leva só o que o servidor lê (com o número do fato, que a assinatura cobre), sem estado, tentativas, rótulo nem usuário", () => {
    const record = make({ payload: { quantity: 3 }, correctedAt: "2026-12-20T09:58:00.000Z" });
    expect(toWireRecord(record)).toEqual({
      id: record.id, kind: "form-record", visitId: "v1", sequence: record.sequence, formatVersion: record.formatVersion, rawAt: record.rawAt, correctedAt: "2026-12-20T09:58:00.000Z", payload: { quantity: 3 },
    });
  });
});

describe("planResults (o que cada resposta faz com a fila)", () => {
  const plan = (chunk: QueueRecord[], results: Parameters<typeof planResults>[1]) => planResults(chunk, results, { now: NOW });

  it("aceito e duplicado saem da fila; duplicado conta como 'já estava no servidor'", () => {
    const [a, b] = [make(), make()];
    const result = plan([a, b], [{ id: a.id, outcome: "accepted" }, { id: b.id, outcome: "duplicate" }]);
    expect(result.changes).toEqual([{ id: a.id, remove: true }, { id: b.id, remove: true }]);
    expect(result).toMatchObject({ sent: 1, already: 1, rejected: 0, stop: null });
  });

  it("foto aceita ou duplicada fica na fila como registrada, de tentativas zeradas, esperando os bytes; só os bytes a tiram", () => {
    const photo = make({ kind: "photo", attempts: 3, firstFailedAt: "2026-12-20T09:00:00.000Z", error: "Sem conexão" });
    const again = make({ kind: "photo" });
    const patch = { registered: true, error: null, attempts: 0, firstFailedAt: null };
    const result = plan([photo, again], [{ id: photo.id, outcome: "accepted" }, { id: again.id, outcome: "duplicate" }]);
    expect(result.changes).toEqual([{ id: photo.id, patch }, { id: again.id, patch }]);
    expect(result).toMatchObject({ sent: 0, already: 0, rejected: 0, stop: null });
  });

  it("foto recusada no registro vira 'recusada' com o motivo e a fila segue", () => {
    const [photo, next] = [make({ kind: "photo" }), make()];
    const result = plan([photo, next], [
      { id: photo.id, outcome: "refused", code: "max_photos", message: "Este item aceita no máximo 1 foto." }, { id: next.id, outcome: "accepted" },
    ]);
    expect(result.changes).toEqual([{ id: photo.id, patch: { state: "rejected", error: "Este item aceita no máximo 1 foto." } }, { id: next.id, remove: true }]);
    expect(result).toMatchObject({ sent: 1, rejected: 1 });
  });

  it("recusa vira 'recusado' com o motivo e o que falta, e não impede os seguintes", () => {
    const [a, b] = [make(), make()];
    const result = plan([a, b], [
      { id: a.id, outcome: "refused", code: "invalid_record", message: "Preencha o Lote", details: ["Lote", "Quantidade"] },
      { id: b.id, outcome: "accepted" },
    ]);
    expect(result.changes).toEqual([
      { id: a.id, patch: { state: "rejected", error: "Preencha o Lote: Lote; Quantidade" } },
      { id: b.id, remove: true },
    ]);
    expect(result).toMatchObject({ sent: 1, rejected: 1, stop: null });
  });

  it("Visita encerrada recusa só o registro que voltou recusado: os outros da Visita seguem para o servidor julgar, cada um com a própria cópia", () => {
    const [refused, accepted] = [make(), make()];
    const result = plan([refused, accepted], [
      { id: refused.id, outcome: "refused", code: "visit_closed", message: "Visita encerrada" }, { id: accepted.id, outcome: "duplicate" },
    ]);
    expect(result.changes).toEqual([{ id: refused.id, patch: { state: "rejected", error: "Visita encerrada" } }, { id: accepted.id, remove: true }]);
    expect(result.rejected).toBe(1);
  });

  it("tente depois por erro do servidor conta tentativa e guarda a primeira falha, e para a fila", () => {
    const [a, b] = [make(), make()];
    const result = plan([a, b], [
      { id: a.id, outcome: "retry_later", code: "server", message: "O servidor teve um problema." },
      { id: b.id, outcome: "retry_later", code: "after_failure", message: "Aguardando o registro anterior" },
    ]);
    expect(result.changes).toEqual([{ id: a.id, patch: { attempts: 1, firstFailedAt: NOW.toISOString(), error: "O servidor teve um problema." } }]);
    expect(result.stop).toEqual({ reason: "server", message: "O servidor teve um problema." });
  });

  it("mantém a data da primeira falha nas tentativas seguintes", () => {
    const a = make({ attempts: 3, firstFailedAt: "2026-12-19T08:00:00.000Z" });
    const result = plan([a], [{ id: a.id, outcome: "retry_later", code: "server" }]);
    expect(result.changes[0]).toMatchObject({ patch: { attempts: 4, firstFailedAt: "2026-12-19T08:00:00.000Z" } });
  });

  it("depois de 10 tentativas em mais de 24 horas vira 'com problema' e sai do caminho (a fila segue)", () => {
    const a = make({ attempts: PROBLEM_MIN_ATTEMPTS - 1, firstFailedAt: "2026-12-19T11:59:59.000Z" });
    const result = plan([a], [{ id: a.id, outcome: "retry_later", code: "server", message: "Erro" }]);
    expect(result.changes).toEqual([{ id: a.id, patch: { state: "problem", attempts: PROBLEM_MIN_ATTEMPTS, firstFailedAt: "2026-12-19T11:59:59.000Z", error: "Erro" } }]);
    expect(result.problems).toEqual([a.id]);
    expect(result.stop).toBeNull();
  });

  it("10 tentativas em menos de 24 horas, ou mais tempo com poucas tentativas, ainda não é problema", () => {
    const quick = make({ attempts: 9, firstFailedAt: "2026-12-20T00:00:00.000Z" });
    const slow = make({ attempts: 2, firstFailedAt: "2026-12-10T00:00:00.000Z" });
    expect(plan([quick], [{ id: quick.id, outcome: "retry_later", code: "server" }]).problems).toEqual([]);
    expect(plan([slow], [{ id: slow.id, outcome: "retry_later", code: "server" }]).problems).toEqual([]);
  });

  it("sessão vencida pausa a fila sem contar tentativa e sem mexer no registro", () => {
    const a = make();
    const result = plan([a], [{ id: a.id, outcome: "retry_later", code: "session" }]);
    expect(result.changes).toEqual([]);
    expect(result.stop).toMatchObject({ reason: "session", message: expect.stringContaining("sessão") });
  });

  it.each(["device_sync_only", "device_not_authorized", "password_change_required", "mfa_setup_required"])("%s pausa a fila com o motivo do servidor", (code) => {
    const a = make();
    const result = plan([a], [{ id: a.id, outcome: "retry_later", code, message: "Peça a Liberação deste Aparelho." }]);
    expect(result.changes).toEqual([]);
    expect(result.stop).toEqual({ reason: "device", message: "Peça a Liberação deste Aparelho." });
  });

  it.each(["busy", "refusal_not_saved"])("%s espera sem culpar o registro: não conta tentativa", (code) => {
    const a = make();
    const result = plan([a], [{ id: a.id, outcome: "retry_later", code, message: "Tente depois" }]);
    expect(result.changes).toEqual([]);
    expect(result.stop).toEqual({ reason: "server", message: "Tente depois" });
  });

  it("envio simultâneo do mesmo UUID (outra aba) espera, sem contar tentativa", () => {
    const a = make();
    const result = plan([a], [{ id: a.id, outcome: "retry_later", code: "concurrent_submit", message: "Outro envio em andamento" }]);
    expect(result.changes).toEqual([]);
    expect(result.stop).toEqual({ reason: "server", message: "Outro envio em andamento" });
  });

  it("não suportado fica na fila com o motivo escrito, entra na lista dos que não se repetem neste ciclo e não para a fila", () => {
    const [a, b] = [make({ kind: "remove" }), make()];
    const result = plan([a, b], [{ id: a.id, outcome: "unsupported", code: "unsupported_record" }, { id: b.id, outcome: "accepted" }]);
    expect(result.changes).toEqual([{ id: a.id, patch: { error: UNSUPPORTED_MESSAGE } }, { id: b.id, remove: true }]);
    expect(result.unsupported).toEqual([a.id]);
    expect(result.stop).toBeNull();
  });

  it("não regrava o motivo de um registro que já o tem", () => {
    const a = make({ kind: "remove", error: UNSUPPORTED_MESSAGE });
    expect(plan([a], [{ id: a.id, outcome: "unsupported" }]).changes).toEqual([]);
  });

  it("registro sem resposta no lote para a fila e não é tocado", () => {
    const [a, b] = [make(), make()];
    const result = plan([a, b], [{ id: a.id, outcome: "accepted" }]);
    expect(result.changes).toEqual([{ id: a.id, remove: true }]);
    expect(result.stop).toMatchObject({ reason: "server" });
  });

  it("a resposta é casada pelo UUID mesmo em maiúsculas", () => {
    const a = make();
    expect(plan([a], [{ id: a.id.toUpperCase(), outcome: "accepted" }]).changes).toEqual([{ id: a.id, remove: true }]);
  });
});

describe("readResults (a resposta do lote vem do servidor, não se confia no formato)", () => {
  it("devolve só as entradas com UUID e resultado conhecido", () => {
    const good = { id: uuid(1), outcome: "accepted" };
    expect(readResults({ results: [good, null, "x", { outcome: "accepted" }, { id: 5, outcome: "accepted" }, { id: uuid(2), outcome: "inventado" }, { id: uuid(3), outcome: "refused", details: "texto" }] }))
      .toEqual([good, { id: uuid(3), outcome: "refused" }]);
  });

  it("mantém código, motivo e a lista do que falta quando são texto", () => {
    expect(readResults({ results: [{ id: uuid(1), outcome: "refused", code: "x", message: "m", details: ["a", 2, "b"] }] }))
      .toEqual([{ id: uuid(1), outcome: "refused", code: "x", message: "m", details: ["a", "b"] }]);
  });

  it("resposta sem lista vira lista vazia", () => {
    expect(readResults(null)).toEqual([]);
    expect(readResults({})).toEqual([]);
    expect(readResults({ results: "nao" })).toEqual([]);
  });
});

describe("DEVICE_CODES", () => {
  it("lista os códigos que pausam a fila, os mesmos que o servidor devolve", () => {
    expect([...DEVICE_CODES].sort()).toEqual(["device_not_authorized", "device_sync_only", "mfa_setup_required", "password_change_required"]);
  });
});

describe("classifyFailure (a chamada do lote inteira falhou)", () => {
  it("sem rede, lenta ou fetch quebrado: esperar a rede voltar", () => {
    expect(classifyFailure(new TypeError("Failed to fetch")).reason).toBe("network");
    expect(classifyFailure(new ApiError("Sem conexão", { kind: "network" })).reason).toBe("network");
    expect(classifyFailure(new ApiError("Lenta", { kind: "timeout" })).reason).toBe("network");
    expect(classifyFailure(new ApiError("Lenta", { kind: "timeout" })).message).toMatch(/lent/i);
  });

  it("401 pausa por sessão vencida", () => {
    expect(classifyFailure(new ApiError("Sua sessão expirou", { kind: "auth", status: 401 }))).toMatchObject({ reason: "session" });
  });

  it("403 com código de Aparelho ou primeiro acesso pausa com o motivo do servidor", () => {
    const failure = classifyFailure(new ApiError("Libere este Aparelho", { status: 403, kind: "client", code: "device_not_authorized" }));
    expect(failure).toEqual({ reason: "device", message: "Libere este Aparelho" });
  });

  it("erro do servidor, resposta ilegível e recusa do próprio lote esperam e tentam de novo", () => {
    expect(classifyFailure(new ApiError("Fora do ar", { kind: "server", status: 503 })).reason).toBe("server");
    expect(classifyFailure(new ApiError("Resposta estranha", { kind: "invalid_response", status: 200 })).reason).toBe("server");
    expect(classifyFailure(new ApiError("Identificador de registro inválido", { kind: "client", status: 400 }))).toEqual({ reason: "server", message: "Identificador de registro inválido" });
    expect(classifyFailure(new Error("outro")).reason).toBe("server");
  });
});

describe("photoStop (por que o envio de fotos parou)", () => {
  it("traduz o motivo do envio de fotos para o motivo do ciclo", () => {
    expect(photoStop("offline").reason).toBe("network");
    expect(photoStop("session").reason).toBe("session");
    expect(photoStop("storage_full")).toMatchObject({ reason: "server", message: expect.stringContaining("espaço") });
    expect(photoStop("server").reason).toBe("server");
  });
});

describe("backoffDelayMs (espera crescente)", () => {
  it("dobra a cada falha seguida e para no teto", () => {
    expect([1, 2, 3, 4].map(backoffDelayMs)).toEqual([5_000, 10_000, 20_000, 40_000]);
    expect(backoffDelayMs(30)).toBe(BACKOFF_MAX_MS);
  });

  it("sem falha não há espera", () => {
    expect(backoffDelayMs(0)).toBe(0);
  });
});
