/**
 * Estado das fotos de uma Visita em andamento, do ponto de vista do Promotor: o que o servidor já confirmou, o que está
 * na fila local esperando envio e o que fazer com cada foto (tirar, reenviar, descartar, remover).
 * A tela só desenha; as regras de envio estão em `photo-upload.ts` e a conta do que falta em `visit-photos-model.ts`.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { describeApiError, isNetworkFailure, requestJson } from "./api-client";
import { PhotoCaptureError, prepareCapturedPhoto } from "./photo-capture";
import { newOutboxEntry, type OutboxEntry, type OutboxStore } from "./photo-outbox";
import { flushOutbox, OFFLINE_MESSAGE, SESSION_MESSAGE } from "./photo-upload";
import { DEVICE_STOP_MESSAGE } from "./queue-send-rules";
import { buildProgress, type PendingPhoto, type QueuedAnswers, type StepProgress, type VisitPhotosSnapshot, type VisitProgress } from "./visit-photos-model";

export type LocalPhoto = PendingPhoto & { previewUrl: string };

export type VisitPhotosApi = {
  snapshot: VisitPhotosSnapshot | null;
  progress: VisitProgress | null;
  pending: LocalPhoto[];
  fromCache: boolean;
  loadError: string;
  notice: string;
  /** O aparelho não guarda a fila em disco; a foto se perde se a aba fechar. */
  volatileQueue: boolean;
  busyKeys: ReadonlySet<string>;
  errors: Readonly<Record<string, string>>;
  reload: () => Promise<void>;
  capture: (step: Pick<StepProgress, "key" | "kind" | "checklistItemId">, file: File) => Promise<void>;
  retryAll: () => Promise<void>;
  discard: (clientId: string) => Promise<void>;
  removeUploaded: (photoId: string) => Promise<boolean>;
  /** Mostra já a resposta que o servidor acabou de confirmar, sem esperar a recarga das etapas. */
  applyAnswer: (itemId: string, value: unknown) => void;
};

const NO_QUEUED_ANSWERS: QueuedAnswers = {};

const NO_CONNECTION_REMOVE = "Sem conexão com a internet. Conecte-se para remover a foto.";

function localState(entry: OutboxEntry): PendingPhoto["state"] {
  if (entry.permanent) return "rejected";
  return entry.lastError ? "failed" : "queued";
}

