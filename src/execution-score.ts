/**
 * Nota de Execução Perfeita (ticket 12, ADR 0005). Módulo puro: recebe os fatos de uma Visita completa e a
 * configuração de Pilares e pesos da época, e devolve a nota de 0 a 100 com a decomposição por Pilar.
 *
 * Regras (todas do ticket 12):
 * - Três Pilares do sistema: Disponibilidade, Validade e Preço, mais os Pilares do Checklist criados pelo Admin.
 * - Falta de registro do Promotor vale 0 e os pesos nunca se redistribuem.
 * - Só a falta que vem do cadastro (PDV sem Produtos vinculados, PDV sem Produto com preço sugerido, Pilar do Checklist
 *   sem item que pontua, peso 0) tira o Pilar DAQUELA Visita; os pesos dos Pilares aplicáveis se redistribuem.
 * - Nenhum Pilar aplicável: a Visita fica sem nota (null), nunca 0.
 * - Incompleta e anulada não têm nota: quem chama não deve pontuá-las.
 */

/** Versão da fórmula. Gravada com a nota; mudar uma regra aqui exige subir o número para não reescrever o histórico. */
export const SCORE_RULES_VERSION = 1;
/** Tolerância fixa do Preço contra o preço sugerido, em % (ticket 12, item 8). */
export const PRICE_TOLERANCE_PERCENT = 5;
/** Limite fixo da Validade: vencida ou vencendo em até este número de dias reprova o Produto (item 6). */
export const VALIDITY_WARNING_DAYS = 30;
export const CHECKLIST_PILLAR_NAME_MAX = 60;
export const MAX_CHECKLIST_PILLARS = 10;

export type SystemPillarKey = "availability" | "validity" | "price";
export const SYSTEM_PILLAR_LABELS: Readonly<Record<SystemPillarKey, string>> = {
  availability: "Disponibilidade",
  validity: "Validade",
  price: "Preço",
};

export type ChecklistPillarConfig = { id: string; name: string; weight: number };
export type ScoreConfig = {
  weights: Readonly<Record<SystemPillarKey, number>>;
  checklistPillars: readonly ChecklistPillarConfig[];
};

/** Configuração com que toda Empresa nasce (item 13): Disponibilidade 50, Validade 30, Preço 20. */
export const DEFAULT_SCORE_CONFIG: ScoreConfig = { weights: { availability: 50, validity: 30, price: 20 }, checklistPillars: [] };

export type ScoreProduct = { id: string; suggestedPrice: number | null };
export type ChecklistScoreItem = {
  pillarId: string;
  /** Rótulo do item, citado em "o que não pontuou" quando o item erra ou fica sem resposta. */
  label?: string;
  kind: "yes_no" | "multiple_choice" | "photo";
  /** Sim/Não: o valor que pontua. Múltipla escolha: as opções certas. Foto: ignorado (pontua a presença). */
  correct?: boolean | readonly string[];
  answer?: unknown;
  photoCount?: number;
};

export type ScoreInput = {
  /** "Não encontrei produtos" ligado na Visita. */
  noProductsFound: boolean;
  /** Dia local da Visita (AAAA-MM-DD), referência do limite de Validade. */
  visitDate: string;
  /** Produtos vinculados ao PDV quando a Visita começou (lista gravada na Visita). */
  linkedProducts: readonly ScoreProduct[];
  stockoutProductIds: readonly string[];
  /** Etapa de Ruptura concluída: listando Produtos ou tocando em "Todos disponíveis". */
  stockoutStepConcluded: boolean;
  validities: ReadonlyArray<{ productId: string; expirationDate: string }>;
  priceChecks: ReadonlyArray<{ productId: string; observedPrice: number }>;
  checklistItems: readonly ChecklistScoreItem[];
};

