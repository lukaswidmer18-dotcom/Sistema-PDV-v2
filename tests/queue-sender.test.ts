import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../src/api-client";
import { MemoryQueueStorage, OfflineQueue } from "../src/offline-queue-store";
import type { FlushHooks, FlushSummary } from "../src/photo-upload";
import {
  DEVICE_STOP_MESSAGE, HELD_MESSAGE, LOCAL_STOP_MESSAGE, MAX_BATCH_RECORDS, PROBLEM_MIN_ATTEMPTS, SERVER_STOP_MESSAGE, UNSUPPORTED_MESSAGE,
  type BatchResult, type WireRecord,
} from "../src/queue-send-rules";
import {
  SEND_INTERVAL_MS, SendGate, describeResend, flushVisitPhotos, sendQueue, startAutoSend, webLockFor,
  type RequestFn, type SendDeps, type SendLock, type SendTrigger,
} from "../src/queue-sender";

const T0 = new Date("2026-12-20T12:00:00.000Z");
let counter = 0;
const newId = () => `00000000-0000-4000-8000-${String(++counter).padStart(12, "0")}`;
const open = (storage = new MemoryQueueStorage()) => new OfflineQueue({ storage, userId: "u1", now: () => T0, offset: () => null, newId });
const form = (visitId = "v1", label = "Validade · Leite 1 L") => ({ visitId, kind: "form-record" as const, label, payload: { kind: "validity", quantity: 2 } });

type Call = { url: string; method: string; records: WireRecord[] };
/**
 * Um servidor de mentira: `answer` decide o resultado de cada registro do lote, na ordem em que chegaram. Como o de verdade, depois da
 * primeira falha passageira (tente depois) deixa os que vêm depois sem processar (`after_failure`).
 */
function fakeServer(answer: (record: WireRecord, index: number, all: WireRecord[]) => Omit<BatchResult, "id">) {
  const calls: Call[] = [];
  const request = (async (url: string, init?: RequestInit) => {
    const records = (JSON.parse(String(init?.body)) as { records: WireRecord[] }).records;
    calls.push({ url, method: String(init?.method), records });
    let failed = false;
    const results = records.map((record, index, all) => {
      const result = failed ? { outcome: "retry_later" as const, code: "after_failure" } : answer(record, index, all);
      if (result.outcome === "retry_later") failed = true;
      return { id: record.id, ...result };
    });
    return { results };
  }) as RequestFn;
  return { request, calls };
}
const accept = () => fakeServer(() => ({ outcome: "accepted" }));

const deps = (queue: OfflineQueue, request: RequestFn, extra: Partial<SendDeps> = {}): SendDeps => ({ queue, request, gate: new SendGate(), now: () => T0, reportFailure: () => undefined, ...extra });
const states = async (queue: OfflineQueue) => (await queue.load()).records.map((record) => [record.label, record.state]);

