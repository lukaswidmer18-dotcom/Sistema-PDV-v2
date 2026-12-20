/**
 * Ciclo de envio da fila do Promotor (spec fila-offline, tarefa 02): lê a fila, manda os registros leves em lotes na ordem de
 * criação, depois as fotos, e devolve cada resposta do servidor para a fila (sai, fica recusado com o motivo, espera). As regras de
 * cada decisão estão em `queue-send-rules.ts`; aqui só se junta fila, rede e o controle de "um ciclo por vez, com espera crescente".
 */
import type { QueueRecord } from "./offline-queue";
import { QueueRecordMissingError, type OfflineQueue } from "./offline-queue-store";
import type { FlushHooks, FlushSummary } from "./photo-upload";
import {
  BACKOFF_MAX_MS, HELD_MESSAGE, LOCAL_STOP_MESSAGE, MAX_BATCH_RECORDS, backoffDelayMs, classifyFailure, heldNeedingMessage, photoStop, planResults,
  readResults, selectForBatch, toWireRecord,
  type Change, type Plan, type Stop, type StopReason,
} from "./queue-send-rules";

export type RequestFn = <T>(url: string, init?: RequestInit) => Promise<T>;

export type SendTrigger = "open" | "online" | "visible" | "interval" | "visit-finished" | "manual";
/** Com o app aberto e rede, o envio automático tenta a cada 60 s (spec fila-offline). */
export const SEND_INTERVAL_MS = 60_000;
/** Gatilhos que repetem sozinhos: respeitam a espera crescente e a pausa. Abrir, voltar a rede, encerrar Visita e o toque da pessoa tentam já. */
const AUTOMATIC: readonly SendTrigger[] = ["visible", "interval"];
/** Teto de lotes num ciclo, para um defeito nunca prender o app num laço (25 registros por lote). */
const MAX_BATCHES_PER_CYCLE = 40;

/** A tela deixou de ser a do usuário (saiu da conta, trocou de conta): o ciclo para sem culpar ninguém; a fila continua guardada. */
const ABANDONED: Stop = { reason: "network", message: "" };
const INVALID_ID_MESSAGE = "Este registro tem um identificador que o envio não aceita. Descarte-o e refaça o registro.";
const QUEUE_WRITE_MESSAGE = "Não foi possível atualizar a fila neste aparelho. O que não saiu continua guardado.";

/**
 * Controle do envio de um usuário no aparelho: um ciclo por vez, espera crescente depois de falhas seguidas e pausa quando a sessão ou
 * o Aparelho impedem o envio. Vive enquanto a tela viver; a fila em si fica no disco.
 */
export class SendGate {
  /** Registros que o servidor disse não tratar: não se repetem enquanto o app estiver aberto (e continuam na fila). */
  readonly skipped = new Set<string>();
  private running = false;
  private failures = 0;
  private notBefore = 0;
  private paused = false;
  private waiters: Array<() => void> = [];

  get isRunning(): boolean { return this.running; }

  /** Resolve quando nenhum ciclo está rodando (já resolvida se não houver): quem acabou de guardar algo espera o ciclo em curso, que pode ter lido a fila antes. */
  whenIdle(): Promise<void> {
    return this.running ? new Promise<void>((resolve) => { this.waiters.push(resolve); }) : Promise.resolve();
  }

  private settle(): void {
    this.running = false;
    const waiting = this.waiters;
    this.waiters = [];
    waiting.forEach((resolve) => resolve());
  }

  /** Em espera crescente. Uma espera guardada mais longe que o teto só pode vir de um relógio que voltou no tempo: não vale. */
  private isWaiting(nowMs: number): boolean {
    return nowMs < this.notBefore && this.notBefore - nowMs <= BACKOFF_MAX_MS;
  }

  begin(trigger: SendTrigger, nowMs: number): boolean {
    if (this.running) return false;
    if (AUTOMATIC.includes(trigger) && (this.paused || this.isWaiting(nowMs))) return false;
    this.running = true;
    return true;
  }

