import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { type ActionPhase, NO_POSITION_PREFIX } from "./promoter-types";
import { type PhotoGate } from "./visit-checklist";
import { browserStorage, clearFinishDraft, readFinishDraft } from "./promoter-drafts";
import { geoFailureMessage, type GeoResult, positionFields, readPositionResult } from "./geo-position";
import { requestJson } from "./app-helpers";
import { type Journey } from "./app-types";
import type { LunchState } from "./lunch";
import type { StartJustificationKind } from "./route-order";
import { ApiError, errorMessage, isNetworkFailure, isRetryableLater } from "./api-client";
import type { User } from "./app-types";
import type { PromoterData } from "./use-promoter-data";
import { finishedMessage, hasFactsToSendBeforeFinish, photosArriving } from "./offline-queue-view";
import { settleWithin } from "./offline-queue-migration";
import { previousDaysNotice } from "./package-age";
import { promoterToday } from "./promoter-logic";
import { journeyEndPendingNotice, storageNotice } from "./queue-status";

/** `onConsentRefused`: o servidor recusou por causa do Termo de ciência; o app relê o estado do termo para mostrar a tela certa. */
/** Quanto o início da Jornada espera o envio da pendência de dias anteriores antes de seguir sem ele. */
const EARLIER_DAYS_SEND_WAIT_MS = 10_000;