describe("sendQueue (ciclo de envio da fila)", () => {
  it("manda os registros em ordem de criação pelo lote e esvazia a fila quando o servidor aceita", async () => {
    const queue = open();
    const a = await queue.add(form("v1", "A"));
    const b = await queue.add({ visitId: "v1", kind: "finish", label: "B", payload: { boxesGenerated: 1 } });
    const server = accept();
    const summary = await sendQueue("manual", deps(queue, server.request));
    expect(server.calls).toHaveLength(1);
    expect(server.calls[0]).toMatchObject({ url: "/api/queue/batch", method: "POST" });
    expect(server.calls[0].records.map((record) => record.id)).toEqual([a.id, b.id]);
    expect((await queue.load()).records).toEqual([]);
    expect(summary).toMatchObject({ sent: 2, already: 0, rejected: 0, stopped: false, message: "" });
  });

  it("não manda nada e devolve null quando a fila está vazia, sem avisar que começou", async () => {
    const server = accept();
    const started: string[] = [];
    expect(await sendQueue("manual", deps(open(), server.request, { onStart: () => started.push("início") }))).toBeNull();
    expect(server.calls).toEqual([]);
    expect(started).toEqual([]);
  });

  it("avisa que começou quando há o que enviar (a tela mostra 'Enviando...')", async () => {
    const queue = open();
    await queue.add(form());
    const started: string[] = [];
    await sendQueue("manual", deps(queue, accept().request, { onStart: () => started.push("início") }));
    expect(started).toEqual(["início"]);
  });

  it("ciclo sem nada a enviar não zera a espera de uma falha anterior", async () => {
    const gate = new SendGate();
    const queue = open();
    await queue.add(form());
    const down = (async () => { throw new TypeError("Failed to fetch"); }) as RequestFn;
    await sendQueue("manual", deps(queue, down, { gate }));
    await queue.remove((await queue.load()).records[0].id);
    expect(await sendQueue("manual", deps(queue, accept().request, { gate }))).toBeNull();
    await queue.add(form());
    expect(await sendQueue("interval", deps(queue, accept().request, { gate }))).toBeNull();
  });

  it("divide em lotes do tamanho que o servidor aceita, sem pular nem repetir registro", async () => {
    const queue = open();
    const added = [];
    for (let index = 0; index < MAX_BATCH_RECORDS + 5; index += 1) added.push(await queue.add(form("v1", `item ${index}`)));
    const server = accept();
    const summary = await sendQueue("manual", deps(queue, server.request));
    expect(server.calls.map((call) => call.records.length)).toEqual([MAX_BATCH_RECORDS, 5]);
    expect(server.calls.flatMap((call) => call.records.map((record) => record.id))).toEqual(added.map((record) => record.id));
    expect(summary?.sent).toBe(MAX_BATCH_RECORDS + 5);
    expect((await queue.load()).records).toEqual([]);
  });

  it("duplicado sai da fila e conta como 'já estava no servidor'", async () => {
    const queue = open();
    await queue.add(form());
    const summary = await sendQueue("manual", deps(queue, fakeServer(() => ({ outcome: "duplicate" })).request));
    expect(summary).toMatchObject({ sent: 0, already: 1 });
    expect((await queue.load()).records).toEqual([]);
  });

  it("recusa fica na fila como recusada, com o motivo, e os outros registros seguem", async () => {
    const queue = open();
    await queue.add(form("v1", "ruim"));
    await queue.add(form("v1", "bom"));
    const server = fakeServer((_record, index) => index === 0 ? { outcome: "refused", code: "invalid_record", message: "Preencha o Lote", details: ["Lote"] } : { outcome: "accepted" });
    const summary = await sendQueue("manual", deps(queue, server.request));
    const { records } = await queue.load();
    expect(records.map((record) => [record.label, record.state, record.error])).toEqual([["ruim", "rejected", "Preencha o Lote: Lote"]]);
    expect(summary).toMatchObject({ sent: 1, rejected: 1, stopped: false });
  });

  it("Visita encerrada: o servidor julga cada registro dela (e guarda a cópia); a fila só marca o que ele recusou, sem tocar na outra Visita", async () => {
    const queue = open();
    await queue.add(form("v1", "registro"));
    await queue.add({ visitId: "v1", kind: "finish", label: "encerrar", payload: {} });
    await queue.add(form("v2", "outra Visita"));
    const server = fakeServer((record) => record.visitId === "v1" ? { outcome: "refused", code: "visit_closed", message: "Visita encerrada" } : { outcome: "accepted" });
    const summary = await sendQueue("manual", deps(queue, server.request));
    expect(await states(queue)).toEqual([["registro", "rejected"], ["encerrar", "rejected"]]);
    expect(summary).toMatchObject({ sent: 1, rejected: 2 });
  });

  it("recusa de um registro não marca os outros da mesma Visita que o servidor ainda não viu", async () => {
    const queue = open();
    await queue.add(form("v1", "ruim"));
    await queue.add({ visitId: "v1", kind: "photo", label: "Foto · Fachada", payload: { photoKind: "facade" }, blob: new Uint8Array([1]).buffer });
    await queue.add(form("v1", "depois"));
    const server = fakeServer((_record, index) => index === 0 ? { outcome: "refused", code: "visit_closed", message: "Visita encerrada" } : { outcome: "retry_later", code: "after_failure" });
    await sendQueue("manual", deps(queue, server.request));
    expect(await states(queue)).toEqual([["ruim", "rejected"], ["Foto · Fachada", "saved"], ["depois", "saved"]]);
  });

  it("erro do servidor num registro conta a tentativa, guarda a primeira falha, para a fila e nada some", async () => {
    const queue = open();
    await queue.add(form("v1", "a"));
    await queue.add(form("v1", "b"));
    const server = fakeServer((_record, index) => index === 0 ? { outcome: "retry_later", code: "server", message: "O servidor teve um problema." } : { outcome: "retry_later", code: "after_failure" });
    const summary = await sendQueue("manual", deps(queue, server.request));
    const { records } = await queue.load();
    expect(records.map((record) => [record.label, record.state, record.attempts])).toEqual([["a", "saved", 1], ["b", "saved", 0]]);
    expect(records[0]).toMatchObject({ firstFailedAt: T0.toISOString(), error: "O servidor teve um problema." });
    expect(summary).toMatchObject({ stopped: true, stopReason: "server", message: "O servidor teve um problema." });
    expect(server.calls).toHaveLength(1);
  });

  it("depois de 10 tentativas em mais de 24 horas o item vira 'com problema', vai ao log sem dado pessoal, e a fila segue", async () => {
    const queue = open();
    const stuck = await queue.add({ ...form("v1", "Validade · Leite 1 L"), payload: { kind: "validity", observation: "dado do Promotor" } });
    await queue.update(stuck.id, { attempts: PROBLEM_MIN_ATTEMPTS - 1, firstFailedAt: "2026-12-18T10:00:00.000Z" });
    const next = await queue.add(form("v2", "seguinte"));
    const reports: unknown[] = [];
    const server = fakeServer((record) => record.id === stuck.id ? { outcome: "retry_later", code: "server", message: "Erro" } : { outcome: "accepted" });
    const first = server.request;
    // Depois de o item sair do caminho, o servidor não o vê mais: o segundo lote só leva o seguinte.
    const summary = await sendQueue("manual", deps(queue, first, { reportProblem: (report) => reports.push(report) }));
    const { records } = await queue.load();
    expect(records.map((record) => [record.id, record.state])).toEqual([[stuck.id, "problem"]]);
    expect(server.calls.map((call) => call.records.map((record) => record.id))).toEqual([[stuck.id, next.id], [next.id]]);
    expect(summary).toMatchObject({ sent: 1, problems: 1, stopped: false });
    expect(reports).toEqual([{ id: stuck.id, kind: "form-record", attempts: PROBLEM_MIN_ATTEMPTS, since: "2026-12-18T10:00:00.000Z" }]);
    expect(JSON.stringify(reports)).not.toContain("dado do Promotor");
  });

  it("sessão vencida pausa a fila sem contar tentativa; o envio automático espera, o manual tenta de novo", async () => {
    const queue = open();
    await queue.add(form());
    const gate = new SendGate();
    const expired = fakeServer(() => ({ outcome: "retry_later", code: "session" }));
    const first = await sendQueue("manual", deps(queue, expired.request, { gate }));
    expect(first).toMatchObject({ stopped: true, stopReason: "session" });
    expect((await queue.load()).records[0]).toMatchObject({ state: "saved", attempts: 0 });

    const ok = accept();
    expect(await sendQueue("interval", deps(queue, ok.request, { gate }))).toBeNull();
    expect(await sendQueue("visible", deps(queue, ok.request, { gate }))).toBeNull();
    expect(ok.calls).toEqual([]);
    expect(await sendQueue("manual", deps(queue, ok.request, { gate }))).toMatchObject({ sent: 1, stopped: false });
  });

  it("Aparelho não liberado pausa com o motivo do servidor", async () => {
    const queue = open();
    await queue.add(form());
    const server = fakeServer(() => ({ outcome: "retry_later", code: "device_not_authorized", message: "Peça a Liberação." }));
    expect(await sendQueue("open", deps(queue, server.request))).toMatchObject({ stopped: true, stopReason: "device", message: "Peça a Liberação." });
  });

  it("sem rede: nada é apagado, a espera cresce, o envio automático espera e abrir/voltar a rede tenta já", async () => {
    const queue = open();
    await queue.add(form());
    let nowMs = T0.getTime();
    const clock = () => new Date(nowMs);
    const gate = new SendGate();
    const down = (async () => { throw new ApiError("Sem conexão", { kind: "network" }); }) as RequestFn;
    expect(await sendQueue("manual", deps(queue, down, { gate, now: clock }))).toMatchObject({ stopped: true, stopReason: "network" });
    expect((await queue.load()).records[0]).toMatchObject({ state: "saved", attempts: 0 });

    const ok = accept();
    nowMs += 4_000; // ainda dentro dos 5 s da primeira espera
    expect(await sendQueue("interval", deps(queue, ok.request, { gate, now: clock }))).toBeNull();
    nowMs += 2_000;
    expect(await sendQueue("interval", deps(queue, ok.request, { gate, now: clock }))).toMatchObject({ sent: 1 });
  });

  it("a rede voltar (evento online) ignora a espera", async () => {
    const queue = open();
    await queue.add(form());
    const gate = new SendGate();
    const down = (async () => { throw new TypeError("Failed to fetch"); }) as RequestFn;
    await sendQueue("manual", deps(queue, down, { gate }));
    expect(await sendQueue("visible", deps(queue, accept().request, { gate }))).toBeNull();
    expect(await sendQueue("online", deps(queue, accept().request, { gate }))).toMatchObject({ sent: 1 });
  });

  it("só um ciclo por vez: um segundo pedido durante o envio não manda nada", async () => {
    const queue = open();
    await queue.add(form());
    const gate = new SendGate();
    let release: () => void = () => undefined;
    const slow = (async () => { await new Promise<void>((resolve) => { release = resolve; }); return { results: [] }; }) as RequestFn;
    const running = sendQueue("manual", deps(queue, slow, { gate }));
    await new Promise((resolve) => setTimeout(resolve, 5));
    const server = accept();
    expect(await sendQueue("manual", deps(queue, server.request, { gate }))).toBeNull();
    expect(server.calls).toEqual([]);
    release();
    await running;
  });

  it("tipo que o servidor não trata fica na fila, não trava os outros e não é reenviado a cada ciclo", async () => {
    const queue = open();
    const odd = await queue.add({ visitId: "v1", kind: "remove", label: "Remover foto", payload: { targetId: "p1", targetKind: "photo" } });
    await queue.add(form("v1", "normal"));
    const gate = new SendGate();
    const server = fakeServer((record) => record.id === odd.id ? { outcome: "unsupported", code: "unsupported_record" } : { outcome: "accepted" });
    const summary = await sendQueue("manual", deps(queue, server.request, { gate }));
    expect(summary).toMatchObject({ sent: 1, unsupported: 1, stopped: false });
    expect(await states(queue)).toEqual([["Remover foto", "saved"]]);
    expect((await queue.load()).records[0].error).toBe(UNSUPPORTED_MESSAGE);
    expect(await sendQueue("manual", deps(queue, server.request, { gate }))).toBeNull();
    expect(server.calls).toHaveLength(1);
  });

  it("registro sem UUID válido fica recusado na fila (nada é apagado) e não derruba o lote dos outros", async () => {
    const queue = open();
    await queue.add({ ...form("v1", "sem uuid"), id: "incomplete:v1" });
    await queue.add(form("v1", "normal"));
    const server = accept();
    const summary = await sendQueue("manual", deps(queue, server.request));
    expect(server.calls.map((call) => call.records.length)).toEqual([1]);
    expect((await queue.load()).records.map((record) => [record.label, record.state])).toEqual([["sem uuid", "rejected"]]);
    expect(summary).toMatchObject({ sent: 1, rejected: 1 });
  });

  it("o encerramento espera as fotos da Visita subirem, depois sai no mesmo ciclo", async () => {
    const queue = open();
    const answer = await queue.add({ visitId: "v1", kind: "checklist-answer", label: "resposta", payload: { itemId: "i1" } });
    const finish = await queue.add({ visitId: "v1", kind: "finish", label: "encerrar", payload: { boxesGenerated: 1 } });
    const photo = await queue.add({ visitId: "v1", kind: "photo", label: "Foto · Fachada", payload: { photoKind: "facade" }, blob: new Uint8Array([1]).buffer });
    const server = accept();
    const flushed: string[][] = [];
    const flushPhotos: SendDeps["flushPhotos"] = async (visitIds) => { flushed.push([...visitIds]); await queue.remove(photo.id); return { sent: 1, stop: null }; };
    const summary = await sendQueue("manual", deps(queue, server.request, { flushPhotos }));
    expect(server.calls.map((call) => call.records.map((record) => record.id))).toEqual([[answer.id], [finish.id]]);
    expect(flushed).toEqual([["v1"]]);
    expect(summary).toMatchObject({ sent: 3, stopped: false });
    expect((await queue.load()).records).toEqual([]);
  });

  it("as fotos só sobem depois dos dados e a falha delas para o envio sem apagar o encerramento", async () => {
    const queue = open();
    await queue.add(form());
    await queue.add({ visitId: "v1", kind: "finish", label: "encerrar", payload: { boxesGenerated: 1 } });
    await queue.add({ visitId: "v1", kind: "photo", label: "Foto · Fachada", payload: { photoKind: "facade" }, blob: new Uint8Array([1]).buffer });
    const server = accept();
    const flushPhotos: SendDeps["flushPhotos"] = async () => ({ sent: 0, stop: { reason: "network", message: "Sem conexão." } });
    const summary = await sendQueue("manual", deps(queue, server.request, { flushPhotos }));
    expect(server.calls).toHaveLength(1);
    expect(summary).toMatchObject({ sent: 1, stopped: true, stopReason: "network", message: "Sem conexão." });
    expect((await queue.load()).records.map((record) => [record.label, record.state])).toEqual([["encerrar", "saved"], ["Foto · Fachada", "saved"]]);
  });

  it("só tem foto na fila: sobe as fotos sem chamar o lote", async () => {
    const queue = open();
    const photo = await queue.add({ visitId: "v1", kind: "photo", label: "Foto · Fachada", payload: { photoKind: "facade" }, blob: new Uint8Array([1]).buffer });
    const server = accept();
    const flushPhotos: SendDeps["flushPhotos"] = async () => { await queue.remove(photo.id); return { sent: 1, stop: null }; };
    expect(await sendQueue("manual", deps(queue, server.request, { flushPhotos }))).toMatchObject({ sent: 1 });
    expect(server.calls).toEqual([]);
  });

  it("resposta do lote sem o resultado de um registro: para e não mexe nele", async () => {
    const queue = open();
    await queue.add(form("v1", "a"));
    const request = (async () => ({ results: [] })) as RequestFn;
    expect(await sendQueue("manual", deps(queue, request))).toMatchObject({ stopped: true, stopReason: "server" });
    expect(await states(queue)).toEqual([["a", "saved"]]);
  });

  it("não conseguir gravar o resultado na fila para o ciclo, em vez de repetir o envio sem fim", async () => {
    const storage = new MemoryQueueStorage();
    const queue = open(storage);
    await queue.add(form());
    const server = accept();
    storage.remove = async () => { throw new Error("disco cheio"); };
    const summary = await sendQueue("manual", deps(queue, server.request));
    expect(server.calls).toHaveLength(1);
    expect(summary).toMatchObject({ stopped: true, stopReason: "server" });
    expect((await queue.load()).records).toHaveLength(1);
  });
});

