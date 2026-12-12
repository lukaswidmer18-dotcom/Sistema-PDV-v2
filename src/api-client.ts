const inFlightGets = new Map<string, Promise<unknown>>();

/** Erro de uma resposta HTTP do servidor. Continua sendo um `Error`, então quem só lê `message` não muda. */
export class ApiError extends Error {
  readonly status: number;
  /** Motivos detalhados (por exemplo, o que falta para encerrar a Visita). */
  readonly details: string[];
  /** Código estável da recusa, quando o servidor envia um. */
  readonly code?: string;

  constructor(message: string, status: number, details: string[] = [], code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.details = details;
    this.code = code;
  }
}

type ErrorPayload = { error?: unknown; details?: unknown; code?: unknown };

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string" && entry.trim() !== "") : [];
}

/** Mensagem completa para a tela: o erro e, se houver, o que falta ("Erro: a; b"). */
export function describeApiError(error: unknown, fallback: string): string {
  if (!(error instanceof Error)) return fallback;
  const details = error instanceof ApiError ? error.details : [];
  return details.length ? `${error.message}: ${details.join("; ")}` : error.message || fallback;
}

async function readPayload<T>(response: Response): Promise<T & ErrorPayload> {
  try {
    return await response.json() as T & ErrorPayload;
  } catch {
    // Corpo que não é JSON (página de erro do proxy, 413 do edge): a tela mostra uma mensagem em português, não "Unexpected token".
    if (response.ok) throw new ApiError("Resposta inesperada do servidor", response.status);
    return {} as T & ErrorPayload;
  }
}

function fallbackMessage(status: number): string {
  if (status === 413) return "O arquivo é grande demais para enviar";
  if (status === 401) return "Sua sessão expirou. Entre de novo";
  if (status >= 500) return "O servidor está com problemas. Tente de novo em instantes";
  return "Não foi possível concluir a operação";
}

export async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const method = (init?.method ?? "GET").toUpperCase();
  const headers = new Headers(init?.headers);
  // Com FormData o navegador define o Content-Type com o boundary; só o JSON leva o cabeçalho padrão.
  if (!headers.has("Content-Type") && !(typeof FormData !== "undefined" && init?.body instanceof FormData)) headers.set("Content-Type", "application/json");
  const run = async () => {
    const response = await fetch(url, { ...init, method, headers });
    const payload = await readPayload<T>(response);
    if (!response.ok) {
      const message = typeof payload.error === "string" && payload.error ? payload.error : fallbackMessage(response.status);
      throw new ApiError(message, response.status, stringList(payload.details), typeof payload.code === "string" ? payload.code : undefined);
    }
    return payload;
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
