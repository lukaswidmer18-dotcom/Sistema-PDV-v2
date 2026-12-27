import { describe, expect, it } from "vitest";
import { visibleNavItems } from "../src/admin-nav";

const labels = (role: Parameters<typeof visibleNavItems>[0]) => visibleNavItems(role).map((item) => item.label);

describe("menu do painel por perfil", () => {
  it("Admin e Admin terceiro veem Conteúdo e GPS", () => {
    for (const role of ["admin", "admin_terceiro"] as const) {
      expect(labels(role)).toContain("Conteúdo");
      expect(labels(role)).toContain("GPS");
    }
  });

  it("só o Admin da casa vê o Planejador (a API recusa Admin terceiro)", () => {
    expect(labels("admin")).toContain("Planejador");
    for (const role of ["admin_terceiro", "supervisor", "diretoria", "promotor"] as const) expect(labels(role), role).not.toContain("Planejador");
  });

  it("Supervisor vê Conteúdo, sem GPS nem Cadastros", () => {
    expect(labels("supervisor")).toEqual(["Resumo", "Pendências", "Visitas", "Revisão", "Justificativas", "Desempenho", "PDVs em atraso", "Conteúdo"]);
  });

  it("Admin e Supervisor veem Justificativas; a Diretoria não", () => {
    for (const role of ["admin", "admin_terceiro", "supervisor"] as const) expect(labels(role)).toContain("Justificativas");
    expect(labels("diretoria")).not.toContain("Justificativas");
  });

  it("Admin e Supervisor veem Pendências; a Diretoria não", () => {
    for (const role of ["admin", "admin_terceiro", "supervisor"] as const) expect(labels(role)).toContain("Pendências");
    expect(labels("diretoria")).not.toContain("Pendências");
  });

  it("Diretoria não vê Conteúdo, Visitas nem Revisão", () => {
    expect(labels("diretoria")).toEqual(["Resumo", "Desempenho", "PDVs em atraso", "Auditoria"]);
  });
});