describe("sendQueue: falhas locais, respostas estranhas e itens que somem", () => {
  it("resposta do lote com lixo: ignora as entradas inválidas, para e não mexe no registro", async () => {
    const queue = open();
    const record = await queue.add(form("v1", "a"));
    const request = (async () => ({ results: [null, { id: 5, outcome: "accepted" }, { id: record.id, outcome: "inventado" }] })) as RequestFn;
    expect(await sendQueue("manual", deps(queue, request))).toMatchObject({ stopped: true, stopReason: "server", message: SERVER_STOP_MESSAGE });
    expect(await states(queue)).toEqual([["a", "saved"]]);
  });

  it("resposta que nem é um objeto também só para o envio", async () => {
    const queue = open();
    await queue.add(form("v1", "a"));
    const request = (async () => undefined) as unknown as RequestFn;
    expect(await sendQueue("manual", deps(queue, request))).toMatchObject({ stopped: true, stopReason: "server" });
    expect(await states(queue)).toEqual([["a", "saved"]]);
  });

  it("erro ao ler a fila no aparelho não vira 'sem conexão', para com espera e vai ao log", async () => {
    const queue = open();
    await queue.add(form());
    const failures: Array<[string, unknown]> = [];
    const cause = new TypeError("Cannot read properties of undefined");
    vi.spyOn(queue, "load").mockRejectedValue(cause);
    const server = accept();
    const gate = new SendGate();
    const summary = await sendQueue("manual", deps(queue, server.request, { gate, reportFailure: (event, error) => failures.push([event, error]) }));
    expect(summary).toMatchObject({ stopped: true, stopReason: "server", message: LOCAL_STOP_MESSAGE });
    expect(server.calls).toEqual([]);
    expect(failures).toEqual([["queue_send_local_failure", cause]]);
    expect(await sendQueue("interval", deps(queue, server.request, { gate }))).toBeNull();
  });

  it("registro descartado durante o envio não derruba o ciclo: a resposta dele é só ignorada", async () => {
    const queue = open();
    const gone = await queue.add(form("v1", "some"));
    await queue.add(form("v1", "fica"));
    const failures: unknown[] = [];
    const server = fakeServer((record) => record.id === gone.id ? { outcome: "refused", message: "Recusado" } : { outcome: "accepted" });
    const request = (async (url: string, init?: RequestInit) => { await queue.remove(gone.id); return server.request(url, init); }) as RequestFn;
    const summary = await sendQueue("manual", deps(queue, request, { reportFailure: (event) => failures.push(event) }));
    expect(summary).toMatchObject({ stopped: false });
    expect(await states(queue)).toEqual([]);
    expect(failures).toEqual([]);
  });

  it("a parada do servidor (sessão) vale mais que a falha de gravar: a fila pausa em vez de só esperar", async () => {
    const storage = new MemoryQueueStorage();
    const queue = open(storage);
    await queue.add(form("v1", "a"));
    await queue.add(form("v1", "b"));
    const server = fakeServer((_record, index) => index === 0 ? { outcome: "accepted" } : { outcome: "retry_later", code: "session" });
    storage.remove = async () => { throw new Error("disco cheio"); };
    const failures: string[] = [];
    const summary = await sendQueue("manual", deps(queue, server.request, { reportFailure: (event) => failures.push(event) }));
    expect(summary).toMatchObject({ stopped: true, stopReason: "session" });
    expect(failures).toEqual(["queue_write_failed"]);
  });

  it("não manda o próximo lote nem sobe fotos quando a tela já não é a do usuário (saiu ou trocou de conta)", async () => {
    const queue = open();
    for (let index = 0; index < MAX_BATCH_RECORDS + 3; index += 1) await queue.add(form("v1", `item ${index}`));
    await queue.add({ visitId: "v2", kind: "photo", label: "Foto · Fachada", payload: { photoKind: "facade" }, blob: new Uint8Array([1]).buffer });
    const server = accept();
    let current = true;
    const flushed: string[][] = [];
    const request = (async (url: string, init?: RequestInit) => { const answer = await server.request(url, init); current = false; return answer; }) as RequestFn;
    const flushPhotos: SendDeps["flushPhotos"] = async (visitIds) => { flushed.push([...visitIds]); return { sent: 0, stop: null }; };
    const summary = await sendQueue("manual", deps(queue, request, { isCurrent: () => current, flushPhotos }));
    expect(server.calls).toHaveLength(1);
    expect(flushed).toEqual([]);
    expect(summary).toMatchObject({ sent: MAX_BATCH_RECORDS, stopped: true });
    expect((await queue.load()).records).toHaveLength(3 + 1);
  });

  it("não começa nenhum envio quando a tela já não é a do usuário", async () => {
    const queue = open();
    await queue.add(form());
    const server = accept();
    expect(await sendQueue("manual", deps(queue, server.request, { isCurrent: () => false }))).toMatchObject({ stopped: true });
    expect(server.calls).toEqual([]);
  });
});

