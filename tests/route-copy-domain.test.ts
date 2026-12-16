import { describe, expect, it } from "vitest";
import { COPY_MAX_SOURCE_DAYS, COPY_MAX_TARGETS, inclusiveDays, parseCopyBody, shiftedDate, sourceDays } from "../src/route-copy-domain";

const base = { promoterId: "a", startDate: "2026-12-21", targetStartDates: ["2026-12-28"] };

describe("parseCopyBody", () => {
  it("aceita um dia: endDate e Promotor de destino assumem a origem", () => {
    expect(parseCopyBody(base)).toEqual({ ok: true, value: { promoterId: "a", startDate: "2026-12-21", endDate: "2026-12-21", targetPromoterId: "a", targetStartDates: ["2026-12-28"] } });
  });

  it("aceita uma semana para outro Promotor e várias datas de destino", () => {
    const parsed = parseCopyBody({ ...base, endDate: "2026-12-27", targetPromoterId: "b", targetStartDates: ["2026-12-28", "2027-01-04"] });
    expect(parsed).toEqual({ ok: true, value: { promoterId: "a", startDate: "2026-12-21", endDate: "2026-12-27", targetPromoterId: "b", targetStartDates: ["2026-12-28", "2027-01-04"] } });
  });

  it("recusa origem, datas, período, destino e repetidas inválidos", () => {
    const refused = (over: Record<string, unknown>) => parseCopyBody({ ...base, ...over }).ok;
    expect(refused({ promoterId: "" })).toBe(false);
    expect(refused({ promoterId: "x".repeat(81) })).toBe(false);
    expect(refused({ startDate: "21/12/2026" })).toBe(false);
    expect(refused({ startDate: "2026-02-30" })).toBe(false);
    expect(refused({ endDate: "2026-12-20" })).toBe(false);
    expect(refused({ endDate: 3 })).toBe(false);
    expect(refused({ endDate: "2026-12-28" })).toBe(false);
    expect(refused({ targetPromoterId: "" })).toBe(false);
    expect(refused({ targetStartDates: [] })).toBe(false);
    expect(refused({ targetStartDates: "2026-12-28" })).toBe(false);
    expect(refused({ targetStartDates: [5] })).toBe(false);
    expect(refused({ targetStartDates: ["2026-13-01"] })).toBe(false);
    expect(refused({ targetStartDates: ["2026-12-28", "2026-12-28"] })).toBe(false);
    expect(refused({ targetStartDates: ["0100-01-01"] })).toBe(false);
    expect(refused({ targetStartDates: ["9999-12-01"] })).toBe(false);
    expect(refused({ startDate: "1999-12-31" })).toBe(false);
  });

  it("aceita o máximo de dias e de destinos e recusa um a mais", () => {
    expect(parseCopyBody({ ...base, endDate: "2026-12-27" }).ok).toBe(true);
    expect(inclusiveDays("2026-12-21", "2026-12-27")).toBe(COPY_MAX_SOURCE_DAYS);
    const dates = (count: number) => Array.from({ length: count }, (_, index) => new Date(Date.UTC(2027, 0, 1 + index)).toISOString().slice(0, 10));
    expect(parseCopyBody({ ...base, targetStartDates: dates(COPY_MAX_TARGETS) }).ok).toBe(true);
    expect(parseCopyBody({ ...base, targetStartDates: dates(COPY_MAX_TARGETS + 1) }).ok).toBe(false);
  });
});

describe("datas da cópia", () => {
  it("o primeiro dia da origem cai na data de destino e os outros mantêm a distância", () => {
    expect(shiftedDate("2026-12-21", "2026-12-21", "2027-01-04")).toBe("2027-01-04");
    expect(shiftedDate("2026-12-23", "2026-12-21", "2027-01-04")).toBe("2027-01-06");
  });

  it("lista os dias da origem em ordem, de um só até uma semana", () => {
    expect(sourceDays("2026-12-21", "2026-12-21")).toEqual(["2026-12-21"]);
    expect(sourceDays("2026-12-30", "2027-01-02")).toEqual(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
  });
});