/** `queuedAnswers` precisa ser estável entre renderizações (useMemo) para a conta do progresso não refazer à toa. */
export function useVisitPhotos(visitId: string, online: boolean, store: OutboxStore, queuedAnswers: QueuedAnswers = NO_QUEUED_ANSWERS): VisitPhotosApi {
  const [snapshot, setSnapshot] = useState<VisitPhotosSnapshot | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [pending, setPending] = useState<LocalPhoto[]>([]);
  const [notice, setNotice] = useState("");
  const [busyKeys, setBusyKeys] = useState<ReadonlySet<string>>(new Set());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const flushing = useRef(false);
  /** Quantas fotos desta Visita a fila tinha na última leitura; cair sem ser por este envio quer dizer que outro caminho as enviou. */
  const queueSize = useRef(0);
  const rerun = useRef(false);
  const urls = useRef(new Map<string, string>());

  const setBusy = useCallback((key: string, busy: boolean) => setBusyKeys((current) => {
    const next = new Set(current);
    if (busy) next.add(key); else next.delete(key);
    return next;
  }), []);
  const setError = useCallback((key: string, message: string) => setErrors((current) => {
    if (!message) { const { [key]: _removed, ...rest } = current; return rest; }
    return { ...current, [key]: message };
  }), []);

  const previewFor = useCallback((entry: OutboxEntry) => {
    const known = urls.current.get(entry.clientId);
    if (known) return known;
    const created = URL.createObjectURL(new Blob([entry.bytes], { type: "image/jpeg" }));
    urls.current.set(entry.clientId, created);
    return created;
  }, []);
  const forgetPreview = useCallback((clientId: string) => {
    const url = urls.current.get(clientId);
    if (url) URL.revokeObjectURL(url);
    urls.current.delete(clientId);
  }, []);
  const toLocal = useCallback((entry: OutboxEntry): LocalPhoto => ({
    clientId: entry.clientId, kind: entry.kind, checklistItemId: entry.checklistItemId, state: localState(entry), message: entry.lastError, previewUrl: previewFor(entry),
  }), [previewFor]);

  const loadQueue = useCallback(async () => {
    try {
      const rows = await store.list(visitId);
      queueSize.current = rows.length;
      setPending(rows.map(toLocal));
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : "Não foi possível ler as fotos guardadas neste aparelho.");
    }
  }, [store, visitId, toLocal]);

  const reload = useCallback(async () => {
    try {
      const fresh = await requestJson<VisitPhotosSnapshot>(`/api/visits/${visitId}/photos`);
      setSnapshot(fresh);
      setFromCache(false);
      setLoadError("");
      // Cópia para abrir sem rede; se não gravar, a tela continua funcionando e só perde a abertura offline.
      store.putSnapshot(fresh).catch(() => undefined);
    } catch (cause) {
      const cached = await store.getSnapshot(visitId).catch(() => null);
      if (cached) { setSnapshot(cached); setFromCache(true); setLoadError(""); }
      else setLoadError(describeApiError(cause, "Não foi possível carregar as etapas da Visita."));
    }
  }, [store, visitId]);

  const flush = useCallback(async () => {
    // Foto tirada durante um envio em curso não estava na lista desta rodada: pede outra rodada ao terminar.
    if (flushing.current) { rerun.current = true; return; }
    flushing.current = true;
    try {
      do {
        rerun.current = false;
        setNotice("");
        const summary = await flushOutbox(store, visitId, requestJson, {
          onProgress: (entry) => setPending((current) => current.map((photo) => photo.clientId === entry.clientId ? { ...photo, state: "uploading", message: null } : photo)),
          onSent: (entry, photo) => {
            forgetPreview(entry.clientId);
            setPending((current) => current.filter((candidate) => candidate.clientId !== entry.clientId));
            setSnapshot((current) => current ? { ...current, photos: [...current.photos.filter((known) => known.id !== photo.id), photo] } : current);
          },
        });
        if (summary.stoppedBy === "session") setNotice(SESSION_MESSAGE);
        if (summary.stoppedBy === "offline") setNotice(OFFLINE_MESSAGE);
        if (summary.stoppedBy === "device") setNotice(DEVICE_STOP_MESSAGE);
        await loadQueue();
        if (summary.sent > 0) await reload();
      } while (rerun.current);
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : "Não foi possível enviar as fotos.");
    } finally {
      flushing.current = false;
    }
  }, [store, visitId, forgetPreview, loadQueue, reload]);

  useEffect(() => {
    void loadQueue();
    const known = urls.current;
    return () => { known.forEach((url) => URL.revokeObjectURL(url)); known.clear(); };
  }, [visitId]);

  // Ao abrir a Visita e a cada mudança de conexão: atualiza as etapas (ou usa a cópia local) e, com sinal, envia a fila.
  useEffect(() => {
    void reload().then(() => (online ? flush() : undefined));
  }, [visitId, online]);

  // "Reenviar" (e qualquer outro envio) também esvazia esta fila: a tela relê a fila e, se saíram fotos, as etapas confirmadas.
  // Durante o envio desta própria tela quem atualiza é o `flush`; ouvir também faria a foto em envio voltar a "na fila".
  useEffect(() => store.subscribe?.(() => {
    if (flushing.current) return;
    const before = queueSize.current;
    void loadQueue().then(() => (queueSize.current < before ? reload() : undefined)).catch(() => undefined);
  }), [store, loadQueue, reload]);

  const capture = useCallback(async (step: Pick<StepProgress, "key" | "kind" | "checklistItemId">, file: File) => {
    setBusy(step.key, true);
    setError(step.key, "");
    try {
      const prepared = await prepareCapturedPhoto(file);
      const entry = newOutboxEntry({
        clientId: crypto.randomUUID(), visitId, kind: step.kind, checklistItemId: step.checklistItemId,
        bytes: prepared.bytes, sha256: prepared.sha256, byteSize: prepared.byteSize, capturedAtClient: prepared.capturedAtClient,
      });
      try {
        await store.put(entry);
      } catch (cause) {
        throw new PhotoCaptureError("encode_failed", cause instanceof Error ? cause.message : "Não foi possível guardar a foto neste aparelho. Libere espaço e tire de novo.");
      }
      setPending((current) => [...current, toLocal(entry)]);
    } catch (cause) {
      setError(step.key, cause instanceof Error ? cause.message : "Não foi possível processar a foto. Tire de novo.");
      return;
    } finally {
      setBusy(step.key, false);
    }
    await flush();
  }, [store, visitId, setBusy, setError, toLocal, flush]);

  const discard = useCallback(async (clientId: string) => {
    setBusy(clientId, true);
    try {
      await store.remove(clientId);
      forgetPreview(clientId);
      setPending((current) => current.filter((photo) => photo.clientId !== clientId));
    } catch (cause) {
      setError(clientId, cause instanceof Error ? cause.message : "Não foi possível descartar a foto.");
    } finally {
      setBusy(clientId, false);
    }
  }, [store, forgetPreview, setBusy, setError]);

  const removeUploaded = useCallback(async (photoId: string) => {
    setBusy(photoId, true);
    setError(photoId, "");
    try {
      await requestJson(`/api/visits/${visitId}/photos/${photoId}`, { method: "DELETE" });
      await reload();
      return true;
    } catch (cause) {
      setError(photoId, isNetworkFailure(cause) ? NO_CONNECTION_REMOVE : describeApiError(cause, "Não foi possível remover a foto."));
      return false;
    } finally {
      setBusy(photoId, false);
    }
  }, [visitId, reload, setBusy, setError]);

  const applyAnswer = useCallback((itemId: string, value: unknown) => setSnapshot((current) => current ? {
    ...current,
    answers: [...(current.answers ?? []).filter((entry) => entry.itemId !== itemId), { itemId, answer: value, answeredAt: new Date().toISOString() }],
  } : current), []);

  const progress = useMemo(() => snapshot ? buildProgress(snapshot, pending, queuedAnswers) : null, [snapshot, pending, queuedAnswers]);
  return { snapshot, progress, pending, fromCache, loadError, notice, volatileQueue: !store.persistent, busyKeys, errors, reload, capture, retryAll: flush, discard, removeUploaded, applyAnswer };
}
