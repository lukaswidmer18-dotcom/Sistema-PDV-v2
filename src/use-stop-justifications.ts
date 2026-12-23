import { useCallback, useEffect, useMemo, useState } from "react";
import { requestJson } from "./app-helpers";
import { errorMessage } from "./api-client";
import type { Justification } from "./stop-justification";

export const justificationKey = (routeDate: string, pdvId: string): string => `${routeDate}|${pdvId}`;

/** As Justificativas do próprio Promotor e o envio de uma nova. Só com internet nesta fase: sem rede o app não lê nem envia. */
export function useStopJustifications(online: boolean) {
  const [items, setItems] = useState<Justification[]>([]);
  const reload = useCallback(async () => {
    try {
      const data = await requestJson<{ justifications: Justification[] }>("/api/justifications/mine");
      setItems(data.justifications);
    } catch {
      // Sem a lista o app só deixa de mostrar o estado; enviar uma nova continua possível e o servidor recusa a repetida.
    }
  }, []);
  useEffect(() => {
    if (online) void reload();
  }, [online, reload]);
  const byKey = useMemo(() => new Map(items.map((item) => [justificationKey(item.routeDate, item.pdvId), item])), [items]);
  /** Devolve a mensagem de erro para mostrar na janela, ou `null` quando enviou. */
  const send = useCallback(async (pdvId: string, routeDate: string, text: string): Promise<string | null> => {
    try {
      const data = await requestJson<{ justification: Justification }>("/api/justifications", { method: "POST", body: JSON.stringify({ pdvId, routeDate, text }) });
      setItems((current) => [data.justification, ...current.filter((item) => item.id !== data.justification.id)]);
      return null;
    } catch (e) {
      return errorMessage(e, "Não foi possível enviar a Justificativa");
    }
  }, []);
  return { justifications: items, byKey, send, reload };
}
