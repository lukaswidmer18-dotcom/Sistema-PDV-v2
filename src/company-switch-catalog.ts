/**
 * Catálogo das chaves por Empresa que o Master liga e desliga, conforme a política de cada Empresa (jurídico/RH).
 * Puro e sem banco: o servidor (valor padrão, chave válida) e a Central do Master (rótulos e confirmações) leem o mesmo arquivo.
 * O Almoço guarda o valor em `lunch_settings` (migration 0038); as demais, em `company_switches` (migration 0039).
 */

export const COMPANY_SWITCH_KEYS = ["lunch", "location", "third_party_map", "journey_times"] as const;
export type CompanySwitchKey = (typeof COMPANY_SWITCH_KEYS)[number];

export type CompanySwitchInfo = {
  key: CompanySwitchKey;
  label: string;
  /** Valor quando a Empresa nunca mexeu na chave. */
  defaultEnabled: boolean;
  summary: string;
  /** O que acontece ao ligar e ao desligar, dito para quem decide. */
  onEffect: string;
  offEffect: string;
  /** Ligar pede o aval do jurídico (só o Almoço, que nasce desligado). */
  needsLegalOk: boolean;
};

export const COMPANY_SWITCHES: Readonly<Record<CompanySwitchKey, CompanySwitchInfo>> = {
  lunch: {
    key: "lunch", label: "Almoço", defaultEnabled: false, needsLegalOk: true,
    summary: "Saída e retorno do Almoço no app do Promotor.",
    onEffect: "Os Promotores desta Empresa passam a registrar a saída e o retorno do Almoço no app. Só o horário do servidor é gravado, sem localização.",
    offEffect: "O app deixa de mostrar o Almoço. Os horários já gravados continuam guardados. Um Almoço aberto fica sem retorno.",
  },
  location: {
    key: "location", label: "Localização (GPS)", defaultEnabled: true, needsLegalOk: false,
    summary: "Leitura e gravação da posição do Promotor (Jornada, Visita e Ao vivo).",
    onEffect: "O app volta a ler e enviar a posição, sempre depois do aceite do Termo de ciência. O painel de GPS volta a mostrar posições.",
    offEffect: "O app deixa de ler e enviar a posição, e o servidor não grava coordenada de Jornada, Visita nem Ao vivo. O painel de GPS fica sem posições. As coordenadas já gravadas continuam guardadas, mas deixam de aparecer.",
  },
  third_party_map: {
    key: "third_party_map", label: "Mapa de fundo (terceiro)", defaultEnabled: true, needsLegalOk: false,
    summary: "Mapa de fundo da OpenStreetMap no painel de GPS.",
    onEffect: "O painel de GPS volta a buscar o mapa de fundo na OpenStreetMap, que recebe o endereço de rede de quem abre o painel e a área consultada.",
    offEffect: "O painel de GPS não busca nada fora do sistema: os pontos aparecem sobre fundo em branco.",
  },
  journey_times: {
    key: "journey_times", label: "Início e fim da Jornada no painel", defaultEnabled: true, needsLegalOk: false,
    summary: "Horário de início e de fim da Jornada visível ao painel.",
    onEffect: "O painel volta a mostrar o início e o fim da Jornada de cada Promotor.",
    offEffect: "O painel deixa de mostrar o horário de início e de fim da Jornada. O registro continua existindo, porque o app depende dele.",
  },
};

export function isCompanySwitchKey(value: unknown): value is CompanySwitchKey {
  return typeof value === "string" && (COMPANY_SWITCH_KEYS as readonly string[]).includes(value);
}

/** Chaves que moram em `company_switches` (todas menos o Almoço). */
export type StoredSwitchKey = Exclude<CompanySwitchKey, "lunch">;
export const STORED_SWITCH_KEYS: readonly StoredSwitchKey[] = COMPANY_SWITCH_KEYS.filter((key): key is StoredSwitchKey => key !== "lunch");

export function switchStatusLabel(enabled: boolean | null): string {
  if (enabled === null) return "—";
  return enabled ? "Ligado" : "Desligado";
}

export function switchActionLabel(enabled: boolean): string {
  return enabled ? "Desligar" : "Ligar";
}

export type SwitchDialogCopy = { title: string; description: string; confirmLabel: string; destructive: boolean };

/** Confirmação de ligar/desligar. Ligar o Almoço lembra do aval do jurídico; as outras dizem só o efeito. */
export function switchDialog(companyName: string, key: CompanySwitchKey, turnOn: boolean): SwitchDialogCopy {
  const info = COMPANY_SWITCHES[key];
  const audit = "A mudança fica na auditoria Master.";
  if (turnOn) {
    const legal = info.needsLegalOk ? " Ligue somente depois do aval do jurídico para esta Empresa." : "";
    return { title: `Ligar ${info.label} · ${companyName}`, description: `${info.onEffect}${legal} ${audit}`, confirmLabel: `Ligar ${info.label}`, destructive: false };
  }
  return { title: `Desligar ${info.label} · ${companyName}`, description: `${info.offEffect} ${audit}`, confirmLabel: `Desligar ${info.label}`, destructive: true };
}
