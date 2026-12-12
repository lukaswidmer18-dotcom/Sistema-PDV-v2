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

/** Redefinir a senha de alguém é entregar a conta a quem vê a senha provisória: segue a mesma regra de quem pode atribuir o perfil. */
export function canResetPasswordFor(actorRole: AccountRole, targetRole: AccountRole): boolean {
  return canAssignRole(actorRole, targetRole);
}