  /** O ciclo não tinha nada a fazer: não conta como sucesso nem como falha. */
  release(): void { this.settle(); }

  end(stop: Stop | null, nowMs: number): void {
    this.settle();
    if (!stop) { this.failures = 0; this.notBefore = 0; this.paused = false; return; }
    this.paused = stop.reason === "session" || stop.reason === "device";
    if (this.paused) return;
    this.failures += 1;
    this.notBefore = nowMs + backoffDelayMs(this.failures);
  }
}

export type ProblemReport = { id: string; kind: string; attempts: number; since: string };

/** O que o log recebe de um item "com problema": só identificadores e contagens, nunca o conteúdo do registro nem a Visita. */
export function logQueueProblem(report: ProblemReport): void {
  console.error(JSON.stringify({ event: "queue_item_problem", ...report }));
}

/** O que não pôde ser lido ou gravado neste aparelho vai ao log com o nome do erro, nunca com o conteúdo de um registro. */
export function logQueueFailure(event: string, cause: unknown): void {
  const name = cause instanceof Error ? cause.name : typeof cause;
  const message = cause instanceof Error ? cause.message : "";
  console.error(JSON.stringify({ event, name, message }));
}

export type PhotoFlush = { sent: number; stop: Stop | null };

/**
 * Trava entre abas do mesmo usuário: roda o ciclo só se nenhuma outra aba estiver enviando, e devolve `null` quando outra aba tem o envio.
 * Sem ela duas abas mandariam a mesma fila ao mesmo tempo (o servidor desfaria a duplicata, mas gastaria rede e viraria "tente depois").
 */
export type SendLock = (run: () => Promise<SendSummary | null>) => Promise<SendSummary | null>;

type LockApi = { request: (name: string, options: { ifAvailable: boolean }, callback: (lock: unknown) => Promise<SendSummary | null>) => Promise<SendSummary | null> };

const browserLocks = (): LockApi | null => (typeof navigator === "undefined" ? null : navigator.locks ?? null);

/** A trava do navegador (Web Locks), sem esperar: se outra aba tem o envio, este ciclo não roda. `undefined` quando o aparelho não tem a API (`null` em `locks`). */
export function webLockFor(userId: string, locks: LockApi | null = browserLocks()): SendLock | undefined {
  if (!locks?.request) return undefined;
  return async (run) => {
    let started = false;
    try {
      return await locks.request(`primor-send:${userId}`, { ifAvailable: true }, async (lock) => {
        if (!lock) return null;
        started = true;
        return run();
      });
    } catch (cause) {
      if (started) throw cause;
      // A API de trava falhou antes de o ciclo começar (SecurityError, por exemplo): sem trava o ciclo roda assim mesmo. Se outra aba também enviar,
      // o servidor desfaz a duplicata; o pior caso é gasto de rede, não perda de dado.
      return run();
    }
  };
}

export type SendDeps = {
  queue: OfflineQueue;
  request: RequestFn;
  gate: SendGate;
  now?: () => Date;
  /** Sobe as fotos das Visitas dadas, uma por requisição. Sem isto o ciclo não mexe em foto. */
  flushPhotos?: (visitIds: readonly string[]) => Promise<PhotoFlush>;
  reportProblem?: (report: ProblemReport) => void;
  /** Falha de leitura ou gravação da fila neste aparelho. Por padrão vai ao `console.error` (só nome e mensagem do erro). */
  reportFailure?: (event: string, cause: unknown) => void;
  /** Falso quando a tela deixou de ser a do usuário: o ciclo não manda outro lote nem sobe mais fotos. */
  isCurrent?: () => boolean;
  lock?: SendLock;
  /** Chamado quando o ciclo vai mesmo enviar algo (não quando a fila está vazia): a tela mostra "Enviando...". */
  onStart?: () => void;
};

