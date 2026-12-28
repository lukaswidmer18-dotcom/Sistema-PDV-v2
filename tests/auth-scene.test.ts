import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LoadingScreen } from "../src/app-shared";
import { AuthScene } from "../src/auth-scene";

describe("fundo das telas de acesso (mapa da Rota)", () => {
  const markup = renderToStaticMarkup(createElement(AuthScene));

  it("é só decoração: escondido do leitor de tela e sem nada para focar ou tocar", () => {
    expect(markup.startsWith('<div class="auth-scene" aria-hidden="true">')).toBe(true);
    expect(markup).not.toMatch(/<(a|button|input|select|textarea)\b|tabindex/);
  });

  it("desenha o mapa enxuto: só os PDVs e as paradas, sem boneco nem cartões", () => {
    const texts = [...markup.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((match) => match[1]);
    expect(texts.sort()).toEqual(["3", "4", "5", "ATACADO", "MERCADO"]);
    expect(markup).not.toContain("--auth-scene-skin");
  });

  it("aparece nas telas de acesso", () => {
    expect(renderToStaticMarkup(createElement(LoadingScreen))).toContain('class="auth-scene"');
  });
});
