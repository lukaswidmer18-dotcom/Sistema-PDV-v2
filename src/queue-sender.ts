/**
 * Ciclo de envio da fila do Promotor (spec fila-offline, tarefa 02): lê a fila, manda os registros em lotes na ordem de criação (o
 * registro da foto entre eles) e depois sobe os bytes das fotos que o servidor já registrou, uma por requisição. Devolve cada
 * resposta do servidor para a fila (sai, fica recusado com o motivo, espera). As regras de cada decisão estão em `queue-send-rules.ts`;
 * aqui só se junta fila, rede e o controle de "um ciclo por vez, com espera crescente".
 */
import type { QueueRecord } from "./offline-queue";
import { DeviceKeyMismatchError, type DeviceSigner } from "./device-signer";
import { QueueRecordMissingError, type OfflineQueue } from "./offline-queue-store";
import { uploadPhotoBytes } from "./photo-upload";
import {
  BACKOFF_MAX_MS, KEY_STOP_MESSAGE, LOCAL_STOP_MESSAGE, MAX_BATCH_RECORDS, backoffDelayMs, classifyFailure, photoStop, planResults,
  readResults, selectForBatch, selectPhotoBytes, toWireRecord,
  type Change, type Plan, type Stop, type StopReason, type WireRecord,
} from "./queue-send-rules";

export type RequestFn = <T>(url: string, init?: RequestInit & { timeoutMs?: number }) => Promise<T>;

/**
 * `photo-taken`: a pessoa acabou de tirar uma foto (ou tocou em "Tentar de novo" nas fotos): tenta já, sem esperar a espera crescente.
 * `before-finish`: a pessoa vai encerrar a Visita pela rede e o servidor precisa antes dos registros (respostas e fotos); só eles vão, os bytes
 * das fotos ficam para o ciclo seguinte, para o encerramento não esperar um JPEG de até 90 s por foto.
 */
export type SendTrigger = "open" | "online" | "visible" | "interval" | "visit-finished" | "photo-taken" | "before-finish" | "manual";
/** Com o app aberto e rede, o envio automático tenta a cada 60 s (spec fila-offline). */
export const SEND_INTERVAL_MS = 60_000;
/** Gatilhos que repetem sozinhos: respeitam a espera crescente e a pausa. Abrir, voltar a rede, encerrar Visita e o toque da pessoa tentam já. */
const AUTOMATIC: readonly SendTrigger[] = ["visible", "interval"];
/** Teto de lotes num ciclo, para um defeito nunca prender o app num laço (25 registros por lote). */
const MAX_BATCHES_PER_CYCLE = 40;

/** A tela deixou de ser a do usuário (saiu da conta, trocou de conta): o ciclo para sem culpar ninguém; a fila continua guardada. */
const ABANDONED: Stop = { reason: "network", message: "" };
const INVALID_ID_MESSAGE = "Este registro tem um identificador que o envio não aceita. Descarte-o e refaça o registro.";
const NO_BYTES_MESSAGE = "Os bytes desta foto não estão mais neste aparelho. Descarte a foto e tire outra.";
const SIGNING_STOP_MESSAGE = "Não foi possível usar a chave deste Aparelho agora. O que não saiu continua guardado; tente de novo em instantes.";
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
  /**
   * A sessão venceu e o envio passou a ser pela assinatura do Aparelho (sem token na fila). Vale enquanto esta tela viver: um novo login monta
   * outro controle. Evita bater, a cada ciclo, na rota com sessão só para levar o 401 de novo.
   */
  signedMode = false;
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
  reportProblem?: (report: ProblemReport) => void;
  /** Falha de leitura ou gravação da fila neste aparelho. Por padrão vai ao `console.error` (só nome e mensagem do erro). */
  reportFailure?: (event: string, cause: unknown) => void;
  /** Falso quando a tela deixou de ser a do usuário: o ciclo não manda outro lote nem sobe mais fotos. */
  isCurrent?: () => boolean;
  lock?: SendLock;
  /** Assina os registros com a chave do Aparelho e dá o caminho de envio sem sessão. Sem ele (aparelho sem IndexedDB) o envio segue como antes, sem assinatura. */
  signer?: DeviceSigner;
  /** Chamado quando o ciclo vai mesmo enviar algo (não quando a fila está vazia): a tela mostra "Enviando...". */
  onStart?: () => void;
};

