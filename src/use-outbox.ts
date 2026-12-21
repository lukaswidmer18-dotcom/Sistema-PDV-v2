import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { requestJson } from "./api-client";
import { countToSend, type QueueRecord } from "./offline-queue";
import { getQueueStorage } from "./offline-queue-idb";
import { migrateLegacyQueues, settleWithin } from "./offline-queue-migration";
import { OfflineQueue, type QueueStorage } from "./offline-queue-store";
import { pendingItems, pendingPhotos, pendingRemovals, toAddInput, type EnqueueInput, type QueuedPhoto, type QueuedRemoval } from "./offline-queue-view";
import { openLegacyPhotoSource } from "./legacy-photo-outbox";
import { QueueOutboxStore, type OutboxStore } from "./photo-outbox";
import { browserStorage, type PendingItem } from "./promoter-drafts";
import { createDeviceSigner, type DeviceSigner } from "./device-signer";
import { getDeviceKeyStorage } from "./device-key-idb";
import { pendingFromEarlierDays } from "./package-age";
import { SendGate, logQueueProblem, sendQueue, webLockFor, type SendSummary, type SendTrigger } from "./queue-sender";
import { readClockOffset } from "./server-clock";
import { countSendable, queueBytes, readLastSend, writeLastSend } from "./queue-status";

export type { EnqueueInput, SendSummary, SendTrigger };

export type Outbox = {
  /** Os registros de texto ainda não confirmados (formulários, respostas do Checklist, encerramentos), na ordem da fila. */
  items: PendingItem[];
  /** As fotos ainda não confirmadas, inclusive as recusadas que esperam decisão. */
  photos: QueuedPhoto[];
  /** Pedidos de remoção ainda não confirmados (nascem ao descartar o que o servidor pode já ter recebido); contam no chip e aparecem na tela Envios. */
  removals: QueuedRemoval[];
  /** Tudo o que o servidor ainda não confirmou, fotos e remoções incluídas: o número do chip "N a enviar". */
  count: number;
  /** Bytes que a fila ocupa no aparelho agora (registros e fotos guardados), para os limites de 150 e 300 MB. */
  bytes: number;
  /** Quando o último envio chegou ao servidor neste aparelho (ISO), ou `null` se nunca houve. */
  lastSentAt: string | null;
  /** A fila já foi lida do aparelho (e as caixas antigas convertidas). Antes disso `items` e `count` ainda estão vazios. */
  ready: boolean;
  resending: boolean;
  /** `false` quando o aparelho não tem armazenamento durável: a fila só vive enquanto a aba estiver aberta. */
  persistent: boolean;
  /** Aviso em português quando algo guardado não pôde ser lido ou convertido; vazio quando está tudo certo. */
  problem: string;
  /** Fila de fotos: guarda, lê e descarta (os bytes ficam à parte, ligados ao registro da fila única). Quem envia é `resend`. */
  photoStore: OutboxStore;
  /** Guarda um fato na fila. Devolve false se o aparelho não confirmou a gravação: nada foi guardado. */
  enqueue: (input: EnqueueInput) => Promise<boolean>;
  /** Apagar e refazer: tira da fila o que não foi enviado; o que já foi enviado ganha um registro de remoção. Devolve false se não conseguiu gravar. */
  discard: (id: string) => Promise<boolean>;
  /** Devolve à fila um item "com problema", com as tentativas zeradas, para o envio tentar de novo. Devolve false se não conseguiu gravar. */
  retry: (id: string) => Promise<boolean>;
  /**
   * Um ciclo de envio da fila, em ordem de criação (o registro da foto entre os outros), e depois os bytes das fotos já registradas. Sem
   * gatilho é o toque da pessoa e tenta já; "visible" e "interval" respeitam a espera crescente e a pausa. Devolve null se já havia um
   * ciclo, se a espera não deixa ou se não há nada a enviar.
   */
  resend: (trigger?: SendTrigger) => Promise<SendSummary | null>;
  /** As fotos ainda não confirmadas, lidas da fila agora (e não do último render): para quem acabou de esperar um envio e precisa do que ficou. */
  readPhotos: () => Promise<QueuedPhoto[]>;
  /** Quantos registros o envio ainda vai mandar (salvos ou em envio), lidos da fila agora; recusados e "com problema" não entram. */
  sendableNow: () => Promise<number>;
  /** Quantos registros ainda não confirmados são de dias anteriores a `today` (dia local da Região), lidos da fila agora. */
  earlierDaysPending: (today: string, timeZone: string) => Promise<number>;
};

type Startup = { failed: number; corrupt: number };
const startups = new Map<string, Promise<Startup>>();
/** Passado este prazo a tela segue com o que já está na fila; a conversão continua sozinha e repete na próxima abertura se não terminar. */
const STARTUP_TIMEOUT_MS = 20_000;
/** Quantas vezes um pedido de envio da pessoa espera por ciclos de outros pedidos antes de devolver `null`. */
const MAX_WAIT_ROUNDS = 3;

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
    // O app novo converte a fila para o formato atual antes de usá-la, mesmo se a conversão das caixas antigas falhar: depois da janela o formato anterior espera no servidor.
    // O que não gravar fica como estava e repete na próxima abertura.
    const convertAll = async (): Promise<Startup> => {
      const result = await convert();
      await queue.upgradeFormats().catch(() => undefined);
      return result;
    };
    started = settleWithin(convertAll(), STARTUP_TIMEOUT_MS, { failed: 1, corrupt: 0 });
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

