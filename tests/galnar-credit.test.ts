import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GalnarCredit } from "../src/galnar-credit";

describe("crédito Desenvolvido por GALNAR", () => {
  it("no símbolo, o texto identifica a marca e a imagem é decorativa", () => {
    const html = renderToString(createElement(GalnarCredit));
    expect(html).toContain("Desenvolvido por <strong>GALNAR</strong>");
    expect(html).toContain('alt=""');
    expect(html).toContain("galnar-credit-symbol");
    expect(html).toContain("simbolo%20|%20principal");
  });

  it("no fundo escuro usa o logotipo negativo", () => {
    const html = renderToString(createElement(GalnarCredit, { tone: "dark" }));
    expect(html).toContain("simbolo%20|%20negativo");
    expect(html).toContain("galnar-credit-dark");
  });

  it("na assinatura horizontal a imagem identifica a marca com alt GALNAR", () => {
    const light = renderToString(createElement(GalnarCredit, { variant: "horizontal" }));
    expect(light).toContain('alt="GALNAR"');
    expect(light).toContain("GALNAR_horizontal_principal");
    const dark = renderToString(createElement(GalnarCredit, { variant: "horizontal", tone: "dark", className: "extra" }));
    expect(dark).toContain("GALNAR_horizontal_negativo");
    expect(dark).toContain("extra");
  });
});