describe("sendQueue: encerramento que espera as fotos", () => {
  const withPhoto = async (queue: OfflineQueue) => {
    await queue.add({ visitId: "v1", kind: "finish", label: "encerrar", payload: { boxesGenerated: 1 } });
    return queue.add({ visitId: "v1", kind: "photo", label: "Foto · Fachada", payload: { photoKind: "facade" }, blob: new Uint8Array([1]).buffer });
  };

  it("o encerramento que continua esperando as fotos mostra por quê, em vez de ficar parado em silêncio", async () => {
    const queue = open();
    await withPhoto(queue);
    const flushPhotos: SendDeps["flushPhotos"] = async () => ({ sent: 0, stop: { reason: "network", message: "Sem conexão." } });
    await sendQueue("manual", deps(queue, accept().request, { flushPhotos }));
    const finish = (await queue.load()).records.find((record) => record.kind === "finish");
    expect(finish).toMatchObject({ state: "saved", error: HELD_MESSAGE });
  });

  it("o encerramento como incompleta espera as fotos e sai no mesmo ciclo, depois delas", async () => {
    const queue = open();
    await queue.add({ visitId: "v1", kind: "incomplete", label: "não consegui concluir", payload: { reason: "loja fechada" } });
    const photo = await queue.add({ visitId: "v1", kind: "photo", label: "Foto · Fachada", payload: { photoKind: "facade" }, blob: new Uint8Array([1]).buffer });
    const server = accept();
    const flushPhotos: SendDeps["flushPhotos"] = async () => {
      expect(server.calls).toHaveLength(0);
      await queue.remove(photo.id);
      return { sent: 1, stop: null };
    };
    const summary = await sendQueue("manual", deps(queue, server.request, { flushPhotos }));
    expect(server.calls).toHaveLength(1);
    // A foto (1) e o encerramento (1).
    expect(summary).toMatchObject({ sent: 2, stopped: false });
    expect((await queue.load()).records).toEqual([]);
  });

  it("sem como subir fotos (sem flushPhotos) o aviso de espera também aparece", async () => {
    const queue = open();
    await withPhoto(queue);
    await sendQueue("manual", deps(queue, accept().request));
    expect((await queue.load()).records.find((record) => record.kind === "finish")?.error).toBe(HELD_MESSAGE);
  });

  it("não regrava o aviso que já está lá", async () => {
    const queue = open();
    await withPhoto(queue);
    await sendQueue("manual", deps(queue, accept().request));
    const spy = vi.spyOn(queue, "update");
    await sendQueue("manual", deps(queue, accept().request));
    expect(spy).not.toHaveBeenCalled();
  });

  it("tira o aviso de espera quando as fotos já subiram e o encerramento não saiu por outro motivo", async () => {
    const queue = open();
    const photo = await withPhoto(queue);
    await sendQueue("manual", deps(queue, accept().request));
    await queue.remove(photo.id);
    const down = (async () => { throw new TypeError("Failed to fetch"); }) as RequestFn;
    await sendQueue("manual", deps(queue, down));
    const finish = (await queue.load()).records[0];
    expect(finish).toMatchObject({ kind: "finish", state: "saved" });
    expect(finish.error).toBeUndefined();
  });

  it("falha ao gravar o aviso não vira falha do ciclo", async () => {
    const queue = open();
    await withPhoto(queue);
    vi.spyOn(queue, "update").mockRejectedValue(new Error("disco cheio"));
    const failures: string[] = [];
    const summary = await sendQueue("manual", deps(queue, accept().request, { reportFailure: (event) => failures.push(event) }));
    expect(summary).toMatchObject({ stopped: false });
    expect(failures).toEqual(["queue_write_failed"]);
  });
});

