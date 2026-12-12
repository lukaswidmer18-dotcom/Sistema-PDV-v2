import { beforeEach, describe, expect, it } from "vitest";
import { FORGOTTEN_JOURNEY_REASON, FORGOTTEN_VISIT_REASON, SCHEDULED_LIMITS, closeForgottenJourneys, closeForgottenVisits, systemEndInstant } from "../src/scheduled-jobs";
import { createTestDatabase } from "./d1-sqlite";
import { addEvent, addJourney, addPhoto, addVisit, count, one, seedCompany } from "./scheduled-fixture";

let ctx: ReturnType<typeof createTestDatabase>;
beforeEach(() => {
  ctx = createTestDatabase();
  seedCompany(ctx.sqlite);
});

const at = (value: string) => new Date(value);
const journey = (id: string) => one<{ ended_at: string | null; ended_by_system: number; end_reason: string | null; started_at: string; ended_latitude: number | null; ended_longitude: number | null }>(
  ctx.sqlite, "SELECT ended_at,ended_by_system,end_reason,started_at,ended_latitude,ended_longitude FROM journeys WHERE id=?", id);

describe("Jornada esquecida: 03:00 no fuso da Região", () => {
  beforeEach(() => addJourney(ctx.sqlite, { id: "j1", localDate: "2026-12-11", startedAt: "2026-12-11 11:00:00", lat: -23.5 }));

  it("não encerra antes das 03:00 locais (05:59 UTC em São Paulo) e encerra às 03:00 locais (06:00 UTC)", async () => {
    expect(await closeForgottenJourneys(ctx.d1, "c1", at("2026-12-12T05:59:59Z"))).toEqual({ closed: 0, remaining: 0, skipped: 0 });
    expect(journey("j1").ended_at).toBeNull();
    expect(await closeForgottenJourneys(ctx.d1, "c1", at("2026-12-12T06:00:00Z"))).toEqual({ closed: 1, remaining: 0, skipped: 0 });
    expect(journey("j1")).toMatchObject({ ended_by_system: 1, end_reason: FORGOTTEN_JOURNEY_REASON });
  });

  it("sem nenhum registro do Promotor, o fim é igual ao início: o sistema não inventa hora, e não lê localização", async () => {
    await closeForgottenJourneys(ctx.d1, "c1", at("2026-12-12T07:00:00Z"));
    const closed = journey("j1");
    expect(closed.ended_at).toBe("2026-12-11 11:00:00");
    expect(closed.started_at).toBe("2026-12-11 11:00:00");
    expect(closed.ended_latitude).toBeNull();
    expect(closed.ended_longitude).toBeNull();
    expect(one(ctx.sqlite, "SELECT started_latitude AS lat FROM journeys WHERE id='j1'")).toEqual({ lat: -23.5 });
  });

  it("o fim é o instante do último registro (Visita, evento ou foto, em formatos de data diferentes), nunca as 03:00", async () => {
    addVisit(ctx.sqlite, { id: "v1", journeyId: "j1", startedAt: "2026-12-11 12:00:00", status: "COMPLETED", completedAt: "2026-12-11 12:40:00" });
    addEvent(ctx.sqlite, "v1", "2026-12-11T13:05:00.000Z");
    addPhoto(ctx.sqlite, { id: "ph1", visitId: "v1", capturedAt: "2026-12-11T14:20:30.123Z" });
    addEvent(ctx.sqlite, "v1", "2026-12-11T10:00:00Z");
    await closeForgottenJourneys(ctx.d1, "c1", at("2026-12-12T07:00:00Z"));
    expect(journey("j1").ended_at).toBe("2026-12-11 14:20:30");
  });

  it("ignora registros de outra Jornada e de outra Empresa", async () => {
    addJourney(ctx.sqlite, { id: "j-other", zone: "ny", localDate: "2026-12-11", startedAt: "2026-12-11 15:00:00" });
    addVisit(ctx.sqlite, { id: "v-other", journeyId: "j-other", zone: "ny", startedAt: "2026-12-11 19:00:00", status: "COMPLETED", completedAt: "2026-12-11 19:30:00" });
    await closeForgottenJourneys(ctx.d1, "c1", at("2026-12-12T09:00:00Z"));
    expect(journey("j1").ended_at).toBe("2026-12-11 11:00:00");
    expect(journey("j-other").ended_at).toBe("2026-12-11 19:30:00");
  });

  it("limita o fim ao relógio quando um evento traz hora no futuro", async () => {
    addVisit(ctx.sqlite, { id: "v1", journeyId: "j1", startedAt: "2026-12-11 12:00:00", status: "COMPLETED", completedAt: "2026-12-11 12:10:00" });
    addEvent(ctx.sqlite, "v1", "2027-06-01T00:00:00Z");
    await closeForgottenJourneys(ctx.d1, "c1", at("2026-12-12T06:30:00Z"));
    expect(journey("j1").ended_at).toBe("2026-12-12 06:00:00");
  });

  it("apaga a última posição ao vivo da Jornada encerrada", async () => {
    ctx.sqlite.exec("INSERT INTO live_locations(user_id,company_id,journey_id,latitude,longitude) VALUES ('c1-p-sp','c1','j1',-23.5,-46.6)");
    await closeForgottenJourneys(ctx.d1, "c1", at("2026-12-12T07:00:00Z"));
    expect(count(ctx.sqlite, "SELECT COUNT(*) AS n FROM live_locations")).toBe(0);
  });

  it("é idempotente: a segunda execução não muda nada", async () => {
    await closeForgottenJourneys(ctx.d1, "c1", at("2026-12-12T07:00:00Z"));
    const before = journey("j1");
    expect(await closeForgottenJourneys(ctx.d1, "c1", at("2026-12-13T07:00:00Z"))).toEqual({ closed: 0, remaining: 0, skipped: 0 });
    expect(journey("j1")).toEqual(before);
  });

  it("não toca em Jornada que o Promotor já encerrou", async () => {
    addJourney(ctx.sqlite, { id: "j-done", zone: "ny", localDate: "2026-12-10", startedAt: "2026-12-10 14:00:00", endedAt: "2026-12-10 22:00:00" });
    await closeForgottenJourneys(ctx.d1, "c1", at("2026-12-12T09:00:00Z"));
    expect(journey("j-done")).toMatchObject({ ended_at: "2026-12-10 22:00:00", ended_by_system: 0, end_reason: null });
  });

  it("não mexe em Jornada de outra Empresa que esteja no mesmo banco", async () => {
    seedCompany(ctx.sqlite, "c2");
    addJourney(ctx.sqlite, { id: "j-c2", companyId: "c2", localDate: "2026-12-11", startedAt: "2026-12-11 11:00:00" });
    await closeForgottenJourneys(ctx.d1, "c1", at("2026-12-12T07:00:00Z"));
    expect(journey("j-c2").ended_at).toBeNull();
  });
});

