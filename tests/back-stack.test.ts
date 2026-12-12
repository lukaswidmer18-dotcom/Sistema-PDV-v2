import { describe, expect, it } from "vitest";
import { createBackStack, type BrowserLike } from "../src/back-stack";

type Listener = (event: { state: unknown }) => void;

/** Histórico de navegador falso: go() dispara o popstate de forma assíncrona, como no navegador de verdade. */
function fakeBrowser() {
  const entries: Array<{ state: unknown }> = [{ state: null }];
  let index = 0;
  let exited = false;
  const listeners = new Set<Listener>();
  const move = (delta: number) => {
    const target = index + delta;
    if (target < 0) { exited = true; return; }
    index = Math.min(target, entries.length - 1);
    const state = entries[index].state;
    queueMicrotask(() => { for (const listener of [...listeners]) listener({ state }); });
  };
  const browser: BrowserLike = {
    history: {
      pushState(state) { entries.splice(index + 1); entries.push({ state }); index += 1; },
      go: move,
    },
    addEventListener: (_type, listener) => { listeners.add(listener); },
    removeEventListener: (_type, listener) => { listeners.delete(listener); },
  };
  const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
  return {
    browser,
    /** O usuário aperta Voltar no aparelho. */
    async pressBack() { move(-1); await settle(); },
    settle,
    get exited() { return exited; },
    get index() { return index; },
    get length() { return entries.length; },
  };
}

describe("camadas do botão Voltar", () => {
  it("fecha a janela aberta em vez de sair do app", async () => {
    const env = fakeBrowser();
    const stack = createBackStack(env.browser);
    let open = true;
    stack.push({ onBack: () => { open = false; } });
    expect(env.index).toBe(1);
    await env.pressBack();
    expect(open).toBe(false);
    expect(env.exited).toBe(false);
    expect(env.index).toBe(0);
    expect(stack.depth()).toBe(0);
  });

  it("desempilha uma camada por vez, de cima para baixo", async () => {
    const env = fakeBrowser();
    const stack = createBackStack(env.browser);
    const closed: string[] = [];
    stack.push({ onBack: () => { closed.push("aba"); } });
    stack.push({ onBack: () => { closed.push("janela"); } });
    await env.pressBack();
    expect(closed).toEqual(["janela"]);
    await env.pressBack();
    expect(closed).toEqual(["janela", "aba"]);
    expect(env.exited).toBe(false);
    await env.pressBack(); // sem camadas: agora sim o Voltar sai do app
    expect(env.exited).toBe(true);
  });

  it("devolve o histórico ao fechar a camada pela própria interface, sem acionar o Voltar", async () => {
    const env = fakeBrowser();
    const stack = createBackStack(env.browser);
    let backCalls = 0;
    const release = stack.push({ onBack: () => { backCalls += 1; } });
    release();
    await env.settle();
    expect(env.index).toBe(0);
    expect(backCalls).toBe(0);
    expect(stack.depth()).toBe(0);
    release(); // chamar de novo não faz nada
    await env.settle();
    expect(env.index).toBe(0);
  });

  it("aguenta abrir e fechar na mesma hora (modo estrito do React) sem perder o histórico", async () => {
    const env = fakeBrowser();
    const stack = createBackStack(env.browser);
    stack.push({ onBack: () => undefined })(); // abre e fecha
    const release = stack.push({ onBack: () => undefined }); // abre de novo antes da volta terminar
    await env.settle();
    expect(stack.depth()).toBe(1);
    expect(env.index).toBe(1);
    release();
    await env.settle();
    expect(env.index).toBe(0);
  });

  it("com camadas fechadas fora de ordem, recolhe tudo de uma vez", async () => {
    const env = fakeBrowser();
    const stack = createBackStack(env.browser);
    const releaseBottom = stack.push({ onBack: () => undefined });
    const releaseTop = stack.push({ onBack: () => undefined });
    releaseBottom();
    await env.settle();
    expect(env.index).toBe(2); // a de baixo só fica marcada, o histórico ainda não volta
    releaseTop();
    await env.settle();
    expect(env.index).toBe(0);
    expect(stack.depth()).toBe(0);
  });

  it("a camada que devolve true continua aberta e o Voltar é consumido", async () => {
    const env = fakeBrowser();
    const stack = createBackStack(env.browser);
    let warned = 0;
    stack.push({ onBack: () => { warned += 1; return true; } });
    await env.pressBack();
    await env.pressBack();
    expect(warned).toBe(2);
    expect(env.exited).toBe(false);
    expect(stack.depth()).toBe(1);
  });
});

describe("guarda da raiz (Visita em andamento)", () => {
  it("impede sair do app com a Visita aberta e avisa a cada Voltar", async () => {
    const env = fakeBrowser();
    const stack = createBackStack(env.browser);
    let warnings = 0;
    stack.setRootGuard(() => { warnings += 1; });
    await env.settle();
    expect(stack.depth()).toBe(1);
    await env.pressBack();
    await env.pressBack();
    await env.pressBack();
    expect(warnings).toBe(3);
    expect(env.exited).toBe(false);
  });

  it("primeiro fecha as camadas abertas e só depois entra a guarda", async () => {
    const env = fakeBrowser();
    const stack = createBackStack(env.browser);
    let warnings = 0;
    let tab = "Jornada";
    stack.push({ onBack: () => { tab = "Rota"; } });
    stack.setRootGuard(() => { warnings += 1; });
    await env.pressBack(); // fecha a aba: volta à central (Rota)
    expect(tab).toBe("Rota");
    expect(warnings).toBe(0);
    expect(env.exited).toBe(false);
    await env.pressBack(); // agora só a guarda: avisa, não sai
    expect(warnings).toBe(1);
    expect(env.exited).toBe(false);
  });

  it("libera a saída do app quando a Visita termina", async () => {
    const env = fakeBrowser();
    const stack = createBackStack(env.browser);
    stack.setRootGuard(() => undefined);
    await env.settle();
    stack.setRootGuard(null);
    await env.settle();
    expect(stack.depth()).toBe(0);
    expect(env.index).toBe(0);
    await env.pressBack();
    expect(env.exited).toBe(true);
  });

  it("depois de uma recarga, entradas antigas do histórico são puladas", async () => {
    const env = fakeBrowser();
    const before = createBackStack(env.browser);
    before.push({ onBack: () => undefined });
    before.push({ onBack: () => undefined });
    await env.settle();
    before.dispose(); // simula a recarga: a memória some, o histórico fica
    const after = createBackStack(env.browser);
    await env.pressBack(); // cai numa entrada antiga: o app a pula até a base
    expect(env.index).toBe(0);
    expect(env.exited).toBe(false);
    expect(after.depth()).toBe(0);
  });
});
