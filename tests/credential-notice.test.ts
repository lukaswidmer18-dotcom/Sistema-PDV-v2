import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CredentialNotice, revealNotice } from "../src/credential-notice";
import { teamRowActions } from "../src/master-team-rules";

/**
 * A senha provisória de um Master novo aparecia numa caixa no TOPO da Central, enquanto "Equipe Master" fica no fim da página:
 * a pessoa criava a conta, a tela não rolava e a senha ficava fora da vista ("não veio senha provisória").
 */
describe("aviso da senha provisória", () => {
  const notice = { title: "Acesso provisório · novo Master", secret: "Mateus Schoenfeldt: Abcdefgh23", note: "A pessoa cria a senha pessoal no primeiro acesso." };

  it("mostra título, senha, orientação e os botões de copiar e ocultar", () => {
    const html = renderToStaticMarkup(createElement(CredentialNotice, { notice, onClose: () => undefined }));
    expect(html).toContain("Acesso provisório · novo Master");
    expect(html).toContain("Mateus Schoenfeldt: Abcdefgh23");
    expect(html).toContain("A pessoa cria a senha pessoal no primeiro acesso.");
    expect(html).toContain("Copiar");
    expect(html).toContain("Ocultar");
    expect(html).toContain('role="region"');
  });

  it("leva a pessoa até o aviso: rola até o centro da tela e foca sem pular a página de novo", () => {
    const element = { scrollIntoView: vi.fn(), focus: vi.fn() };
    revealNotice(element);
    expect(element.scrollIntoView).toHaveBeenCalledWith({ behavior: "smooth", block: "center" });
    expect(element.focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  it("não quebra sem elemento nem em navegador sem scrollIntoView", () => {
    expect(() => revealNotice(null)).not.toThrow();
    const focus = vi.fn();
    expect(() => revealNotice({ focus })).not.toThrow();
    expect(focus).toHaveBeenCalledTimes(1);
  });
});

/** Só o dono da plataforma (primeiro Master) ativa e desativa contas Master, e ninguém redefine a senha dele; o servidor também recusa. */
describe("botões da Equipe Master", () => {
  const owner = { id: "dono", active: 1, is_owner: 1 };
  const colleague = { id: "colega", active: 1, is_owner: 0 };
  const inactive = { id: "inativo", active: 0, is_owner: 0 };

  it("o dono vê Desativar e Redefinir senha em qualquer colega, e Ativar em quem está desativado", () => {
    expect(teamRowActions(colleague, owner.id, true)).toEqual({ canToggle: true, canReset: true });
    expect(teamRowActions(inactive, owner.id, true)).toEqual({ canToggle: true, canReset: false });
  });

  it("quem não é o dono não vê botão nenhum em ninguém: nem Ativar, nem Desativar, nem Redefinir senha", () => {
    const other = { id: "outro", active: 1, is_owner: 0 };
    expect(teamRowActions(colleague, other.id, false)).toEqual({ canToggle: false, canReset: false });
    expect(teamRowActions(inactive, other.id, false)).toEqual({ canToggle: false, canReset: false });
    expect(teamRowActions(owner, other.id, false)).toEqual({ canToggle: false, canReset: false });
  });

  it("ninguém vê botões na linha do dono, nem o próprio dono", () => {
    expect(teamRowActions(owner, colleague.id, false)).toEqual({ canToggle: false, canReset: false });
    expect(teamRowActions(owner, owner.id, true)).toEqual({ canToggle: false, canReset: false });
  });

  it("ninguém vê botões na própria linha", () => {
    expect(teamRowActions(colleague, colleague.id, false)).toEqual({ canToggle: false, canReset: false });
  });
});
