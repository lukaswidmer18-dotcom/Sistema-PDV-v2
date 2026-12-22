import { describe, expect, it } from "vitest";
import type { Journey } from "../src/app-types";
import {
  JOURNEY_FINISHED_OFFLINE_NOTICE, JOURNEY_STARTED_OFFLINE_NOTICE, hasJourneyFinishPending, localJourneyOf, overlayJourney, startRefusalNotice,
} from "../src/offline-journey";
import type { PendingItem } from "../src/promoter-drafts";

const TZ = "America/Sao_Paulo";
const JOURNEY = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

let n = 0;
const item = (overrides: Partial<PendingItem> & Pick<PendingItem, "kind" | "visitId">): PendingItem => {
  n += 1;
  return { id: `r${n}`, createdAt: "2026-12-22T12:40:00.000Z", label: "Envio", payload: {}, attempts: 0, ...overrides };
};
const start = (overrides: Partial<PendingItem> = {}) => item({ kind: "journey-start", visitId: JOURNEY, payload: { latitude: -22.9, longitude: -47.06, accuracy: 20 }, ...overrides });
const finish = (overrides: Partial<PendingItem> = {}) => item({ kind: "journey-finish", visitId: JOURNEY, ...overrides });
const serverJourney = (id = JOURNEY): Journey => ({ id, local_date: "2026-12-22", time_zone: TZ, started_at: "2026-12-22 12:40:00", ended_at: null });

describe("Jornada iniciada neste aparelho", () => {
  it("o início guardado aparece como Jornada aberta, com o dia local da Região e a posição lida", () => {
    const view = overlayJourney(null, [start()], TZ);
    expect(view).toMatchObject({ startPending: true, finishPending: false });
    expect(view.journey).toEqual({
      id: JOURNEY, local_date: "2026-12-22", time_zone: TZ, started_at: "2026-12-22T12:40:00.000Z",
      started_latitude: -22.9, started_longitude: -47.06, started_accuracy: 20, ended_at: null,
    });
  });

  it("o dia local é o do instante do fato no fuso da Região, não o do UTC", () => {
    expect(localJourneyOf(start({ createdAt: "2026-12-23T01:30:00.000Z" }), TZ).local_date).toBe("2026-12-22");
    expect(localJourneyOf(start({ createdAt: "2026-12-23T01:30:00.000Z" }), "Asia/Tokyo").local_date).toBe("2026-12-23");
  });

  it("início sem posição (sem permissão ou Localização desligada) vira Jornada sem coordenadas", () => {
    const journey = overlayJourney(null, [start({ payload: {} })], TZ).journey;
    expect(journey).toMatchObject({ started_latitude: null, started_longitude: null, started_accuracy: null });
  });

  it("quando o servidor já conhece a Jornada, vale a dele e o início deixa de ser 'pendente'", () => {
    const view = overlayJourney(serverJourney(), [start()], TZ);
    expect(view.journey).toEqual(serverJourney());
    expect(view.startPending).toBe(false);
  });

  it("início recusado pelo servidor não mantém a Jornada na tela", () => {
    expect(overlayJourney(null, [start({ rejected: true, error: "Há outra Jornada aberta." })], TZ)).toEqual({ journey: null, startPending: false, finishPending: false });
  });

  it("início 'com problema' continua descrevendo o que a pessoa fez: a Jornada fica na tela", () => {
    expect(overlayJourney(null, [start({ problem: true })], TZ).journey?.id).toBe(JOURNEY);
  });

  it("sem registro nem Jornada do servidor, não há Jornada", () => {
    expect(overlayJourney(null, [], TZ)).toEqual({ journey: null, startPending: false, finishPending: false });
  });
});

describe("Jornada encerrada neste aparelho", () => {
  it("o fim guardado esconde a Jornada que o servidor ainda mostra aberta", () => {
    expect(overlayJourney(serverJourney(), [finish()], TZ)).toEqual({ journey: null, startPending: false, finishPending: true });
  });

  it("início e fim ainda na fila: a Jornada já está encerrada na tela", () => {
    expect(overlayJourney(null, [start(), finish()], TZ)).toEqual({ journey: null, startPending: false, finishPending: true });
  });

  it("o fim de outra Jornada não esconde esta", () => {
    expect(overlayJourney(serverJourney(), [finish({ visitId: OTHER })], TZ).journey?.id).toBe(JOURNEY);
  });

  it("fim recusado de vez não esconde a Jornada: ela segue aberta até o Promotor encerrar de novo", () => {
    expect(overlayJourney(serverJourney(), [finish({ rejected: true })], TZ).journey?.id).toBe(JOURNEY);
  });

  it("fim da Jornada de ontem e início da de hoje, os dois na fila: mostra a de hoje, mesmo com a de ontem aberta no servidor", () => {
    const view = overlayJourney(serverJourney(OTHER), [finish({ visitId: OTHER }), start()], TZ);
    expect(view.journey?.id).toBe(JOURNEY);
    expect(view).toMatchObject({ startPending: true, finishPending: false });
  });

  it("a Jornada de ontem encerrada e nenhum início novo: sem Jornada, com o fim pendente", () => {
    expect(overlayJourney(serverJourney(OTHER), [finish({ visitId: OTHER })], TZ)).toEqual({ journey: null, startPending: false, finishPending: true });
  });

  it("o servidor mostra uma Jornada aberta que não foi encerrada: ela vale mesmo com outro início guardado (o servidor vai recusá-lo)", () => {
    const view = overlayJourney(serverJourney(OTHER), [start()], TZ);
    expect(view.journey?.id).toBe(OTHER);
    expect(view.startPending).toBe(false);
  });

  it("sabe se há encerramento de Jornada ainda não enviado", () => {
    expect(hasJourneyFinishPending([finish()])).toBe(true);
    expect(hasJourneyFinishPending([finish({ rejected: true }), start()])).toBe(false);
    expect(hasJourneyFinishPending([])).toBe(false);
  });
});

describe("avisos", () => {
  it("diz o que aconteceu neste aparelho", () => {
    expect(JOURNEY_STARTED_OFFLINE_NOTICE).toMatch(/iniciada neste aparelho/);
    expect(JOURNEY_FINISHED_OFFLINE_NOTICE).toMatch(/encerrada neste aparelho/);
  });

  it("início recusado: mostra o motivo do servidor e manda ver em Envios", () => {
    const notice = startRefusalNotice([start({ rejected: true, error: "Há outra Jornada aberta. Encerre-a antes de iniciar esta." })], "2026-12-22", TZ);
    expect(notice).toContain("Há outra Jornada aberta");
    expect(notice).toMatch(/Envios/);
  });

  it("sem início recusado, sem aviso", () => {
    expect(startRefusalNotice([start()], "2026-12-22", TZ)).toBe("");
    expect(startRefusalNotice([], "2026-12-22", TZ)).toBe("");
  });

  it("recusa de um dia que passou não vira alerta na Jornada de hoje", () => {
    expect(startRefusalNotice([start({ rejected: true, error: "motivo" })], "2026-12-23", TZ)).toBe("");
  });
});
