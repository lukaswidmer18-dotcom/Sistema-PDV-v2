/**
 * Atualização do app sem perder a fila (spec fila-offline, tarefa 04). O service worker novo assume sozinho, mas a página aberta só troca
 * de versão quando recarrega, e o app nunca recarrega por conta própria: avisa que há versão nova e quem decide é o Promotor. Com a fila
 * vazia o botão recarrega direto; com itens a enviar pede confirmação antes. A fila vive no IndexedDB e sobrevive a qualquer recarga.
 */
export type UpdateChoice = "reload" | "confirm";

/** Recarregar já ou pedir confirmação. Na dúvida sobre a fila (contagem inválida), pede. */
export function decideUpdate(input: { pending: number }): UpdateChoice {
  return Number.isInteger(input.pending) && input.pending === 0 ? "reload" : "confirm";
}

export function updatePrompt(pending: number): { title: string; description: string; confirmLabel: string } {
  const quantity = pending === 1 ? "1 envio" : `${pending} envios`;
  return {
    title: "Atualizar o aplicativo?",
    description: `${quantity} ainda não chegou ao servidor. Os dados continuam guardados neste aparelho e são enviados depois da atualização.`,
    confirmLabel: "Atualizar agora",
  };
}

export interface UpdateHost {
  /** O app já tinha service worker no controle quando a página abriu (se não tinha, é a primeira instalação, não uma atualização). */
  hasController(): boolean;
  onControllerChange(listener: () => void): () => void;
}

/** Avisa, uma vez, quando uma versão nova do app assume. Devolve como parar de observar. */
export function watchForUpdate(host: UpdateHost, onReady: () => void): () => void {
  const hadController = host.hasController();
  let notified = false;
  return host.onControllerChange(() => {
    if (!hadController || notified) return;
    notified = true;
    onReady();
  });
}

let updateReady = false;
let watching = false;
const readyListeners = new Set<() => void>();

/**
 * Começa a observar a troca de versão já no carregamento da página (chamada em `main.tsx`), e não quando a tela do Promotor monta: o
 * service worker novo pode assumir enquanto a pessoa está no login, e o aviso não pode se perder. Só a primeira chamada vale.
 */
export function startUpdateWatch(host: UpdateHost | null = browserUpdateHost()): void {
  if (watching || !host) return;
  watching = true;
  watchForUpdate(host, () => { updateReady = true; for (const listener of [...readyListeners]) listener(); });
}

/** Já há uma versão nova do app assumida por baixo desta página? */
export const isUpdateReady = (): boolean => updateReady;

/** Avisa quando a versão nova assume. Devolve como cancelar. */
export function onUpdateReady(listener: () => void): () => void {
  readyListeners.add(listener);
  return () => { readyListeners.delete(listener); };
}

/** Só para testes: volta ao estado de página recém-aberta. */
export function resetUpdateWatchForTests(): void {
  updateReady = false;
  watching = false;
  readyListeners.clear();
}

export function browserUpdateHost(): UpdateHost | null {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return null;
  const container = navigator.serviceWorker;
  return {
    hasController: () => Boolean(container.controller),
    onControllerChange: (listener) => { container.addEventListener("controllerchange", listener); return () => container.removeEventListener("controllerchange", listener); },
  };
}
