import { expect, it } from "vitest";
import { ApiError } from "../../src/api-client";
import { countToSend } from "../../src/offline-queue";
import { MemoryQueueStorage, OfflineQueue } from "../../src/offline-queue-store";
import { diffResend, pendingItems } from "../../src/offline-queue-view";
import { resendAll, type RequestFn } from "../../src/pending-sync";
import { contract, pendingFeature } from "./contract";

const open = (storage: MemoryQueueStorage) => new OfflineQueue({ storage, userId: "promotor-1" });
const validity = (clientId: string) => ({ id: clientId, visitId: "v1", kind: "form-record" as const, label: "Validade · Leite 1 L", payload: { kind: "validity", clientId } });

/** Um reenvio como o app faz: envia a fila, devolve o resultado para o disco e relê o que ficou. */
async function resend(queue: OfflineQueue, request: RequestFn) {
  const before = pendingItems((await queue.load()).records);
  const summary = await resendAll(before, request);
  const changes = diffResend(before, summary.items);
  for (const id of changes.remove) await queue.remove(id);
  for (const change of changes.update) await queue.update(change.id, { state: change.state, attempts: change.attempts, error: change.error });
  return { summary, records: (await queue.load()).records };
}

contract("e", "a fila offline nunca descarta registro", () => {
  it("registro que o servidor recusa por erro passageiro continua na fila e é reenviado", async () => {
    const queue = open(new MemoryQueueStorage());
    await queue.add(validity("uuid-1"));
    const failures = [
      new TypeError("Failed to fetch"),
      new ApiError("Sem conexão. Seus dados continuam na tela; tente de novo.", { kind: "network" }),
      new ApiError("O servidor não respondeu", { kind: "server", status: 503 }),
      new ApiError("Demorou demais", { kind: "timeout" }),
    ];
    for (const failure of failures) {
      const { records } = await resend(queue, (async () => { throw failure; }) as RequestFn);
      expect(records.map((record) => [record.id, record.state])).toEqual([["uuid-1", "saved"]]);
    }
    const sentIds: string[] = [];
    const { records } = await resend(queue, (async (_url: string, init?: RequestInit) => { sentIds.push(JSON.parse(String(init?.body)).clientId); return {}; }) as RequestFn);
    expect(sentIds).toEqual(["uuid-1"]);
    expect(records).toEqual([]);
  });

  it("registro recusado em definitivo fica visível para o Promotor, nunca some em silêncio", async () => {
    const queue = open(new MemoryQueueStorage());
    await queue.add(validity("uuid-1"));
    const reason = "Preencha o Lote do Produto.";
    const { records } = await resend(queue, (async () => { throw new ApiError(reason, { kind: "client", status: 422 }); }) as RequestFn);
    expect(records.map((record) => [record.id, record.state, record.error])).toEqual([["uuid-1", "rejected", reason]]);
    expect(countToSend(records)).toBe(1);
    expect(pendingItems(records)).toEqual([expect.objectContaining({ id: "uuid-1", rejected: true, error: reason })]);
  });

  it("fechar e reabrir o app não perde registro da fila, nem a ordem", async () => {
    const storage = new MemoryQueueStorage();
    const session = open(storage);
    const ids = [(await session.add(validity("uuid-1"))).id, (await session.add({ visitId: "v1", kind: "finish", label: "Encerramento", payload: {} })).id, (await session.add(validity("uuid-3"))).id];
    await session.update("uuid-3", { state: "rejected", error: "Visita já encerrada" });

    // O app fecha: tudo o que existia na memória some; só o armazenamento durável sobra.
    const reopened = await open(storage).load();
    expect(reopened.corrupt).toEqual([]);
    expect(reopened.records.map((record) => record.id)).toEqual(ids);
    expect(reopened.records.map((record) => record.state)).toEqual(["saved", "saved", "rejected"]);
    expect(countToSend(reopened.records)).toBe(3);
  });

  pendingFeature("atualizar o app (nova versão do service worker, cache limpo) não perde registro da fila", {
    criterion: "com registros na fila, trocar a versão do service worker e limpar o cache do app mantém todos eles, na mesma ordem, e o app só recarrega com a fila vazia ou com a confirmação do Promotor",
    dependsOn: "fila-offline/04 (sessão, pacote e atualização sem perder a fila)",
  });
});
