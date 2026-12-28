import { APP_VERSION, APP_VERSION_HEADER, MIN_APP_VERSION_HEADER, parseVersionHeader } from "./app-version";
import { recordServerContact } from "./server-clock";

const inFlightGets = new Map<string, Promise<unknown>>();

export type ApiErrorKind = "auth" | "network" | "timeout" | "invalid_response" | "server" | "client";

export const NETWORK_MESSAGE = "Sem conexão. Seus dados continuam na tela; tente de novo.";
export const TIMEOUT_MESSAGE = "A conexão está lenta e o servidor não respondeu a tempo. Seus dados continuam na tela; tente de novo.";
export const SESSION_EXPIRED_MESSAGE = "Sua sessão expirou. Entre de novo; seus dados foram guardados.";
export const INVALID_RESPONSE_MESSAGE = "O servidor respondeu de um jeito inesperado. Tente de novo em instantes.";
export const SERVER_UNAVAILABLE_MESSAGE = "O servidor está indisponível no momento. Tente de novo em instantes.";
const DEFAULT_ERROR_MESSAGE = "Não foi possível concluir a operação";
const GET_TIMEOUT_MS = 30_000;
const MUTATION_TIMEOUT_MS = 20_000;
export const UPLOAD_TIMEOUT_MS = 90_000; // fotos sobem em rede móvel lenta; o limite de mutação cortaria o envio no meio
// Endpoints em que 401 significa "credencial errada" ou "ainda sem sessão", não "sessão vencida no meio do uso".
const SESSION_EXEMPT_PREFIXES = ["/api/login", "/api/passkeys/login", "/api/me", "/api/logout", "/api/master/", "/api/public/", "/api/setup-status", "/api/queue/signed-batch"];

export type ApiErrorOptions = { status?: number; kind: ApiErrorKind; payload?: Record<string, unknown> | null; details?: string[]; code?: string | null; cause?: unknown };

function kindForStatus(status: number): ApiErrorKind {
  return status === 401 ? "auth" : status >= 500 ? "server" : "client";
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string" && entry.trim() !== "") : [];
}

/**
 * Erro de uma chamada à API. Continua sendo um `Error`, então quem só lê `message` não muda.
 * Aceita a forma curta `new ApiError(mensagem, status, detalhes?, código?)` e a forma com opções (`kind`, `payload`, `cause`).
 */
export class ApiError extends Error {
  readonly status: number;
  readonly kind: ApiErrorKind;
  /** Motivos detalhados enviados pelo servidor (por exemplo, o que falta para encerrar a Visita). */
  readonly details: string[];
  /** Corpo JSON completo da recusa, quando houve. */
  readonly payload: Record<string, unknown> | null;
  /** Código estável da recusa, quando o servidor envia um. */
  readonly code: string | null;

  constructor(message: string, status: number, details?: string[], code?: string);
  constructor(message: string, options: ApiErrorOptions);
  constructor(message: string, second: number | ApiErrorOptions, details: string[] = [], code?: string) {
    const options: ApiErrorOptions = typeof second === "number" ? { status: second, kind: kindForStatus(second), details, code } : second;
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = "ApiError";
    this.status = options.status ?? 0;
    this.kind = options.kind;
    this.payload = options.payload ?? null;
    this.details = options.details ?? stringList(options.payload?.details);
    this.code = options.code ?? (typeof options.payload?.code === "string" ? options.payload.code : null);
  }
}

/** Mensagem completa para a tela: o erro e, se houver, o que falta ("Erro: a; b"). */
export function describeApiError(error: unknown, fallback: string): string {
  if (!(error instanceof Error)) return fallback;
  const details = error instanceof ApiError ? error.details : [];
  return details.length ? `${error.message}: ${details.join("; ")}` : error.message || fallback;
}