describe("SendGate: espera crescente e o relógio do aparelho", () => {
  const T = 10_000_000;
  const fail = { reason: "network" as const, message: "Sem conexão." };

  it("depois de uma falha, o envio automático espera; o do toque da pessoa não", () => {
    const gate = new SendGate();
    expect(gate.begin("manual", T)).toBe(true);
    gate.end(fail, T);
    expect(gate.begin("interval", T + 1_000)).toBe(false);
    expect(gate.begin("manual", T + 1_000)).toBe(true);
  });

  it("relógio que volta para trás não prende o envio automático além da espera máxima", () => {
    const gate = new SendGate();
    expect(gate.begin("manual", T + 3_600_000)).toBe(true);
    gate.end(fail, T + 3_600_000);
    // O relógio voltou uma hora: a espera guardada ficou uma hora no futuro, muito além do teto de 5 minutos.
    expect(gate.begin("interval", T)).toBe(true);
  });
});

describe("SendGate.whenIdle", () => {
  it("resolve na hora quando nenhum ciclo roda e depois que o ciclo em curso termina", async () => {
    const gate = new SendGate();
    await gate.whenIdle();
    expect(gate.isRunning).toBe(false);
    const queue = open();
    await queue.add(form());
    let release: () => void = () => undefined;
    const slow = (async () => { await new Promise<void>((resolve) => { release = resolve; }); return { results: [] }; }) as RequestFn;
    const running = sendQueue("manual", deps(queue, slow, { gate }));
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(gate.isRunning).toBe(true);
    const order: string[] = [];
    const idle = gate.whenIdle().then(() => order.push("livre"));
    release();
    await running;
    await idle;
    expect(order).toEqual(["livre"]);
    expect(gate.isRunning).toBe(false);
  });

  it("um ciclo vazio também libera quem espera", async () => {
    const gate = new SendGate();
    expect(await sendQueue("manual", deps(open(), accept().request, { gate }))).toBeNull();
    await gate.whenIdle();
  });
});

