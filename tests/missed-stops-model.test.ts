import { describe, expect, it } from "vitest";
import { isMissedStop, mergeByDay, missedStopReason, oldestDay, routeDayLabel, type MissedStopRow } from "../src/missed-stops-model";

const stop = (id: string, day: string, extra: Partial<MissedStopRow> = {}): MissedStopRow => ({
  id, missed_stop: true, status: "NOT_ATTENDED", local_date: day, started_at: null, completed_at: null,
  pdv_id: "p1", pdv_name: "Loja Um", clifor: "CL-1", promoter_id: "ana", promoter_name: "Ana",
  justification_state: null, justification_text: null, ...extra,
});
const visit = (id: string, day: string | null, startedAt = `${day} 12:00:00`) => ({ id, local_date: day, started_at: startedAt });

describe("modelo das paradas sem Visita", () => {
  it("intercala por dia, do mais novo para o mais antigo, com a Visita antes no mesmo dia", () => {
    const visits = [visit("v3", "2026-12-03"), visit("v1", "2026-12-01")];
    const stops = [stop("s3", "2026-12-03"), stop("s2", "2026-12-02")];
    expect(mergeByDay(visits, stops).map((row) => row.id)).toEqual(["v3", "s3", "s2", "v1"]);
    expect(visits.map((row) => row.id)).toEqual(["v3", "v1"]);
  });

  it("Visita antiga sem data local usa o dia do início", () => {
    expect(mergeByDay([visit("v", null, "2026-12-01 12:00:00")], [stop("s", "2026-12-02")]).map((row) => row.id)).toEqual(["s", "v"]);
  });

  it("acha o dia mais antigo da lista de Visitas", () => {
    expect(oldestDay([visit("a", "2026-12-05"), visit("b", "2026-12-02"), visit("c", "2026-12-03")])).toBe("2026-12-02");
    expect(oldestDay([])).toBe("");
  });

  it("distingue a parada da Visita", () => {
    expect(isMissedStop(stop("s", "2026-12-02"))).toBe(true);
    expect(isMissedStop({ id: "v" })).toBe(false);
  });

  it("escreve o dia da Rota e o motivo", () => {
    expect(routeDayLabel("2026-12-02")).toBe("Rota de 02/12/2026");
    expect(missedStopReason(stop("s", "2026-12-02"))).toBe("Sem justificativa");
    const reason = (state: "PENDING" | "APPROVED" | "REJECTED") => missedStopReason(stop("s", "2026-12-02", { justification_state: state, justification_text: "Loja fechada" }));
    expect(reason("PENDING")).toBe("Loja fechada (aguardando decisão)");
    expect(reason("APPROVED")).toBe("Loja fechada (aprovada)");
    expect(reason("REJECTED")).toBe("Loja fechada (reprovada)");
  });
});
