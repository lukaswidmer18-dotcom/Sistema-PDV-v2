/**
 * Estado das fotos de uma Visita em andamento, do ponto de vista do Promotor: o que o servidor já confirmou, o que está
 * na fila local esperando envio e o que fazer com cada foto (tirar, reenviar, descartar, remover).
 * A tela só desenha e pede o envio; quem envia é o ciclo da fila (`queue-sender.ts`), que registra a foto no servidor e depois sobe
 * os bytes. A conta do que falta está em `visit-photos-model.ts`.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { describeApiError, isNetworkFailure, requestJson } from "./api-client";
import { PhotoCaptureError, prepareCapturedPhoto } from "./photo-capture";
import { newOutboxEntry, type OutboxEntry, type OutboxStore } from "./photo-outbox";
import type { SendSummary } from "./queue-sender";
import { buildProgress, type PendingPhoto, type QueuedAnswers, type StepProgress, type VisitPhotosSnapshot, type VisitProgress } from "./visit-photos-model";

export type LocalPhoto = PendingPhoto & { previewUrl: string };

/** Pede um ciclo de envio da fila (o app passa o `resend` do Outbox) e devolve o resultado, ou `null` se não havia o que enviar. */
export type SendPhotos = () => Promise<SendSummary | null>;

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
/** Espera antes de reler as etapas quando a leitura logo depois de a foto chegar só pôde usar a cópia do aparelho. */
const RELOAD_RETRY_MS = 4_000;

function localState(entry: OutboxEntry): PendingPhoto["state"] {
  if (entry.permanent) return "rejected";
  return entry.lastError ? "failed" : "queued";
}

/** `queuedAnswers` precisa ser estável entre renderizações (useMemo) para a conta do progresso não refazer à toa. */
export function useVisitPhotos(visitId: string, online: boolean, store: OutboxStore, queuedAnswers: QueuedAnswers = NO_QUEUED_ANSWERS, send?: SendPhotos): VisitPhotosApi {
  const [snapshot, setSnapshot] = useState<VisitPhotosSnapshot | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [pending, setPending] = useState<LocalPhoto[]>([]);
  const [notice, setNotice] = useState("");
  const [busyKeys, setBusyKeys] = useState<ReadonlySet<string>>(new Set());
  const [errors, setErrors] = useState<Record<string, string>>({});
  /** Quantas fotos desta Visita a fila tinha na última leitura; cair quer dizer que o servidor recebeu a foto (ou que ela foi descartada). */
  const queueSize = useRef(0);
  /** Leituras da fila terminam fora de ordem (a recarga das etapas pode demorar): só a mais nova mexe na tela. Trocar de Visita ou sair invalida as anteriores. */
  const latestQueueRead = useRef(0);
  const reloadRetry = useRef<ReturnType<typeof setTimeout> | null>(null);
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

  /** Lê as etapas no servidor, ou na cópia do aparelho se não der. Devolve se vieram do servidor. */
  const fetchSnapshot = useCallback(async (): Promise<boolean> => {
    try {
      const fresh = await requestJson<VisitPhotosSnapshot>(`/api/visits/${visitId}/photos`);
      setSnapshot(fresh);
      setFromCache(false);
      setLoadError("");
      // Cópia para abrir sem rede; se não gravar, a tela continua funcionando e só perde a abertura offline.
      store.putSnapshot(fresh).catch(() => undefined);
      return true;
    } catch (cause) {
      const cached = await store.getSnapshot(visitId).catch(() => null);
      if (cached) { setSnapshot(cached); setFromCache(true); setLoadError(""); }
      else setLoadError(describeApiError(cause, "Não foi possível carregar as etapas da Visita."));
      return false;
    }
  }, [store, visitId]);
  const reload = useCallback(async () => { await fetchSnapshot(); }, [fetchSnapshot]);

  /** Relê a fila de fotos desta Visita. Se ela encolheu (o servidor recebeu a foto, ou a pessoa a descartou), recarrega as etapas antes de tirar a foto da lista, para a etapa confirmada aparecer sem um instante de "faltando". */
  const loadQueue = useCallback(async () => {
    const ticket = ++latestQueueRead.current;
    const isLatest = () => ticket === latestQueueRead.current;
    try {
      const rows = await store.list(visitId);
      if (!isLatest()) return;
      const shrank = rows.length < queueSize.current;
      queueSize.current = rows.length;
      if (shrank && !(await fetchSnapshot())) {
        // A foto acabou de chegar e as etapas só vieram da cópia (sinal fraco): sem a foto confirmada a tela mostraria "faltando". Tenta de novo logo.
        if (reloadRetry.current) clearTimeout(reloadRetry.current);
        reloadRetry.current = setTimeout(() => { reloadRetry.current = null; void fetchSnapshot(); }, RELOAD_RETRY_MS);
      }
      if (!isLatest()) return;
      setPending(rows.map(toLocal));
    } catch (cause) {
      if (isLatest()) setNotice(cause instanceof Error ? cause.message : "Não foi possível ler as fotos guardadas neste aparelho.");
    }
  }, [store, visitId, toLocal, fetchSnapshot]);

  /** Pede um ciclo de envio da fila. O resultado volta pela fila (a tela a relê sozinha); aqui só se mostra por que o envio parou. */
  const flush = useCallback(async () => {
    if (!send) return;
    try {
      const summary = await send();
      setNotice(summary?.stopped && summary.message ? summary.message : "");
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : "Não foi possível enviar as fotos.");
    }
  }, [send]);

  useEffect(() => {
    void loadQueue();
    const known = urls.current;
    return () => {
      latestQueueRead.current += 1;
      queueSize.current = 0;
      if (reloadRetry.current) { clearTimeout(reloadRetry.current); reloadRetry.current = null; }
      known.forEach((url) => URL.revokeObjectURL(url));
      known.clear();
    };
  }, [visitId]);

  // Ao abrir a Visita e a cada mudança de conexão: atualiza as etapas (ou usa a cópia local). O envio da fila tem gatilhos próprios (abrir o app, voltar a rede, a cada minuto).
  // O aviso é do último envio pedido por esta tela (ex.: "Sem conexão"); com a rede de volta ele deixa de valer.
  useEffect(() => {
    if (online) setNotice("");
    void reload();
  }, [visitId, online]);

  // O envio da fila (de qualquer tela) mexe nesta fila: a tela relê, e se saíram fotos, recarrega as etapas confirmadas.
  useEffect(() => store.subscribe?.(() => { void loadQueue(); }), [store, loadQueue]);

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
      // A fila avisa a tela da foto nova e relê a lista; se a leitura chegou primeiro, a foto já está lá.
      setPending((current) => (current.some((photo) => photo.clientId === entry.clientId) ? current : [...current, toLocal(entry)]));
    } catch (cause) {
      setError(step.key, cause instanceof Error ? cause.message : "Não foi possível processar a foto. Tire de novo.");
      return;
    } finally {
      setBusy(step.key, false);
    }
    // Sem rede o envio nem tenta: a foto fica guardada e sai sozinha quando a rede voltar.
    if (online) await flush();
  }, [store, visitId, online, setBusy, setError, toLocal, flush]);

  const discard = useCallback(async (clientId: string) => {
    setBusy(clientId, true);
    try {
      await store.discard(clientId);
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