describe("trava entre abas (lock)", () => {
  it("outra aba com o envio: não manda nada, devolve null e libera o gate para a próxima tentativa", async () => {
    const queue = open();
    await queue.add(form());
    const gate = new SendGate();
    const busy: SendLock = async () => null;
    const server = accept();
    expect(await sendQueue("manual", deps(queue, server.request, { gate, lock: busy }))).toBeNull();
    expect(server.calls).toEqual([]);
    expect(gate.isRunning).toBe(false);
    expect(await sendQueue("manual", deps(queue, server.request, { gate }))).toMatchObject({ sent: 1 });
  });

  it("com a trava livre o ciclo roda dentro dela", async () => {
    const queue = open();
    await queue.add(form());
    const trail: string[] = [];
    const lock: SendLock = async (run) => { trail.push("pegou"); const result = await run(); trail.push("soltou"); return result; };
    const server = fakeServer(() => { trail.push("enviou"); return { outcome: "accepted" }; });
    expect(await sendQueue("manual", deps(queue, server.request, { lock }))).toMatchObject({ sent: 1 });
    expect(trail).toEqual(["pegou", "enviou", "soltou"]);
  });

  it("webLockFor usa o Web Locks do navegador sem esperar (ifAvailable) e roda quando consegue a trava", async () => {
    const requests: Array<{ name: string; options: unknown }> = [];
    const granted = { request: async (name: string, options: { ifAvailable: boolean }, callback: (lock: unknown) => Promise<SendSummaryOrNull>) => { requests.push({ name, options }); return callback({}); } };
    const lock = webLockFor("u1", granted);
    expect(await lock?.(async () => null)).toBeNull();
    expect(requests).toEqual([{ name: "primor-send:u1", options: { ifAvailable: true } }]);
    let ran = false;
    const refused = { request: async (_name: string, _options: unknown, callback: (lock: unknown) => Promise<SendSummaryOrNull>) => callback(null) };
    expect(await webLockFor("u1", refused)?.(async () => { ran = true; return null; })).toBeNull();
    expect(ran).toBe(false);
  });

  it("sem Web Locks no aparelho não há trava (o gate da aba basta)", () => {
    expect(webLockFor("u1", null)).toBeUndefined();
  });

  it("API de trava que falha antes de o ciclo começar (SecurityError): o ciclo roda sem a trava, em vez de falhar a cada 60 s", async () => {
    const broken = { request: async () => { throw new DOMException("sem acesso", "SecurityError"); } };
    let ran = false;
    expect(await webLockFor("u1", broken)?.(async () => { ran = true; return null; })).toBeNull();
    expect(ran).toBe(true);
  });

  it("erro do próprio ciclo, já com a trava na mão, continua sendo erro (não roda de novo sem trava)", async () => {
    const granted = { request: async (_name: string, _options: unknown, callback: (lock: unknown) => Promise<SendSummaryOrNull>) => callback({}) };
    let runs = 0;
    await expect(webLockFor("u1", granted)?.(async () => { runs += 1; throw new Error("falha do ciclo"); })).rejects.toThrow("falha do ciclo");
    expect(runs).toBe(1);
  });
});

