import { useEffect, useState } from "react";
import { requestJson } from "./api-client";
import type { SystemDialogRequest } from "./system-dialog";
import { lunchToggleActionLabel, lunchToggleDialog, lunchToggleStatusLabel } from "./master-lunch-copy";

interface MasterLunchToggleProps {
  company: { id: string; name: string; d1_provisioned: number };
  ask: (request: SystemDialogRequest) => void;
}

/** Interruptor do Almoço de uma Empresa, na tabela "Empresas e suporte". Só o Master chega aqui. */
export function MasterLunchToggle({ company, ask }: MasterLunchToggleProps) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const ready = Boolean(company.d1_provisioned);

  useEffect(() => {
    if (!ready) return;
    let alive = true;
    setLoadFailed(false);
    requestJson<{ enabled: boolean }>(`/api/master/companies/${company.id}/lunch`)
      .then((result) => { if (alive) setEnabled(result.enabled); })
      .catch(() => { if (alive) setLoadFailed(true); });
    return () => { alive = false; };
  }, [company.id, ready]);

  if (!ready) return <span>—</span>;
  if (loadFailed) return <span>Não foi possível ler</span>;

  function change() {
    if (enabled === null) return;
    const turnOn = !enabled;
    const copy = lunchToggleDialog(company.name, turnOn);
    ask({
      ...copy,
      onSubmit: async () => {
        const result = await requestJson<{ enabled: boolean }>(`/api/master/companies/${company.id}/lunch`, {
          method: "PUT",
          body: JSON.stringify({ enabled: turnOn }),
        });
        setEnabled(result.enabled);
      },
    });
  }

  return (
    <>
      <span>{lunchToggleStatusLabel(enabled)}</span>
      {enabled === null ? null : (
        <button type="button" className="link-button" onClick={change}>{lunchToggleActionLabel(enabled)}</button>
      )}
    </>
  );
}
