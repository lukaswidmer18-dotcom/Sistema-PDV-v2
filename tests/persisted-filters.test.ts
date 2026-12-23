import { describe, expect, it } from "vitest";
import { FILTER_SCOPES, FILTER_TTL_MS, clearPersistedFilters, filterKey, readPersistedFilter, writePersistedFilter } from "../src/persisted-filters";
import { createMemoryStorage } from "../src/promoter-drafts";

type Sample = { name: string };
const validate = (raw: unknown): Sample | null => (raw && typeof raw === "object" && typeof (raw as Sample).name === "string" ? { name: (raw as Sample).name } : null);
const T0 = Date.UTC(2026, 11, 23, 12, 0, 0);
const key = filterKey("u1", "visitas-admin");

describe("filtros persistidos", () => {
  it("a chave leva o usuário e a tela, com prefixo próprio", () => {
    expect(key).toBe("primor:filters:v1:u1:visitas-admin");
    expect(filterKey("u2", "visitas-admin")).not.toBe(key);
  });

  it("devolve o que foi guardado, dentro da validade", () => {
    const storage = createMemoryStorage();
    writePersistedFilter(storage, key, { name: "Ana" }, T0);
    expect(readPersistedFilter(storage, key, T0 + FILTER_TTL_MS - 1, validate)).toEqual({ name: "Ana" });
  });

  it("descarta e apaga a entrada vencida (12 h)", () => {
    const storage = createMemoryStorage();
    writePersistedFilter(storage, key, { name: "Ana" }, T0);
    expect(readPersistedFilter(storage, key, T0 + FILTER_TTL_MS, validate)).toBeNull();
    expect(storage.getItem(key)).toBeNull();
  });

  it("descarta JSON corrompido, formato antigo e valor que não passa na validação", () => {
    const storage = createMemoryStorage();
    storage.setItem(key, "{não é json");
    expect(readPersistedFilter(storage, key, T0, validate)).toBeNull();
    expect(storage.getItem(key)).toBeNull();
    storage.setItem(key, JSON.stringify({ name: "sem envelope" }));
    expect(readPersistedFilter(storage, key, T0, validate)).toBeNull();
    storage.setItem(key, JSON.stringify({ savedAt: T0, value: { name: 7 } }));
    expect(readPersistedFilter(storage, key, T0, validate)).toBeNull();
    storage.setItem(key, JSON.stringify({ savedAt: "ontem", value: { name: "Ana" } }));
    expect(readPersistedFilter(storage, key, T0, validate)).toBeNull();
  });

  it("entrada guardada no futuro (relógio mudou) não vale", () => {
    const storage = createMemoryStorage();
    writePersistedFilter(storage, key, { name: "Ana" }, T0 + 60_000);
    expect(readPersistedFilter(storage, key, T0, validate)).toBeNull();
  });

  it("sem armazenamento que aceite gravar, não quebra", () => {
    const broken = { getItem: () => { throw new Error("negado"); }, setItem: () => { throw new Error("cota"); }, removeItem: () => { throw new Error("negado"); } };
    expect(() => writePersistedFilter(broken, key, { name: "Ana" }, T0)).not.toThrow();
    expect(readPersistedFilter(broken, key, T0, validate)).toBeNull();
    expect(() => clearPersistedFilters(broken, "u1")).not.toThrow();
  });

  it("o logout apaga os filtros do usuário em todas as telas, e só os dele", () => {
    const storage = createMemoryStorage();
    for (const scope of FILTER_SCOPES) {
      writePersistedFilter(storage, filterKey("u1", scope), { name: scope }, T0);
      writePersistedFilter(storage, filterKey("u2", scope), { name: scope }, T0);
    }
    clearPersistedFilters(storage, "u1");
    for (const scope of FILTER_SCOPES) {
      expect(storage.getItem(filterKey("u1", scope))).toBeNull();
      expect(storage.getItem(filterKey("u2", scope))).not.toBeNull();
    }
  });
});
