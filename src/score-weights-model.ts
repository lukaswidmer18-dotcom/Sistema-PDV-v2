/**
 * Tela "Pesos da Nota" (spec rotas-nota-e-importacao, Pilares do Checklist e pesos): modelo do cliente, sem React.
 * Reutiliza a validação do servidor (`validateScoreConfig`), então a soma de 100 conferida na hora e a recusa do Pilar sem
 * item que pontua dizem o mesmo que a API. O servidor repete toda a validação.
 */
import {
  CHECKLIST_PILLAR_NAME_MAX, MAX_CHECKLIST_PILLARS, SYSTEM_PILLAR_LABELS, validateScoreConfig,
  type ScoreConfig, type SystemPillarKey,
} from "./execution-score";

export type ScoreConfigResponse = {
  version: number;
  isDefault: boolean;
  createdAt: string | null;
  weights: Record<SystemPillarKey, number>;
  checklistPillars: Array<{ id: string; name: string; weight: number }>;
  /** Itens ativos que pontuam na versão do Checklist em uso, por Pilar. */
  scoringItems: Record<string, number>;
};

/** `id` nulo é Pilar novo, ainda sem id: o servidor o cria ao salvar. */
export type PillarDraft = { key: string; id: string | null; name: string; weight: number; scoringItems: number };
export type WeightsDraft = { weights: Record<SystemPillarKey, number>; pillars: PillarDraft[] };

export const SYSTEM_PILLAR_KEYS: readonly SystemPillarKey[] = ["availability", "validity", "price"];
export { SYSTEM_PILLAR_LABELS, CHECKLIST_PILLAR_NAME_MAX, MAX_CHECKLIST_PILLARS };

/** Quando a nova configuração passa a valer. Reflete a regra aplicada pelo código: congela quando a Visita termina. */
export const APPLIES_FROM_TEXT = "Vale para as Visitas que terminarem depois de salvar: a nota é calculada quando a Visita é concluída, com os pesos vigentes naquele momento. Visita já completa nunca é recalculada com os pesos novos, e uma Visita em andamento usa os pesos que estiverem valendo quando ela terminar.";

export function draftFromConfig(config: ScoreConfigResponse): WeightsDraft {
  return {
    weights: { ...config.weights },
    pillars: config.checklistPillars.map((pillar) => ({ key: pillar.id, id: pillar.id, name: pillar.name, weight: pillar.weight, scoringItems: config.scoringItems[pillar.id] ?? 0 })),
  };
}

/** Pilar novo nasce com peso 0: só ganha peso depois que algum item do Checklist pontuar nele. */
export function newPillar(key: string): PillarDraft {
  return { key, id: null, name: "", weight: 0, scoringItems: 0 };
}

export function weightsTotal(draft: WeightsDraft): number {
  return SYSTEM_PILLAR_KEYS.reduce((sum, key) => sum + draft.weights[key], 0) + draft.pillars.reduce((sum, pillar) => sum + pillar.weight, 0);
}

/** Mesmas regras da API, em português. Lista vazia: pode salvar. */
export function weightsProblems(draft: WeightsDraft): string[] {
  const config: ScoreConfig = { weights: draft.weights, checklistPillars: draft.pillars.map((pillar) => ({ id: pillar.key, name: pillar.name, weight: pillar.weight })) };
  const counts = Object.fromEntries(draft.pillars.map((pillar) => [pillar.key, pillar.scoringItems]));
  return validateScoreConfig(config, counts);
}

/** O que vai ao servidor: Pilar já criado leva o id; o novo vai sem id. */
export function toConfigPayload(draft: WeightsDraft): { weights: Record<SystemPillarKey, number>; checklistPillars: Array<{ id?: string; name: string; weight: number }> } {
  return {
    weights: { ...draft.weights },
    checklistPillars: draft.pillars.map((pillar) => ({ ...(pillar.id ? { id: pillar.id } : {}), name: pillar.name.trim(), weight: pillar.weight })),
  };
}

/** Peso digitado: só inteiro de 0 a 100; texto vazio ou inválido vira 0 e a soma acusa o resto. */
export function parseWeightInput(text: string): number {
  const value = Number(text);
  return Number.isFinite(value) ? Math.max(0, Math.min(100, Math.round(value))) : 0;
}

export function setSystemWeight(draft: WeightsDraft, key: SystemPillarKey, weight: number): WeightsDraft {
  return { ...draft, weights: { ...draft.weights, [key]: weight } };
}

export function patchPillar(draft: WeightsDraft, key: string, patch: Partial<Pick<PillarDraft, "name" | "weight">>): WeightsDraft {
  return { ...draft, pillars: draft.pillars.map((pillar) => pillar.key === key ? { ...pillar, ...patch } : pillar) };
}

export function addPillar(draft: WeightsDraft, key: string): WeightsDraft {
  return draft.pillars.length >= MAX_CHECKLIST_PILLARS ? draft : { ...draft, pillars: [...draft.pillars, newPillar(key)] };
}

/** Só o Pilar que ainda não foi salvo pode ser tirado da lista; o salvo se desliga com peso 0. */
export function removeUnsavedPillar(draft: WeightsDraft, key: string): WeightsDraft {
  return { ...draft, pillars: draft.pillars.filter((pillar) => pillar.key !== key || pillar.id !== null) };
}

/** Texto da soma na tela: o que falta ou sobra para 100. */
export function totalStatus(total: number): { ok: boolean; text: string } {
  if (total === 100) return { ok: true, text: "Soma 100: pronto para salvar" };
  return { ok: false, text: total < 100 ? `Soma ${total}: faltam ${100 - total} para chegar a 100` : `Soma ${total}: passa ${total - 100} de 100` };
}