describe("fuso e horário de verão", () => {
  it("o mesmo instante encerra uns e não outros, conforme o fuso de cada Região", async () => {
    addJourney(ctx.sqlite, { id: "j-sp", zone: "sp", localDate: "2026-12-11", startedAt: "2026-12-11 12:00:00" });
    addJourney(ctx.sqlite, { id: "j-ny", zone: "ny", localDate: "2026-12-11", startedAt: "2026-12-11 14:00:00" });
    addJourney(ctx.sqlite, { id: "j-tokyo", zone: "tokyo", localDate: "2026-12-11", startedAt: "2026-12-11 01:00:00" });
    // 06:00 UTC de 12/12: 03:00 em São Paulo (vence agora), 01:00 em Nova York (ainda não) e 15:00 em Tóquio (venceu às 18:00 UTC de 11/12).
    const result = await closeForgottenJourneys(ctx.d1, "c1", at("2026-12-12T06:00:00Z"));
    expect(result.closed).toBe(2);
    expect(journey("j-sp").ended_by_system).toBe(1);
    expect(journey("j-tokyo").ended_by_system).toBe(1);
    expect(journey("j-ny").ended_at).toBeNull();
    expect((await closeForgottenJourneys(ctx.d1, "c1", at("2026-12-12T08:00:00Z"))).closed).toBe(1);
    expect(journey("j-ny").ended_by_system).toBe(1);
  });

  it("Nova York no início do horário de verão: 03:00 local é 07:00 UTC, e não 08:00", async () => {
    addJourney(ctx.sqlite, { id: "j-dst", zone: "ny", localDate: "2026-03-07", startedAt: "2026-03-07 15:00:00" });
    expect((await closeForgottenJourneys(ctx.d1, "c1", at("2026-03-08T06:59:00Z"))).closed).toBe(0);
    expect((await closeForgottenJourneys(ctx.d1, "c1", at("2026-03-08T07:00:00Z"))).closed).toBe(1);
  });

  it("Nova York no fim do horário de verão: 03:00 local é 08:00 UTC, e não 07:00", async () => {
    addJourney(ctx.sqlite, { id: "j-dst", zone: "ny", localDate: "2026-10-31", startedAt: "2026-10-31 15:00:00" });
    expect((await closeForgottenJourneys(ctx.d1, "c1", at("2026-11-01T07:59:00Z"))).closed).toBe(0);
    expect((await closeForgottenJourneys(ctx.d1, "c1", at("2026-11-01T08:00:00Z"))).closed).toBe(1);
  });
});

