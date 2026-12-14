import { describe, expect, it } from "vitest";
import { accessSurface, parsePage, SECURITY_EVENT_TYPES, SECURITY_LOG_DEFAULT_PAGE_SIZE, SECURITY_LOG_MAX_PAGE_SIZE } from "../src/security-log";
import { actorLabel, EVENT_HELP, EVENT_LABELS, EVENT_TYPES, eventTone, formatDbDateTime, pageCount, surfaceLabel } from "../src/security-log-model";

describe("registro de segurança: regras puras", () => {
  it("todo tipo de evento do servidor tem rótulo e explicação na tela", () => {
    expect([...EVENT_TYPES].sort()).toEqual([...SECURITY_EVENT_TYPES].sort());
    for (const type of SECURITY_EVENT_TYPES) {
      expect(EVENT_LABELS[type].length).toBeGreaterThan(3);
      expect(EVENT_HELP[type].length).toBeGreaterThan(10);
    }
  });

  it("a entrada com senha provisória e o bloqueio ganham destaque; as ações de Admin, não", () => {
    expect(eventTone("temporary_password_login")).toBe("attention");
    expect(eventTone("account_locked")).toBe("attention");
    expect(eventTone("password_reset")).toBe("normal");
    expect(eventTone("authenticator_reset")).toBe("normal");
    expect(eventTone("user_deactivated")).toBe("normal");
  });

  it("Promotor usa o app; os demais perfis, o painel", () => {
    expect(accessSurface("promotor")).toBe("app");
    expect(accessSurface("promotor_terceiro")).toBe("app");
    for (const role of ["supervisor", "admin", "admin_terceiro", "diretoria"]) expect(accessSurface(role)).toBe("painel");
    expect([surfaceLabel("app"), surfaceLabel("painel"), surfaceLabel(null)]).toEqual(["App", "Painel", "—"]);
  });

  it("página e tamanho da URL: inválidos caem no padrão e o tamanho tem teto", () => {
    expect(parsePage(undefined, undefined)).toEqual({ page: 1, pageSize: SECURITY_LOG_DEFAULT_PAGE_SIZE });
    expect(parsePage("3", "10")).toEqual({ page: 3, pageSize: 10 });
    expect(parsePage("0", "0")).toEqual({ page: 1, pageSize: SECURITY_LOG_DEFAULT_PAGE_SIZE });
    expect(parsePage("-4", "abc")).toEqual({ page: 1, pageSize: SECURITY_LOG_DEFAULT_PAGE_SIZE });
    expect(parsePage("2", "100000").pageSize).toBe(SECURITY_LOG_MAX_PAGE_SIZE);
  });

  it("data do banco vira horário local; vazio ou inválido vira travessão", () => {
    expect(formatDbDateTime(null)).toBe("—");
    expect(formatDbDateTime("não é data")).toBe("—");
    expect(formatDbDateTime("2026-12-14 12:30:00")).toMatch(/14\/12\/2026|14\/12\/26/);
  });

  it("quem agiu: o nome, ou Sistema quando o evento é automático", () => {
    expect(actorLabel("Ana Admin")).toBe("Ana Admin");
    expect(actorLabel("Suporte Primor")).toBe("Suporte Primor");
    expect(actorLabel(null)).toBe("Sistema");
  });

  it("conta páginas sem nunca devolver zero", () => {
    expect([pageCount(0, 25), pageCount(1, 25), pageCount(25, 25), pageCount(26, 25), pageCount(30, 0)]).toEqual([1, 1, 1, 2, 30]);
  });
});
