import { useCallback, useEffect, useMemo, useState } from "react";
import { requestJson } from "./app-helpers";
import { errorMessage, isRetryableLater } from "./api-client";
import type { Justification } from "./stop-justification";
import type { EnqueueInput } from "./offline-queue-view";
import type { SendTrigger } from "./queue-sender";
import type { PendingItem } from "./promoter-drafts";

export const justificationKey = (routeDate: string, pdvId: string): string => `${routeDate}|${pdvId}`;

/** A Justificativa que o app mostra: a do servidor ou a guardada neste aparelho esperando o envio (`queued`). */
export type ShownJustification = Justification & { queued?: boolean };

/** O que o hook usa da fila do Promotor (`useOutbox`): a lista de itens, guardar um fato e disparar o envio. */
export type JustificationOutbox = {
  items: readonly PendingItem[];
  enqueue: (input: EnqueueInput) => Promise<boolean>;
  resend: (trigger?: SendTrigger) => Promise<unknown>;
};

const text = (value: unknown): string => (typeof value === "string" ? value : "");

/** Item da fila vira Justificativa "aguardando envio". Recusado ou com problema não entra: a parada volta a aceitar uma nova. */
export function justificationFromQueue(item: PendingItem): ShownJustification | null {
  if (item.kind !== "stop-justification" || item.rejected || item.problem) return null;
  const routeDate = text(item.payload.routeDate);
  const pdvId = text(item.payload.pdvId);
  if (!routeDate || !pdvId) return null;
  return { id: item.visitId, pdvId, routeDate, text: text(item.payload.text), state: "PENDING", createdAt: item.createdAt, decidedAt: null, decisionNote: null, queued: true };
}

/**
 * As Justificativas do próprio Promotor e o envio de uma nova. Com rede vai direto; sem rede, ou com a rede caindo no meio, o fato fica na fila
 * do aparelho com o mesmo UUID (`clientId`) e segue sozinho: reenviar nunca duplica.
 */
export function useStopJustifications(online: boolean, outbox: JustificationOutbox) {
  const [items, setItems] = useState<Justification[]>([]);
  const queued = useMemo(() => outbox.items.flatMap((item) => justificationFromQueue(item) ?? []), [outbox.items]);
  const reload = useCallback(async () => {
    try {
      const data = await requestJson<{ justifications: Justification[] }>("/api/justifications/mine");
      setItems(data.justifications);
    } catch {
      // Sem a lista o app só deixa de mostrar o estado; o que está na fila continua aparecendo e enviar uma nova segue possível.
    }
  }, []);
  // Recarrega ao ter rede e quando algo sai da fila (o envio confirmou): aí a Justificativa passa a vir do servidor.
  useEffect(() => {
    if (online) void reload();
  }, [online, reload, queued.length]);
  const byKey = useMemo(() => {
    const map = new Map<string, ShownJustification>(items.map((item) => [justificationKey(item.routeDate, item.pdvId), item]));
    for (const item of queued) if (!map.has(justificationKey(item.routeDate, item.pdvId))) map.set(justificationKey(item.routeDate, item.pdvId), item);
    return map;
  }, [items, queued]);

  /** Devolve a mensagem de erro para mostrar na janela, ou `null` quando enviou ou guardou na fila. */
  const send = useCallback(async (target: { pdvId: string; pdvName: string; routeDate: string }, body: string): Promise<string | null> => {
    const clientId = crypto.randomUUID();
    const payload = { pdvId: target.pdvId, routeDate: target.routeDate, text: body };
    if (online) {
      try {
        const data = await requestJson<{ justification: Justification }>("/api/justifications", { method: "POST", body: JSON.stringify({ ...payload, clientId }) });
        setItems((current) => [data.justification, ...current.filter((item) => item.id !== data.justification.id)]);
        return null;
      } catch (cause) {
        // Recusa do servidor (fora do prazo, já justificada) é resposta; só a rede caída ou a sessão vencida vão para a fila.
        if (!isRetryableLater(cause)) return errorMessage(cause, "Não foi possível enviar a Justificativa");
        return queue(clientId, target, payload, cause);
      }
    }
    return queue(clientId, target, payload, null);
  }, [online, outbox]);

  async function queue(clientId: string, target: { pdvName: string }, payload: Record<string, unknown>, cause: unknown): Promise<string | null> {
    const saved = await outbox.enqueue({
      kind: "stop-justification", visitId: clientId, payload, label: `Justificativa · ${target.pdvName}`,
      error: cause ? errorMessage(cause, "") : "Sem conexão",
    });
    if (!saved) return "Não foi possível guardar a Justificativa neste aparelho. Tente de novo.";
    // A rede caiu só no meio do envio e já voltou: não espera o ciclo de 60 s.
    if (online) void outbox.resend("manual");
    return null;
  }
  return { justifications: items, byKey, send, reload };
}
