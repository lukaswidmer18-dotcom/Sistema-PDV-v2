import { beforeEach, describe, expect, it } from "vitest";
import { ApiError } from "../../src/api-client";
import { QUEUE_FORMAT_VERSION, countToSend } from "../../src/offline-queue";
import { MemoryQueueStorage, OfflineQueue } from "../../src/offline-queue-store";
import { pendingItems } from "../../src/offline-queue-view";
import { SendGate, sendQueue, type RequestFn } from "../../src/queue-sender";
import { decideUpdate, watchForUpdate } from "../../src/app-update";
import { createWorld, makeJpeg, sha256, type TestWorld } from "../photo-fixture";
import { contract, pendingFeature } from "./contract";

const U1 = "11111111-1111-4111-8111-111111111111";
const U3 = "33333333-3333-4333-8333-333333333333";
const open = (storage: MemoryQueueStorage) => new OfflineQueue({ storage, userId: "promotor-1" });
const validity = (clientId: string) => ({ id: clientId, visitId: "v1", kind: "form-record" as const, label: "Validade · Leite 1 L", payload: { kind: "validity", clientId } });

/** Um ciclo de envio como o app faz (o toque em "Enviar agora", sem espera): manda a fila pelo lote e relê o que ficou. */
async function resend(queue: OfflineQueue, request: RequestFn) {
  const summary = await sendQueue("manual", { queue, request, gate: new SendGate() });
  return { summary, records: (await queue.load()).records };
}

/** O servidor de mentira responde o lote com o mesmo resultado para todos os registros. */
const batchAnswering = (answer: { outcome: string; code?: string; message?: string }, sent: string[] = []) => (async (_url: string, init?: RequestInit) => {
  const { records } = JSON.parse(String(init?.body)) as { records: { id: string }[] };
  sent.push(...records.map((record) => record.id));
  return { results: records.map((record) => ({ id: record.id, ...answer })) };
}) as RequestFn;

