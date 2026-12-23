export type TeamMemberRow = { id: string; active: number; is_owner: number };

/**
 * Quais botões a linha de uma conta Master mostra para quem está logado.
 * Só o dono da plataforma (primeiro Master) ativa e desativa contas e redefine a senha das ativas, e nunca as da própria conta.
 * Quem não é o dono não vê botão nenhum. O servidor aplica a mesma regra; aqui só se evita oferecer o que será recusado.
 */
export function teamRowActions(member: TeamMemberRow, viewerId: string, viewerIsOwner: boolean): { canToggle: boolean; canReset: boolean } {
  const isSelf = member.id === viewerId;
  return { canToggle: viewerIsOwner && !isSelf, canReset: viewerIsOwner && !isSelf && member.active === 1 };
}
