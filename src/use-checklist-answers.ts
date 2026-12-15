/**
 * Resposta de itens do Checklist no aparelho do Promotor (ticket 02 de checklist-tipos-de-item).
 * Com sinal, a resposta vai direto ao servidor; sem sinal ou com sessão vencida, fica na caixa de saída do aparelho
 * (a mesma dos registros de formulário) e sai depois, uma vez só: o identificador do envio impede duplicar.
 */
import { useCallback, useState } from "react";
import { ApiError, errorMessage, isRetryableLater, requestJson } from "./api-client";
import { checklistAnswerPendingId } from "./promoter-drafts";
import type { Outbox } from "./use-outbox";

type AnswerTarget = { id: string; label: string };

type Args = {
  visitId: string;
  online: boolean;
  outbox: Outbox;
  /** Mostra a resposta confirmada na tela sem esperar a recarga. */
  applyAnswer: (itemId: string, value: unknown) => void;
  reload: () => Promise<void>;
};

export type ChecklistAnswers = {
  busyItems: ReadonlySet<string>;
  errors: Readonly<Record<string, string>>;
  /** Devolve true quando a resposta foi enviada ou guardada no aparelho; false quando foi recusada ou não coube. */
  submit: (item: AnswerTarget, value: unknown) => Promise<boolean>;
};

const KEEP_FAILED = "Não foi possível guardar a resposta neste aparelho. Mantenha esta tela aberta e responda de novo.";

export function useChecklistAnswers({ visitId, online, outbox, applyAnswer, reload }: Args): ChecklistAnswers {
  const [busyItems, setBusyItems] = useState<ReadonlySet<string>>(new Set());
  const [errors, setErrors] = useState<Record<string, string>>({});

  const setBusy = useCallback((itemId: string, busy: boolean) => setBusyItems((current) => {
    const next = new Set(current);
    if (busy) next.add(itemId); else next.delete(itemId);
    return next;
  }), []);
  const setError = useCallback((itemId: string, message: string) => setErrors((current) => {
    if (!message) { const { [itemId]: _removed, ...rest } = current; return rest; }
    return { ...current, [itemId]: message };
  }), []);

  const submit = useCallback(async (item: AnswerTarget, value: unknown): Promise<boolean> => {
    setBusy(item.id, true);
    setError(item.id, "");
    const pendingId = checklistAnswerPendingId(visitId, item.id);
    const payload = { itemId: item.id, answer: value, clientId: crypto.randomUUID() };
    const keepForLater = (cause: unknown): boolean => {
      const kept = outbox.enqueue({
        id: pendingId, kind: "checklist-answer", visitId, createdAt: new Date().toISOString(), attempts: 0,
        label: `Checklist · ${item.label}`, payload, ...(cause ? { error: errorMessage(cause, "") } : {}),
      });
      if (!kept) setError(item.id, KEEP_FAILED);
      return kept;
    };
    try {
      if (!online) return keepForLater(null);
      try {
        await requestJson(`/api/visits/${visitId}/checklist-answers`, { method: "POST", body: JSON.stringify(payload) });
      } catch (cause) {
        if (isRetryableLater(cause)) return keepForLater(cause);
        setError(item.id, errorMessage(cause, "Não foi possível enviar a resposta."));
        // Item desativado ou Visita encerrada: a tela precisa se atualizar para refletir o que o servidor diz.
        if (cause instanceof ApiError && (cause.status === 404 || cause.status === 422)) void reload().catch(() => undefined);
        return false;
      }
      // O servidor já tem esta resposta: uma versão mais antiga guardada para este item não vale mais.
      if (outbox.items.some((entry) => entry.id === pendingId)) outbox.discard(pendingId);
      applyAnswer(item.id, value);
      void reload().catch(() => undefined);
      return true;
    } finally {
      setBusy(item.id, false);
    }
  }, [visitId, online, outbox, applyAnswer, reload, setBusy, setError]);

  return { busyItems, errors, submit };
}
