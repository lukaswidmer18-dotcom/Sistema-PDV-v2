import { useCallback, useEffect, useState } from "react";
import { requestJson } from "./app-helpers";
import { errorMessage } from "./api-client";
import type { ConsentState } from "./consent-term-domain";

/**
 * Estado do Termo de ciência do Promotor (ticket acesso-e-termo/01). `state` fica `null` até a primeira leitura
 * (sem conexão ele continua `null`: o app diz que ainda não conferiu e a Jornada fica fechada, como o servidor faria).
 * O aceite é gravado no servidor; o app só reflete o que ele devolve.
 */
export function useConsentTerm(online: boolean) {
  const [state, setState] = useState<ConsentState | null>(null);
  const [reading, setReading] = useState(false);
  const [accepting, setAccepting] = useState(false);
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    try {
      const data = await requestJson<{ consent: ConsentState }>("/api/consent-term");
      setState(data.consent);
    } catch {
      /* sem conexão ou sessão a conferir: o estado anterior continua e o servidor decide na hora de abrir a Jornada */
    }
  }, []);

  useEffect(() => {
    if (online) void reload();
  }, [online, reload]);

  async function accept() {
    if (!state || state.status !== "pending" || accepting) return;
    setAccepting(true);
    setError("");
    try {
      await requestJson("/api/consent-term/accept", { method: "POST", body: JSON.stringify({ version: state.term.versionNumber }) });
      await reload();
      setReading(false);
    } catch (cause) {
      setError(errorMessage(cause, "Não foi possível registrar o aceite"));
      await reload();
    } finally {
      setAccepting(false);
    }
  }

  return {
    consent: state,
    consentReading: reading,
    consentAccepting: accepting,
    consentError: error,
    openConsent: () => { setError(""); setReading(true); },
    closeConsent: () => setReading(false),
    acceptConsent: accept,
    reloadConsent: reload,
  };
}