export const isApiError = (cause: unknown): cause is ApiError => cause instanceof ApiError;
/** Falha sem resposta utilizável do servidor: sem rede, lenta demais ou fetch quebrado. O pedido pode ou não ter chegado ao servidor. */
export const isNetworkFailure = (cause: unknown): boolean => cause instanceof TypeError || (cause instanceof ApiError && (cause.kind === "network" || cause.kind === "timeout"));
export const isAuthError = (cause: unknown): boolean => cause instanceof ApiError && cause.kind === "auth";
/** Vale guardar o que a pessoa digitou para reenviar depois: a rede caiu ou a sessão venceu. */
export const isRetryableLater = (cause: unknown): boolean => isNetworkFailure(cause) || isAuthError(cause);
export const errorMessage = (cause: unknown, fallback: string): string => cause instanceof ApiError ? describeApiError(cause, fallback) : cause instanceof TypeError ? NETWORK_MESSAGE : cause instanceof Error && cause.message ? cause.message : fallback;

type SessionListener = () => void;
const sessionListeners = new Set<SessionListener>();
/** O App assina para voltar ao login quando qualquer chamada autenticada recebe 401. Retorna a função que cancela a assinatura. */
export function onSessionExpired(listener: SessionListener): () => void {
  sessionListeners.add(listener);
  return () => { sessionListeners.delete(listener); };
}
const notifySessionExpired = () => { for (const listener of [...sessionListeners]) listener(); };

let minimumSeen: number | null = null;
const minimumListeners = new Set<(minimum: number | null) => void>();
/** A versão mínima que o servidor devolveu na última resposta que a trouxe; `null` enquanto nenhuma trouxe. */
export const minAppVersionSeen = (): number | null => minimumSeen;
/** Este app está abaixo da versão mínima que o servidor exige? Abaixo, não inicia Visita nova, mas segue enviando a fila. */
export const isAppOutdated = (): boolean => minimumSeen !== null && APP_VERSION < minimumSeen;
/** Avisa a cada resposta que traz a versão mínima (a tela usa para mostrar "atualize o app"). Devolve como cancelar. */
export function onMinAppVersion(listener: (minimum: number | null) => void): () => void {
  minimumListeners.add(listener);
  return () => { minimumListeners.delete(listener); };
}
function recordMinAppVersion(headers: Headers) {
  const minimum = parseVersionHeader(headers.get(MIN_APP_VERSION_HEADER));
  if (minimum === null) return;
  minimumSeen = minimum;
  for (const listener of [...minimumListeners]) listener(minimum);
}

function pathOf(url: string) {
  try { return new URL(url, "http://primor.local").pathname; } catch { return url; }
}
const countsAsSessionExpiry = (url: string) => !SESSION_EXEMPT_PREFIXES.some((prefix) => pathOf(url).startsWith(prefix));

function statusMessage(status: number, serverMessage: string | undefined, url: string): string {
  if (status === 401 && countsAsSessionExpiry(url)) return SESSION_EXPIRED_MESSAGE;
  if (serverMessage) return serverMessage;
  if (status === 413) return "O arquivo é grande demais para enviar";
  if (status === 429) return "Muitas tentativas seguidas. Aguarde um instante e tente de novo.";
  if (status === 502 || status === 503 || status === 504) return SERVER_UNAVAILABLE_MESSAGE;
  if (status >= 500) return "O servidor teve um problema. Tente de novo em instantes.";
  return DEFAULT_ERROR_MESSAGE;
}

function withTimeout(callerSignal: AbortSignal | null | undefined, timeoutMs: number) {
  const controller = new AbortController();
  let timedOut = false;
  const timer = timeoutMs > 0 ? setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs) : undefined;
  const forwardAbort = () => controller.abort();
  if (callerSignal) {
    if (callerSignal.aborted) controller.abort();
    else callerSignal.addEventListener("abort", forwardAbort, { once: true });
  }
  return {
    signal: controller.signal,
    timedOut: () => timedOut,
    dispose: () => { if (timer !== undefined) clearTimeout(timer); callerSignal?.removeEventListener("abort", forwardAbort); },
  };
}

const isAbort = (cause: unknown) => typeof cause === "object" && cause !== null && ((cause as { name?: string }).name === "AbortError" || (cause as { name?: string }).name === "TimeoutError");

type RequestOptions = RequestInit & { timeoutMs?: number };

