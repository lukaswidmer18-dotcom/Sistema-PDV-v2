/**
 * Textos do interruptor do Almoço na Central do Master (spec acesso-e-termo, ticket 05). Puro: só decide o que escrever
 * e o que a confirmação diz. Ligar exige confirmação que lembra do aval do jurídico (ticket 16); a API é a mesma de antes.
 */

export type LunchToggleDialogCopy = {
  title: string;
  description: string;
  confirmLabel: string;
  destructive: boolean;
};

/** `null` = ainda carregando ou a Empresa não tem banco pronto. */
export function lunchToggleStatusLabel(enabled: boolean | null): string {
  if (enabled === null) return "—";
  return enabled ? "Ligado" : "Desligado";
}

export function lunchToggleActionLabel(enabled: boolean): string {
  return enabled ? "Desligar Almoço" : "Ligar Almoço";
}

export function lunchToggleDialog(companyName: string, turnOn: boolean): LunchToggleDialogCopy {
  if (turnOn) {
    return {
      title: `Ligar Almoço · ${companyName}`,
      description:
        "Os Promotores desta Empresa passam a registrar a saída e o retorno do Almoço no app. "
        + "Só o horário do servidor é gravado, sem localização. "
        + "Ligue somente depois do aval do jurídico para esta Empresa. A mudança fica na auditoria Master.",
      confirmLabel: "Ligar Almoço",
      destructive: false,
    };
  }
  return {
    title: `Desligar Almoço · ${companyName}`,
    description:
      "O app deixa de mostrar o Almoço aos Promotores desta Empresa. Os horários já gravados continuam guardados. "
      + "Um Almoço aberto fica sem retorno. A mudança fica na auditoria Master.",
    confirmLabel: "Desligar Almoço",
    destructive: true,
  };
}
