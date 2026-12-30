import { useState, type FormEvent } from "react";
import { formatFuelPrice, parseKmPerLiterText, parseReaisText, type RouteCostSettingsRecord, type RouteCostSettings } from "./route-cost-settings";

export type RoutePlannerSettingsResponse = RouteCostSettingsRecord & { canEdit: boolean };

/** Texto do campo a partir do valor guardado: "6,19" e "11,5" (sem o prefixo "R$" nem a unidade, que ficam no rótulo). */
const priceText = (cents: number) => formatFuelPrice(cents).replace("R$ ", "");
const consumptionText = (tenths: number) => `${Math.floor(tenths / 10)},${tenths % 10}`;

export function formatWhen(updatedAt: string): string {
  const date = new Date(`${updatedAt.replace(" ", "T")}Z`);
  return Number.isNaN(date.getTime()) ? updatedAt : date.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

/** Padrão da Empresa: preço do litro e consumo médio (ticket 32, ficha 01), usados só por Promotor sem transporte cadastrado (ficha 08). Só combustível: sem salário nem horas (ADR 0007). */
export function RoutePlannerSettingsPanel({ record, saving, saved, error, onSave }: {
  record: RoutePlannerSettingsResponse;
  saving: boolean;
  saved: boolean;
  error: string;
  onSave: (settings: RouteCostSettings) => void;
}) {
  const [price, setPrice] = useState(record.settings ? priceText(record.settings.fuelPriceCents) : "");
  const [consumption, setConsumption] = useState(record.settings ? consumptionText(record.settings.kmPerLiterTenths) : "");
  const [localError, setLocalError] = useState("");

  function submit(event: FormEvent) {
    event.preventDefault();
    const fuelPriceCents = parseReaisText(price);
    const kmPerLiterTenths = parseKmPerLiterText(consumption);
    if (fuelPriceCents === null) { setLocalError("Informe o preço do litro em reais, de R$ 0,01 a R$ 50,00 (exemplo: 6,19)."); return; }
    if (kmPerLiterTenths === null) { setLocalError("Informe o consumo médio em km por litro, de 1,0 a 40,0 (exemplo: 11,5)."); return; }
    setLocalError("");
    onSave({ fuelPriceCents, kmPerLiterTenths });
  }

  return <section className="route-planner-panel" aria-labelledby="route-planner-settings-title">
    <div><p className="eyebrow">Configuração da Empresa</p><h2 id="route-planner-settings-title">Padrão da Empresa (combustível)</h2></div>
    <p className="route-planner-help">Estes dois valores servem de reserva: o Planejador só os usa para o Promotor que ainda não tem transporte cadastrado. Quem tem transporte usa o consumo e o preço dele (veja Transporte dos Promotores). Só combustível: o Planejador não usa salário nem horas do Promotor.</p>
    {record.settings ? null : <p className="route-planner-notice" role="status">Sem estes valores, o Promotor sem transporte cadastrado fica sem custo calculado: o Planejador mostra os km e avisa.</p>}
    <form className="route-planner-form" onSubmit={submit}>
      <label>Preço do litro (R$)
        <input type="text" inputMode="decimal" value={price} disabled={!record.canEdit || saving} placeholder="6,19" onChange={(event) => setPrice(event.target.value)} />
      </label>
      <label>Consumo médio (km por litro)
        <input type="text" inputMode="decimal" value={consumption} disabled={!record.canEdit || saving} placeholder="11,5" onChange={(event) => setConsumption(event.target.value)} />
      </label>
      {record.canEdit ? <button className="primary-button" type="submit" disabled={saving}>{saving ? "Salvando..." : "Salvar parâmetros"}</button> : null}
    </form>
    {record.updatedAt && record.updatedBy ? <small className="route-planner-trail">{`Alterado por ${record.updatedBy} em ${formatWhen(record.updatedAt)}.`}</small> : null}
    {localError || error ? <p className="form-error" role="alert">{localError || error}</p> : null}
    {saved && !localError && !error ? <p className="success-banner" role="status">Parâmetros salvos. O Planejador já usa os novos valores.</p> : null}
  </section>;
}
