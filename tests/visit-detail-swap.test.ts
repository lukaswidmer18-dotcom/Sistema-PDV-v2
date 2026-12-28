import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { VisitDetailSwap, type VisitDetailTarget } from "../src/visit-detail-panel";

/** O detalhe da Visita é uma tela própria: toma o lugar da lista, em vez de abrir abaixo dela. */
function render(visit: VisitDetailTarget | null): string {
  return renderToStaticMarkup(
    createElement(VisitDetailSwap, { visit, onClose: () => undefined, children: createElement("table", null) }),
  );
}

const visit = { id: "v1", pdv_name: "Sabor da Terra", promoter_name: "Rafael", started_at: "2026-12-22T18:52:00Z" };

describe("lista ou detalhe da Visita", () => {
  it("sem Visita escolhida, mostra só a lista", () => {
    const html = render(null);
    expect(html).toContain("<div><table></table></div>");
    expect(html).not.toContain("visit-detail");
  });

  it("com Visita escolhida, esconde a lista sem a desmontar e mostra o detalhe com o botão de voltar", () => {
    const html = render(visit);
    expect(html).toContain('<div hidden=""><table></table></div>');
    expect(html).toContain("Detalhes da Visita");
    expect(html).toContain("Voltar para a lista");
    expect(html).not.toContain("Fechar");
  });
});
