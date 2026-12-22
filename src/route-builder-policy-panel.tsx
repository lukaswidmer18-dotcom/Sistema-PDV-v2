import { useCallback, useEffect, useState } from "react";
import { requestJson } from "./api-client";

/** Política "Admin terceiro monta Rotas" (src/route-builder-policy.ts): o que o servidor diz que o usuário pode fazer agora. */
export type RouteBuilderPolicy = { thirdPartyAdminCanBuild: boolean; canEdit: boolean; canBuild: boolean };

const POLICY_URL = "/api/company/route-builder-policy";

export function useRouteBuilderPolicy() {
  const [policy, setPolicy] = useState<RouteBuilderPolicy | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    requestJson<RouteBuilderPolicy>(POLICY_URL)
      .then((value) => { if (active) { setPolicy(value); setError(""); } })
      .catch((requestError: unknown) => { if (active) setError(requestError instanceof Error ? requestError.message : "Não foi possível ler quem monta Rotas"); });
    return () => { active = false; };
  }, [attempt]);

  const retry = useCallback(() => { setError(""); setAttempt((value) => value + 1); }, []);

  const change = useCallback(async (enabled: boolean) => {
    setSaving(true);
    setError("");
    try {
      const saved = await requestJson<{ thirdPartyAdminCanBuild: boolean }>(POLICY_URL, { method: "PUT", body: JSON.stringify({ enabled }) });
      setPolicy((current) => (current ? { ...current, thirdPartyAdminCanBuild: saved.thirdPartyAdminCanBuild } : current));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Não foi possível salvar");
    } finally {
      setSaving(false);
    }
  }, []);

  return { policy, saving, error, change, retry };
}

/** O Admin da casa vê o interruptor; o Admin terceiro bloqueado vê o aviso de que só consulta. */
export function RouteBuilderPolicyPanel({ policy, saving, error, onChange, onRetry }: { policy: RouteBuilderPolicy | null; saving: boolean; error: string; onChange: (enabled: boolean) => void; onRetry?: () => void }) {
  if (!policy) {
    if (!error) return null;
    return <div className="form-error" role="alert">{error}{onRetry ? <> <button type="button" className="secondary" onClick={onRetry}>Tentar de novo</button></> : null}</div>;
  }
  if (policy.canEdit) {
    return <section className="route-control-card" aria-label="Quem monta Rotas">
      <label className="check-row">
        <input type="checkbox" checked={policy.thirdPartyAdminCanBuild} disabled={saving} onChange={(event) => onChange(event.target.checked)} />
        Admin terceiro pode montar Rotas
      </label>
      <small>Ligado: o Admin terceiro cria, edita, copia e apaga Rotas, define a Repetição e marca Dia sem Rota. Desligado: ele só consulta as Rotas e o histórico. Vale para toda a Empresa, na hora.</small>
      {error ? <div className="form-error" role="alert">{error}</div> : null}
    </section>;
  }
  if (!policy.canBuild) {
    return <section className="route-control-card" aria-label="Quem monta Rotas"><p className="form-note" role="status">O Admin da Empresa não liberou o Admin terceiro para montar Rotas. Você pode consultar as Rotas e o histórico.</p></section>;
  }
  return null;
}
