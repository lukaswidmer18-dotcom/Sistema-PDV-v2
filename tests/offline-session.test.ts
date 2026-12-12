import { describe, expect, it } from "vitest";
import { REMEMBERED_PROMOTER_KEY, forgetPromoter, loadRememberedPromoter, offlinePromoterSession, rememberPromoter } from "../src/offline-session";
import { createMemoryStorage } from "../src/promoter-drafts";

const ana = { id: "u1", companyId: "c1", companyName: "Empresa", username: "Ana", email: null, role: "promotor" };

describe("sessão offline do Promotor", () => {
  it("lembra só Promotores e devolve os mesmos dados", () => {
    const storage = createMemoryStorage();
    expect(rememberPromoter(storage, { ...ana, role: "admin" })).toBe(false);
    expect(loadRememberedPromoter(storage)).toBeNull();
    expect(rememberPromoter(storage, ana)).toBe(true);
    expect(loadRememberedPromoter(storage)).toEqual({ ...ana, mustChangePassword: false });
  });

  it("esquece o Promotor ao sair", () => {
    const storage = createMemoryStorage();
    rememberPromoter(storage, ana);
    forgetPromoter(storage);
    expect(loadRememberedPromoter(storage)).toBeNull();
  });

  it("não confia em conteúdo corrompido ou com papel trocado", () => {
    const storage = createMemoryStorage();
    storage.setItem(REMEMBERED_PROMOTER_KEY, "{quebrado");
    expect(loadRememberedPromoter(storage)).toBeNull();
    storage.setItem(REMEMBERED_PROMOTER_KEY, JSON.stringify({ ...ana, role: "admin" }));
    expect(loadRememberedPromoter(storage)).toBeNull();
    storage.setItem(REMEMBERED_PROMOTER_KEY, JSON.stringify({ id: 7 }));
    expect(loadRememberedPromoter(storage)).toBeNull();
  });

  it("só abre offline quando há pacote de Rota válido salvo para esse Promotor", async () => {
    const storage = createMemoryStorage();
    rememberPromoter(storage, ana);
    expect(await offlinePromoterSession(storage, async (id) => id === "u1")).toMatchObject({ id: "u1" });
    expect(await offlinePromoterSession(storage, async () => false)).toBeNull();
    expect(await offlinePromoterSession(storage, async () => { throw new Error("IndexedDB indisponível"); })).toBeNull();
    expect(await offlinePromoterSession(createMemoryStorage(), async () => true)).toBeNull();
  });
});
