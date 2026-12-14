import { useEffect, useState } from "react";
import { requestJson } from "./api-client";

/** Chaves da Empresa que o painel precisa conhecer (só leitura; quem muda é o Master). */
export type PanelSwitches = { lunch: boolean; location: boolean; thirdPartyMap: boolean; journeyTimes: boolean };

/**
 * Se a leitura falhar, o painel assume o lado que não envia nada para fora: sem mapa de terceiro. As demais seguem o padrão
 * (ligadas), porque o servidor já aplica a política de verdade; isto só decide o que o navegador busca por conta própria.
 */
export const PANEL_SWITCHES_FALLBACK: PanelSwitches = { lunch: false, location: true, thirdPartyMap: false, journeyTimes: true };

/** `null` enquanto carrega. O painel só desenha o mapa depois de saber a chave do mapa de terceiro. */
export function useCompanySwitches(): PanelSwitches | null {
  const [switches, setSwitches] = useState<PanelSwitches | null>(null);
  useEffect(() => {
    let alive = true;
    requestJson<{ switches: PanelSwitches }>("/api/company/switches")
      .then((result) => { if (alive) setSwitches(result.switches); })
      .catch(() => { if (alive) setSwitches(PANEL_SWITCHES_FALLBACK); });
    return () => { alive = false; };
  }, []);
  return switches;
}