type SendSummaryOrNull = Awaited<ReturnType<typeof sendQueue>>;

describe("flushVisitPhotos (fotos de cada Visita para o ciclo)", () => {
  const summary = (partial: Partial<FlushSummary>): FlushSummary => ({ sent: 0, failed: 0, stoppedBy: null, ...partial });
  const entry = { clientId: "c" } as never;

  it("soma o que subiu de todas as Visitas", async () => {
    const flush = async (visitId: string) => summary({ sent: visitId === "v1" ? 2 : 1 });
    expect(await flushVisitPhotos(["v1", "v2"], flush)).toEqual({ sent: 3, stop: null });
  });

  it("para na primeira falha que derruba as próximas e diz o motivo", async () => {
    const seen: string[] = [];
    const flush = async (visitId: string) => { seen.push(visitId); return summary({ sent: 1, stoppedBy: "offline" }); };
    const result = await flushVisitPhotos(["v1", "v2"], flush);
    expect(seen).toEqual(["v1"]);
    expect(result).toMatchObject({ sent: 1, stop: { reason: "network" } });
  });

  it("Aparelho não liberado para o envio de fotos como Aparelho, não como sessão", async () => {
    const result = await flushVisitPhotos(["v1"], async () => summary({ stoppedBy: "device" }));
    expect(result.stop).toEqual({ reason: "device", message: DEVICE_STOP_MESSAGE });
  });

  it("foto que o servidor mandou tentar depois e nenhuma subiu: o ciclo para com espera, em vez de repetir sem fim", async () => {
    const flush = async (_visitId: string, hooks: FlushHooks) => {
      hooks.onFailed?.(entry, { status: "retry", reason: "server", message: "facade_required" });
      return summary({ failed: 1 });
    };
    expect(await flushVisitPhotos(["v1"], flush)).toMatchObject({ sent: 0, stop: { reason: "server" } });
  });

  it("se alguma subiu, a que ficou para depois não conta como falha do ciclo", async () => {
    const flush = async (_visitId: string, hooks: FlushHooks) => {
      hooks.onFailed?.(entry, { status: "retry", reason: "server", message: "hash_mismatch" });
      return summary({ sent: 1, failed: 1 });
    };
    expect(await flushVisitPhotos(["v1"], flush)).toEqual({ sent: 1, stop: null });
  });

  it("foto recusada de vez não segura o envio (só descartar)", async () => {
    const flush = async (_visitId: string, hooks: FlushHooks) => {
      hooks.onFailed?.(entry, { status: "rejected", message: "formato", code: null });
      return summary({ failed: 1 });
    };
    expect(await flushVisitPhotos(["v1"], flush)).toEqual({ sent: 0, stop: null });
  });

  it("não sobe a próxima Visita se a tela já não é a do usuário", async () => {
    const seen: string[] = [];
    let current = true;
    const flush = async (visitId: string) => { seen.push(visitId); current = false; return summary({ sent: 1 }); };
    const result = await flushVisitPhotos(["v1", "v2"], flush, () => current);
    expect(seen).toEqual(["v1"]);
    expect(result).toMatchObject({ sent: 1, stop: { reason: "network" } });
  });
});

