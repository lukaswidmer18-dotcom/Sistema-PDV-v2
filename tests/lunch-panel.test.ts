import { describe, expect, it } from "vitest";
import { LUNCH_OPEN_NOTE, lunchPanel } from "../src/lunch-panel";

const open = { id: "l1", leftAt: "2026-12-14 15:00:00", returnedAt: null };
const done = { id: "l1", leftAt: "2026-12-14 15:00:00", returnedAt: "2026-12-14 16:00:00" };

describe("tela do Almoço no app do Promotor", () => {
  it("fica escondida com a opção desligada, mesmo com Jornada e Almoço antigo", () => {
    expect(lunchPanel({ enabled: false, hasJourney: true, lunch: null })).toEqual({ kind: "hidden" });
    expect(lunchPanel({ enabled: false, hasJourney: true, lunch: done })).toEqual({ kind: "hidden" });
  });

  it("fica escondida sem Jornada aberta", () => {
    expect(lunchPanel({ enabled: true, hasJourney: false, lunch: null })).toEqual({ kind: "hidden" });
  });

  it("oferece a saída quando a Jornada está aberta e não houve Almoço", () => {
    expect(lunchPanel({ enabled: true, hasJourney: true, lunch: null })).toEqual({ kind: "can_leave" });
  });

  it("mostra o Almoço em andamento só com a hora de saída", () => {
    expect(lunchPanel({ enabled: true, hasJourney: true, lunch: open })).toEqual({ kind: "out", leftAt: open.leftAt });
  });

  it("mostra saída e retorno depois da volta, sem duração calculada", () => {
    const panel = lunchPanel({ enabled: true, hasJourney: true, lunch: done });
    expect(panel).toEqual({ kind: "done", leftAt: done.leftAt, returnedAt: done.returnedAt });
    expect(Object.keys(panel).sort()).toEqual(["kind", "leftAt", "returnedAt"]);
  });

  it("o aviso do Almoço aberto fala em Almoço e não em ponto", () => {
    expect(LUNCH_OPEN_NOTE).toContain("Almoço");
    expect(LUNCH_OPEN_NOTE.toLowerCase()).not.toContain("ponto");
  });
});