describe("lote limitado", () => {
  it("encerra só o lote, conta o resto e termina nas execuções seguintes", async () => {
    for (const [index, zone] of (["sp", "ny", "tokyo"] as const).entries()) addJourney(ctx.sqlite, { id: `j${index}`, zone, localDate: "2026-12-01", startedAt: `2026-12-01 1${index}:00:00` });
    const limits = { ...SCHEDULED_LIMITS, closeBatch: 2 };
    const now = at("2026-12-12T12:00:00Z");
    expect(await closeForgottenJourneys(ctx.d1, "c1", now, limits)).toEqual({ closed: 2, remaining: 1, skipped: 0 });
    expect(count(ctx.sqlite, "SELECT COUNT(*) AS n FROM journeys WHERE ended_at IS NULL")).toBe(1);
    expect(await closeForgottenJourneys(ctx.d1, "c1", now, limits)).toEqual({ closed: 1, remaining: 0, skipped: 0 });
    expect(await closeForgottenJourneys(ctx.d1, "c1", now, limits)).toEqual({ closed: 0, remaining: 0, skipped: 0 });
  });
});

describe("Visita esquecida", () => {
  beforeEach(() => addJourney(ctx.sqlite, { id: "j1", localDate: "2026-12-11", startedAt: "2026-12-11 11:00:00" }));

  it("vira incompleta com motivo, sem localização, com fim igual ao último registro, e entra na revisão só do Admin", async () => {
    addVisit(ctx.sqlite, { id: "v1", journeyId: "j1", startedAt: "2026-12-11 12:00:00" });
    addEvent(ctx.sqlite, "v1", "2026-12-11T12:30:00.000Z");
    expect(await closeForgottenVisits(ctx.d1, "c1", at("2026-12-12T05:59:00Z"))).toEqual({ closed: 0, remaining: 0, skipped: 0 });
    expect(await closeForgottenVisits(ctx.d1, "c1", at("2026-12-12T06:00:00Z"))).toEqual({ closed: 1, remaining: 0, skipped: 0 });
    expect(one(ctx.sqlite, "SELECT status,completed_at,incomplete_reason,end_latitude,end_longitude,started_at FROM visits WHERE id='v1'")).toEqual({
      status: "INCOMPLETE", completed_at: "2026-12-11 12:30:00", incomplete_reason: FORGOTTEN_VISIT_REASON, end_latitude: null, end_longitude: null, started_at: "2026-12-11 12:00:00",
    });
    expect(one(ctx.sqlite, "SELECT reason,audience,active FROM visit_review_flags WHERE visit_id='v1'")).toEqual({ reason: "closed_by_system", audience: "ADMIN", active: 1 });
  });

  it("é idempotente e não cria segunda pendência", async () => {
    addVisit(ctx.sqlite, { id: "v1", journeyId: "j1", startedAt: "2026-12-11 12:00:00" });
    await closeForgottenVisits(ctx.d1, "c1", at("2026-12-12T07:00:00Z"));
    expect(await closeForgottenVisits(ctx.d1, "c1", at("2026-12-12T08:00:00Z"))).toEqual({ closed: 0, remaining: 0, skipped: 0 });
    expect(count(ctx.sqlite, "SELECT COUNT(*) AS n FROM visit_review_flags")).toBe(1);
  });

  it("não encerra Visita do dia corrente nem Visita já concluída", async () => {
    addVisit(ctx.sqlite, { id: "today", journeyId: "j1", startedAt: "2026-12-12 09:00:00", localDate: "2026-12-12" });
    addVisit(ctx.sqlite, { id: "done", journeyId: "j1", startedAt: "2026-12-10 12:00:00", status: "COMPLETED", completedAt: "2026-12-10 12:30:00" });
    await closeForgottenVisits(ctx.d1, "c1", at("2026-12-12T12:00:00Z"));
    expect(count(ctx.sqlite, "SELECT COUNT(*) AS n FROM visits WHERE status='IN_PROGRESS'")).toBe(1);
    expect(one(ctx.sqlite, "SELECT status FROM visits WHERE id='done'")).toEqual({ status: "COMPLETED" });
  });

  it("o dia da Visita é o dia em que começou (início depois da meia-noite local pertence ao dia novo)", async () => {
    addVisit(ctx.sqlite, { id: "night", journeyId: "j1", startedAt: "2026-12-12 04:00:00", localDate: "2026-12-12" });
    expect((await closeForgottenVisits(ctx.d1, "c1", at("2026-12-13T05:59:00Z"))).closed).toBe(0);
    expect((await closeForgottenVisits(ctx.d1, "c1", at("2026-12-13T06:00:00Z"))).closed).toBe(1);
  });

  it("Visita sem fuso conhecido é pulada e contada, não encerrada", async () => {
    addVisit(ctx.sqlite, { id: "legacy", journeyId: null, startedAt: "2026-12-01 12:00:00", localDate: null });
    ctx.sqlite.exec("UPDATE visits SET time_zone=NULL WHERE id='legacy'; UPDATE users SET region_id=NULL WHERE id='c1-p-sp'");
    expect(await closeForgottenVisits(ctx.d1, "c1", at("2026-12-12T12:00:00Z"))).toEqual({ closed: 0, remaining: 0, skipped: 1 });
  });

  it("encerra a Visita esquecida antes da Jornada, no mesmo ciclo, e o fim da Jornada acompanha o último registro", async () => {
    addVisit(ctx.sqlite, { id: "v1", journeyId: "j1", startedAt: "2026-12-11 12:00:00" });
    addEvent(ctx.sqlite, "v1", "2026-12-11T15:45:00Z");
    const now = at("2026-12-12T06:00:00Z");
    await closeForgottenVisits(ctx.d1, "c1", now);
    expect((await closeForgottenJourneys(ctx.d1, "c1", now)).closed).toBe(1);
    expect(journey("j1")).toMatchObject({ ended_at: "2026-12-11 15:45:00", ended_by_system: 1 });
  });

  it("Jornada com Visita ainda legitimamente em andamento (do dia novo) fica aberta para a execução seguinte", async () => {
    addVisit(ctx.sqlite, { id: "late", journeyId: "j1", startedAt: "2026-12-12 05:30:00", localDate: "2026-12-12" });
    const now = at("2026-12-12T06:00:00Z");
    await closeForgottenVisits(ctx.d1, "c1", now);
    expect(await closeForgottenJourneys(ctx.d1, "c1", now)).toEqual({ closed: 0, remaining: 0, skipped: 1 });
    expect(journey("j1").ended_at).toBeNull();
    expect(one(ctx.sqlite, "SELECT status FROM visits WHERE id='late'")).toEqual({ status: "IN_PROGRESS" });
  });
});

describe("fim registrado", () => {
  const closing = at("2026-12-12T06:00:00Z");
  const now = at("2026-12-12T07:00:00Z");
  it("usa o último registro; sem registro, o início; nunca o corte", () => {
    expect(systemEndInstant("2026-12-11 11:00:00", "2026-12-11 14:00:00", closing, now)).toBe("2026-12-11 14:00:00");
    expect(systemEndInstant("2026-12-11 11:00:00", null, closing, now)).toBe("2026-12-11 11:00:00");
    expect(systemEndInstant("2026-12-11 11:00:00", "2026-12-11 09:00:00", closing, now)).toBe("2026-12-11 11:00:00");
    expect(systemEndInstant("2026-12-11 11:00:00", "2026-12-13 09:00:00", closing, now)).toBe("2026-12-12 06:00:00");
  });
});
