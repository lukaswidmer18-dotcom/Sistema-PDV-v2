// Registro do service worker (public/sw.js) e pré-carga dos pedaços lazy do fluxo do promotor.
// O service worker guarda a casca do app para abrir sem rede; nunca toca em /api (dados ficam no pacote local do app).

export const SERVICE_WORKER_URL = "/sw.js";

export interface ServiceWorkerHost {
  readonly isProduction: boolean;
  readonly serviceWorker: Pick<ServiceWorkerContainer, "register"> | undefined;
  readonly onLoad: (listener: () => void) => void;
  readonly isLoaded: () => boolean;
}

export type RegistrationOutcome = "registered" | "unsupported" | "development" | "failed";

/** Registra o service worker só em produção e só onde o navegador suporta. Falha de registro nunca quebra o app. */
export async function registerServiceWorker(host: ServiceWorkerHost): Promise<RegistrationOutcome> {
  if (!host.isProduction) return "development";
  if (!host.serviceWorker) return "unsupported";
  const serviceWorker = host.serviceWorker;
  await new Promise<void>((resolve) => {
    if (host.isLoaded()) resolve();
    else host.onLoad(resolve);
  });
  try {
    await serviceWorker.register(SERVICE_WORKER_URL, { scope: "/", updateViaCache: "none" });
    return "registered";
  } catch {
    return "failed";
  }
}

export function browserServiceWorkerHost(): ServiceWorkerHost {
  return {
    isProduction: import.meta.env.PROD,
    serviceWorker: typeof navigator !== "undefined" && "serviceWorker" in navigator ? navigator.serviceWorker : undefined,
    onLoad: (listener) => window.addEventListener("load", listener, { once: true }),
    isLoaded: () => document.readyState === "complete",
  };
}

/** Importa os pedaços lazy que o promotor usa em campo, para o service worker guardá-los antes de faltar sinal. */
export function warmPromoterChunks(loaders: ReadonlyArray<() => Promise<unknown>>): void {
  for (const load of loaders) void load().catch(() => undefined);
}
