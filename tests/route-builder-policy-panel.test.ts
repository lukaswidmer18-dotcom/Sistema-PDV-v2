import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RouteBuilderPolicyPanel, type RouteBuilderPolicy } from "../src/route-builder-policy-panel";

const render = (policy: RouteBuilderPolicy | null, error = "") =>
  renderToString(createElement(RouteBuilderPolicyPanel, { policy, saving: false, error, onChange: () => undefined }));

describe("painel de quem monta Rotas", () => {
  it("o Admin da casa vê o interruptor, desligado por padrão, e o que ele muda", () => {
    const html = render({ thirdPartyAdminCanBuild: false, canEdit: true, canBuild: true });
    expect(html).toContain("Admin terceiro pode montar Rotas");
    expect(html).toContain('type="checkbox"');
    expect(html).not.toContain('checked=""');
    expect(html).toContain("só consulta as Rotas e o histórico");
  });

  it("o interruptor aparece marcado quando o Admin terceiro foi liberado", () => {
    const html = render({ thirdPartyAdminCanBuild: true, canEdit: true, canBuild: true });
    expect(html).toContain('checked=""');
  });

  it("o Admin terceiro bloqueado vê só o aviso, sem interruptor", () => {
    const html = render({ thirdPartyAdminCanBuild: false, canEdit: false, canBuild: false });
    expect(html).toContain("não liberou o Admin terceiro para montar Rotas");
    expect(html).not.toContain('type="checkbox"');
  });

  it("o Admin terceiro liberado não vê nada: a tela é a de sempre", () => {
    expect(render({ thirdPartyAdminCanBuild: true, canEdit: false, canBuild: true })).toBe("");
  });

  it("sem resposta do servidor não mostra nada, e um erro de leitura aparece", () => {
    expect(render(null)).toBe("");
    const withError = render(null, "Não foi possível ler quem monta Rotas");
    expect(withError).toContain("Não foi possível ler quem monta Rotas");
    expect(withError).not.toContain("Tentar de novo");
  });

  it("com erro de leitura e uma função de repetir, oferece Tentar de novo", () => {
    const html = renderToString(createElement(RouteBuilderPolicyPanel, { policy: null, saving: false, error: "Falhou", onChange: () => undefined, onRetry: () => undefined }));
    expect(html).toContain("Tentar de novo");
  });
});
