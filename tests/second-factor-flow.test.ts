import { describe, expect, it } from "vitest";
import type { User } from "../src/app-types";
import { cleanTotpInput, groupSecret, loginStep, recoveryRemainingNotice, statusForUser } from "../src/second-factor-flow";

const user = (extra: Partial<User> = {}): User => ({ id: "u1", companyId: "c1", companyName: "Empresa", username: "Ana Admin", role: "admin", mustChangePassword: false, ...extra });

describe("login em dois passos no navegador", () => {
  it("desafio vira a tela do código; usuário direto entra", () => {
    expect(loginStep({ mfa: { required: true, challengeToken: "t".repeat(40), expiresInMinutes: 5 } })).toEqual({ kind: "challenge", token: "t".repeat(40), expiresInMinutes: 5 });
    expect(loginStep({ user: user() })).toEqual({ kind: "user", user: user() });
    expect(loginStep({ user: user(), recoveryCodesRemaining: 3 })).toEqual({ kind: "user", user: user(), recoveryCodesRemaining: 3 });
  });

  it("resposta sem usuário nem desafio é inválida (nunca abre o painel)", () => {
    expect(loginStep({})).toEqual({ kind: "invalid" });
    expect(loginStep({ mfa: { required: true, challengeToken: 5 as unknown as string, expiresInMinutes: 5 } })).toEqual({ kind: "invalid" });
  });

  it("a ordem do primeiro acesso é senha, autenticador, painel", () => {
    expect(statusForUser(user({ mustChangePassword: true, mfaSetupRequired: true }))).toBe("password");
    expect(statusForUser(user({ mfaSetupRequired: true }))).toBe("mfa-setup");
    expect(statusForUser(user())).toBe("app");
    expect(statusForUser(user({ role: "supervisor" }))).toBe("app");
  });
});

describe("textos do autenticador", () => {
  it("agrupa a semente de 4 em 4 e limpa o código colado", () => {
    expect(groupSecret("ABCDEFGHIJKLMNOP")).toBe("ABCD EFGH IJKL MNOP");
    expect(groupSecret("ABCDEFGHIJ")).toBe("ABCD EFGH IJ");
    expect(cleanTotpInput("123 456")).toBe("123456");
    expect(cleanTotpInput("12a34b567890")).toBe("123456");
    expect(cleanTotpInput("")).toBe("");
  });

  it("avisa quantos códigos de recuperação restam", () => {
    expect(recoveryRemainingNotice(undefined)).toBeNull();
    expect(recoveryRemainingNotice(9)).toBe("Você entrou com um código de recuperação. Restam 9 códigos.");
    expect(recoveryRemainingNotice(1)).toContain("Resta");
    expect(recoveryRemainingNotice(0)).toContain("último código");
  });
});
