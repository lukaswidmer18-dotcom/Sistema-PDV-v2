/**
 * Repete `tick` a cada `intervalMs` só enquanto a aba está visível. Ao voltar a ficar visível, roda `tick` na hora (os dados
 * ficaram velhos) e retoma o intervalo; ao ficar oculta, para. Devolve a função que desfaz tudo.
 */
export type VisibleTickerOptions = {
  intervalMs: number;
  tick: () => void;
  isVisible: () => boolean;
  /** Registra o ouvinte de mudança de visibilidade e devolve o cancelamento. */
  subscribe: (listener: () => void) => () => void;
};

export function startVisibleTicker(options: VisibleTickerOptions): () => void {
  let timer: ReturnType<typeof setInterval> | undefined;
  const start = () => { if (timer === undefined) timer = setInterval(options.tick, options.intervalMs); };
  const stop = () => { if (timer !== undefined) { clearInterval(timer); timer = undefined; } };
  const unsubscribe = options.subscribe(() => {
    if (options.isVisible()) { options.tick(); start(); } else stop();
  });
  if (options.isVisible()) start();
  return () => { stop(); unsubscribe(); };
}
