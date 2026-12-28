/**
 * Texto e regras de exibição do registro de segurança no painel (spec acesso-e-termo, ticket 06). Sem React nem rede, para
 * testar sem navegador. Os tipos vêm do servidor (`security-log.ts`); aqui ficam só os rótulos e o destaque de cada evento.
 */
import type { AccessSurface, SecurityEventType } from "./security-log";

export const EVENT_LABELS: Record<SecurityEventType, string> = {
  account_locked: "Conta bloqueada",
  password_reset: "Senha redefinida",
  authenticator_reset: "Autenticador reiniciado",
  user_deactivated: "Usuário desativado",
  temporary_password_login: "Entrada com senha provisória",
  email_changed: "E-mail alterado",
  password_recovered: "Senha recuperada por e-mail",
};

/** O que cada evento quer dizer, em uma frase para quem confere a conta. */
export const EVENT_HELP: Record<SecurityEventType, string> = {
  account_locked: "5 erros de senha em 15 minutos; destrava sozinha depois de 15 minutos.",
  password_reset: "Uma senha provisória foi gerada e as sessões da pessoa foram encerradas.",
  authenticator_reset: "Registro antigo, de quando o login pedia o código de um aplicativo autenticador.",
  user_deactivated: "A pessoa deixou de entrar e as sessões dela foram encerradas.",
  temporary_password_login: "Alguém entrou com a senha provisória antes de criar a senha pessoal.",
  email_changed: "O e-mail que recebe o link de recuperação de senha mudou.",
  password_recovered: "A senha foi trocada pelo link enviado ao e-mail, e as sessões da pessoa foram encerradas.",
};

export const EVENT_TYPES = Object.keys(EVENT_LABELS) as SecurityEventType[];

/** Entrada com senha provisória e bloqueio pedem atenção; os demais são ações já feitas por alguém identificado. */
export function eventTone(type: SecurityEventType): "attention" | "normal" {
  return type === "temporary_password_login" || type === "account_locked" ? "attention" : "normal";
}

export function surfaceLabel(surface: AccessSurface | null): string {
  if (surface === "app") return "App";
  if (surface === "painel") return "Painel";
  return "—";
}

/** "2026-12-14 09:30:00" (UTC, formato do banco) para o horário de quem olha. Vazio vira travessão. */
export function formatDbDateTime(value: string | null): string {
  if (!value) return "—";
  const date = new Date(`${value.replace(" ", "T")}Z`);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

/** Quem agiu: o nome da pessoa, o suporte da Central, ou o sistema quando o próprio evento é automático (bloqueio, entrada). */
export function actorLabel(actorName: string | null): string {
  return actorName ?? "Sistema";
}

export function pageCount(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(total / Math.max(1, pageSize)));
}