export type PillarResult = {
  key: string;
  label: string;
  kind: "system" | "checklist";
  /** Peso configurado, em %. */
  weight: number;
  /** Peso efetivo depois de redistribuir os Pilares fora de aplicação; 0 quando o Pilar não se aplica. */
  effectiveWeight: number;
  applicable: boolean;
  /** 0 a 100, uma casa decimal; null quando o Pilar não se aplica. */
  value: number | null;
  /** Fato contável em português para o retorno ao Promotor (item 16). */
  detail: string;
};

export type ScoreResult =
  | { score: number; reason: null; pillars: PillarResult[] }
  | { score: null; reason: "no_applicable_pillar"; pillars: PillarResult[] };

const round1 = (value: number): number => Math.round((value + Number.EPSILON) * 10) / 10;
const ratio = (part: number, total: number): number => (part / total) * 100;
const plural = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`;

/** Validação da configuração (soma 100, pesos inteiros, Pilares do Checklist com nome e item que pontua). */
export function validateScoreConfig(config: ScoreConfig, scoringItemCounts: Readonly<Record<string, number>> = {}): string[] {
  const errors: string[] = [];
  const weights: number[] = Object.values(config.weights);
  const pillars = config.checklistPillars;
  const all = [...weights, ...pillars.map((pillar) => pillar.weight)];
  if (!all.every((weight) => Number.isInteger(weight) && weight >= 0 && weight <= 100)) errors.push("Cada peso deve ser um inteiro de 0 a 100");
  if (all.reduce((sum, weight) => sum + weight, 0) !== 100) errors.push("Os pesos devem somar 100");
  if (pillars.length > MAX_CHECKLIST_PILLARS) errors.push(`Use até ${MAX_CHECKLIST_PILLARS} Pilares do Checklist`);
  const ids = new Set<string>();
  const names = new Set<string>();
  for (const pillar of pillars) {
    const name = pillar.name.trim();
    if (!name || name.length > CHECKLIST_PILLAR_NAME_MAX) errors.push(`O nome do Pilar deve ter de 1 a ${CHECKLIST_PILLAR_NAME_MAX} caracteres`);
    if (ids.has(pillar.id)) errors.push("Pilar do Checklist repetido");
    ids.add(pillar.id);
    const key = name.toLocaleLowerCase("pt-BR");
    if (Object.values(SYSTEM_PILLAR_LABELS).some((label) => label.toLocaleLowerCase("pt-BR") === key)) errors.push(`"${name}" é o nome de um Pilar do sistema`);
    if (names.has(key)) errors.push(`Já existe um Pilar chamado "${name}"`);
    names.add(key);
    if (pillar.weight > 0 && (scoringItemCounts[pillar.id] ?? 0) < 1) errors.push(`O Pilar "${name}" tem peso e precisa de ao menos um item que pontua`);
  }
  return [...new Set(errors)];
}

type Evaluation = { applicable: boolean; value: number | null; detail: string };
const notApplicable = (detail: string): Evaluation => ({ applicable: false, value: null, detail });

function evaluateAvailability(input: ScoreInput): Evaluation {
  const total = input.linkedProducts.length;
  if (total === 0) return notApplicable("PDV sem Produtos vinculados");
  if (input.noProductsFound) return { applicable: true, value: 0, detail: "Não encontrei produtos" };
  if (!input.stockoutStepConcluded) return { applicable: true, value: 0, detail: "Etapa de Ruptura não concluída" };
  const linked = new Set(input.linkedProducts.map((product) => product.id));
  const out = new Set(input.stockoutProductIds.filter((id) => linked.has(id))).size;
  return { applicable: true, value: ratio(total - out, total), detail: `${out} de ${plural(total, "Produto", "Produtos")} sem gôndola` };
}

/** Dias corridos entre duas datas AAAA-MM-DD; NaN se alguma for inválida. */
function daysBetween(from: string, to: string): number {
  const parse = (value: string) => (/^\d{4}-\d{2}-\d{2}$/.test(value) ? Date.parse(`${value}T00:00:00Z`) : NaN);
  return (parse(to) - parse(from)) / 86_400_000;
}

function evaluateValidity(input: ScoreInput): Evaluation {
  const total = input.linkedProducts.length;
  if (total === 0) return notApplicable("PDV sem Produtos vinculados");
  if (input.noProductsFound) return { applicable: true, value: 0, detail: "Não encontrei produtos" };
  const out = new Set(input.stockoutProductIds);
  const registered = new Set<string>();
  const failing = new Set<string>();
  for (const validity of input.validities) {
    registered.add(validity.productId);
    const days = daysBetween(input.visitDate, validity.expirationDate);
    // Data ilegível reprova: o mais conservador, e o servidor já recusa data inválida na entrada.
    if (!Number.isFinite(days) || days <= VALIDITY_WARNING_DAYS) failing.add(validity.productId);
  }
  let passed = 0;
  let expiring = 0;
  for (const product of input.linkedProducts) {
    if (failing.has(product.id)) expiring += 1;
    else if (registered.has(product.id) && !out.has(product.id)) passed += 1;
  }
  const detail = expiring > 0
    ? `${plural(expiring, "Produto vencido ou a vencer", "Produtos vencidos ou a vencer")} em ${VALIDITY_WARNING_DAYS} dias; ${passed} de ${total} em ordem`
    : `${passed} de ${plural(total, "Produto", "Produtos")} com Validade registrada e em ordem`;
  return { applicable: true, value: ratio(passed, total), detail };
}

/** Menor e maior preço, em centavos inteiros, ainda dentro de ±5% do sugerido. */
export function priceToleranceBounds(suggested: number): { minCents: number; maxCents: number } {
  const suggestedCents = Math.round(suggested * 100);
  return {
    minCents: Math.ceil((suggestedCents * (100 - PRICE_TOLERANCE_PERCENT)) / 100),
    maxCents: Math.floor((suggestedCents * (100 + PRICE_TOLERANCE_PERCENT)) / 100),
  };
}

/** Preço dentro de ±5% do sugerido, comparando centavos inteiros, sem erro de ponto flutuante. */
export function priceWithinTolerance(observed: number, suggested: number): boolean {
  if (!Number.isFinite(observed) || !Number.isFinite(suggested) || suggested <= 0 || observed < 0) return false;
  const observedCents = Math.round(observed * 100);
  const { minCents, maxCents } = priceToleranceBounds(suggested);
  return observedCents >= minCents && observedCents <= maxCents;
}

function evaluatePrice(input: ScoreInput): Evaluation {
  const priced = input.linkedProducts.filter((product) => product.suggestedPrice !== null && product.suggestedPrice > 0);
  if (priced.length === 0) return notApplicable("PDV sem Produto com preço sugerido");
  if (input.noProductsFound) return { applicable: true, value: 0, detail: "Não encontrei produtos" };
  const observed = new Map(input.priceChecks.map((check) => [check.productId, check.observedPrice]));
  let inside = 0;
  for (const product of priced) {
    const price = observed.get(product.id);
    if (price !== undefined && priceWithinTolerance(price, product.suggestedPrice as number)) inside += 1;
  }
  const outside = priced.length - inside;
  return { applicable: true, value: ratio(inside, priced.length), detail: outside === 0 ? `Preço de ${plural(priced.length, "Produto", "Produtos")} dentro de ±${PRICE_TOLERANCE_PERCENT}%` : `Preço de ${plural(outside, "Produto fora", "Produtos fora")} de ±${PRICE_TOLERANCE_PERCENT}% ou sem pesquisa` };
}

/** Acerto de um item do Checklist que pontua; item sem resposta vale 0. */
export function checklistItemHit(item: ChecklistScoreItem): boolean {
  if (item.kind === "photo") return Number.isInteger(item.photoCount) && (item.photoCount ?? 0) >= 1;
  if (item.kind === "yes_no") return typeof item.answer === "boolean" && item.answer === item.correct;
  return typeof item.answer === "string" && Array.isArray(item.correct) && item.correct.includes(item.answer);
}

/** Quantos itens errados o detalhe cita pelo nome; o resto vira "e mais N". */
export const MISSED_ITEMS_LISTED = 5;

function missedItemsText(missed: readonly ChecklistScoreItem[]): string {
  const labels = missed.map((item) => item.label?.trim()).filter((label): label is string => Boolean(label));
  if (labels.length === 0) return "";
  const listed = labels.slice(0, MISSED_ITEMS_LISTED).map((label) => `"${label}"`).join(", ");
  const rest = labels.length - MISSED_ITEMS_LISTED;
  return `: ${listed}${rest > 0 ? ` e mais ${rest}` : ""}`;
}

function evaluateChecklistPillar(input: ScoreInput, pillar: ChecklistPillarConfig): Evaluation {
  const items = input.checklistItems.filter((item) => item.pillarId === pillar.id);
  if (items.length === 0) return notApplicable("Sem item que pontua");
  const missedItems = items.filter((item) => !checklistItemHit(item));
  const hits = items.length - missedItems.length;
  const missed = missedItems.length;
  return { applicable: true, value: ratio(hits, items.length), detail: missed === 0 ? `${plural(items.length, "item certo", "itens certos")}` : `${plural(missed, "item errado ou sem resposta", "itens errados ou sem resposta")} de ${items.length}${missedItemsText(missedItems)}` };
}

/** Nota da Visita completa. Soma dos Pilares aplicáveis × pesos ÷ soma dos pesos aplicáveis, com uma casa decimal. */
export function computeExecutionScore(input: ScoreInput, config: ScoreConfig): ScoreResult {
  const definitions: Array<{ key: string; label: string; kind: "system" | "checklist"; weight: number; evaluation: Evaluation }> = [
    { key: "availability", label: SYSTEM_PILLAR_LABELS.availability, kind: "system", weight: config.weights.availability, evaluation: evaluateAvailability(input) },
    { key: "validity", label: SYSTEM_PILLAR_LABELS.validity, kind: "system", weight: config.weights.validity, evaluation: evaluateValidity(input) },
    { key: "price", label: SYSTEM_PILLAR_LABELS.price, kind: "system", weight: config.weights.price, evaluation: evaluatePrice(input) },
    ...config.checklistPillars.map((pillar) => ({ key: `checklist:${pillar.id}`, label: pillar.name, kind: "checklist" as const, weight: pillar.weight, evaluation: evaluateChecklistPillar(input, pillar) })),
  ];
  // Peso 0 desliga o Pilar (item 3); sem aplicação por cadastro, ele sai só desta Visita (item 12).
  const active = definitions.map((definition) => ({ ...definition, applicable: definition.evaluation.applicable && definition.weight > 0 }));
  const totalWeight = active.filter((pillar) => pillar.applicable).reduce((sum, pillar) => sum + pillar.weight, 0);
  const pillars: PillarResult[] = active.map((pillar) => ({
    key: pillar.key,
    label: pillar.label,
    kind: pillar.kind,
    weight: pillar.weight,
    effectiveWeight: pillar.applicable && totalWeight > 0 ? round1(pillar.weight / totalWeight * 100) : 0,
    applicable: pillar.applicable,
    value: pillar.applicable ? round1(pillar.evaluation.value ?? 0) : null,
    detail: pillar.evaluation.detail,
  }));
  if (totalWeight === 0) return { score: null, reason: "no_applicable_pillar", pillars };
  const weighted = active.filter((pillar) => pillar.applicable).reduce((sum, pillar) => sum + pillar.weight * (pillar.evaluation.value ?? 0), 0);
  return { score: round1(weighted / totalWeight), reason: null, pillars };
}

/** Média simples das notas das Visitas completas do período (item 1); sem nota nenhuma é "sem dado" (null), não 0. */
export function averageScore(scores: ReadonlyArray<number | null | undefined>): number | null {
  const valid = scores.filter((score): score is number => typeof score === "number" && Number.isFinite(score));
  return valid.length ? round1(valid.reduce((sum, score) => sum + score, 0) / valid.length) : null;
}