contract("e", "a fila offline nunca descarta registro", () => {
  it("registro que o servidor recusa por erro passageiro continua na fila e é reenviado", async () => {
    const queue = open(new MemoryQueueStorage());
    await queue.add(validity(U1));
    const failures = [
      new TypeError("Failed to fetch"),
      new ApiError("Sem conexão. Seus dados continuam na tela; tente de novo.", { kind: "network" }),
      new ApiError("O servidor não respondeu", { kind: "server", status: 503 }),
      new ApiError("Demorou demais", { kind: "timeout" }),
    ];
    for (const failure of failures) {
      const { records } = await resend(queue, (async () => { throw failure; }) as RequestFn);
      expect(records.map((record) => [record.id, record.state])).toEqual([[U1, "saved"]]);
    }
    const sentIds: string[] = [];
    const { records } = await resend(queue, batchAnswering({ outcome: "accepted" }, sentIds));
    expect(sentIds).toEqual([U1]);
    expect(records).toEqual([]);
  });

  it("registro recusado em definitivo fica visível para o Promotor, nunca some em silêncio", async () => {
    const queue = open(new MemoryQueueStorage());
    await queue.add(validity(U1));
    const reason = "Preencha o Lote do Produto.";
    const { records } = await resend(queue, batchAnswering({ outcome: "refused", code: "invalid_record", message: reason }));
    expect(records.map((record) => [record.id, record.state, record.error])).toEqual([[U1, "rejected", reason]]);
    expect(countToSend(records)).toBe(1);
    expect(pendingItems(records)).toEqual([expect.objectContaining({ id: U1, rejected: true, error: reason })]);
  });

  it("fechar e reabrir o app não perde registro da fila, nem a ordem", async () => {
    const storage = new MemoryQueueStorage();
    const session = open(storage);
    const ids = [(await session.add(validity(U1))).id, (await session.add({ visitId: "v1", kind: "finish", label: "Encerramento", payload: {} })).id, (await session.add(validity(U3))).id];
    await session.update(U3, { state: "rejected", error: "Visita já encerrada" });

    // O app fecha: tudo o que existia na memória some; só o armazenamento durável sobra.
    const reopened = await open(storage).load();
    expect(reopened.corrupt).toEqual([]);
    expect(reopened.records.map((record) => record.id)).toEqual(ids);
    expect(reopened.records.map((record) => record.state)).toEqual(["saved", "saved", "rejected"]);
    expect(countToSend(reopened.records)).toBe(3);
  });

  it("atualizar o app converte a fila para o formato novo sem perder registro, sem mudar a ordem e sem recarregar sozinho", async () => {
    const storage = new MemoryQueueStorage();
    const session = open(storage);
    const ids = [(await session.add(validity(U1))).id, (await session.add({ visitId: "v1", kind: "finish", label: "Encerramento", payload: {} })).id, (await session.add(validity(U3))).id];
    await session.update(U3, { state: "rejected", error: "Visita já encerrada" });
    // A fila como o app anterior a deixou: tudo no formato 1.
    for (const record of (await session.load()).records) await storage.put({ ...record, formatVersion: 1 });

    // O app novo abre: converte antes de usar. A atualização do service worker e a limpeza do cache não passam por aqui: a fila vive no IndexedDB.
    const updated = open(storage);
    expect(await updated.upgradeFormats()).toEqual({ upgraded: 3, failed: 0 });
    const after = await updated.load();
    expect(after.corrupt).toEqual([]);
    expect(after.records.map((record) => record.id)).toEqual(ids);
    expect(after.records.map((record) => record.state)).toEqual(["saved", "saved", "rejected"]);
    expect(after.records.every((record) => record.formatVersion === QUEUE_FORMAT_VERSION)).toBe(true);
    expect(countToSend(after.records)).toBe(3);
  });

  it("o app novo só recarrega com a fila vazia ou com a confirmação do Promotor", () => {
    expect(decideUpdate({ pending: 0 })).toBe("reload");
    for (const pending of [1, 7, Number.NaN, -1]) expect(decideUpdate({ pending })).toBe("confirm");
    // Detectar a versão nova só avisa (o app mostra o botão "Atualizar agora"): quem recarrega é a pessoa.
    let warned = 0;
    const listeners: Array<() => void> = [];
    watchForUpdate({ hasController: () => true, onControllerChange: (listener) => { listeners.push(listener); return () => undefined; } }, () => { warned += 1; });
    listeners.forEach((listener) => listener());
    expect(warned).toBe(1);
  });

  it("sessão vencida: nada é apagado e nenhum token ou cookie entra na fila", async () => {
    const storage = new MemoryQueueStorage();
    const queue = open(storage);
    await queue.add(validity(U1));
    await queue.add({ visitId: "v1", kind: "finish", label: "Encerramento", payload: {} });
    const expired = (async () => { throw new ApiError("Sua sessão expirou.", { status: 401, kind: "auth" }); }) as RequestFn;
    expect(await sendQueue("manual", { queue, request: expired, gate: new SendGate() })).toMatchObject({ stopped: true, stopReason: "session" });
    expect((await queue.load()).records).toHaveLength(2);
    const stored = JSON.stringify(await storage.getAll("promotor-1"));
    expect(stored).not.toMatch(/token|cookie|authorization|session/i);
  });
});

contract("e", "o servidor recebe a fila sem duplicar, sem cruzar Empresas e sem perder recusa", () => {
  let world: TestWorld;
  beforeEach(async () => {
    world = await createWorld();
    world.sqlite.exec(`INSERT INTO products(id,company_id,name,brand,sku) VALUES ('prod-1','c1','Leite 1 L','Marca','SKU1');
      INSERT INTO product_pdvs(product_id,pdv_id) VALUES ('prod-1','${world.pdvId}')`);
  });
  const entry = (visitId: string, kind: string, payload: Record<string, unknown>, id = crypto.randomUUID()) =>
    ({ id, kind, visitId, formatVersion: 1, rawAt: "2026-12-20T12:00:00.000Z", correctedAt: null, payload });
  const send = async (user: string, records: ReturnType<typeof entry>[]) => (await world.json<{ results: Array<{ id: string; outcome: string }> }>(await world.request(user, "POST", "/queue/batch", { records }))).results;
  const rows = (sql: string) => (world.sqlite.prepare(sql).get() as { n: number }).n;
  const validity = { kind: "validity", productId: "prod-1", expirationDate: "2027-01-10", quantity: 3, extras: {} };

  it("reenviar o mesmo UUID pelo lote não cria linha nem evento novo, e vale para formulário e encerramento", async () => {
    const visit = await world.startVisit("p1");
    // A fachada abre e fecha a Visita: sem ela o encerramento é recusado.
    expect((await world.upload("p1", visit.id, { kind: "facade" })).ok).toBe(true);
    const batch = [entry(visit.id, "form-record", validity), entry(visit.id, "finish", { boxesGenerated: 1, noProductsFound: false })];
    expect((await send("p1", batch)).map((result) => result.outcome)).toEqual(["accepted", "accepted"]);
    const events = rows("SELECT COUNT(*) AS n FROM visit_events");
    expect((await send("p1", batch)).map((result) => result.outcome)).toEqual(["duplicate", "duplicate"]);
    expect(rows("SELECT COUNT(*) AS n FROM visit_validities")).toBe(1);
    expect(rows("SELECT COUNT(*) AS n FROM visit_events")).toBe(events);
  });

  it("a Empresa A não escreve na Empresa B pelo lote: a Empresa vem da sessão, nunca do registro", async () => {
    const mine = await world.startVisit("p1");
    const poisoned = entry(mine.id, "form-record", { ...validity, companyId: "c1" });
    expect((await send("p3", [poisoned]))[0]).toMatchObject({ outcome: "refused" });
    expect(rows("SELECT COUNT(*) AS n FROM visit_validities")).toBe(0);
    expect(rows("SELECT COUNT(*) AS n FROM queue_refusals WHERE company_id='c2'")).toBe(1);
    expect(rows("SELECT COUNT(*) AS n FROM queue_refusals WHERE company_id='c1'")).toBe(0);
  });

  it("recusa definitiva nunca some sem cópia: o servidor guarda o registro com o motivo para o Admin", async () => {
    const visit = await world.startVisit("p1");
    const refused = entry(visit.id, "form-record", { ...validity, productId: "nao-vinculado" });
    expect((await send("p1", [refused]))[0]).toMatchObject({ outcome: "refused" });
    const listed = await world.json<{ items: Array<{ id: string; reason: string; record: { payload: { productId: string } } }> }>(await world.request("a1", "GET", "/queue/refusals"));
    expect(listed.items).toEqual([expect.objectContaining({ id: refused.id, reason: expect.stringMatching(/.+/), record: expect.objectContaining({ payload: expect.objectContaining({ productId: "nao-vinculado" }) }) })]);
  });
});