let sharedSigner: DeviceSigner | null | undefined;
/** O assinante deste aparelho, um só por página (carrega a chave uma vez). `null` quando o aparelho não tem IndexedDB: o envio segue sem assinar. */
function deviceSigner(): DeviceSigner | null {
  if (sharedSigner === undefined) {
    const storage = getDeviceKeyStorage();
    sharedSigner = storage ? createDeviceSigner(storage) : null;
  }
  return sharedSigner;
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
  const [lastSent, setLastSent] = useState<{ userId: string; value: string | null }>(() => ({ userId, value: readLastSend(browserStorage(), userId) }));
  // Um controle de envio por fila (por usuário): guardado em ref, e não em memo, porque o React pode descartar um memo e o controle tem estado (espera, pausa).
  const gateRef = useRef<{ queue: OfflineQueue; gate: SendGate } | null>(null);
  if (!gateRef.current || gateRef.current.queue !== queue) gateRef.current = { queue, gate: new SendGate() };
  const gate = gateRef.current.gate;
  const lock = useMemo(() => webLockFor(userId), [userId]);
  const loaded = useRef<Promise<void>>(Promise.resolve());
  const mounted = useRef(true);
  const activeQueue = useRef(queue);
  const latestRead = useRef(0);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => { activeQueue.current = queue; }, [queue]);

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
  const removals = useMemo(() => pendingRemovals(records), [records]);
  const bytes = useMemo(() => queueBytes(records), [records]);
  // Trocou o usuário: no mesmo render já vale o horário do novo, sem mostrar o do anterior.
  const lastSentAt = lastSent.userId === userId ? lastSent.value : readLastSend(browserStorage(), userId);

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

  const retry = useCallback(async (id: string): Promise<boolean> => {
    await loaded.current;
    try { await queue.update(id, { state: "saved", attempts: 0, firstFailedAt: null, error: null }); } catch { return false; }
    await refresh().catch(() => undefined);
    return true;
  }, [queue, refresh]);

  const isCurrent = useCallback(() => mounted.current && activeQueue.current === queue, [queue]);

  const resend = useCallback(async (trigger: SendTrigger = "manual"): Promise<SendSummary | null> => {
    await loaded.current;
    // Quem pediu o envio (toque, encerrar Visita) espera o ciclo que já estiver rodando: ele pode ter lido a fila antes do que a pessoa acabou
    // de guardar, e o encerramento não pode correr na frente dele. Os gatilhos automáticos não esperam, só pulam.
    const waits = trigger !== "interval" && trigger !== "visible";
    // Vários pedidos esperando o mesmo ciclo acordam juntos e só um começa o seguinte. Quem perdeu vê o ciclo do outro rodando e espera de novo,
    // em vez de seguir (por exemplo, enviar o encerramento) na frente dele. O limite evita esperar para sempre se os ciclos não pararem.
    for (let attempt = 0; ; attempt += 1) {
      if (waits) await gate.whenIdle();
      let started = false;
      let summary: SendSummary | null;
      // Um ciclo por vez e a espera crescente são do `gate`: abrir, evento online e toque quase juntos não mandam tudo duas vezes.
      try {
        summary = await sendQueue(trigger, {
          queue, request: requestJson, gate, lock, isCurrent, reportProblem: logQueueProblem, signer: deviceSigner() ?? undefined,
          onStart: () => { started = true; if (mounted.current) setResending(true); },
        });
      } finally {
        if (started && mounted.current) setResending(false);
      }
      // Algo que o servidor aceitou (ou já tinha) é o último envio que chegou.
      if (summary && summary.sent + summary.already > 0) {
        const stamp = writeLastSend(browserStorage(), userId, new Date());
        if (mounted.current && activeQueue.current === queue) setLastSent({ userId, value: stamp });
      }
      if (summary || !waits || !gate.isRunning || attempt >= MAX_WAIT_ROUNDS - 1) return summary;
    }
  }, [queue, gate, lock, isCurrent, userId]);

  const readPhotos = useCallback(async (): Promise<QueuedPhoto[]> => {
    await loaded.current;
    return pendingPhotos((await queue.load()).records);
  }, [queue]);

  const sendableNow = useCallback(async (): Promise<number> => {
    await loaded.current;
    return countSendable((await queue.load()).records);
  }, [queue]);

  const earlierDaysPending = useCallback(async (today: string, timeZone: string): Promise<number> => {
    await loaded.current;
    return pendingFromEarlierDays((await queue.load()).records, today, timeZone);
  }, [queue]);

  return { items, photos, removals, count, bytes, lastSentAt, ready, resending, persistent: queue.persistent, problem, photoStore, enqueue, discard, retry, resend, readPhotos, sendableNow, earlierDaysPending };
}
