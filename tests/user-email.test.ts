import { describe, expect, it } from "vitest";
import { emailEditRefusal, emailRequiredFor, isValidEmail, normalizeEmail } from "../src/user-email";

describe("e-mail do usuário (ticket 34, parte 1)", () => {
  it("é obrigatório para o painel e opcional para o app", () => {
    for (const role of ["admin", "admin_terceiro", "diretoria", "supervisor"] as const) expect(emailRequiredFor(role), role).toBe(true);
    for (const role of ["promotor", "promotor_terceiro"] as const) expect(emailRequiredFor(role), role).toBe(false);
  });

  it("normaliza e confere o formato", () => {
    expect(normalizeEmail("  Ana@Exemplo.COM ")).toBe("ana@exemplo.com");
    expect(normalizeEmail(undefined)).toBe("");
    expect(normalizeEmail(42)).toBe("");
    expect(isValidEmail("ana@exemplo.com")).toBe(true);
    for (const bad of ["", "ana", "ana@", "@exemplo.com", "ana@exemplo", "a na@exemplo.com"]) expect(isValidEmail(bad), bad).toBe(false);
  });

  const may = (actor: Parameters<typeof emailEditRefusal>[0], target: Parameters<typeof emailEditRefusal>[1]) => emailEditRefusal(actor, target) === null;

  it("a própria pessoa edita o seu; o dos outros segue a regra de redefinir a senha", () => {
    expect(may({ id: "a", role: "admin_terceiro" }, { id: "a", role: "admin_terceiro" })).toBe(true);
    expect(may({ id: "a", role: "admin_terceiro" }, { id: "b", role: "admin" })).toBe(false);
    expect(may({ id: "a", role: "admin_terceiro" }, { id: "b", role: "supervisor" })).toBe(true);
    expect(may({ id: "a", role: "admin" }, { id: "b", role: "admin" })).toBe(true);
  });

  it("nem o Admin troca o e-mail da Diretoria, como não redefine a senha dela", () => {
    expect(emailEditRefusal({ id: "a", role: "admin" }, { id: "b", role: "diretoria" })).toContain("dono do produto");
  });

  it("o suporte não troca o e-mail da conta que está usando", () => {
    expect(emailEditRefusal({ id: "a", role: "admin", support: true }, { id: "a", role: "admin" })).toContain("suporte");
    expect(may({ id: "a", role: "admin", support: true }, { id: "b", role: "supervisor" })).toBe(true);
  });
});
