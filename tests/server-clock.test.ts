import { describe, expect, it } from "vitest";
import { measureOffset, readClockOffset, recordServerContact, saveClockOffset, CLOCK_OFFSET_KEY } from "../src/server-clock";
import { createMemoryStorage } from "../src/promoter-drafts";

describe("measureOffset", () => {
  it("mede servidor menos aparelho no ponto médio da requisição", () => {
    // Aparelho em 12:00:00, resposta chegou 2 s depois; o servidor disse 11:57:01 (o aparelho está 3 min adiantado).
    const sent = Date.parse("2026-12-19T12:00:00.000Z");
    const received = sent + 2000;
    const offset = measureOffset("Sat, 19 Dec 2026 11:57:01 GMT", sent, received);
    // Ponto médio do aparelho: 12:00:01. Cabeçalho tem resolução de 1 s, então o servidor vale 11:57:01,5 em média.
    expect(offset?.offsetMs).toBe(Date.parse("2026-12-19T11:57:01.500Z") - Date.parse("2026-12-19T12:00:01.000Z"));
    expect(offset?.measuredAt).toBe(new Date(received).toISOString());
  });

  it("devolve null sem cabeçalho de data ou com data inválida", () => {
    expect(measureOffset(null, 0, 1)).toBeNull();
    expect(measureOffset("", 0, 1)).toBeNull();
    expect(measureOffset("não é data", 0, 1)).toBeNull();
  });

  it("não aceita resposta lenta demais: a medida perde o sentido depois de 30 s", () => {
    const sent = Date.parse("2026-12-19T12:00:00.000Z");
    expect(measureOffset("Sat, 19 Dec 2026 12:00:00 GMT", sent, sent + 30_001)).toBeNull();
    expect(measureOffset("Sat, 19 Dec 2026 12:00:00 GMT", sent, sent + 30_000)).not.toBeNull();
  });

  it("não aceita resposta que chegou antes de sair (relógio do aparelho mexido no meio)", () => {
    expect(measureOffset("Sat, 19 Dec 2026 11:57:01 GMT", 2000, 1000)).toBeNull();
  });
});

describe("guardar e ler a diferença", () => {
  it("lê o que foi guardado no último contato", () => {
    const storage = createMemoryStorage();
    saveClockOffset(storage, { offsetMs: -1500, measuredAt: "2026-12-19T12:00:00.000Z" });
    expect(readClockOffset(storage)).toEqual({ offsetMs: -1500, measuredAt: "2026-12-19T12:00:00.000Z" });
  });

  it("sem contato ainda, não há correção", () => {
    expect(readClockOffset(createMemoryStorage())).toBeNull();
  });

  it("valor guardado corrompido vira 'sem correção', não erro", () => {
    const storage = createMemoryStorage();
    storage.setItem(CLOCK_OFFSET_KEY, "{quebrado");
    expect(readClockOffset(storage)).toBeNull();
    storage.setItem(CLOCK_OFFSET_KEY, JSON.stringify({ offsetMs: "x", measuredAt: 1 }));
    expect(readClockOffset(storage)).toBeNull();
  });

  it("recordServerContact guarda a diferença a partir de uma resposta", () => {
    const storage = createMemoryStorage();
    const sent = Date.parse("2026-12-19T12:00:00.000Z");
    recordServerContact(new Headers({ Date: "Sat, 19 Dec 2026 12:00:05 GMT" }), sent, sent, storage);
    expect(readClockOffset(storage)?.offsetMs).toBe(5500);
  });

  it("resposta sem data não apaga a última diferença boa", () => {
    const storage = createMemoryStorage();
    saveClockOffset(storage, { offsetMs: 42, measuredAt: "2026-12-19T12:00:00.000Z" });
    recordServerContact(new Headers(), 0, 1, storage);
    expect(readClockOffset(storage)?.offsetMs).toBe(42);
  });

  it("se o aparelho não deixa gravar, o contato é ignorado sem derrubar a requisição", () => {
    const broken = { getItem: () => null, setItem: () => { throw new Error("cheio"); }, removeItem: () => undefined };
    expect(() => recordServerContact(new Headers({ Date: "Sat, 19 Dec 2026 12:00:05 GMT" }), 0, 1, broken)).not.toThrow();
  });
});
