import { describe, expect, it } from "vitest";
import { readCachedConsent, saveCachedConsent } from "../src/consent-cache";
import type { ConsentState } from "../src/consent-term-domain";
import type { StorageLike } from "../src/promoter-drafts";

const memory = (): StorageLike & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, getItem: (key) => data.get(key) ?? null, setItem: (key, value) => { data.set(key, value); }, removeItem: (key) => { data.delete(key); } };
};
const term = { id: "t1", versionNumber: 2, title: "Termo de ciência de localização", body: "Texto de teste.", publishedAt: "2026-12-22 12:40:00" };

describe("cópia local do Termo de ciência", () => {
  it("guarda e devolve cada estado que o servidor dá", () => {
    const storage = memory();
    const states: ConsentState[] = [{ status: "missing" }, { status: "pending", term }, { status: "accepted", term, acceptedAt: "2026-12-22 12:41:00" }];
    for (const state of states) {
      saveCachedConsent(storage, "u1", state);
      expect(readCachedConsent(storage, "u1")).toEqual(state);
    }
  });

  it("é por usuário: outro usuário no mesmo aparelho não herda o aceite", () => {
    const storage = memory();
    saveCachedConsent(storage, "u1", { status: "accepted", term, acceptedAt: "2026-12-22 12:41:00" });
    expect(readCachedConsent(storage, "u2")).toBeNull();
  });

  it("sem cópia, ou com cópia ilegível ou incompleta, devolve null e o app pergunta ao servidor", () => {
    const storage = memory();
    expect(readCachedConsent(storage, "u1")).toBeNull();
    for (const bad of ["não é json", "[]", "null", JSON.stringify({ status: "accepted", term })]) {
      storage.data.set("primor:consent-state:v1:u1", bad);
      expect(readCachedConsent(storage, "u1")).toBeNull();
    }
    storage.data.set("primor:consent-state:v1:u1", JSON.stringify({ status: "pending", term: { ...term, versionNumber: 0 } }));
    expect(readCachedConsent(storage, "u1")).toBeNull();
    storage.data.set("primor:consent-state:v1:u1", JSON.stringify({ status: "desconhecido", term }));
    expect(readCachedConsent(storage, "u1")).toBeNull();
  });

  it("sem espaço para gravar não quebra nada", () => {
    const full: StorageLike = { getItem: () => null, setItem: () => { throw new Error("QuotaExceededError"); }, removeItem: () => undefined };
    expect(() => saveCachedConsent(full, "u1", { status: "missing" })).not.toThrow();
  });
});
