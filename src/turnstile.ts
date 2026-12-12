export type TurnstileResult = { ok: true } | { ok: false; reason: "missing" | "invalid" | "unavailable" };

interface SiteVerifyResponse { success?: boolean; action?: string; hostname?: string }

export const TURNSTILE_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/** Valida o token do Turnstile no servidor, conferindo também a ação e o host em que o widget foi resolvido. */
export async function verifyTurnstile(
  options: { secret: string; token: unknown; remoteIp?: string | null; expectedAction: string; expectedHostname: string },
  fetcher: typeof fetch = fetch,
): Promise<TurnstileResult> {
  if (typeof options.token !== "string" || !options.token || options.token.length > 2048) return { ok: false, reason: "missing" };
  let payload: SiteVerifyResponse;
  try {
    const response = await fetcher(TURNSTILE_VERIFY_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ secret: options.secret, response: options.token, ...(options.remoteIp ? { remoteip: options.remoteIp } : {}) }),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return { ok: false, reason: "unavailable" };
    payload = await response.json() as SiteVerifyResponse;
  } catch {
    return { ok: false, reason: "unavailable" };
  }
  if (!payload.success || payload.action !== options.expectedAction || payload.hostname !== options.expectedHostname) return { ok: false, reason: "invalid" };
  return { ok: true };
}
