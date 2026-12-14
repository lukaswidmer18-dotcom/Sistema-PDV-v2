import { useEffect, useState } from "react";
import { requestJson } from "./api-client";
import type { SystemDialogRequest } from "./system-dialog";
import {
  COMPANY_SWITCHES, COMPANY_SWITCH_KEYS, switchActionLabel, switchDialog, switchStatusLabel, type CompanySwitchKey,
} from "./company-switch-catalog";

interface MasterSwitchesProps {
  company: { id: string; name: string; d1_provisioned: number };
  ask: (request: SystemDialogRequest) => void;
}

type SwitchRow = { key: CompanySwitchKey; enabled: boolean };

/** As quatro chaves de uma Empresa (Almoço, Localização, Mapa de terceiro, Jornada no painel), na seção "Chaves por Empresa". Só o Master chega aqui. */
export function MasterSwitches({ company, ask }: MasterSwitchesProps) {
  const [values, setValues] = useState<Partial<Record<CompanySwitchKey, boolean>>>({});
  const [loadFailed, setLoadFailed] = useState(false);
  const ready = Boolean(company.d1_provisioned);

  useEffect(() => {
    if (!ready) return;
    let alive = true;
    setLoadFailed(false);
    requestJson<{ switches: SwitchRow[] }>(`/api/master/companies/${company.id}/switches`)
      .then((result) => { if (alive) setValues(Object.fromEntries(result.switches.map((row) => [row.key, row.enabled]))); })
      .catch(() => { if (alive) setLoadFailed(true); });
    return () => { alive = false; };
  }, [company.id, ready]);

  if (!ready) return <td colSpan={COMPANY_SWITCH_KEYS.length}>Valide o banco da Empresa para configurar as chaves.</td>;
  if (loadFailed) return <td colSpan={COMPANY_SWITCH_KEYS.length}>Não foi possível ler as chaves desta Empresa.</td>;

  function change(key: CompanySwitchKey) {
    const current = values[key];
    if (current === undefined) return;
    const turnOn = !current;
    ask({
      ...switchDialog(company.name, key, turnOn),
      onSubmit: async () => {
        const result = await requestJson<{ enabled: boolean }>(`/api/master/companies/${company.id}/switches/${key}`, {
          method: "PUT",
          body: JSON.stringify({ enabled: turnOn }),
        });
        setValues((previous) => ({ ...previous, [key]: result.enabled }));
      },
    });
  }

  return <>{COMPANY_SWITCH_KEYS.map((key) => {
    const enabled = values[key];
    return <td key={key}>
      <span>{switchStatusLabel(enabled ?? null)}</span>
      {enabled === undefined ? null : <button type="button" className="link-button" aria-label={`${switchActionLabel(enabled)} ${COMPANY_SWITCHES[key].label} de ${company.name}`} onClick={() => change(key)}>{switchActionLabel(enabled)}</button>}
    </td>;
  })}</>;
}
