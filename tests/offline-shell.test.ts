import { describe, expect, it, vi } from "vitest";
import { SERVICE_WORKER_URL, registerServiceWorker, warmPromoterChunks, type ServiceWorkerHost } from "../src/offline-shell";

function host(overrides: Partial<ServiceWorkerHost> = {}): ServiceWorkerHost {
  return {
    isProduction: true,
    serviceWorker: { register: vi.fn().mockResolvedValue({}) },
    onLoad: (listener) => listener(),
    isLoaded: () => true,
    ...overrides,
  };
}

describe("registerServiceWorker", () => {
  it("não registra fora de produção", async () => {
    const register = vi.fn();
    expect(await registerServiceWorker(host({ isProduction: false, serviceWorker: { register } }))).toBe("development");
    expect(register).not.toHaveBeenCalled();
  });

  it("avisa quando o navegador não suporta", async () => {
    expect(await registerServiceWorker(host({ serviceWorker: undefined }))).toBe("unsupported");
  });

  it("registra /sw.js na raiz sem cache HTTP do script", async () => {
    const register = vi.fn().mockResolvedValue({});
    expect(await registerServiceWorker(host({ serviceWorker: { register } }))).toBe("registered");
    expect(register).toHaveBeenCalledWith(SERVICE_WORKER_URL, { scope: "/", updateViaCache: "none" });
  });

  it("espera o evento load quando a página ainda carrega", async () => {
    const register = vi.fn().mockResolvedValue({});
    let fireLoad: () => void = () => undefined;
    const pending = registerServiceWorker(host({ serviceWorker: { register }, isLoaded: () => false, onLoad: (listener) => { fireLoad = listener; } }));
    await Promise.resolve();
    expect(register).not.toHaveBeenCalled();
    fireLoad();
    expect(await pending).toBe("registered");
    expect(register).toHaveBeenCalledTimes(1);
  });

  it("engole falha de registro sem quebrar o app", async () => {
    const register = vi.fn().mockRejectedValue(new Error("SecurityError"));
    expect(await registerServiceWorker(host({ serviceWorker: { register } }))).toBe("failed");
  });
});

describe("warmPromoterChunks", () => {
  it("dispara todos os carregadores e ignora falhas", async () => {
    const ok = vi.fn().mockResolvedValue({});
    const broken = vi.fn().mockRejectedValue(new Error("offline"));
    warmPromoterChunks([ok, broken]);
    await Promise.resolve();
    expect(ok).toHaveBeenCalledTimes(1);
    expect(broken).toHaveBeenCalledTimes(1);
  });
});
