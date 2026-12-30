import { FUEL_LABELS, FUEL_TYPES, TRANSPORT_MODES, transportLabel } from "./promoter-transport";
import type { TransportDraft } from "./promoter-transport-draft";

/**
 * Campos de transporte do Promotor (ticket 32, decisão 15; spec agentes-planejador-de-rotas, ficha 08): meio de transporte e, conforme o meio,
 * combustível, consumo e preço do litro, ou o valor da passagem. Usados no cadastro do Promotor e na lista do Planejador.
 */
export function PromoterTransportFields({ draft, onChange, disabled, skipLabel = "Não informar agora", hideMode = false }: {
  draft: TransportDraft;
  onChange: (draft: TransportDraft) => void;
  disabled: boolean;
  skipLabel?: string;
  /** Quem chama já escolheu o meio de transporte (por botões): só os campos dele aparecem. */
  hideMode?: boolean;
}) {
  const set = (changes: Partial<TransportDraft>) => onChange({ ...draft, ...changes });
  const burnsFuel = draft.mode === "carro" || draft.mode === "moto";
  return <>
    {hideMode ? null : <label>Como o Promotor se desloca
      <select value={draft.mode} disabled={disabled} onChange={(event) => set({ mode: event.target.value as TransportDraft["mode"] })}>
        <option value="">{skipLabel}</option>
        {TRANSPORT_MODES.map((mode) => <option key={mode} value={mode}>{transportLabel(mode)}</option>)}
      </select>
    </label>}
    {burnsFuel ? <>
      <label>Combustível
        <select value={draft.fuelType} disabled={disabled} onChange={(event) => set({ fuelType: event.target.value as TransportDraft["fuelType"] })}>
          {FUEL_TYPES.map((fuel) => <option key={fuel} value={fuel}>{FUEL_LABELS[fuel]}</option>)}
        </select>
      </label>
      <label>Consumo (km por litro)
        <input type="text" inputMode="decimal" value={draft.consumption} disabled={disabled} placeholder="11,5" onChange={(event) => set({ consumption: event.target.value })} />
      </label>
      <label>Preço do litro (R$)
        <input type="text" inputMode="decimal" value={draft.price} disabled={disabled} placeholder="6,19" onChange={(event) => set({ price: event.target.value })} />
      </label>
      <small className="route-planner-help">O preço do litro varia por região: informe o da região do Promotor.</small>
    </> : null}
    {draft.mode === "a_pe" ? <small className="route-planner-help">Quem anda a pé fica sem custo de deslocamento: o Planejador mostra os km e não calcula valor.</small> : null}
    {draft.mode === "nao_se_aplica" ? <small className="route-planner-help">Este Promotor fica sem custo de deslocamento, e o Planejador não usa o padrão da Empresa para ele. A escolha fica registrada, sem pendência.</small> : null}
    {draft.mode === "transporte_publico" ? <>
      <label>Passagem (R$)
        <input type="text" inputMode="decimal" value={draft.fare} disabled={disabled} placeholder="5,50" onChange={(event) => set({ fare: event.target.value })} />
      </label>
      <small className="route-planner-help">O Planejador conta uma passagem por trecho entre PDVs.</small>
    </> : null}
  </>;
}