export type SendSummary = {
  /** Registros que o servidor aceitou neste ciclo e fotos cujos bytes chegaram (o registro da foto, sozinho, ainda não conta). */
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

type Mode = "session" | "signed";
type Posted = { response: unknown } | { stop: Stop };

/**
 * Registra a chave do Aparelho antes do primeiro lote do app aberto. Só uma chave que o servidor já trocou para outra pára o envio
 * (o Aparelho não é mais reconhecido); o resto é tentado de novo no ciclo seguinte e o servidor, sem chave, aceita como antes.
 */
async function registerKey(deps: SendDeps): Promise<Stop | null> {
  try {
    await deps.signer?.ensureRegistered(deps.request);
    return null;
  } catch (cause) {
    if (cause instanceof DeviceKeyMismatchError) return { reason: "device", message: cause.message || KEY_STOP_MESSAGE };
    failureReporter(deps)("queue_key_registration_failed", cause);
    return null;
  }
}

/** Assina o lote e o manda pelo caminho do modo: com sessão, ou pela assinatura do Aparelho quando a sessão venceu. */
async function postChunk(deps: SendDeps, chunk: readonly QueueRecord[], mode: Mode): Promise<Posted> {
  const { request, signer } = deps;
  let records: WireRecord[];
  try {
    records = signer ? await signer.sign(chunk) : chunk.map(toWireRecord);
  } catch (cause) {
    failureReporter(deps)("queue_signing_failed", cause);
    return { stop: { reason: "server", message: SIGNING_STOP_MESSAGE } };
  }
  // Só a chamada de rede é classificada como "sem rede, sessão, Aparelho ou servidor"; um erro de assinar é do aparelho e já voltou acima.
  try {
    if (mode === "signed" && signer) return { response: await request<unknown>("/api/queue/signed-batch", { method: "POST", body: JSON.stringify({ keyId: await signer.keyId(), records }) }) };
    return { response: await request<unknown>("/api/queue/batch", { method: "POST", body: JSON.stringify({ records }) }) };
  } catch (cause) {
    return { stop: classifyFailure(cause) };
  }
}

/** A sessão venceu e o Aparelho tem chave: o resto da fila segue pela assinatura, sem token. */
const fallsBackToSignature = (stop: Stop, mode: Mode, deps: SendDeps): boolean => stop.reason === "session" && mode === "session" && deps.signer !== undefined;

/** Manda os registros leves, um lote de cada vez, até acabar, parar numa falha ou dar o teto de lotes. */
async function lightPass(deps: SendDeps, tally: Tally): Promise<Stop | null> {
  const { queue, gate } = deps;
  const now = deps.now ?? (() => new Date());
  const isCurrent = deps.isCurrent ?? (() => true);
  let mode: Mode = gate.signedMode && deps.signer ? "signed" : "session";
  for (let batches = 0; batches < MAX_BATCHES_PER_CYCLE; batches += 1) {
    // Pela assinatura a fila é do usuário, não da tela: depois de a sessão vencer (e a tela voltar ao login) o ciclo segue até o fim.
    if (!isCurrent() && mode !== "signed") return ABANDONED;
    const { records } = await queue.load();
    const selection = selectForBatch(records, gate.skipped);
    if (selection.invalid.length > 0) {
      tally.rejected += selection.invalid.length;
      if (!(await markInvalid(deps, selection.invalid.map((record) => record.id)))) return { reason: "server", message: QUEUE_WRITE_MESSAGE };
    }
    const chunk = selection.batch.slice(0, MAX_BATCH_RECORDS);
    if (chunk.length === 0) return null;
    if (mode === "session") {
      const refused = await registerKey(deps);
      if (refused) return refused;
    }
    const posted = await postChunk(deps, chunk, mode);
    if ("stop" in posted) {
      if (!fallsBackToSignature(posted.stop, mode, deps)) return posted.stop;
      mode = "signed";
      gate.signedMode = true;
      continue;
    }
    const plan = planResults(chunk, readResults(posted.response), { now: now() });
    plan.unsupported.forEach((id) => gate.skipped.add(id));
    addToTally(tally, plan);
    reportProblems(deps, chunk, plan);
    const written = await applyChanges(deps, plan.changes);
    // A parada do servidor (sessão, Aparelho) manda mais que a falha de gravar: é ela que pausa a fila.
    if (plan.stop) {
      if (!written || !fallsBackToSignature(plan.stop, mode, deps)) return plan.stop;
      mode = "signed";
      gate.signedMode = true;
      continue;
    }
    if (!written) return { reason: "server", message: QUEUE_WRITE_MESSAGE };
  }
  return null;
}

/**
 * Sobe os bytes das fotos que o servidor já registrou, uma por requisição, na ordem da fila. Para na primeira falha que também derrubaria
 * as próximas (sem rede, sessão, Aparelho, armazenamento cheio). Se nenhuma subiu e alguma ficou para depois por erro do servidor, também
 * para, para a espera crescente valer; foto recusada de vez não segura o envio (só descartar).
 */
async function bytesPass(deps: SendDeps, tally: Tally): Promise<Stop | null> {
  const { queue, request } = deps;
  const isCurrent = deps.isCurrent ?? (() => true);
  const { records } = await queue.load();
  let uploaded = 0;
  let retries = 0;
  for (const record of selectPhotoBytes(records)) {
    if (!isCurrent()) return ABANDONED;
    const bytes = await queue.blob(record.id);
    if (!bytes) {
      // A lista foi lida antes: a pessoa pode ter descartado esta foto no meio da passada. Só o que ainda está na fila perdeu os bytes.
      if (!(await queue.load()).records.some((current) => current.id === record.id)) continue;
      tally.rejected += 1;
      if (!(await applyChanges(deps, [{ id: record.id, patch: { state: "rejected", error: NO_BYTES_MESSAGE } }]))) return { reason: "server", message: QUEUE_WRITE_MESSAGE };
      continue;
    }
    const outcome = await uploadPhotoBytes({ visitId: record.visitId, clientId: record.id, bytes }, request);
    if (outcome.status === "sent") {
      uploaded += 1;
      if (outcome.replay) tally.already += 1; else tally.sent += 1;
      if (!(await applyChanges(deps, [{ id: record.id, remove: true }]))) return { reason: "server", message: QUEUE_WRITE_MESSAGE };
      continue;
    }
    const rejected = outcome.status === "rejected";
    if (rejected) tally.rejected += 1; else retries += 1;
    const patch = { attempts: record.attempts + 1, error: outcome.message, ...(rejected ? { state: "rejected" as const } : {}) };
    if (!(await applyChanges(deps, [{ id: record.id, patch }]))) return { reason: "server", message: QUEUE_WRITE_MESSAGE };
    if (outcome.status === "retry" && outcome.reason !== "server") return photoStop(outcome.reason);
  }
  return uploaded === 0 && retries > 0 ? photoStop("server") : null;
}

/**
 * Um ciclo de envio. Devolve `null` quando outro ciclo está rodando, quando a espera ou a pausa não deixam este gatilho tentar, ou
 * quando não há nada a enviar. Os registros vão em lotes, na ordem da fila (o registro da foto entre eles); os bytes das fotos que o
 * servidor já registrou sobem depois.
 */
export async function sendQueue(trigger: SendTrigger, deps: SendDeps): Promise<SendSummary | null> {
  const now = deps.now ?? (() => new Date());
  if (!deps.gate.begin(trigger, now().getTime())) return null;
  let entered = false;
  try {
    const cycle = () => { entered = true; return runCycle(deps, now, trigger === "before-finish"); };
    return deps.lock ? await deps.lock(cycle) : await cycle();
  } finally {
    // Outra aba tem a trava: o ciclo nem começou, então quem o abriu fecha o gate.
    if (!entered) deps.gate.release();
  }
}

async function runCycle(deps: SendDeps, now: () => Date, recordsOnly: boolean): Promise<SendSummary | null> {
  const tally: Tally = { sent: 0, already: 0, rejected: 0, unsupported: 0, problems: 0 };
  let stop: Stop | null = null;
  let idle = false;
  try {
    const { records } = await deps.queue.load();
    const selection = selectForBatch(records, deps.gate.skipped);
    idle = selection.batch.length === 0 && selection.invalid.length === 0 && (recordsOnly || selectPhotoBytes(records).length === 0);
    if (idle) return null;
    deps.onStart?.();

    stop = await lightPass(deps, tally);
    if (!stop && !recordsOnly && (deps.isCurrent?.() ?? true)) stop = await bytesPass(deps, tally);
  } catch (cause) {
    // A chamada de rede já foi classificada em `lightPass` e `bytesPass`; o que chega aqui é do aparelho (ler a fila, os bytes das fotos) e não é "sem conexão".
    failureReporter(deps)("queue_send_local_failure", cause);
    stop = { reason: "server", message: LOCAL_STOP_MESSAGE };
  } finally {
    // Sem nada a enviar o ciclo não foi sucesso nem falha: não zera a espera nem a pausa.
    if (idle) deps.gate.release(); else deps.gate.end(stop, now().getTime());
  }
  return { ...tally, stopped: stop !== null, stopReason: stop?.reason ?? null, message: stop?.message ?? "" };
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
