/**
 * E-mail do usuário (ticket 34, parte 1). Serve só para recuperar o acesso, então quem pode trocá-lo pode tomar a conta:
 * a regra é a mesma de redefinir a senha. Usado pelo Worker e pela tela de Usuários, para as duas nunca discordarem.
 */
import { canResetPasswordFor } from "./access-policy";

type AccountRole = Parameters<typeof canResetPasswordFor>[0];
type Account = { id: string; role: AccountRole };
/** `support`: sessão de suporte do Master, que age com a identidade do primeiro Admin da Empresa. */
type Actor = Account & { support?: boolean };

/** O Promotor muitas vezes não tem e-mail: sem ele, a senha continua sendo redefinida pelo Admin. */
const EMAIL_OPTIONAL_ROLES: readonly AccountRole[] = ["promotor", "promotor_terceiro"];

export const EMAIL_REQUIRED_MESSAGE = "Informe o e-mail: ele é obrigatório para Admin, Diretoria e Supervisor";
export const EMAIL_INVALID_MESSAGE = "Informe um e-mail válido";

export const emailRequiredFor = (role: AccountRole): boolean => !EMAIL_OPTIONAL_ROLES.includes(role);

export const normalizeEmail = (value: unknown): string => (typeof value === "string" ? value.trim().slice(0, 160).toLowerCase() : "");

export const isValidEmail = (email: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

/** Motivo da recusa, ou `null` se pode. Segue a rota de redefinir senha, que tem regras além de `access-policy.ts`. */
export function emailEditRefusal(actor: Actor, target: Account): string | null {
  if (actor.id === target.id) return actor.support ? "O suporte não altera o e-mail da conta que está usando" : null;
  if (target.role === "diretoria") return "O e-mail da Diretoria só pode ser alterado pelo dono do produto";
  return canResetPasswordFor(actor.role, target.role) ? null : "Esse perfil não pode alterar o e-mail de administradores globais";
}