export function usePromoterFlow(user: User, data: PromoterData, onConsentRefused: () => void) {
  const {
    active,
    setNotice,
    setError,
    setJourney,
    setJourneyKnown,
    setLunch,
    locationEnabled,
    setTab,
    refreshJourney,
    journey,
    refreshQuietly,
    resendPending,
    online,
    journeyKnown,
    setVisits,
    setActive,
    outbox,
    formRecords,
  } = data;
  const [journeyPhase, setJourneyPhase] = useState<ActionPhase>(null);

  const [lunchBusy, setLunchBusy] = useState(false);

  const [visitError, setVisitError] = useState("");

  const [startingPdv, setStartingPdv] = useState<string | null>(null);

  const [visitPhase, setVisitPhase] = useState<ActionPhase>(null);

  // Visita que pede justificativa antes de começar, e por quê (fora da ordem ou fora da Rota).
  const [pending, setPending] = useState<{ pdvId: string; kind: StartJustificationKind } | null>(null);

  const [showIncomplete, setShowIncomplete] = useState(false);

  // PDV da Visita que o servidor acabou de confirmar como concluída: o cartão dele na Rota leva um carimbo, uma vez.
  const [stampedPdvId, setStampedPdvId] = useState<string | null>(null);
  const clearStamp = useCallback(() => setStampedPdvId(null), []);

  const [boxes, setBoxes] = useState("0");

  const [noProducts, setNoProducts] = useState(false);

  const [allAvailable, setAllAvailable] = useState(false);

  const busyRef = useRef(false);

  const [photoGate, setPhotoGate] = useState<PhotoGate>({ ready: false, missing: [] });

  useEffect(() => {
    const draft = active ? readFinishDraft(browserStorage(), user.id, active.id) : null;
    setBoxes(draft?.boxes || "0");
    setNoProducts(draft?.noProducts ?? false);
    setAllAvailable(draft?.allAvailable ?? false);
    setVisitError("");
  }, [active?.id]);

  /** Nova Visita, Jornada e encerramentos usam o mesmo cadeado: um toque duplo nunca vira duas gravações. */
  async function withLock(action: () => Promise<void>) {
    if (busyRef.current) return;
    busyRef.current = true;
    try {
      await action();
    } finally {
      busyRef.current = false;
    }
  }

  /** Com a chave "Localização" desligada o app nem pede a posição ao aparelho. */
  function readPosition(): Promise<GeoResult> {
    return locationEnabled ? readPositionResult() : Promise.resolve({ ok: false, reason: "disabled" });
  }

  /** Sem posição o aviso diz o que foi feito e por que a posição faltou; com posição o aviso some, a menos que `keepDone` (há mais a dizer: fotos a chegar). */
  function noPositionNotice(result: GeoResult, doneText: string, keepDone = false) {
    if (result.ok || result.reason === "disabled") setNotice(keepDone ? doneText : "");
    else setNotice(`${doneText} ${NO_POSITION_PREFIX} ${geoFailureMessage(result.reason)}`);
  }

  /** Pendência de dias anteriores: avisa quantos itens há e tenta enviá-los primeiro, sem bloquear o início da Jornada. */
  async function flushEarlierDays() {
    const info = data.packageInfo;
    if (!info) return;
    const earlier = await outbox.earlierDaysPending(promoterToday(info.timeZone, info.localDate), info.timeZone).catch(() => 0);
    if (earlier <= 0) return;
    setNotice(previousDaysNotice(earlier));
    // Sem prender o início da Jornada: se o envio demorar (fotos, rede lenta), a Jornada começa e o envio segue sozinho.
    await settleWithin(resendPending("manual").catch(() => undefined), EARLIER_DAYS_SEND_WAIT_MS, undefined);
  }

  async function startJourney() {
    await withLock(async () => {
      setError("");
      setNotice("");
      setJourneyPhase("reading");
      try {
        await flushEarlierDays();
        const position = await readPosition();
        setJourneyPhase("sending");
        const data = await requestJson<{ journey: Journey }>("/api/journeys", {
          method: "POST",
          body: JSON.stringify(positionFields(position)),
        });
        setJourney(data.journey);
        setJourneyKnown(true);
        setTab("Jornada");
        noPositionNotice(position, "Jornada iniciada.");
      } catch (cause) {
        setError(errorMessage(cause, "Não foi possível iniciar a Jornada"));
        if (cause instanceof ApiError && (cause.code === "consent_term_required" || cause.code === "consent_term_missing")) onConsentRefused();
        if (isNetworkFailure(cause)) void refreshJourney();
      } finally {
        setJourneyPhase(null);
      }
    });
  }

  async function finishJourney() {
    if (!journey) return;
    await withLock(async () => {
      setError("");
      setNotice("");
      setJourneyPhase("reading");
      try {
        const position = await readPosition();
        setJourneyPhase("sending");
        try {
          await requestJson(`/api/journeys/${journey.id}/finish`, { method: "PATCH", body: JSON.stringify(positionFields(position)) });
        } catch (cause) {
          setError(errorMessage(cause, "Não foi possível encerrar a Jornada"));
          if (isNetworkFailure(cause) || (cause instanceof ApiError && cause.status === 404)) void refreshJourney();
          return;
        }
        setJourney(null);
        setLunch(null);
        // A contagem é lida agora, depois do encerramento: o envio automático pode ter esvaziado a fila desde o toque. Só conta o que ainda vai ser enviado.
        const left = await outbox.sendableNow().catch(() => 0);
        noPositionNotice(position, ["Jornada encerrada.", journeyEndPendingNotice(left)].filter(Boolean).join(" "), left > 0);
        await refreshQuietly();
      } finally {
        setJourneyPhase(null);
      }
    });
  }

  /** Saída e retorno do Almoço: o servidor grava o próprio relógio; o app não manda horário nem posição. */
  async function registerLunch(step: "leave" | "return") {
    await withLock(async () => {
      setError("");
      setNotice("");
      setLunchBusy(true);
      try {
        const data = await requestJson<{ lunch: LunchState }>(`/api/journeys/lunch/${step}`, { method: "POST", body: "{}" });
        setLunch(data.lunch);
      } catch (cause) {
        setError(errorMessage(cause, step === "leave" ? "Não foi possível registrar a saída para o Almoço" : "Não foi possível registrar o retorno do Almoço"));
        if (isNetworkFailure(cause) || cause instanceof ApiError) void refreshJourney();
      } finally {
        setLunchBusy(false);
      }
    });
  }

  /** Devolve a mensagem de erro (para a janela de justificativa) ou null quando a Visita começou ou foi aberta a janela. */
  async function start(pdvId: string, reason = ""): Promise<string | null> {
    setError("");
    setNotice("");
    // Fila grande demais no aparelho: não inicia Visita nova, nem por uma janela de justificativa que ficou aberta. A em andamento segue.
    const storage = storageNotice(outbox.bytes);
    if (storage.level === "blocked") {
      setError(storage.message);
      return storage.message;
    }
    if (!online) {
      const message = "Sem conexão: iniciar uma Visita exige internet.";
      setError(message);
      return message;
    }
    if (journeyKnown && !journey) {
      setTab("Jornada");
      const message = "Inicie a Jornada antes da Visita.";
      setError(message);
      return message;
    }
    let outcome: string | null = null;
    await withLock(async () => {
      setStartingPdv(pdvId);
      try {
        await requestJson("/api/visits", { method: "POST", body: JSON.stringify({ pdvId, justification: reason }) });
      } catch (cause) {
        const message = errorMessage(cause, "Não foi possível iniciar a Visita");
        if (cause instanceof ApiError && cause.status === 422 && message.toLocaleLowerCase("pt-BR").includes("justificativa")) {
          if (reason) outcome = message;
          else setPending({ pdvId, kind: cause.code === "off_route" ? "off_route" : "out_of_order" });
        } else {
          outcome = message;
          setError(message);
          // Rede lenta ou 409: a Visita pode ter começado no servidor mesmo assim.
          if (isNetworkFailure(cause) || (cause instanceof ApiError && cause.status === 409)) void refreshQuietly();
        }
        return;
      } finally {
        setStartingPdv(null);
      }
      setPending(null);
      await refreshQuietly();
      setTab("Jornada");
    });
    return outcome;
  }

  function closeVisitLocally(visitId: string, status: "COMPLETED" | "INCOMPLETE", boxesGenerated: number | null) {
    const closedAt = new Date().toISOString();
    setVisits((current) =>
      current.map((visit) =>
        visit.id === visitId ? { ...visit, status, completed_at: closedAt, boxes_generated: boxesGenerated } : visit,
      ),
    );
    setActive(null);
    clearFinishDraft(browserStorage(), user.id, visitId);
    // Encerrar uma Visita é um bom momento para esvaziar a fila (fotos e registros de outras Visitas); a falha fica na tela "Envios".
    void resendPending("visit-finished");
  }

  /** Guarda o encerramento neste aparelho quando a rede caiu ou a sessão venceu; a Visita segue aberta até o servidor confirmar. */
  async function queueClosing(kind: "finish" | "incomplete", payload: Record<string, unknown>, cause: unknown): Promise<boolean> {
    if (!active) return false;
    const kept = await outbox.enqueue({
      kind,
      visitId: active.id,
      payload,
      label: `${kind === "finish" ? "Encerramento" : "Não consegui concluir"} · ${active.pdv_name}`,
      error: cause ? errorMessage(cause, "") : "Sem conexão",
    });
    if (!kept) {
      setVisitError("Não foi possível guardar o encerramento neste aparelho. Mantenha esta tela aberta e tente de novo.");
      return false;
    }
    setNotice("Encerramento guardado neste aparelho. Ele será enviado quando houver conexão e sessão.");
    return true;
  }

  // "Todos disponíveis" só vale sem Ruptura listada e sem "Não encontrei produtos" (ticket 12, item 4; ticket 09).
  const hasStockout = formRecords.some((record) => record.kind === "stockout");

  const allAvailableOn = allAvailable && !hasStockout && !noProducts;

  /** Fotos da Visita que ainda vão ao servidor, lidas da fila agora: o envio que acabou de rodar pode ter mudado a fila depois do último render. Se a leitura falhar, vale a do último render. */
  async function photosStillArriving(visitId: string): Promise<number> {
    return photosArriving(await outbox.readPhotos().catch(() => outbox.photos), visitId);
  }

  async function finish(event: FormEvent) {
    event.preventDefault();
    if (!active) return;
    if (!photoGate.ready) {
      setVisitError(`Complete as fotos e etapas da Visita antes de finalizar: ${photoGate.missing.join("; ") || "etapas pendentes"}.`);
      return;
    }
    const visit = active;
    await withLock(async () => {
      setVisitError("");
      setNotice("");
      setVisitPhase("reading");
      try {
        const position = await readPosition();
        const payload = {
          boxesGenerated: Number(boxes),
          noProductsFound: noProducts,
          allAvailable: allAvailableOn,
          ...positionFields(position),
        };
        if (!online) {
          await queueClosing("finish", payload, null);
          return;
        }
        setVisitPhase("sending");
        // Respostas do Checklist e registros de fotos guardados neste aparelho precisam chegar antes: o servidor confere todos ao encerrar. Os bytes não: ficam para depois.
        if (hasFactsToSendBeforeFinish(outbox.items, outbox.photos, visit.id)) await outbox.resend("before-finish");
        try {
          await requestJson(`/api/visits/${visit.id}/finish`, { method: "PATCH", body: JSON.stringify(payload) });
        } catch (cause) {
          if (isRetryableLater(cause)) {
            await queueClosing("finish", payload, cause);
            return;
          }
          setVisitError(errorMessage(cause, "Não foi possível finalizar a Visita"));
          if (cause instanceof ApiError && cause.status === 404) void refreshQuietly();
          return;
        }
        closeVisitLocally(visit.id, "COMPLETED", Number(boxes));
        const arriving = await photosStillArriving(visit.id);
        noPositionNotice(position, finishedMessage(arriving), arriving > 0);
        await refreshQuietly();
        setStampedPdvId(visit.pdv_id);
        setTab("Rota");
      } finally {
        setVisitPhase(null);
      }
    });
  }

  /** Devolve a mensagem de erro para a janela "Não consegui concluir" ou null quando deu certo. */
  async function submitIncomplete(reason: string): Promise<string | null> {
    if (!active) return null;
    const visit = active;
    let outcome: string | null = null;
    await withLock(async () => {
      setVisitError("");
      setNotice("");
      setVisitPhase("reading");
      try {
        const position = await readPosition();
        const payload = {
          reason,
          ...(position.ok ? { latitude: position.position.latitude, longitude: position.position.longitude } : {}),
        };
        if (!online) {
          if (await queueClosing("incomplete", payload, null)) setShowIncomplete(false);
          return;
        }
        setVisitPhase("sending");
        // O que ainda só está neste aparelho (registros de fotos e respostas) chega antes: depois de fechada a Visita, o servidor recusa o que vier.
        if (hasFactsToSendBeforeFinish(outbox.items, outbox.photos, visit.id)) await outbox.resend("before-finish");
        try {
          await requestJson(`/api/visits/${visit.id}/incomplete`, { method: "PATCH", body: JSON.stringify(payload) });
        } catch (cause) {
          if (isRetryableLater(cause)) {
            if (await queueClosing("incomplete", payload, cause)) setShowIncomplete(false);
            return;
          }
          outcome = errorMessage(cause, "Não foi possível encerrar a Visita");
          if (cause instanceof ApiError && cause.status === 404) void refreshQuietly();
          return;
        }
        closeVisitLocally(visit.id, "INCOMPLETE", null);
        setShowIncomplete(false);
        const arriving = await photosStillArriving(visit.id);
        noPositionNotice(position, finishedMessage(arriving, "Visita encerrada como incompleta"), arriving > 0);
        await refreshQuietly();
        setTab("Rota");
      } finally {
        setVisitPhase(null);
      }
    });
    return outcome;
  }

  return {
    journeyPhase,
    lunchBusy,
    visitError,
    startingPdv,
    visitPhase,
    pendingPdv: pending?.pdvId ?? null,
    pendingKind: pending?.kind ?? "out_of_order",
    clearPendingStart: () => setPending(null),
    showIncomplete,
    setShowIncomplete,
    stampedPdvId,
    clearStamp,
    boxes,
    setBoxes,
    noProducts,
    setNoProducts,
    setAllAvailable,
    photoGate,
    setPhotoGate,
    startJourney,
    finishJourney,
    leaveLunch: () => registerLunch("leave"),
    returnLunch: () => registerLunch("return"),
    start,
    hasStockout,
    allAvailableOn,
    finish,
    submitIncomplete,
  };
}

export type PromoterFlow = ReturnType<typeof usePromoterFlow>;
