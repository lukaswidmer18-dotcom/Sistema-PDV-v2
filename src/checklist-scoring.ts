/**
 * Marca "pontua" do item do Checklist (spec rotas-nota-e-importacao, Pilares do Checklist). Módulo puro: valida o que o
 * Admin manda, converte de e para o que o banco guarda e conta os itens que pontuam por Pilar. O servidor e o editor
 * leem as mesmas regras. A resposta certa nunca sai do painel do Admin (nem o pacote do dia nem o app a recebem).
 */
import type { ChecklistItemType } from "./checklist-item-types";

/** Pilar ao qual o item pertence e a resposta que vale ponto. Foto não tem resposta certa: pontua a presença da foto. */
export type ItemScoring = { pillarId: string; correct: boolean | string[] | null };

export type ScoringCheck = { scoring: ItemScoring | null; error?: undefined } | { scoring?: undefined; error: string };

export type ScoringContext = {
  answerType: ChecklistItemType;
  label: string;
  /** Opções da múltipla escolha, na ordem em que o Admin as escreveu. */
  choices: readonly string[] | null;
  /** Pilares do Checklist que existem na configuração da Nota. */
  pillarIds: ReadonlySet<string>;
};

const fail = (error: string): ScoringCheck => ({ error });

/** Valida a marca "pontua" de um item. `raw` ausente ou nulo significa que o item não pontua. */
export function validateItemScoring(raw: unknown, context: ScoringContext): ScoringCheck {
  if (raw === undefined || raw === null) return { scoring: null };
  const { answerType, label } = context;
  if (answerType === "text") return fail(`"${label}" é de Texto curto e não pontua na Nota.`);
  if (typeof raw !== "object" || Array.isArray(raw)) return fail(`A marca "pontua" de "${label}" é inválida.`);
  const entry = raw as Record<string, unknown>;
  const { pillarId } = entry;
  if (typeof pillarId !== "string" || !pillarId) return fail(`Escolha o Pilar em que "${label}" pontua.`);
  if (!context.pillarIds.has(pillarId)) return fail(`O Pilar escolhido em "${label}" não existe. Crie o Pilar em Pesos da Nota.`);
  if (answerType === "photo") return { scoring: { pillarId, correct: null } };
  if (answerType === "yes_no") {
    if (typeof entry.correct !== "boolean") return fail(`Diga qual resposta vale ponto em "${label}": Sim ou Não.`);
    return { scoring: { pillarId, correct: entry.correct } };
  }
  return validateChoiceScoring(pillarId, entry.correct, context);
}

function validateChoiceScoring(pillarId: string, raw: unknown, context: ScoringContext): ScoringCheck {
  const { label } = context;
  const options = context.choices ?? [];
  if (!Array.isArray(raw) || !raw.every((choice) => typeof choice === "string")) return fail(`Escolha ao menos uma opção que vale ponto em "${label}".`);
  const unique = [...new Set(raw as string[])];
  if (unique.length === 0) return fail(`Escolha ao menos uma opção que vale ponto em "${label}".`);
  if (!unique.every((choice) => options.includes(choice))) return fail(`Uma opção que vale ponto em "${label}" não está na lista de opções.`);
  if (unique.length >= options.length) return fail(`Nem todas as opções de "${label}" podem valer ponto: assim a pergunta não distingue nada.`);
  // Na ordem das opções, para a mesma resposta certa sempre gravar o mesmo texto.
  return { scoring: { pillarId, correct: options.filter((choice) => unique.includes(choice)) } };
}

/** Como o banco guarda a resposta certa: JSON, ou nulo quando não há (Foto e item que não pontua). */
export function serializeCorrect(scoring: ItemScoring | null): string | null {
  return scoring && scoring.correct !== null ? JSON.stringify(scoring.correct) : null;
}

/** Lê o que o banco guarda. Valor ilegível vira "sem resposta certa": o item então nunca acerta, nunca derruba a leitura. */
export function parseStoredScoring(pillarId: string | null, correctJson: string | null): ItemScoring | null {
  if (!pillarId) return null;
  if (correctJson === null) return { pillarId, correct: null };
  try {
    const value: unknown = JSON.parse(correctJson);
    if (typeof value === "boolean") return { pillarId, correct: value };
    if (Array.isArray(value) && value.every((choice) => typeof choice === "string")) return { pillarId, correct: value };
  } catch { /* cai abaixo */ }
  return { pillarId, correct: null };
}

/** Itens ativos que pontuam, por Pilar. Item inativo nunca conta: o Promotor não o vê. */
export function countScoringItems(items: ReadonlyArray<{ active: boolean | number; scoringPillarId: string | null }>): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const item of items) {
    if (item.active && item.scoringPillarId) counts[item.scoringPillarId] = (counts[item.scoringPillarId] ?? 0) + 1;
  }
  return counts;
}

/** Pilares com peso maior que 0 que ficariam sem nenhum item que pontua, pelo nome. */
export function pillarsLeftWithoutItems(pillars: ReadonlyArray<{ id: string; name: string; weight: number }>, counts: Readonly<Record<string, number>>): string[] {
  return pillars.filter((pillar) => pillar.weight > 0 && (counts[pillar.id] ?? 0) < 1).map((pillar) => pillar.name);
}
