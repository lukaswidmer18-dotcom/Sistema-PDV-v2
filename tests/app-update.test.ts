import { afterEach, describe, expect, it, vi } from "vitest";
import { browserUpdateHost, decideUpdate, isUpdateReady, onUpdateReady, resetUpdateWatchForTests, startUpdateWatch, updatePrompt, watchForUpdate, type UpdateHost } from "../src/app-update";

describe("decideUpdate: o app novo só recarrega com a fila vazia ou com a confirmação do Promotor", () => {
  it("fila vazia recarrega direto", () => expect(decideUpdate({ pending: 0 })).toBe("reload"));
  it("fila com itens pede confirmação", () => expect(decideUpdate({ pending: 2 })).toBe("confirm"));
  it("contagem estranha pede confirmação: na dúvida, não recarrega", () => {
    expect(decideUpdate({ pending: Number.NaN })).toBe("confirm");
    expect(decideUpdate({ pending: -1 })).toBe("confirm");
  });
});

describe("updatePrompt: o texto da confirmação", () => {
  it("diz quantos envios ficam guardados e que a fila não se perde", () => {
    const prompt = updatePrompt(3);
    expect(prompt.description).toMatch(/3 envios/);
    expect(prompt.description).toMatch(/continuam guardados/i);
    expect(updatePrompt(1).description).toMatch(/1 envio /);
  });
});

describe("watchForUpdate: detecta uma versão nova do app sem recarregar sozinho", () => {
  type Listener = () => void;
  const host = (hadController: boolean) => {
    const listeners: Listener[] = [];
    const value: UpdateHost = { hasController: () => hadController, onControllerChange: (listener) => { listeners.push(listener); return () => listeners.splice(listeners.indexOf(listener), 1); } };
    return { value, fire: () => listeners.slice().forEach((listener) => listener()) };
  };

  it("avisa quando o service worker novo assume um app que já tinha service worker", () => {
    const { value, fire } = host(true);
    let ready = 0;
    watchForUpdate(value, () => { ready += 1; });
    fire();
    expect(ready).toBe(1);
  });

  it("a primeira instalação não é atualização: não avisa", () => {
    const { value, fire } = host(false);
    let ready = 0;
    watchForUpdate(value, () => { ready += 1; });
    fire();
    expect(ready).toBe(0);
  });

  it("avisa uma vez só e dá para parar de observar", () => {
    const { value, fire } = host(true);
    let ready = 0;
    const stop = watchForUpdate(value, () => { ready += 1; });
    fire();
    fire();
    expect(ready).toBe(1);
    stop();
  });
});

describe("browserUpdateHost: o service worker do navegador", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("sem service worker no navegador não há o que observar", () => {
    vi.stubGlobal("navigator", {});
    expect(browserUpdateHost()).toBeNull();
  });

  it("lê se já havia service worker no controle e liga e desliga o ouvinte de troca", () => {
    const added: Array<[string, () => void]> = [];
    const removed: Array<[string, () => void]> = [];
    vi.stubGlobal("navigator", {
      serviceWorker: {
        controller: {},
        addEventListener: (type: string, listener: () => void) => { added.push([type, listener]); },
        removeEventListener: (type: string, listener: () => void) => { removed.push([type, listener]); },
      },
    });
    const host = browserUpdateHost()!;
    expect(host.hasController()).toBe(true);
    const listener = () => undefined;
    const stop = host.onControllerChange(listener);
    expect(added).toEqual([["controllerchange", listener]]);
    stop();
    expect(removed).toEqual([["controllerchange", listener]]);
  });

  it("sem service worker no controle é a primeira instalação", () => {
    vi.stubGlobal("navigator", { serviceWorker: { controller: null, addEventListener: () => undefined, removeEventListener: () => undefined } });
    expect(browserUpdateHost()!.hasController()).toBe(false);
  });
});

describe("startUpdateWatch: a observação começa no carregamento da página", () => {
  afterEach(() => resetUpdateWatchForTests());
  const hostWith = (hadController: boolean) => {
    const listeners: Array<() => void> = [];
    const host: UpdateHost = { hasController: () => hadController, onControllerChange: (listener) => { listeners.push(listener); return () => undefined; } };
    return { host, fire: () => listeners.forEach((listener) => listener()) };
  };

  it("guarda que a versão nova assumiu, mesmo antes de alguém estar olhando, e avisa quem chega depois", () => {
    const { host, fire } = hostWith(true);
    startUpdateWatch(host);
    expect(isUpdateReady()).toBe(false);
    fire();
    expect(isUpdateReady()).toBe(true);
  });

  it("avisa quem está ouvindo e deixa cancelar", () => {
    const { host, fire } = hostWith(true);
    startUpdateWatch(host);
    let heard = 0;
    const stop = onUpdateReady(() => { heard += 1; });
    fire();
    stop();
    fire();
    expect(heard).toBe(1);
  });

  it("só a primeira chamada vale, e sem host (navegador sem service worker) não faz nada", () => {
    startUpdateWatch(null);
    const first = hostWith(true);
    startUpdateWatch(first.host);
    const second = hostWith(true);
    startUpdateWatch(second.host);
    second.fire();
    expect(isUpdateReady()).toBe(false);
    first.fire();
    expect(isUpdateReady()).toBe(true);
  });

  it("a primeira instalação não conta como atualização", () => {
    const { host, fire } = hostWith(false);
    startUpdateWatch(host);
    fire();
    expect(isUpdateReady()).toBe(false);
  });
});
