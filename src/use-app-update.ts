import { useCallback, useEffect, useState } from "react";
import { isAppOutdated, onMinAppVersion } from "./api-client";
import { decideUpdate, isUpdateReady, onUpdateReady, updatePrompt } from "./app-update";

type Confirm = (options: { title: string; description: string; confirmLabel: string }) => Promise<boolean>;

/**
 * Versão nova do app (fila-offline/04): avisa que há uma, ou que esta versão está abaixo da mínima do servidor, e deixa a pessoa
 * decidir quando recarregar. Nunca recarrega sozinho; com envios pendentes pede confirmação antes.
 */
export function useAppUpdate(pending: number, confirm: Confirm) {
  const [updateReady, setUpdateReady] = useState(() => isUpdateReady());
  const [outdated, setOutdated] = useState(() => isAppOutdated());

  // A observação começa em `main.tsx`, no carregamento da página; aqui só se ouve o resultado (e se lê o que já aconteceu antes de a tela montar).
  useEffect(() => {
    setUpdateReady(isUpdateReady());
    return onUpdateReady(() => setUpdateReady(true));
  }, []);

  useEffect(() => onMinAppVersion(() => setOutdated(isAppOutdated())), []);

  // Abaixo da mínima: pede ao navegador a versão nova agora, em vez de esperar a próxima checagem dele.
  useEffect(() => {
    if (!outdated || typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    void navigator.serviceWorker.getRegistration().then((registration) => registration?.update()).catch(() => undefined);
  }, [outdated]);

  const applyUpdate = useCallback(async () => {
    if (decideUpdate({ pending }) === "confirm" && !(await confirm(updatePrompt(pending)))) return;
    window.location.reload();
  }, [pending, confirm]);

  return { updateReady, outdated, applyUpdate };
}
