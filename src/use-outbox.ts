import { useCallback, useEffect, useRef, useState } from "react";
import { requestJson } from "./api-client";
import { resendAll, type ResendSummary } from "./pending-sync";
import { browserStorage, readOutbox, removePending, upsertPending, writeOutbox, type PendingItem } from "./promoter-drafts";

export type Outbox = {
  items: PendingItem[];
  count: number;
  resending: boolean;
  /** Guarda um envio que não chegou ao servidor. Devolve false se o aparelho não conseguiu gravá-lo. */
  enqueue: (item: PendingItem) => boolean;
  discard: (id: string) => void;
  /** Tenta enviar tudo em ordem; devolve null se já havia um reenvio em andamento. */
  resend: () => Promise<ResendSummary | null>;
};

/** Caixa de saída do Promotor, guardada no aparelho por usuário (sobrevive a recarga e a sessão vencida). */
export function useOutbox(userId: string): Outbox {
  const [items, setItems] = useState<PendingItem[]>(() => readOutbox(browserStorage(), userId));
  const [resending, setResending] = useState(false);
  const itemsRef = useRef(items);
  const resendingRef = useRef(false);

  useEffect(() => {
    const loaded = readOutbox(browserStorage(), userId);
    itemsRef.current = loaded;
    setItems(loaded);
  }, [userId]);

  const commit = useCallback((next: PendingItem[]) => {
    itemsRef.current = next;
    setItems(next);
    return writeOutbox(browserStorage(), userId, next);
  }, [userId]);

  const enqueue = useCallback((item: PendingItem) => commit(upsertPending(itemsRef.current, item)), [commit]);
  const discard = useCallback((id: string) => { commit(removePending(itemsRef.current, id)); }, [commit]);

  const resend = useCallback(async () => {
    if (resendingRef.current || itemsRef.current.length === 0) return null;
    resendingRef.current = true;
    setResending(true);
    try {
      const snapshot = itemsRef.current;
      const summary = await resendAll(snapshot, requestJson);
      const snapshotIds = new Set(snapshot.map((item) => item.id));
      const currentIds = new Set(itemsRef.current.map((item) => item.id));
      // Mantém o que entrou ou saiu enquanto o reenvio rodava.
      commit([...summary.items.filter((item) => currentIds.has(item.id)), ...itemsRef.current.filter((item) => !snapshotIds.has(item.id))]);
      return summary;
    } finally {
      resendingRef.current = false;
      setResending(false);
    }
  }, [commit]);

  return { items, count: items.length, resending, enqueue, discard, resend };
}
