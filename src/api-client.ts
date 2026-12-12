const inFlightGets = new Map<string, Promise<unknown>>();

export async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const method = (init?.method ?? "GET").toUpperCase();
  const headers = new Headers({ "Content-Type": "application/json", ...Object.fromEntries(new Headers(init?.headers).entries()) });
  const run = async () => {
    const response = await fetch(url, { ...init, method, headers });
    const payload = await response.json() as T & { error?: string };
    if (!response.ok) throw new Error(payload.error ?? "Não foi possível concluir a operação");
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
