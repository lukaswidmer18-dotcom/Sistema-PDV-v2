import { describe, expect, it } from "vitest";
import { dayOffWindowError, datesBetween, DAY_OFF_MAX_DAYS, effectiveEnd, marksCover, parseDayOffBody, type DayOffMarkRange } from "../src/route-day-off-domain";

const mark = (over: Partial<DayOffMarkRange> = {}): DayOffMarkRange => ({ scope: "promoter", promoter_id: "p1", region_id: null, start_date: "2026-12-10", end_date: "2026-12-14", removed_from: null, ...over });

describe("parseDayOffBody", () => {
  it("aceita Promotor e Região, com endDate padrão no próprio dia, motivo aparado e confirm só quando true", () => {
    expect(parseDayOffBody({ scope: "promoter", promoterId: "p1", startDate: "2026-12-10", reason: "  Férias  ", confirm: true })).toEqual({
      ok: true, value: { scope: "promoter", targetId: "p1", startDate: "2026-12-10", endDate: "2026-12-10", reason: "Férias", confirm: true },
    });
    expect(parseDayOffBody({ scope: "region", regionId: "r1", startDate: "2026-12-10", endDate: "2026-12-12", reason: "   ", confirm: "true" })).toEqual({
      ok: true, value: { scope: "region", targetId: "r1", startDate: "2026-12-10", endDate: "2026-12-12", reason: null, confirm: false },
    });
  });

  it("recusa tipo, alvo, datas, ordem, período longo e motivo inválidos", () => {
    const refused = (body: Record<string, unknown>) => parseDayOffBody({ scope: "promoter", promoterId: "p1", startDate: "2026-12-10", ...body });
    expect(parseDayOffBody({ scope: "time", promoterId: "p1", startDate: "2026-12-10" }).ok).toBe(false);
    expect(refused({ promoterId: "" }).ok).toBe(false);
    expect(refused({ promoterId: "x".repeat(81) }).ok).toBe(false);
    expect(parseDayOffBody({ scope: "region", promoterId: "p1", startDate: "2026-12-10" }).ok).toBe(false);
    expect(refused({ startDate: "10/12/2026" }).ok).toBe(false);
    expect(refused({ startDate: "2026-02-30" }).ok).toBe(false);
    expect(refused({ endDate: "2026-12-09" }).ok).toBe(false);
    expect(refused({ endDate: 5 }).ok).toBe(false);
    expect(refused({ reason: "x".repeat(201) }).ok).toBe(false);
    expect(refused({ reason: 7 }).ok).toBe(false);
  });

  it("aceita exatamente o período máximo e recusa um dia a mais", () => {
    const max = new Date(Date.UTC(2026, 11, 10) + (DAY_OFF_MAX_DAYS - 1) * 86_400_000).toISOString().slice(0, 10);
    const over = new Date(Date.UTC(2026, 11, 10) + DAY_OFF_MAX_DAYS * 86_400_000).toISOString().slice(0, 10);
    expect(parseDayOffBody({ scope: "promoter", promoterId: "p1", startDate: "2026-12-10", endDate: max }).ok).toBe(true);
    expect(parseDayOffBody({ scope: "promoter", promoterId: "p1", startDate: "2026-12-10", endDate: over }).ok).toBe(false);
  });
});

describe("dayOffWindowError", () => {
  it("hoje e o futuro valem; o passado é dia fechado; mais de um ano à frente é recusado", () => {
    expect(dayOffWindowError("2026-12-16", "2026-12-16")).toBeNull();
    expect(dayOffWindowError("2026-12-15", "2026-12-16")?.code).toBe("route_day_closed");
    expect(dayOffWindowError("2027-12-17", "2026-12-16")).toBeNull();
    expect(dayOffWindowError("2027-12-18", "2026-12-16")?.code).toBe("too_far_ahead");
  });
});

describe("effectiveEnd e marksCover", () => {
  it("a marca vale até o fim; removida, vale só até o dia antes de removed_from; removida desde o começo não vale", () => {
    expect(effectiveEnd(mark())).toBe("2026-12-14");
    expect(effectiveEnd(mark({ removed_from: "2026-12-12" }))).toBe("2026-12-11");
    expect(effectiveEnd(mark({ removed_from: "2026-12-20" }))).toBe("2026-12-14");
    expect(effectiveEnd(mark({ removed_from: "2026-12-10" }))).toBeNull();
    expect(effectiveEnd(mark({ removed_from: "2026-12-01" }))).toBeNull();
  });

  it("marca de Promotor vale só para ele; marca de Região vale para quem está na Região; datas inclusivas", () => {
    const promoterMark = mark();
    const regionMark = mark({ scope: "region", promoter_id: null, region_id: "r1" });
    expect(marksCover([promoterMark], { id: "p1", region_id: "r1" }, "2026-12-10")).toBe(true);
    expect(marksCover([promoterMark], { id: "p1", region_id: "r1" }, "2026-12-14")).toBe(true);
    expect(marksCover([promoterMark], { id: "p1", region_id: "r1" }, "2026-12-09")).toBe(false);
    expect(marksCover([promoterMark], { id: "p1", region_id: "r1" }, "2026-12-15")).toBe(false);
    expect(marksCover([promoterMark], { id: "p2", region_id: "r1" }, "2026-12-11")).toBe(false);
    expect(marksCover([regionMark], { id: "p2", region_id: "r1" }, "2026-12-11")).toBe(true);
    expect(marksCover([regionMark], { id: "p2", region_id: "r2" }, "2026-12-11")).toBe(false);
    expect(marksCover([regionMark], { id: "p2", region_id: null }, "2026-12-11")).toBe(false);
    expect(marksCover([promoterMark, regionMark], { id: "p3", region_id: "r1" }, "2026-12-11")).toBe(true);
  });

  it("a parte removida deixa de valer e o passado continua valendo", () => {
    const partial = mark({ removed_from: "2026-12-12" });
    expect(marksCover([partial], { id: "p1", region_id: "r1" }, "2026-12-11")).toBe(true);
    expect(marksCover([partial], { id: "p1", region_id: "r1" }, "2026-12-12")).toBe(false);
  });
});

describe("datesBetween", () => {
  it("lista as datas das duas pontas, e vazio quando o fim vem antes", () => {
    expect(datesBetween("2026-12-30", "2027-01-02")).toEqual(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
    expect(datesBetween("2026-12-10", "2026-12-10")).toEqual(["2026-12-10"]);
    expect(datesBetween("2026-12-10", "2026-12-09")).toEqual([]);
  });
});
