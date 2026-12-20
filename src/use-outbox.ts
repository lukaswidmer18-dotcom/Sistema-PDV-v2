import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { requestJson } from "./api-client";
import { countToSend, type QueueRecord } from "./offline-queue";
import { getQueueStorage } from "./offline-queue-idb";
import { migrateLegacyQueues, settleWithin } from "./offline-queue-migration";
import { OfflineQueue, type QueueStorage } from "./offline-queue-store";
import { diffResend, pendingItems, pendingPhotos, toAddInput, type EnqueueInput, type QueuedPhoto } from "./offline-queue-view";
import { openLegacyPhotoSource } from "./legacy-photo-outbox";
import { QueueOutboxStore, type OutboxStore } from "./photo-outbox";
import { resendAll, type ResendSummary } from "./pending-sync";
import { flushOutbox } from "./photo-upload";
import { browserStorage, type PendingItem } from "./promoter-drafts";
import { readClockOffset } from "./server-clock";

export type { EnqueueInput };

export type Outbox = {
  /** Os registros de texto ainda não confirmados (formulários, respostas do Checklist, encerramentos), na ordem da fila. */
  items: PendingItem[];
  /** As fotos ainda não confirmadas, inclusive as recusadas que esperam decisão. */
  photos: QueuedPhoto[];
  /** Tudo o que o servidor ainda não confirmou, fotos incluídas: o número do chip "N a enviar". */
  count: number;
  /** A fila já foi lida do aparelho (e as caixas antigas convertidas). Antes disso `items` e `count` ainda estão vazios. */
  ready: boolean;
  resending: boolean;
  /** `false` quando o aparelho não tem armazenamento durável: a fila só vive enquanto a aba estiver aberta. */
  persistent: boolean;
  /** Aviso em português quando algo guardado não pôde ser lido ou convertido; vazio quando está tudo certo. */
  problem: string;
  /** Fila de fotos (os bytes ficam à parte, ligados ao registro da fila única). */
  photoStore: OutboxStore;
  /** Guarda um fato na fila. Devolve false se o aparelho não confirmou a gravação: nada foi guardado. */
  enqueue: (input: EnqueueInput) => Promise<boolean>;
  /** Apagar e refazer: tira da fila o que não foi enviado; o que já foi enviado ganha um registro de remoção. Devolve false se não conseguiu gravar. */
  discard: (id: string) => Promise<boolean>;
  /** Tenta enviar tudo em ordem; devolve null se já havia um reenvio em andamento ou não há nada a enviar. */
  resend: () => Promise<ResendSummary | null>;
};

type Startup = { failed: number; corrupt: number };
const startups = new Map<string, Promise<Startup>>();
/** Passado este prazo a tela segue com o que já está na fila; a conversão continua sozinha e repete na próxima abertura se não terminar. */
const STARTUP_TIMEOUT_MS = 20_000;

/**
 * Converte as caixas antigas uma vez por usuário a cada carga da página. A fila de fotos espera por isto, e a tela de
 * uma Visita já aberta pode pedir fotos antes de o hook do app rodar o primeiro efeito.
 */
function startQueue(userId: string, queue: OfflineQueue, storage: QueueStorage): Promise<Startup> {
  let started = startups.get(userId);
  if (!started) {
    const convert = async (): Promise<Startup> => {
      try {
        // Não conseguir abrir a caixa antiga de fotos não impede converter a de texto: a de fotos fica para a próxima abertura.
        let photosUnavailable = 0;
        const legacyPhotos = await openLegacyPhotoSource().catch(() => { photosUnavailable = 1; return null; });
        const result = await migrateLegacyQueues({ userId, queue, storage, legacyText: browserStorage(), legacyPhotos });
        return { failed: result.failed.length + photosUnavailable, corrupt: result.corrupt.length };
      } catch {
        // A conversão repete na próxima abertura; as caixas antigas não foram apagadas.
        return { failed: 1, corrupt: 0 };
      }
    };
    started = settleWithin(convert(), STARTUP_TIMEOUT_MS, { failed: 1, corrupt: 0 });
    startups.set(userId, started);
  }
  return started;
}

function describeProblem(failed: number, corrupt: number, unreadable: number): string {
  const parts: string[] = [];
  if (failed > 0) parts.push(failed === 1 ? "1 item da caixa antiga ainda não passou para a fila nova" : `${failed} itens da caixa antiga ainda não passaram para a fila nova`);
  if (corrupt + unreadable > 0) parts.push(corrupt + unreadable === 1 ? "1 item guardado não pôde ser lido" : `${corrupt + unreadable} itens guardados não puderam ser lidos`);
  return parts.length ? `${parts.join("; ")}. Eles continuam neste aparelho; avise o escritório.` : "";
}

