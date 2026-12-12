/**
 * Faz o botão Voltar do Android fechar o que está aberto (janela, aba) em vez de sair do app.
 * Cada "camada" aberta empurra uma entrada no histórico; o Voltar do sistema desempilha a camada de cima.
 * Com uma Visita em andamento, a guarda da raiz impede que o Voltar tire a pessoa do app.
 */
export type BackLayer = {
  /** Roda quando a pessoa aperta Voltar. Devolver true mantém a camada (o Voltar só serviu de aviso). */
  onBack: () => boolean | void;
};

export interface BrowserLike {
  history: { pushState(state: unknown, unused: string): void; go(delta: number): void };
  addEventListener(type: "popstate", listener: (event: { state: unknown }) => void): void;
  removeEventListener(type: "popstate", listener: (event: { state: unknown }) => void): void;
}

type Entry = { layer: BackLayer; released: boolean; pushed: boolean; isRootGuard: boolean };
export type BackStack = {
  push(layer: BackLayer): () => void;
  /** Liga (com o aviso a mostrar a cada Voltar bloqueado) ou desliga a guarda da raiz. */
  setRootGuard(onBlocked: (() => void) | null): void;
  /** Camadas abertas hoje (testes e diagnóstico). */
  depth(): number;
  dispose(): void;
};

const STATE_KEY = "primorDepth";
const depthOf = (state: unknown): number => {
  if (typeof state !== "object" || state === null) return 0;
  const value = (state as Record<string, unknown>)[STATE_KEY];
  return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : 0;
};

export function createBackStack(browser: BrowserLike): BackStack {
  const stack: Entry[] = [];
  const queued: Entry[] = [];
  let traversalsToIgnore = 0; // cada history.go() que fazemos dispara um popstate que não é do usuário
  let rootGuard: Entry | null = null;
  let onBlocked: (() => void) | null = null;

  const pushEntry = (entry: Entry) => {
    entry.pushed = true;
    stack.push(entry);
    browser.history.pushState({ [STATE_KEY]: stack.length }, "");
  };
  // Enquanto uma volta programática não terminou, um pushState novo seria engolido por ela: espera na fila.
  const requestPush = (entry: Entry) => { if (traversalsToIgnore > 0) queued.push(entry); else pushEntry(entry); };
  const goBack = (count: number) => {
    if (count <= 0) return;
    traversalsToIgnore += 1;
    browser.history.go(-count);
  };
  /** Tira do topo as camadas que a interface já fechou e volta o histórico de uma vez. */
  const trim = () => {
    let count = 0;
    while (stack.length > 0 && stack[stack.length - 1].released) { stack.pop(); count += 1; }
    goBack(count);
  };
  const ensureRootGuard = () => {
    if (!onBlocked || rootGuard || stack.length > 0 || queued.length > 0) return;
    const entry: Entry = {
      layer: { onBack: () => { onBlocked?.(); return onBlocked !== null; } },
      released: false, pushed: false, isRootGuard: true,
    };
    rootGuard = entry;
    requestPush(entry);
  };
  const flushQueued = () => {
    for (const entry of queued.splice(0)) if (!entry.released) pushEntry(entry);
    ensureRootGuard();
  };

  const onPopState = (event: { state: unknown }) => {
    if (traversalsToIgnore > 0) {
      traversalsToIgnore -= 1;
      if (traversalsToIgnore === 0) flushQueued();
      return;
    }
    const depth = depthOf(event.state);
    // Entrada de antes de uma recarga (a memória não a conhece): continua voltando até uma entrada conhecida.
    if (depth > stack.length) { goBack(depth - stack.length); return; }
    const popped = stack.splice(depth).reverse(); // do topo para baixo
    const staying: Entry[] = [];
    for (const entry of popped) {
      if (entry.isRootGuard) rootGuard = null;
      if (entry.released) continue;
      if (entry.layer.onBack() === true) staying.push(entry);
      else entry.released = true;
    }
    for (const entry of staying.reverse()) {
      if (entry.isRootGuard) rootGuard = entry;
      pushEntry(entry);
    }
    trim();
    ensureRootGuard();
  };
  browser.addEventListener("popstate", onPopState);

  return {
    push(layer) {
      const entry: Entry = { layer, released: false, pushed: false, isRootGuard: false };
      requestPush(entry);
      return () => {
        if (entry.released) return;
        entry.released = true;
        if (!entry.pushed) return; // ainda na fila: o flush a ignora
        trim();
        ensureRootGuard();
      };
    },
    setRootGuard(next) {
      onBlocked = next;
      if (next) { ensureRootGuard(); return; }
      if (rootGuard) {
        const entry = rootGuard;
        rootGuard = null;
        entry.released = true;
        if (entry.pushed) trim();
      }
    },
    depth: () => stack.filter((entry) => !entry.released).length,
    dispose: () => browser.removeEventListener("popstate", onPopState),
  };
}

let shared: BackStack | undefined;
export function sharedBackStack(): BackStack {
  shared ??= createBackStack(window as unknown as BrowserLike);
  return shared;
}
