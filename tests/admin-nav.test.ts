import { describe, expect, it } from "vitest";
import { addressOutsideContent, visibleNavItems } from "../src/admin-nav";

const labels = (role: Parameters<typeof visibleNavItems>[0]) => visibleNavItems(role).map((item) => item.label);

describe("menu do painel por perfil", () => {
  it("Admin e Admin terceiro veem Conteúdo e GPS", () => {
    for (const role of ["admin", "admin_terceiro"] as const) {
      expect(labels(role)).toContain("Conteúdo");
      expect(labels(role)).toContain("GPS");
    }
  });

  it("o Planejador não é item de menu: mora dentro de Agentes", () => {
    for (const role of ["admin", "admin_terceiro", "supervisor", "diretoria"] as const) expect(labels(role), role).not.toContain("Planejador");
    expect(labels("admin")).toContain("Agentes");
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
    expect(labels("diretoria")).toEqual(["Resumo", "Desempenho", "PDVs em atraso"]);
  });
});

describe("endereço do recorte do Conteúdo", () => {
  it("é limpo ao sair da tela, para recarregar não voltar ao Conteúdo", () => {
    expect(addressOutsideContent("Agentes", "/", "?tela=conteudo&from=2026-12-01")).toBe("/");
    expect(addressOutsideContent("Resumo", "/", "?tela=conteudo")).toBe("/");
  });

  it("fica na tela Conteúdo, e outro parâmetro de endereço não é mexido", () => {
    expect(addressOutsideContent("Conteúdo", "/", "?tela=conteudo&aba=preco")).toBeNull();
    expect(addressOutsideContent("Resumo", "/", "")).toBeNull();
    expect(addressOutsideContent("Resumo", "/", "?recuperar=abc")).toBeNull();
  });
});
