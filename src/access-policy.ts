type AccountRole = "admin" | "admin_terceiro" | "supervisor" | "promotor" | "promotor_terceiro" | "diretoria";

/** Perfis com alcance global na Empresa: só o Admin (da casa) cria, promove ou redefine a senha deles. */
const GLOBAL_ROLES: readonly AccountRole[] = ["admin", "admin_terceiro", "diretoria"];

export function isGlobalRole(role: AccountRole): boolean {
  return GLOBAL_ROLES.includes(role);
}

/** Admin Terceiro não cria nem atribui perfis globais (ticket 05). */
export function canAssignRole(actorRole: AccountRole, role: AccountRole): boolean {
  return actorRole !== "admin_terceiro" || !isGlobalRole(role);
}

/**
 * Recusa de uma alteração de usuário pelo perfil, ou null se pode. Exige poder sobre o perfil novo e sobre o atual,
 * senão rebaixar libera o que a conta global proíbe. A Diretoria só perde o perfil pelo dono do produto: rebaixar,
 * redefinir a senha e promover de volta contornaria a regra da redefinição.
 */
export function roleChangeRefusal(actorRole: AccountRole, currentRole: AccountRole, newRole: AccountRole): string | null {
  if (!canAssignRole(actorRole, newRole)) return "Esse perfil não pode atribuir esse perfil global";
  if (!canAssignRole(actorRole, currentRole)) return "Esse perfil não pode alterar administradores globais";
  if (currentRole === "diretoria" && newRole !== "diretoria") return "O perfil da Diretoria só pode ser alterado pelo dono do produto";
  return null;
}

/** Redefinir a senha de alguém é entregar a conta a quem vê a senha provisória: segue a mesma regra de quem pode atribuir o perfil. */
export function canResetPasswordFor(actorRole: AccountRole, targetRole: AccountRole): boolean {
  return canAssignRole(actorRole, targetRole);
}