export async function requestJson<T>(url: string, init?: RequestOptions): Promise<T> {
  const method = (init?.method ?? "GET").toUpperCase();
  const isForm = typeof FormData !== "undefined" && init?.body instanceof FormData;
  const callerHeaders = new Headers(init?.headers);
  // Com FormData o navegador define o Content-Type com o boundary; só o JSON leva o cabeçalho padrão, e só se o chamador não pediu outro
  // (os bytes de uma foto vão como image/jpeg: somar os dois valores no mesmo cabeçalho seria um tipo que ninguém pediu).
  const headers = new Headers({ [APP_VERSION_HEADER]: String(APP_VERSION), ...(isForm || callerHeaders.has("Content-Type") ? {} : { "Content-Type": "application/json" }), ...Object.fromEntries(callerHeaders.entries()) });
  const { timeoutMs: requestedTimeout, ...fetchInit } = init ?? {};
  const timeoutMs = requestedTimeout ?? (isForm ? UPLOAD_TIMEOUT_MS : method === "GET" ? GET_TIMEOUT_MS : MUTATION_TIMEOUT_MS);
  const run = async () => {
    const guard = withTimeout(init?.signal, timeoutMs);
    try {
      let response: Response;
      const sentAt = Date.now();
      try {
        response = await fetch(url, { ...fetchInit, method, headers, signal: guard.signal });
      } catch (cause) {
        throw describeFetchFailure(cause, guard, init?.signal);
      }
      // Cada resposta do servidor atualiza a diferença entre o relógio do aparelho e o dele (relógio corrigido da fila).
      recordServerContact(response.headers, sentAt, Date.now());
      recordMinAppVersion(response.headers);
      return await readResponse<T>(response, url, guard, init?.signal);
    } finally {
      guard.dispose();
    }
  };

  // Share only identical, in-flight GETs. Mutations and requests with AbortSignals
  // stay independent, and completed responses are never cached past the request.
  if (method !== "GET" || init?.signal) return run();
  const key = `${url}|${init?.credentials ?? "same-origin"}|${init?.cache ?? "default"}|${init?.mode ?? "cors"}|${init?.redirect ?? "follow"}|${init?.referrerPolicy ?? ""}|${[...headers.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([name, value]) => `${name}:${value}`).join("|")}`;
  const existing = inFlightGets.get(key);
  if (existing) return existing as Promise<T>;

  const pending = run();
  inFlightGets.set(key, pending);
  try {
    return await pending;
  } finally {
    if (inFlightGets.get(key) === pending) inFlightGets.delete(key);
  }
}

function describeFetchFailure(cause: unknown, guard: ReturnType<typeof withTimeout>, callerSignal: AbortSignal | null | undefined): unknown {
  if (isAbort(cause)) {
    // Quem cancelou foi o próprio chamador: devolve o erro original para ele decidir.
    if (!guard.timedOut() && callerSignal?.aborted) return cause;
    return new ApiError(TIMEOUT_MESSAGE, { kind: "timeout", cause });
  }
  if (cause instanceof TypeError) return new ApiError(NETWORK_MESSAGE, { kind: "network", cause });
  return cause;
}

async function readResponse<T>(response: Response, url: string, guard: ReturnType<typeof withTimeout>, callerSignal: AbortSignal | null | undefined): Promise<T> {
  let text: string;
  try {
    text = await response.text();
  } catch (cause) {
    const failure = describeFetchFailure(cause, guard, callerSignal);
    throw failure instanceof ApiError || isAbort(failure) ? failure : new ApiError(NETWORK_MESSAGE, { kind: "network", cause });
  }
  let payload: unknown = null;
  let parsed = true;
  if (text.trim()) {
    try { payload = JSON.parse(text); } catch { parsed = false; }
  }
  const body = payload !== null && typeof payload === "object" && !Array.isArray(payload) ? payload as Record<string, unknown> : null;

  if (!response.ok) {
    const serverMessage = typeof body?.error === "string" && body.error ? body.error : undefined;
    const status = response.status;
    const sessionExpired = status === 401 && countsAsSessionExpiry(url);
    if (sessionExpired) notifySessionExpired();
    throw new ApiError(statusMessage(status, parsed ? serverMessage : undefined, url), {
      status,
      kind: kindForStatus(status),
      payload: body,
    });
  }
  if (!parsed) throw new ApiError(INVALID_RESPONSE_MESSAGE, { status: response.status, kind: "invalid_response" });
  return (payload ?? {}) as T;
}
