export type TeamMemberRow = { id: string; active: number; is_owner: number };

/**
 * Quais botões a linha de uma conta Master mostra para quem está logado.
 * Só o dono da plataforma (primeiro Master) ativa e desativa contas, e nunca a própria.
 * A senha de uma conta ativa é redefinida por outro Master, exceto a do dono, que ninguém redefine.
 * O servidor aplica a mesma regra; aqui só se evita oferecer o que será recusado.
 */
export function teamRowActions(member: TeamMemberRow, viewerId: string, viewerIsOwner: boolean): { canToggle: boolean; canReset: boolean } {
  const isSelf = member.id === viewerId;
  return { canToggle: viewerIsOwner && !isSelf, canReset: member.is_owner !== 1 && !isSelf && member.active === 1 };
}