contract("e", "o ciclo de envio do app contra o servidor: esvazia, não duplica e não trava no recusado", () => {
  let world: TestWorld;
  beforeEach(async () => {
    world = await createWorld();
    world.sqlite.exec(`INSERT INTO products(id,company_id,name,brand,sku) VALUES ('prod-1','c1','Leite 1 L','Marca','SKU1');
      INSERT INTO product_pdvs(product_id,pdv_id) VALUES ('prod-1','${world.pdvId}')`);
  });
  const rows = (sql: string) => (world.sqlite.prepare(sql).get() as { n: number }).n;
  const validity = { kind: "validity", productId: "prod-1", expirationDate: "2027-01-10", quantity: 3, extras: {} };
  const BYTES_ROUTE = /^\/api\/visits\/([^/]+)\/photos\/([^/]+)\/bytes$/;
  /**
   * O app falando com o Worker de verdade. Com `loseResponse` o servidor processa e a resposta nunca chega (rede caiu no meio); com
   * `noSignal` a chamada nem chega ao servidor. `only` limita os dois às chamadas cujo endereço casa (por exemplo, só os bytes das fotos).
   */
  const viaServer = (user: string, loseResponse = false, only: RegExp = /./, noSignal = false): RequestFn => (async (url: string, init?: RequestInit) => {
    if (noSignal && only.test(url)) throw new TypeError("Failed to fetch");
    const bytesRoute = BYTES_ROUTE.exec(url);
    const response = bytesRoute
      ? await world.putBytes(user, bytesRoute[1], bytesRoute[2], new Uint8Array(init?.body as ArrayBuffer), { "content-type": new Headers(init?.headers).get("content-type") ?? "" })
      : await world.request(user, String(init?.method ?? "GET"), url.replace(/^\/api/, ""), init?.body ? JSON.parse(String(init.body)) : undefined);
    if (loseResponse && only.test(url)) throw new ApiError("Sem conexão", { kind: "network" });
    const body = await response.json().catch(() => ({})) as Record<string, unknown>;
    if (!response.ok) throw new ApiError(String(body.error ?? "Erro"), { status: response.status, kind: response.status === 401 ? "auth" : response.status >= 500 ? "server" : "client", payload: body });
    return body;
  }) as RequestFn;

  it("registros feitos sem sinal chegam sozinhos quando o sinal volta; repetir depois de perder a resposta não duplica", async () => {
    const visit = await world.startVisit("p1");
    // A fachada abre e fecha a Visita: sem ela o encerramento é recusado.
    expect((await world.upload("p1", visit.id, { kind: "facade" })).ok).toBe(true);
    const queue = open(new MemoryQueueStorage());
    await queue.add({ visitId: visit.id, kind: "form-record", label: "Validade · Leite 1 L", payload: validity });
    await queue.add({ visitId: visit.id, kind: "finish", label: "Encerramento", payload: { boxesGenerated: 1, noProductsFound: false } });

    // O Worker recebe e grava, mas a resposta se perde: o app não sabe e mantém tudo na fila.
    expect(await sendQueue("manual", { queue, request: viaServer("p1", true), gate: new SendGate() })).toMatchObject({ stopped: true, stopReason: "network" });
    expect((await queue.load()).records).toHaveLength(2);
    const events = rows("SELECT COUNT(*) AS n FROM visit_events");

    // O sinal volta: o mesmo UUID volta como duplicado, a fila esvazia e nada é gravado de novo.
    const summary = await sendQueue("online", { queue, request: viaServer("p1"), gate: new SendGate() });
    expect(summary).toMatchObject({ sent: 0, already: 2, rejected: 0, stopped: false });
    expect((await queue.load()).records).toEqual([]);
    expect(rows("SELECT COUNT(*) AS n FROM visit_validities")).toBe(1);
    expect(rows("SELECT COUNT(*) AS n FROM visit_events")).toBe(events);
  });

  describe("foto em duas etapas: o registro vai no lote, os bytes sobem depois", () => {
    const BYTES = /\/bytes$/;
    const photoStates = () => (world.sqlite.prepare("SELECT upload_state AS state FROM visit_photos ORDER BY rowid").all() as Array<{ state: string }>).map((row) => row.state);
    const visitStatus = (visitId: string) => (world.sqlite.prepare("SELECT status FROM visits WHERE id=?").get(visitId) as { status: string }).status;
    const addPhoto = async (queue: OfflineQueue, visitId: string) => {
      const bytes = makeJpeg(4096, 7);
      const id = crypto.randomUUID();
      const payload = { photoKind: "facade", checklistItemId: null, sha256: sha256(bytes), byteSize: bytes.length, capturedAtClient: new Date().toISOString() };
      await queue.add({ id, visitId, kind: "photo", label: "Foto · Fachada", payload, blob: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer });
      return { id, bytes };
    };

    it("sem sinal para os bytes: a Visita encerra com a foto a chegar e, quando o sinal volta, os bytes chegam e o servidor confere o hash", async () => {
      const visit = await world.startVisit("p1");
      const queue = open(new MemoryQueueStorage());
      const photo = await addPhoto(queue, visit.id);
      await queue.add({ visitId: visit.id, kind: "finish", label: "Encerramento", payload: { boxesGenerated: 0, noProductsFound: true } });

      const first = await sendQueue("manual", { queue, request: viaServer("p1", false, BYTES, true), gate: new SendGate() });
      expect(first).toMatchObject({ sent: 1, stopped: true, stopReason: "network" });
      expect(visitStatus(visit.id)).toBe("COMPLETED");
      expect(photoStates()).toEqual(["WAITING"]);
      expect((await queue.load()).records).toEqual([expect.objectContaining({ id: photo.id, registered: true, state: "saved" })]);

      const second = await sendQueue("online", { queue, request: viaServer("p1"), gate: new SendGate() });
      expect(second).toMatchObject({ sent: 1, already: 0, rejected: 0, stopped: false });
      expect(photoStates()).toEqual(["RECEIVED"]);
      expect((await queue.load()).records).toEqual([]);
      const stored = await world.putBytes("p1", visit.id, photo.id, photo.bytes);
      expect((await stored.json() as { replay: boolean }).replay).toBe(true);
    });

    it("a resposta dos bytes se perde: repetir não duplica a foto e a fila esvazia", async () => {
      const visit = await world.startVisit("p1");
      const queue = open(new MemoryQueueStorage());
      await addPhoto(queue, visit.id);
      expect(await sendQueue("manual", { queue, request: viaServer("p1", true, BYTES), gate: new SendGate() })).toMatchObject({ stopped: true, stopReason: "network" });
      expect(photoStates()).toEqual(["RECEIVED"]);
      expect((await queue.load()).records).toHaveLength(1);
      expect(await sendQueue("online", { queue, request: viaServer("p1"), gate: new SendGate() })).toMatchObject({ sent: 0, already: 1, stopped: false });
      expect(photoStates()).toEqual(["RECEIVED"]);
      expect((await queue.load()).records).toEqual([]);
    });

    it("descartar a foto já registrada (bytes ainda no aparelho) pede a remoção ao servidor, e os bytes nunca sobem", async () => {
      const visit = await world.startVisit("p1");
      const queue = open(new MemoryQueueStorage());
      const photo = await addPhoto(queue, visit.id);
      await sendQueue("manual", { queue, request: viaServer("p1", false, BYTES, true), gate: new SendGate() });
      expect(photoStates()).toEqual(["WAITING"]);

      await queue.discard(photo.id);
      expect(await sendQueue("manual", { queue, request: viaServer("p1"), gate: new SendGate() })).toMatchObject({ sent: 1, stopped: false });
      const active = world.sqlite.prepare("SELECT COUNT(*) AS n FROM visit_photos WHERE upload_state IN ('WAITING','RECEIVED')").get() as { n: number };
      expect(active.n).toBe(0);
      expect(photoStates()).not.toContain("RECEIVED");
      expect((await queue.load()).records).toEqual([]);
    });

    it("o registro chegou e a resposta do lote se perdeu: descartar a foto ainda assim tira a foto do servidor, e a fachada refeita é aceita", async () => {
      const visit = await world.startVisit("p1");
      const queue = open(new MemoryQueueStorage());
      const lost = await addPhoto(queue, visit.id);
      expect(await sendQueue("manual", { queue, request: viaServer("p1", true, /queue\/batch/), gate: new SendGate() })).toMatchObject({ stopped: true, stopReason: "network" });
      // O servidor guarda a foto como WAITING; o aparelho não sabe e ainda a tem como salva, sem a marca de registrada.
      expect(photoStates()).toEqual(["WAITING"]);
      expect((await queue.load()).records).toEqual([expect.objectContaining({ id: lost.id, state: "saved" })]);

      await queue.discard(lost.id);
      const retaken = await addPhoto(queue, visit.id);
      const summary = await sendQueue("online", { queue, request: viaServer("p1"), gate: new SendGate() });
      expect(summary).toMatchObject({ rejected: 0, stopped: false });
      const active = world.sqlite.prepare("SELECT client_id AS clientId, upload_state AS state FROM visit_photos WHERE upload_state IN ('WAITING','RECEIVED')").all() as Array<{ clientId: string; state: string }>;
      expect(active).toEqual([{ clientId: retaken.id, state: "RECEIVED" }]);
      expect((await queue.load()).records).toEqual([]);
    });
  });

  it("um registro recusado no meio fica visível com o motivo e os outros seguem, com a cópia guardada para o Admin", async () => {
    const visit = await world.startVisit("p1");
    // A fachada abre e fecha a Visita: sem ela o encerramento é recusado.
    expect((await world.upload("p1", visit.id, { kind: "facade" })).ok).toBe(true);
    const queue = open(new MemoryQueueStorage());
    await queue.add({ visitId: visit.id, kind: "form-record", label: "Validade · Leite 1 L", payload: validity });
    const bad = await queue.add({ visitId: visit.id, kind: "form-record", label: "Validade · Produto de outro PDV", payload: { ...validity, productId: "nao-vinculado" } });
    await queue.add({ visitId: visit.id, kind: "finish", label: "Encerramento", payload: { boxesGenerated: 1, noProductsFound: false } });

    const summary = await sendQueue("manual", { queue, request: viaServer("p1"), gate: new SendGate() });
    const { records } = await queue.load();
    expect(summary).toMatchObject({ sent: 2, rejected: 1, stopped: false });
    expect(records.map((record) => [record.id, record.state])).toEqual([[bad.id, "rejected"]]);
    expect(records[0].error).toMatch(/.+/);
    expect(pendingItems(records)).toEqual([expect.objectContaining({ id: bad.id, rejected: true })]);
    expect(rows("SELECT COUNT(*) AS n FROM queue_refusals WHERE company_id='c1'")).toBe(1);
  });

  it("sessão vencida pausa a fila inteira sem apagar nada; com a sessão de volta tudo sai", async () => {
    const visit = await world.startVisit("p1");
    const queue = open(new MemoryQueueStorage());
    await queue.add({ visitId: visit.id, kind: "form-record", label: "Validade · Leite 1 L", payload: validity });
    const gate = new SendGate();
    expect(await sendQueue("manual", { queue, request: viaServer("ninguem"), gate })).toMatchObject({ stopped: true, stopReason: "session" });
    expect((await queue.load()).records).toHaveLength(1);
    expect(await sendQueue("interval", { queue, request: viaServer("p1"), gate })).toBeNull();
    expect(await sendQueue("manual", { queue, request: viaServer("p1"), gate })).toMatchObject({ sent: 1, stopped: false });
    expect((await queue.load()).records).toEqual([]);
  });
});
