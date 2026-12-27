/**
 * Pendências do painel (spec pendencias-e-paineis, ticket 01): tipos, rótulos, quem vê cada um e para qual tela levam.
 * Regras puras, usadas pelo Worker e pela tela.
 */
import type { Screen } from "./app-types";

export const PENDING_PAGE_SIZE = 50;
/** Jornada encerrada pelo sistema e recusa de sincronização não têm "resolvido": contam por estes dias. */
export const PENDING_RECENT_DAYS = 7;

export const ADMIN_PENDING = [
  "review", "justification", "device_release", "degustation_overdue", "degustation", "no_route_tomorrow",
  "journey_system", "repetition_suspended", "consent", "refusals", "pdv_no_coordinates",
] as const;
export type PendingType = (typeof ADMIN_PENDING)[number];
export const SUPERVISOR_PENDING: readonly PendingType[] = ["review", "justification", "device_release"];

export type PendingDefinition = { label: string; screen: Screen | null; urgent?: boolean; adminNote?: string };

export const PENDING_DEFINITIONS: Readonly<Record<PendingType, PendingDefinition>> = {
  review: { label: "Visitas a revisar", screen: "Revisão" },
  justification: { label: "Justificativas pendentes", screen: "Justificativas", adminNote: "Só de Regiões sem Supervisor." },
  device_release: { label: "Liberação de Aparelho pedida", screen: "Aparelhos" },
  degustation_overdue: { label: "Degustações com data vencida", screen: "Degustação", urgent: true },
  degustation: { label: "Degustações pendentes", screen: "Degustação" },
  no_route_tomorrow: { label: "Promotores sem Rota amanhã", screen: "Rotas" },
  journey_system: { label: "Jornadas encerradas pelo sistema", screen: null, adminNote: `Dos últimos ${PENDING_RECENT_DAYS} dias.` },
  repetition_suspended: { label: "Entradas suspensas da Repetição", screen: "Rotas" },
  consent: { label: "Termo de ciência pendente", screen: "Usuários" },
  refusals: { label: "Recusas de sincronização", screen: null, adminNote: `Dos últimos ${PENDING_RECENT_DAYS} dias.` },
  pdv_no_coordinates: { label: "PDVs sem coordenada", screen: "PDVs" },
};

export type PendingItem = { id: string; title: string; detail: string | null; date: string | null };
export type PendingSummary = { generatedAt: string; total: number; types: Array<{ type: PendingType; count: number }> };
export type PendingList = { type: PendingType; page: number; hasMore: boolean; items: PendingItem[] };

/** Texto da bolinha do menu; `null` quando não há o que mostrar. */
export function badgeText(total: number): string | null {
  if (total <= 0) return null;
  return total > 99 ? "99+" : String(total);
}