export type SendSummary = {
  /** Registros e fotos que o servidor aceitou neste ciclo. */
  sent: number;
  /** Já estavam no servidor (reenvio de um UUID conhecido). */
  already: number;
  rejected: number;
  /** Tipos que o servidor ainda não trata: continuam na fila. */
  unsupported: number;
  problems: number;
  stopped: boolean;
  stopReason: StopReason | null;
  /** Por que parou, em português; vazio quando o ciclo foi até o fim. */
  message: string;
};

type Tally = Pick<SendSummary, "sent" | "already" | "rejected" | "unsupported" | "problems">;

const failureReporter = (deps: SendDeps) => deps.reportFailure ?? logQueueFailure;

/**
 * Grava o resultado na fila item a item. Item que sumiu durante o envio (a pessoa descartou) é ignorado; qualquer outra falha vai ao log
 * e faz devolver false, para o ciclo parar em vez de repetir o envio sem fim.
 */
async function applyChanges(deps: SendDeps, changes: readonly Change[]): Promise<boolean> {
  let complete = true;
  for (const change of changes) {
    try {
      if ("remove" in change) await deps.queue.remove(change.id); else await deps.queue.update(change.id, change.patch);
    } catch (cause) {
      if (cause instanceof QueueRecordMissingError) continue;
      complete = false;
      failureReporter(deps)("queue_write_failed", cause);
    }
  }
  return complete;
}

async function markInvalid(deps: SendDeps, ids: readonly string[]): Promise<boolean> {
  return applyChanges(deps, ids.map((id) => ({ id, patch: { state: "rejected" as const, error: INVALID_ID_MESSAGE } })));
}

function addToTally(tally: Tally, plan: Plan): void {
  tally.sent += plan.sent;
  tally.already += plan.already;
  tally.rejected += plan.rejected;
  tally.unsupported += plan.unsupported.length;
  tally.problems += plan.problems.length;
}

/** Quem virou "com problema" vai ao log: o tipo, as tentativas e desde quando falha, sem o conteúdo do registro. */
function reportProblems(deps: SendDeps, chunk: readonly QueueRecord[], plan: Plan): void {
  for (const id of plan.problems) {
    const record = chunk.find((candidate) => candidate.id === id);
    const change = plan.changes.find((candidate) => candidate.id === id);
    if (!record || !change || !("patch" in change)) continue;
    deps.reportProblem?.({ id, kind: record.kind, attempts: change.patch.attempts ?? record.attempts, since: change.patch.firstFailedAt ?? record.firstFailedAt ?? "" });
  }
}

/** Manda os registros leves, um lote de cada vez, até acabar, parar numa falha ou dar o teto de lotes. */
async function lightPass(deps: SendDeps, tally: Tally): Promise<Stop | null> {
  const { queue, request, gate } = deps;
  const now = deps.now ?? (() => new Date());
  const isCurrent = deps.isCurrent ?? (() => true);
  for (let batches = 0; batches < MAX_BATCHES_PER_CYCLE; batches += 1) {
    if (!isCurrent()) return ABANDONED;
    const { records } = await queue.load();
    const selection = selectForBatch(records, gate.skipped);
    if (selection.invalid.length > 0) {
      tally.rejected += selection.invalid.length;
      if (!(await markInvalid(deps, selection.invalid.map((record) => record.id)))) return { reason: "server", message: QUEUE_WRITE_MESSAGE };
    }
    const chunk = selection.batch.slice(0, MAX_BATCH_RECORDS);
    if (chunk.length === 0) return null;
    // Só a chamada de rede é classificada como "sem rede, sessão, Aparelho ou servidor"; um erro daqui para baixo é do aparelho e sobe.
    let response: unknown;
    try {
      response = await request<unknown>("/api/queue/batch", { method: "POST", body: JSON.stringify({ records: chunk.map(toWireRecord) }) });
    } catch (cause) {
      return classifyFailure(cause);
    }
    const plan = planResults(chunk, readResults(response), { now: now() });
    plan.unsupported.forEach((id) => gate.skipped.add(id));
    addToTally(tally, plan);
    reportProblems(deps, chunk, plan);
    const written = await applyChanges(deps, plan.changes);
    // A parada do servidor (sessão, Aparelho) manda mais que a falha de gravar: é ela que pausa a fila.
    if (plan.stop) return plan.stop;
    if (!written) return { reason: "server", message: QUEUE_WRITE_MESSAGE };
  }
  return null;
}

