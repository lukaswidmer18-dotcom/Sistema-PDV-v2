import { useCallback, useEffect, useRef, useState } from "react";

interface TurnstileApi {
  render: (element: HTMLElement, options: Record<string, unknown>) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
}

const SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const LOAD_TIMEOUT_MS = 12_000;
const api = () => (window as Window & { turnstile?: TurnstileApi }).turnstile;

/**
 * Monta o widget do Cloudflare Turnstile em `container` e expõe o token atual. `failed` fica true se o script
 * não carregar a tempo. O token vale uma única verificação: chame `reset()` depois de cada tentativa de envio.
 * O container precisa continuar montado enquanto o widget existir (esconda com `hidden`, não desmonte).
 */
export function useTurnstile(options: { siteKey: string | null; action: string }) {
  const container = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  const [token, setToken] = useState("");
  const [failed, setFailed] = useState(false);
  const { siteKey, action } = options;

  useEffect(() => {
    if (!siteKey) return;
    let cancelled = false;
    let poll = 0;
    setFailed(false);
    const mount = () => {
      const turnstile = api();
      if (cancelled || !turnstile || !container.current || widgetId.current) return;
      widgetId.current = turnstile.render(container.current, {
        sitekey: siteKey, action, size: "flexible",
        callback: (value: string) => setToken(value),
        "expired-callback": () => setToken(""),
        "error-callback": () => setToken(""),
      });
      window.clearInterval(poll);
    };
    if (!api() && !document.querySelector("script[data-primor-turnstile]")) {
      const script = document.createElement("script");
      script.src = SCRIPT_URL; script.async = true; script.dataset.primorTurnstile = "true";
      // Remove o script que falhou: sem isso, uma nova tentativa acharia o elemento morto e nunca recarregaria.
      script.onerror = () => { script.remove(); if (!cancelled) setFailed(true); };
      document.head.appendChild(script);
    }
    poll = window.setInterval(mount, 250);
    const timeout = window.setTimeout(() => { if (!cancelled && !widgetId.current) setFailed(true); }, LOAD_TIMEOUT_MS);
    mount();
    return () => {
      cancelled = true;
      window.clearInterval(poll); window.clearTimeout(timeout);
      if (widgetId.current) api()?.remove(widgetId.current);
      widgetId.current = null;
    };
  }, [siteKey, action]);

  const reset = useCallback(() => {
    setToken("");
    if (widgetId.current) api()?.reset(widgetId.current);
  }, []);

  return { container, token, failed, reset };
}