describe("describeResend", () => {
  const base = { sent: 0, already: 0, rejected: 0, unsupported: 0, problems: 0, stopped: false, message: "" };

  it("resume enviados, já presentes e recusados com singular e plural", () => {
    expect(describeResend({ ...base, sent: 1 })).toBe("1 envio concluído.");
    expect(describeResend({ ...base, sent: 3, already: 2 })).toBe("3 envios concluídos. 2 envios já estavam no servidor e foram dispensados.");
    expect(describeResend({ ...base, rejected: 1 })).toBe("1 envio foi recusado pelo servidor; veja o motivo e descarte.");
    expect(describeResend({ ...base, rejected: 2 })).toBe("2 envios foram recusados pelo servidor; veja o motivo e descarte.");
  });

  it("avisa do tipo que o servidor ainda não aceita e continua guardado", () => {
    expect(describeResend({ ...base, unsupported: 1 })).toBe("1 registro é de um tipo que o servidor ainda não aceita e continua guardado.");
    expect(describeResend({ ...base, unsupported: 2 })).toBe("2 registros são de um tipo que o servidor ainda não aceita e continuam guardados.");
  });

  it("avisa do item que ficou com problema e saiu do caminho da fila", () => {
    expect(describeResend({ ...base, problems: 1 })).toBe("1 envio parou de ser enviado e continua guardado neste aparelho; veja em Ver envios e avise o escritório.");
    expect(describeResend({ ...base, problems: 2 })).toBe("2 envios pararam de ser enviados e continuam guardados neste aparelho; veja em Ver envios e avise o escritório.");
  });

  it("explica que o restante ficou guardado quando o envio parou", () => {
    expect(describeResend({ ...base, sent: 1, stopped: true, message: "Sem conexão." })).toBe("1 envio concluído. Sem conexão. O restante continua guardado.");
  });

  it("devolve texto vazio quando não havia nada a relatar", () => {
    expect(describeResend(base)).toBe("");
  });
});

describe("startAutoSend (envio automático com o app aberto)", () => {
  afterEach(() => { vi.useRealTimers(); });

  function setup(online = true) {
    const listeners = new Set<() => void>();
    const doc = {
      visibilityState: "visible" as DocumentVisibilityState,
      addEventListener: (_type: string, listener: () => void) => { listeners.add(listener); },
      removeEventListener: (_type: string, listener: () => void) => { listeners.delete(listener); },
    };
    const sent: SendTrigger[] = [];
    const env = { online, doc, sent };
    const stop = startAutoSend({ send: (trigger) => sent.push(trigger), isOnline: () => env.online, document: doc });
    const toggleVisibility = (state: DocumentVisibilityState) => { doc.visibilityState = state; [...listeners].forEach((listener) => listener()); };
    return { env, stop, toggleVisibility, listeners };
  }

  it("tenta a cada 60 segundos enquanto o app está aberto e há rede", () => {
    vi.useFakeTimers();
    const { env } = setup();
    vi.advanceTimersByTime(SEND_INTERVAL_MS - 1);
    expect(env.sent).toEqual([]);
    vi.advanceTimersByTime(1);
    vi.advanceTimersByTime(SEND_INTERVAL_MS);
    expect(env.sent).toEqual(["interval", "interval"]);
  });

  it("sem rede não tenta, nem pelo relógio nem ao voltar a ficar visível", () => {
    vi.useFakeTimers();
    const { env, toggleVisibility } = setup(false);
    vi.advanceTimersByTime(SEND_INTERVAL_MS * 2);
    toggleVisibility("visible");
    expect(env.sent).toEqual([]);
  });

  it("tenta ao voltar a ficar visível, e não ao esconder o app", () => {
    vi.useFakeTimers();
    const { env, toggleVisibility } = setup();
    toggleVisibility("hidden");
    expect(env.sent).toEqual([]);
    toggleVisibility("visible");
    expect(env.sent).toEqual(["visible"]);
  });

  it("parar de verdade: sem ouvinte e sem relógio", () => {
    vi.useFakeTimers();
    const { env, stop, toggleVisibility, listeners } = setup();
    stop();
    expect(listeners.size).toBe(0);
    toggleVisibility("visible");
    vi.advanceTimersByTime(SEND_INTERVAL_MS * 3);
    expect(env.sent).toEqual([]);
  });
});
