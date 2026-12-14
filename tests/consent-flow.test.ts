import { describe, expect, it } from "vitest";
import { entryScreen, validateTermInput, type ConsentState } from "../src/consent-term-domain";

const term = { id: "t1", versionNumber: 2, title: "Termo", body: "Texto", publishedAt: "2026-12-13 10:00:00" };

describe("qual tela o app abre a partir do estado do termo", () => {
  it("sem estado carregado o app diz que está conferindo; sem termo publicado, avisa que falta o termo", () => {
    expect(entryScreen(null)).toBe("checking");
    expect(entryScreen({ status: "missing" })).toBe("term_missing");
  });

  it("termo pendente abre o termo em tela cheia, antes de qualquer pedido de permissão", () => {
    expect(entryScreen({ status: "pending", term })).toBe("show_term");
  });

  it("termo aceito deixa seguir para a Jornada", () => {
    const state: ConsentState = { status: "accepted", term, acceptedAt: "2026-12-13 10:05:00" };
    expect(entryScreen(state)).toBe("journey");
  });
});

describe("validação do texto do termo", () => {
  it("apara espaços e devolve título e corpo", () => {
    expect(validateTermInput({ title: "  Termo  ", body: " Texto\n" })).toEqual({ ok: true, value: { title: "Termo", body: "Texto" } });
  });

  it("recusa campo ausente, de outro tipo, vazio ou grande demais", () => {
    expect(validateTermInput({ body: "x" })).toMatchObject({ ok: false });
    expect(validateTermInput({ title: "t" })).toMatchObject({ ok: false });
    expect(validateTermInput({ title: 3, body: "x" })).toMatchObject({ ok: false });
    expect(validateTermInput({ title: "t", body: "  " })).toMatchObject({ ok: false });
    expect(validateTermInput({ title: "t".repeat(161), body: "x" })).toMatchObject({ ok: false });
    expect(validateTermInput({ title: "t", body: "x".repeat(20001) })).toMatchObject({ ok: false });
    expect(validateTermInput({ title: "t".repeat(160), body: "x".repeat(20000) })).toMatchObject({ ok: true });
  });
});
