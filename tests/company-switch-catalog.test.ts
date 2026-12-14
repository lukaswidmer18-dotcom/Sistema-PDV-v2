import { describe, expect, it } from "vitest";
import {
  COMPANY_SWITCHES, COMPANY_SWITCH_KEYS, STORED_SWITCH_KEYS, isCompanySwitchKey, switchActionLabel, switchDialog, switchStatusLabel,
} from "../src/company-switch-catalog";
import { hideJourneyEventsInHistory, hideJourneyStartInLive } from "../src/gps-policy";
import { switchAuditAction } from "../src/company-switch-routes";
import type { HistoryRow, LiveRow } from "../src/gps-points";

describe("catálogo das chaves por Empresa", () => {
  it("são quatro, e só o Almoço nasce desligado", () => {
    expect(COMPANY_SWITCH_KEYS).toEqual(["lunch", "location", "third_party_map", "journey_times"]);
    expect(COMPANY_SWITCH_KEYS.filter((key) => !COMPANY_SWITCHES[key].defaultEnabled)).toEqual(["lunch"]);
    expect(STORED_SWITCH_KEYS).toEqual(["location", "third_party_map", "journey_times"]);
  });

  it("reconhece só as chaves do catálogo", () => {
    expect(isCompanySwitchKey("location")).toBe(true);
    expect(isCompanySwitchKey("gps_secreto")).toBe(false);
    expect(isCompanySwitchKey(undefined)).toBe(false);
  });

  it("rótulos de estado e de ação", () => {
    expect(switchStatusLabel(null)).toBe("—");
    expect(switchStatusLabel(true)).toBe("Ligado");
    expect(switchStatusLabel(false)).toBe("Desligado");
    expect(switchActionLabel(true)).toBe("Desligar");
    expect(switchActionLabel(false)).toBe("Ligar");
  });

  it("só ligar o Almoço lembra do aval do jurídico", () => {
    expect(switchDialog("Empresa X", "lunch", true).description).toContain("jurídico");
    for (const key of ["location", "third_party_map", "journey_times"] as const) {
      expect(switchDialog("Empresa X", key, true).description, key).not.toContain("jurídico");
    }
  });

  it("toda confirmação cita a Empresa e a auditoria; desligar é destrutivo e ligar não", () => {
    for (const key of COMPANY_SWITCH_KEYS) {
      const on = switchDialog("Empresa X", key, true);
      const off = switchDialog("Empresa X", key, false);
      expect(on.title).toContain("Empresa X");
      expect(off.title).toContain("Empresa X");
      expect(on.description).toContain("auditoria");
      expect(off.description).toContain("auditoria");
      expect(on.destructive).toBe(false);
      expect(off.destructive).toBe(true);
    }
  });

  it("os textos não falam de ponto nem de horas trabalhadas", () => {
    for (const key of COMPANY_SWITCH_KEYS) {
      const text = JSON.stringify(COMPANY_SWITCHES[key]);
      expect(text, key).not.toMatch(/\bponto\b|saldo|horas trabalhadas/i);
    }
  });

  it("a trilha mantém company.lunch.* para o Almoço e company.switch.* para as outras", () => {
    expect(switchAuditAction("lunch", true)).toBe("company.lunch.enable");
    expect(switchAuditAction("lunch", false)).toBe("company.lunch.disable");
    expect(switchAuditAction("location", false)).toBe("company.switch.location.disable");
  });
});

describe("política de início e fim da Jornada no painel", () => {
  const live = [{ user_id: "u1", journey_started_at: "2026-12-14 08:00:00" }, { user_id: "u2", journey_started_at: null }] as LiveRow[];
  const history = [
    { id: "j:start", event_type: "journey_start" }, { id: "v:end", event_type: "visit_end" }, { id: "j:end", event_type: "journey_end" },
  ] as HistoryRow[];

  it("Ao vivo perde só a hora de início, sem mudar a lista", () => {
    const hidden = hideJourneyStartInLive(live);
    expect(hidden.map((row) => row.user_id)).toEqual(["u1", "u2"]);
    expect(hidden.every((row) => row.journey_started_at === null)).toBe(true);
    expect(live[0].journey_started_at).toBe("2026-12-14 08:00:00");
  });

  it("o Histórico perde início e fim da Jornada e guarda o fim da Visita", () => {
    expect(hideJourneyEventsInHistory(history).map((row) => row.id)).toEqual(["v:end"]);
    expect(history).toHaveLength(3);
  });
});
