import { describe, expect, it } from "vitest";
import { PACKAGE_MAX_AGE_MS, canStartJourney, packageAgeLabel, pendingFromEarlierDays, previousDaysNotice } from "../src/package-age";
import type { QueueRecord } from "../src/offline-queue";

const ZONE = "America/Sao_Paulo";
const HOUR = 3_600_000;

describe("packageAgeLabel: a idade do pacote que o Promotor vê", () => {
  it("mostra o dia e a hora em que o pacote foi baixado, no fuso da Região", () => {
    // 21/12/2026 11:30 UTC = 08:30 em São Paulo (UTC-3)
    expect(packageAgeLabel("2026-12-21T11:30:00.000Z", ZONE)).toBe("Rota de 21/12 às 08:30");
  });

  it("o dia muda junto com o fuso: 01:30 UTC ainda é o dia anterior em São Paulo", () => {
    expect(packageAgeLabel("2026-12-22T01:30:00.000Z", ZONE)).toBe("Rota de 21/12 às 22:30");
  });

  it("instante ilegível não quebra a tela: devolve texto vazio", () => {
    expect(packageAgeLabel("ontem", ZONE)).toBe("");
  });
});

describe("canStartJourney: pode iniciar a Jornada com este pacote?", () => {
  const now = new Date("2026-12-22T12:00:00.000Z");
  const fresh = new Date(now.getTime() - 5 * HOUR).toISOString();
  const base = { online: false, packageGeneratedAt: fresh, hasTodayRoute: true, now, timeZone: ZONE };

  it("com conexão quem decide é o servidor, mesmo sem pacote ou com pacote velho", () => {
    expect(canStartJourney({ ...base, online: true, packageGeneratedAt: null })).toEqual({ allowed: true, reason: "" });
    expect(canStartJourney({ ...base, online: true, packageGeneratedAt: "2026-01-01T00:00:00.000Z", hasTodayRoute: false }).allowed).toBe(true);
  });

  it("sem conexão vale com pacote de até 2 dias que tenha a Rota de hoje", () => {
    expect(canStartJourney(base)).toEqual({ allowed: true, reason: "" });
    expect(canStartJourney({ ...base, packageGeneratedAt: new Date(now.getTime() - PACKAGE_MAX_AGE_MS).toISOString() }).allowed).toBe(true);
  });

  it("sem conexão, pacote com mais de 2 dias bloqueia e diz de quando é a Rota", () => {
    const decision = canStartJourney({ ...base, packageGeneratedAt: new Date(now.getTime() - PACKAGE_MAX_AGE_MS - 1000).toISOString() });
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toMatch(/Rota de 20\/12 às 08:59/);
    expect(decision.reason).toMatch(/conect/i);
  });

  it("sem conexão, pacote sem a Rota de hoje ou sem pacote bloqueia, exceto dia sem Rota", () => {
    expect(canStartJourney({ ...base, hasTodayRoute: false }).allowed).toBe(false);
    expect(canStartJourney({ ...base, hasTodayRoute: false, dayOff: true }).allowed).toBe(true);
    const none = canStartJourney({ ...base, packageGeneratedAt: null });
    expect(none.allowed).toBe(false);
    expect(none.reason).toMatch(/Rota salva/i);
  });

  it("pacote baixado no futuro (relógio errado) não bloqueia por idade", () => {
    expect(canStartJourney({ ...base, packageGeneratedAt: new Date(now.getTime() + HOUR).toISOString() }).allowed).toBe(true);
  });
});

describe("pendência de dias anteriores", () => {
  const record = (overrides: Partial<QueueRecord>): QueueRecord => ({
    id: crypto.randomUUID(), userId: "u1", visitId: "v1", sequence: 1, order: 1, kind: "form-record", state: "saved", formatVersion: 2,
    rawAt: "2026-12-21T15:00:00.000Z", correctedAt: null, label: "Validade", payload: {}, attempts: 0, ...overrides,
  } as QueueRecord);

  it("conta o que o envio ainda vai mandar e foi feito antes de hoje, pelo dia local da Região", () => {
    const records = [
      record({ rawAt: "2026-12-21T15:00:00.000Z" }),
      record({ rawAt: "2026-12-22T14:00:00.000Z" }),
      record({ rawAt: "2026-12-20T15:00:00.000Z", state: "sending" }),
      record({ rawAt: "2026-12-20T15:00:00.000Z", state: "rejected" }),
      record({ rawAt: "2026-12-20T15:00:00.000Z", state: "problem" }),
      record({ rawAt: "2026-12-20T15:00:00.000Z", state: "confirmed" }),
    ];
    expect(pendingFromEarlierDays(records, "2026-12-22", ZONE)).toBe(2);
  });

  it("usa o instante corrigido quando há, e a madrugada UTC ainda é o dia anterior na Região", () => {
    const records = [record({ rawAt: "2026-12-22T01:00:00.000Z", correctedAt: "2026-12-22T01:00:30.000Z" })];
    expect(pendingFromEarlierDays(records, "2026-12-22", ZONE)).toBe(1);
  });

  it("registro com instante ilegível não conta como de outro dia", () => {
    expect(pendingFromEarlierDays([record({ rawAt: "lixo" })], "2026-12-22", ZONE)).toBe(0);
  });

  it("o aviso diz quantos itens há e que o app tenta enviar primeiro, sem bloquear", () => {
    expect(previousDaysNotice(0)).toBe("");
    expect(previousDaysNotice(1)).toMatch(/1 envio de dias anteriores/);
    expect(previousDaysNotice(3)).toMatch(/3 envios de dias anteriores/);
    expect(previousDaysNotice(3)).toMatch(/tentando enviar/i);
  });
});
