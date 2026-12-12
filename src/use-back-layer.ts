import { useEffect, useRef } from "react";
import { sharedBackStack } from "./back-stack";

/** Enquanto `active`, o botão Voltar do aparelho chama `onBack` (que fecha a janela ou a aba) em vez de sair do app. */
export function useBackLayer(active: boolean, onBack: () => boolean | void): void {
  const handler = useRef(onBack);
  useEffect(() => { handler.current = onBack; });
  useEffect(() => {
    if (!active) return;
    return sharedBackStack().push({ onBack: () => handler.current() });
  }, [active]);
}

/** Com `enabled` (Visita em andamento), o Voltar nunca tira a pessoa do app; `onBlocked` mostra o aviso. */
export function useRootBackGuard(enabled: boolean, onBlocked: () => void): void {
  const handler = useRef(onBlocked);
  useEffect(() => { handler.current = onBlocked; });
  useEffect(() => {
    if (!enabled) return;
    const stack = sharedBackStack();
    stack.setRootGuard(() => handler.current());
    return () => stack.setRootGuard(null);
  }, [enabled]);
}

/** Pede confirmação ao fechar ou recarregar a página só quando há algo que ainda não chegou ao servidor. */
export function useBeforeUnloadGuard(hasUnsentData: boolean): void {
  useEffect(() => {
    if (!hasUnsentData) return;
    const listener = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", listener);
    return () => window.removeEventListener("beforeunload", listener);
  }, [hasUnsentData]);
}
