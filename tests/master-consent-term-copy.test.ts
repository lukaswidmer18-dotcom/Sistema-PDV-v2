import { describe, expect, it } from "vitest";
import { CONSENT_BODY_MAX, CONSENT_TITLE_MAX } from "../src/consent-term-domain";
import {
  DEFAULT_TERM_TITLE, checkTermForm, latestVersion, publishTermDialog, termPublishedLabel, termStatusLabel, type MasterTermVersion,
} from "../src/master-consent-term-copy";

const version = (versionNumber: number, title = `Termo v${versionNumber}`): MasterTermVersion => ({
  id: `t${versionNumber}`, versionNumber, title, publishedAt: "2026-12-22 12:40:00", publishedBy: "master",
});

describe("tela Termo de ciência da Central Master", () => {
  it("a versão vigente é a de maior número, em qualquer ordem da lista", () => {
    expect(latestVersion([])).toBeNull();
    expect(latestVersion([version(1), version(3), version(2)])?.versionNumber).toBe(3);
  });

  it("rótulo de estado: carregando, sem termo e com termo", () => {
    expect(termStatusLabel(null)).toBe("Carregando…");
    expect(termStatusLabel([])).toBe("Sem termo publicado");
    expect(termStatusLabel([version(2, "Termo novo"), version(1)])).toBe("Versão 2 · Termo novo");
  });

  it("mostra a data de publicação em Brasília, vinda do banco (UTC) ou em ISO", () => {
    expect(termPublishedLabel("2026-12-22 12:40:00")).toBe("22/12/2026 09:40");
    expect(termPublishedLabel("2026-12-22T12:40:00Z")).toBe("22/12/2026 09:40");
    expect(termPublishedLabel("sem data")).toBe("sem data");
  });

  it("primeiro termo: avisa que sem ele ninguém abre Jornada", () => {
    const copy = publishTermDialog("Pluma Campinas", null);
    expect(copy.title).toContain("primeiro termo");
    expect(copy.title).toContain("Pluma Campinas");
    expect(copy.description).toMatch(/nenhum Promotor abre Jornada/);
    expect(copy.confirmLabel).toBe("Publicar termo");
    expect(copy.destructive).toBe(false);
  });

  it("versão nova: avisa que as anteriores ficam e que todos voltam a pendente, sem prometer um número", () => {
    const copy = publishTermDialog("Pluma Campinas", version(2));
    expect(copy.title).toContain("nova versão");
    expect(copy.description).toMatch(/versões anteriores continuam guardadas e não mudam/);
    expect(copy.description).not.toMatch(/versão 3/);
    expect(copy.description).toMatch(/termo pendente/);
    expect(copy.confirmLabel).toBe("Publicar nova versão");
  });

  it("sempre lembra que versão publicada não se edita, da auditoria sem o texto e do texto de teste", () => {
    for (const latest of [null, version(1)]) {
      const { description } = publishTermDialog("X", latest);
      expect(description).toMatch(/não se edita nem se apaga/);
      expect(description).toMatch(/auditoria Master, sem o texto/);
      expect(description).toMatch(/texto de teste/);
      expect(description).not.toMatch(/ticket/i);
    }
  });

  it("o formulário usa a mesma regra do servidor", () => {
    expect(checkTermForm({ title: DEFAULT_TERM_TITLE, body: "Texto de teste." })).toEqual({ ok: true, value: { title: DEFAULT_TERM_TITLE, body: "Texto de teste." } });
    expect(checkTermForm({ title: "  Título  ", body: "  corpo  " })).toEqual({ ok: true, value: { title: "Título", body: "corpo" } });
    expect(checkTermForm({ title: "", body: "x" })).toEqual({ ok: false, error: "Informe o título do termo" });
    expect(checkTermForm({ title: "x", body: "   " })).toEqual({ ok: false, error: "Informe o texto do termo" });
    expect(checkTermForm({ title: "x".repeat(CONSENT_TITLE_MAX + 1), body: "x" })).toMatchObject({ ok: false });
    expect(checkTermForm({ title: "x", body: "x".repeat(CONSENT_BODY_MAX + 1) })).toMatchObject({ ok: false });
    expect(checkTermForm({ title: "x".repeat(CONSENT_TITLE_MAX), body: "x".repeat(CONSENT_BODY_MAX) })).toMatchObject({ ok: true });
  });
});
