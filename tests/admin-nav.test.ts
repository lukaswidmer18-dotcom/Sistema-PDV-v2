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

  it("Supervisor vê Conteúdo, sem GPS nem Cadastros", () => {
    expect(labels("supervisor")).toEqual(["Resumo", "Visitas", "Revisão", "Desempenho", "PDVs em atraso", "Conteúdo"]);
  });

  it("Diretoria não vê Conteúdo, Visitas nem Revisão", () => {
    expect(labels("diretoria")).toEqual(["Resumo", "Desempenho", "PDVs em atraso", "Auditoria"]);
  });
});