/**
 * Encerramentos que continuam esperando as fotos da Visita ganham o motivo na própria linha (a espera não pode ser silenciosa); os que já
 * não esperam perdem o aviso. Falhar aqui só vai ao log: não é motivo para parar o envio.
 */
async function markHeld(deps: SendDeps): Promise<void> {
  try {
    const { records } = await deps.queue.load();
    const selection = selectForBatch(records, deps.gate.skipped);
    const waiting = heldNeedingMessage(selection.held).map((record) => ({ id: record.id, patch: { error: HELD_MESSAGE } }));
    const released = selection.batch.filter((record) => record.error === HELD_MESSAGE).map((record) => ({ id: record.id, patch: { error: null } }));
    await applyChanges(deps, [...waiting, ...released]);
  } catch (cause) {
    failureReporter(deps)("queue_send_local_failure", cause);
  }
}

const isWaitingPhoto = (record: QueueRecord): boolean => record.kind === "photo" && (record.state === "saved" || record.state === "sending");

/**
 * Um ciclo de envio. Devolve `null` quando outro ciclo está rodando, quando a espera ou a pausa não deixam este gatilho tentar, ou
 * quando não há nada a enviar. Os dados leves vão antes das fotos; se as fotos de uma Visita subiram, o que esperava por elas sai em seguida.
 */
export async function sendQueue(trigger: SendTrigger, deps: SendDeps): Promise<SendSummary | null> {
  const now = deps.now ?? (() => new Date());
  if (!deps.gate.begin(trigger, now().getTime())) return null;
  let entered = false;
  try {
    const cycle = () => { entered = true; return runCycle(deps, now); };
    return deps.lock ? await deps.lock(cycle) : await cycle();
  } finally {
    // Outra aba tem a trava: o ciclo nem começou, então quem o abriu fecha o gate.
    if (!entered) deps.gate.release();
  }
}

async function runCycle(deps: SendDeps, now: () => Date): Promise<SendSummary | null> {
  const tally: Tally = { sent: 0, already: 0, rejected: 0, unsupported: 0, problems: 0 };
  let stop: Stop | null = null;
  let idle = false;
  try {
    const { records } = await deps.queue.load();
    const selection = selectForBatch(records, deps.gate.skipped);
    const photoVisits = [...new Set(records.filter(isWaitingPhoto).map((record) => record.visitId))];
    idle = selection.batch.length === 0 && selection.invalid.length === 0 && photoVisits.length === 0;
    if (idle) return null;
    deps.onStart?.();

    stop = await lightPass(deps, tally);
    if (!stop && deps.flushPhotos && photoVisits.length > 0 && (deps.isCurrent?.() ?? true)) {
      const photos = await deps.flushPhotos(photoVisits);
      tally.sent += photos.sent;
      stop = photos.stop;
      // As fotos que subiram liberam o encerramento da Visita, que esperava por elas.
      if (!stop && photos.sent > 0) stop = await lightPass(deps, tally);
    }
    await markHeld(deps);
  } catch (cause) {
    // A chamada de rede já foi classificada em `lightPass`; o que chega aqui é do aparelho (ler a fila, os bytes das fotos) e não é "sem conexão".
    failureReporter(deps)("queue_send_local_failure", cause);
    stop = { reason: "server", message: LOCAL_STOP_MESSAGE };
  } finally {
    // Sem nada a enviar o ciclo não foi sucesso nem falha: não zera a espera nem a pausa.
    if (idle) deps.gate.release(); else deps.gate.end(stop, now().getTime());
  }
  return { ...tally, stopped: stop !== null, stopReason: stop?.reason ?? null, message: stop?.message ?? "" };
}

