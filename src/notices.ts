/**
 * Ponto de entrada de "Ativar avisos" (ticket acesso-e-termo/04). A assinatura de avisos (push) pertence à spec de
 * notificações e ainda não existe: enquanto ela não chega, o passo aparece, é pulável e responde "indisponível".
 * Quando a assinatura existir, só esta função muda; as telas e a sequência continuam iguais.
 */
export type NoticeOutcome = { kind: "unavailable" } | { kind: "enabled" } | { kind: "denied" };

export const NOTICE_MESSAGES = {
  unavailable: "Os avisos ainda não estão disponíveis nesta versão do app. Você poderá ativá-los depois, sem perder nada.",
  denied: "O aparelho não permitiu os avisos. Você pode continuar e ativá-los depois nas configurações do navegador.",
  enabled: "Avisos ativados.",
} as const;

export async function activateNotices(): Promise<NoticeOutcome> {
  return { kind: "unavailable" };
}
