export type TeamMemberRow = { id: string; active: number; is_owner: number };

/**
 * Quais botões a linha de uma conta Master mostra para quem está logado.
 * O dono da plataforma (primeiro Master) não tem botões: outro Master não o desativa nem redefine a senha dele,
 * e ninguém desativa a própria conta. O servidor aplica a mesma regra; aqui só se evita oferecer o que será recusado.
 */
export function teamRowActions(member: TeamMemberRow, viewerId: string): { canToggle: boolean; canReset: boolean } {
  const isProtected = member.is_owner === 1 || member.id === viewerId;
  return { canToggle: !isProtected, canReset: !isProtected && member.active === 1 };
}