/**
 * Sobe as fotos de cada Visita, uma por requisição, e diz ao ciclo se deve parar. Para na primeira falha que derrubaria as próximas (sem
 * rede, sessão, Aparelho, armazenamento cheio). Se nenhuma foto subiu e alguma ficou para depois por erro do servidor, também para, para a
 * espera crescente valer; foto recusada de vez não segura o envio (só descartar).
 */
export async function flushVisitPhotos(
  visitIds: readonly string[],
  flush: (visitId: string, hooks: FlushHooks) => Promise<FlushSummary>,
  isCurrent: () => boolean = () => true,
): Promise<PhotoFlush> {
  let sent = 0;
  let retries = 0;
  const hooks: FlushHooks = { onFailed: (_entry, outcome) => { if (outcome.status === "retry") retries += 1; } };
  for (const visitId of visitIds) {
    if (!isCurrent()) return { sent, stop: ABANDONED };
    const flushed = await flush(visitId, hooks);
    sent += flushed.sent;
    if (flushed.stoppedBy) return { sent, stop: photoStop(flushed.stoppedBy) };
  }
  return { sent, stop: sent === 0 && retries > 0 ? photoStop("server") : null };
}

export type AutoSendEnv = {
  send: (trigger: SendTrigger) => void;
  isOnline: () => boolean;
  document: Pick<Document, "addEventListener" | "removeEventListener" | "visibilityState">;
};

/**
 * Envio automático com o app aberto: ao voltar a ficar visível e a cada 60 s, sempre que houver rede. Abrir o app, o evento `online` e o
 * encerramento de Visita são gatilhos de quem os conhece. Devolve como parar.
 */
export function startAutoSend(env: AutoSendEnv): () => void {
  const onVisibility = () => { if (env.document.visibilityState === "visible" && env.isOnline()) env.send("visible"); };
  env.document.addEventListener("visibilitychange", onVisibility);
  const timer = setInterval(() => { if (env.isOnline()) env.send("interval"); }, SEND_INTERVAL_MS);
  return () => {
    env.document.removeEventListener("visibilitychange", onVisibility);
    clearInterval(timer);
  };
}

/** Resumo em português do resultado de um ciclo, para a janela de envios e para o aviso da tela. */
export function describeResend(summary: Pick<SendSummary, "sent" | "already" | "rejected" | "unsupported" | "problems" | "stopped" | "message">): string {
  const parts: string[] = [];
  if (summary.sent > 0) parts.push(summary.sent === 1 ? "1 envio concluído." : `${summary.sent} envios concluídos.`);
  if (summary.already > 0) parts.push(summary.already === 1 ? "1 envio já estava no servidor e foi dispensado." : `${summary.already} envios já estavam no servidor e foram dispensados.`);
  if (summary.rejected > 0) parts.push(summary.rejected === 1 ? "1 envio foi recusado pelo servidor; veja o motivo e descarte." : `${summary.rejected} envios foram recusados pelo servidor; veja o motivo e descarte.`);
  if (summary.unsupported > 0) parts.push(summary.unsupported === 1 ? "1 registro é de um tipo que o servidor ainda não aceita e continua guardado." : `${summary.unsupported} registros são de um tipo que o servidor ainda não aceita e continuam guardados.`);
  if (summary.problems > 0) parts.push(summary.problems === 1 ? "1 envio parou de ser enviado e continua guardado neste aparelho; veja em Ver envios e avise o escritório." : `${summary.problems} envios pararam de ser enviados e continuam guardados neste aparelho; veja em Ver envios e avise o escritório.`);
  if (summary.stopped && summary.message) parts.push(`${summary.message} O restante continua guardado.`);
  return parts.join(" ");
}
