import { describe, expect, it, vi } from "vitest";
import { describePersistentStorage, ensurePersistentStorage, ensurePersistentStorageOnOpen, PERSIST_ASKED_KEY } from "../src/persistent-storage";
import { createMemoryStorage } from "../src/promoter-drafts";

const nav = (storage: unknown) => ({ storage }) as never;

describe("ensurePersistentStorage", () => {
  it("já persistente: confirma sem pedir de novo", async () => {
    const persist = vi.fn();
    expect(await ensurePersistentStorage(nav({ persisted: async () => true, persist }))).toBe("granted");
    expect(persist).not.toHaveBeenCalled();
  });

  it("ainda não persistente: pede e devolve concedido", async () => {
    const persist = vi.fn().mockResolvedValue(true);
    expect(await ensurePersistentStorage(nav({ persisted: async () => false, persist }))).toBe("granted");
    expect(persist).toHaveBeenCalledOnce();
  });

  it("o navegador nega o pedido: devolve negado", async () => {
    expect(await ensurePersistentStorage(nav({ persisted: async () => false, persist: async () => false }))).toBe("denied");
  });

  it("sem a API de armazenamento persistente: não suportado", async () => {
    expect(await ensurePersistentStorage(nav(undefined))).toBe("unsupported");
    expect(await ensurePersistentStorage(nav({ persisted: async () => false }))).toBe("unsupported");
  });

  it("erro ao consultar ou pedir conta como negado, sem derrubar o app", async () => {
    expect(await ensurePersistentStorage(nav({ persisted: async () => { throw new Error("x"); }, persist: async () => true }))).toBe("granted");
    expect(await ensurePersistentStorage(nav({ persisted: async () => false, persist: async () => { throw new Error("x"); } }))).toBe("denied");
  });

  it("navegador sem `persisted` mas com `persist` ainda pede", async () => {
    expect(await ensurePersistentStorage(nav({ persist: async () => true }))).toBe("granted");
  });
});

describe("describePersistentStorage", () => {
  it("diz em português o que cada resposta significa, e o pedido negado fala do risco", () => {
    expect(describePersistentStorage(null)).toMatch(/Verificando/);
    expect(describePersistentStorage("granted")).toMatch(/ativado/);
    expect(describePersistentStorage("denied")).toMatch(/negou/);
    expect(describePersistentStorage("denied")).toMatch(/apagar/);
    expect(describePersistentStorage("unsupported")).toMatch(/não oferece/);
  });
});

describe("ensurePersistentStorageOnOpen (não repetir o pedido a cada abertura)", () => {
  const DAY = 24 * 60 * 60 * 1000;
  const deniedNav = (persist: ReturnType<typeof vi.fn>) => nav({ persisted: async () => false, persist });

  it("na primeira abertura pede e guarda quando pediu", async () => {
    const storage = createMemoryStorage();
    const persist = vi.fn().mockResolvedValue(false);
    expect(await ensurePersistentStorageOnOpen(deniedNav(persist), storage, 1000)).toBe("denied");
    expect(persist).toHaveBeenCalledOnce();
    expect(storage.getItem(PERSIST_ASKED_KEY)).toBe("1000");
  });

  it("nas aberturas seguintes, dentro de 7 dias, só consulta e não pede de novo (o Firefox mostraria um aviso)", async () => {
    const storage = createMemoryStorage();
    const persist = vi.fn().mockResolvedValue(false);
    await ensurePersistentStorageOnOpen(deniedNav(persist), storage, 1000);
    expect(await ensurePersistentStorageOnOpen(deniedNav(persist), storage, 1000 + 3 * DAY)).toBe("denied");
    expect(persist).toHaveBeenCalledOnce();
  });

  it("passados 7 dias volta a pedir, porque o navegador pode ter passado a conceder (app instalado)", async () => {
    const storage = createMemoryStorage();
    const persist = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    await ensurePersistentStorageOnOpen(deniedNav(persist), storage, 1000);
    expect(await ensurePersistentStorageOnOpen(deniedNav(persist), storage, 1000 + 8 * DAY)).toBe("granted");
    expect(persist).toHaveBeenCalledTimes(2);
  });

  it("se já está persistente, confirma sem pedir", async () => {
    const persist = vi.fn();
    expect(await ensurePersistentStorageOnOpen(nav({ persisted: async () => true, persist }), createMemoryStorage(), 1)).toBe("granted");
    expect(persist).not.toHaveBeenCalled();
  });

  it("sem a API, devolve não suportado sem guardar nada", async () => {
    const storage = createMemoryStorage();
    expect(await ensurePersistentStorageOnOpen(nav(undefined), storage, 1)).toBe("unsupported");
    expect(storage.getItem(PERSIST_ASKED_KEY)).toBeNull();
  });
});

