import { useCallback, useEffect, useRef, useState } from "react";
import { requestJson } from "./api-client";
import type { Screen } from "./app-types";
import type { PendingSummary } from "./pending-domain";

const CACHE_MS = 60_000;

/** Total da bolinha do menu, relido ao trocar de tela no máximo uma vez por minuto. A própria página Pendências o atualiza. */
export function usePendingTotal(enabled: boolean, screen: Screen): { total: number; setTotal: (total: number) => void } {
  const [total, setTotal] = useState(0);
  const readAt = useRef(0);
  const update = useCallback((next: number) => { readAt.current = Date.now(); setTotal(next); }, []);

  useEffect(() => {
    if (!enabled || screen === "Pendências" || Date.now() - readAt.current < CACHE_MS) return;
    readAt.current = Date.now();
    requestJson<PendingSummary>("/api/pending")
      .then((summary) => setTotal(summary.total))
      // A bolinha é só um lembrete: na falha fica o número anterior e a próxima troca de tela tenta de novo. O erro aparece na página.
      .catch(() => { readAt.current = 0; });
  }, [enabled, screen]);

  return { total, setTotal: update };
}