/**
 * Fila do Promotor, guardada no aparelho por usuário (sobrevive a recarregar, reiniciar e sessão vencida). Na primeira abertura
 * depois da atualização converte as duas caixas antigas (texto em `localStorage` e fotos) para a fila única em IndexedDB.
 */
export function useOutbox(userId: string): Outbox {
  const storage = useMemo(() => getQueueStorage(), []);
  const queue = useMemo(() => new OfflineQueue({ storage, userId, offset: () => readClockOffset() }), [storage, userId]);
  const photoStore = useMemo(() => new QueueOutboxStore(queue, storage, () => startQueue(userId, queue, storage)), [queue, storage, userId]);
  const [records, setRecords] = useState<QueueRecord[]>([]);
  const [ready, setReady] = useState(false);
  const [problem, setProblem] = useState("");
  const [resending, setResending] = useState(false);
  const resendingRef = useRef(false);
  const loaded = useRef<Promise<void>>(Promise.resolve());
  const mounted = useRef(true);
  const latestRead = useRef(0);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  /** Relê a fila do disco. Leituras que terminam fora de ordem não sobrescrevem a mais nova. Devolve quantos itens vieram corrompidos. */
  const refresh = useCallback(async (): Promise<number> => {
    const ticket = ++latestRead.current;
    const snapshot = await queue.load();
    if (mounted.current && ticket === latestRead.current) setRecords(snapshot.records);
    return snapshot.corrupt.length;
  }, [queue]);

  useEffect(() => {
    let alive = true;
    setReady(false);
    setRecords([]);
    loaded.current = (async () => {
      const startup = await startQueue(userId, queue, storage);
      let failed = startup.failed;
      const corruptLegacy = startup.corrupt;
      let unreadable = 0;
      try { unreadable = await refresh(); } catch { /* sem leitura, a fila continua vazia na tela e o aviso abaixo explica */ failed += 1; }
      if (alive) { setProblem(describeProblem(failed, corruptLegacy, unreadable)); setReady(true); }
    })();
    const stop = queue.subscribe(() => { void refresh().catch(() => undefined); });
    return () => { alive = false; stop(); };
  }, [queue, storage, userId, refresh]);

  const items = useMemo(() => pendingItems(records), [records]);
  const photos = useMemo(() => pendingPhotos(records), [records]);
  const count = useMemo(() => countToSend(records), [records]);

  const enqueue = useCallback(async (input: EnqueueInput): Promise<boolean> => {
    await loaded.current;
    try { await queue.add(toAddInput(input)); } catch { return false; }
    // O item já está guardado; a tela só precisa mostrá-lo antes de quem chamou seguir em frente.
    await refresh().catch(() => undefined);
    return true;
  }, [queue, refresh]);

  const discard = useCallback(async (id: string): Promise<boolean> => {
    await loaded.current;
    try { await queue.discard(id); } catch { return false; }
    await refresh().catch(() => undefined);
    return true;
  }, [queue, refresh]);

  const resend = useCallback(async (): Promise<ResendSummary | null> => {
    // A guarda é marcada antes de qualquer espera: dois pedidos quase juntos (abrir, evento online, toque) não mandam tudo duas vezes.
    if (resendingRef.current) return null;
    resendingRef.current = true;
    try {
      await loaded.current;
      const { records: current } = await queue.load();
      const before = pendingItems(current);
      // O chip conta as fotos: "Reenviar" também as envia, Visita por Visita. Foto recusada espera decisão da pessoa.
      const photoVisits = [...new Set(current.filter((record) => record.kind === "photo" && record.state === "saved").map((record) => record.visitId))];
      if (before.length === 0 && photoVisits.length === 0) return null;
      setResending(true);
      try {
        const summary = await resendAll(before, requestJson);
        const changes = diffResend(before, summary.items);
        // Item a item: o que entrou, saiu ou foi trocado enquanto o reenvio rodava não é afetado. Se não deu para tirar da fila
        // um item já enviado, ele sai no próximo reenvio: o servidor reconhece o mesmo UUID e não duplica.
        for (const id of changes.remove) await queue.remove(id).catch(() => undefined);
        for (const change of changes.update) await queue.update(change.id, { state: change.state, attempts: change.attempts, error: change.error }).catch(() => undefined);
        // Fotos só depois dos dados: o servidor valida o encerramento pelos registros, não pelos bytes.
        let photosSent = 0;
        if (!summary.stopped) {
          for (const visitId of photoVisits) {
            const flushed = await flushOutbox(photoStore, visitId);
            photosSent += flushed.sent;
            if (flushed.stoppedBy) break;
          }
        }
        return { ...summary, sent: summary.sent + photosSent };
      } finally {
        setResending(false);
      }
    } finally {
      resendingRef.current = false;
    }
  }, [queue, photoStore]);

  return { items, photos, count, ready, resending, persistent: queue.persistent, problem, photoStore, enqueue, discard, resend };
}
