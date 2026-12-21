/**
 * Persistência da Nota de Execução Perfeita (ticket 12, ADR 0005). A nota é gravada na conclusão da Visita,
 * com a configuração de pesos e a lista de Produtos da época congeladas (migration 0028); a correção do
 * Admin recalcula com elas, nunca com a configuração atual. Tudo é filtrado por Empresa e parametrizado.
 */
import {
  DEFAULT_SCORE_CONFIG, SCORE_RULES_VERSION, computeExecutionScore, validateScoreConfig,
  type ChecklistScoreItem, type PillarResult, type ScoreConfig, type ScoreInput, type ScoreProduct, type SystemPillarKey,
} from "./execution-score";
import { countScoringItems, parseStoredScoring } from "./checklist-scoring";
import { parseStoredAnswer } from "./checklist-answer-domain";

export type StoredScoreConfig = { id: string | null; version: number; config: ScoreConfig; createdAt: string | null };
export type StoredVisitScore = {
  visitId: string;
  score: number | null;
  noScoreReason: string | null;
  rulesVersion: number;
  configVersion: number;
  pillars: PillarResult[];
  computedAt: string;
  recomputedAt: string | null;
};

const SYSTEM_KEYS: readonly SystemPillarKey[] = ["availability", "validity", "price"];

/** Lê JSON gravado por nós; qualquer coisa fora do formato cai no padrão, nunca quebra a leitura. */
export function parseScoreConfig(json: string | null): ScoreConfig {
  try {
    const raw = json ? JSON.parse(json) as { weights?: Record<string, unknown>; checklistPillars?: unknown } : null;
    const weights = Object.fromEntries(SYSTEM_KEYS.map((key) => [key, raw?.weights?.[key]])) as Record<SystemPillarKey, unknown>;
    if (!SYSTEM_KEYS.every((key) => typeof weights[key] === "number")) return DEFAULT_SCORE_CONFIG;
    const pillars = Array.isArray(raw?.checklistPillars) ? raw.checklistPillars.filter((item): item is { id: string; name: string; weight: number } =>
      Boolean(item) && typeof item.id === "string" && typeof item.name === "string" && typeof item.weight === "number") : [];
    return { weights: weights as Record<SystemPillarKey, number>, checklistPillars: pillars };
  } catch {
    return DEFAULT_SCORE_CONFIG;
  }
}

export async function loadScoreConfig(db: D1Database, companyId: string): Promise<StoredScoreConfig> {
  const row = await db.prepare("SELECT id,version_number,config_json,created_at FROM score_configs WHERE company_id=?1 AND is_current=1 LIMIT 1")
    .bind(companyId).first<{ id: string; version_number: number; config_json: string; created_at: string }>();
  return row ? { id: row.id, version: row.version_number, config: parseScoreConfig(row.config_json), createdAt: row.created_at } : { id: null, version: 0, config: DEFAULT_SCORE_CONFIG, createdAt: null };
}

/** Itens ativos que pontuam em uma versão do Checklist, por Pilar. */
export async function scoringItemCounts(db: D1Database, companyId: string, versionId: string): Promise<Record<string, number>> {
  const rows = await db.prepare("SELECT scoring_pillar_id,active FROM checklist_items WHERE company_id=?1 AND checklist_version_id=?2 AND scoring_pillar_id IS NOT NULL")
    .bind(companyId, versionId).all<{ scoring_pillar_id: string; active: number }>();
  return countScoringItems(rows.results.map((row) => ({ active: row.active, scoringPillarId: row.scoring_pillar_id })));
}

/** Itens que pontuam na versão do Checklist em uso (a que as próximas Visitas recebem). */
async function currentScoringItemCounts(db: D1Database, companyId: string): Promise<Record<string, number>> {
  const current = await db.prepare("SELECT id FROM checklist_versions WHERE company_id=?1 AND state='PUBLISHED' AND is_current=1 LIMIT 1").bind(companyId).first<{ id: string }>();
  return current ? scoringItemCounts(db, companyId, current.id) : {};
}

/** Nova versão de pesos, vigente só para Visitas completas que terminam depois. Devolve os erros de validação, se houver. */
export async function saveScoreConfig(db: D1Database, companyId: string, actorId: string, config: ScoreConfig): Promise<{ errors: string[] } | { errors: []; stored: StoredScoreConfig }> {
  const previous = await loadScoreConfig(db, companyId);
  const errors = validateScoreConfig(config, await currentScoringItemCounts(db, companyId));
  // Um Pilar já usado por itens publicados e por notas gravadas nunca some: para parar de valer, o peso vai a 0.
  const kept = new Set(config.checklistPillars.map((pillar) => pillar.id));
  const dropped = previous.config.checklistPillars.filter((pillar) => !kept.has(pillar.id));
  if (dropped.length) errors.push(`Pilar não pode ser removido (${dropped.map((pillar) => pillar.name).join(", ")}): zere o peso para desligá-lo`);
  if (errors.length) return { errors };
  const id = crypto.randomUUID();
  const json = JSON.stringify({ weights: config.weights, checklistPillars: config.checklistPillars });
  await db.batch([
    db.prepare("UPDATE score_configs SET is_current=0 WHERE company_id=?1 AND is_current=1").bind(companyId),
    db.prepare(`INSERT INTO score_configs (id,company_id,version_number,config_json,is_current,created_by)
      VALUES (?1,?2,COALESCE((SELECT MAX(version_number) FROM score_configs WHERE company_id=?2),0)+1,?3,1,?4)`).bind(id, companyId, json, actorId),
  ]);
  return { errors: [], stored: await loadScoreConfig(db, companyId) };
}

type VisitRow = { id: string; pdv_id: string; status: string; annulled_at: string | null; no_products_found: number | null; all_available: number | null; local_date: string | null; started_at: string; checklist_version_id: string | null; products_snapshot_at: string | null };

const loadVisit = (db: D1Database, companyId: string, visitId: string) => db.prepare(
  "SELECT id,pdv_id,status,annulled_at,no_products_found,all_available,local_date,started_at,checklist_version_id,products_snapshot_at FROM visits WHERE id=?1 AND company_id=?2",
).bind(visitId, companyId).first<VisitRow>();

/** Produtos da nota: a lista fixada na Visita quando ela começou; Visita anterior a isso lê os vínculos atuais do PDV. O preço sugerido é sempre o de agora. */
async function currentLinkedProducts(db: D1Database, companyId: string, visit: VisitRow): Promise<ScoreProduct[]> {
  const rows = visit.products_snapshot_at
    ? await db.prepare(`SELECT pr.id,pr.suggested_price FROM visit_products vp JOIN products pr ON pr.id=vp.product_id
        WHERE vp.visit_id=?1 AND pr.company_id=?2 AND pr.active=1 ORDER BY pr.id`).bind(visit.id, companyId).all<{ id: string; suggested_price: number | null }>()
    : await db.prepare(`SELECT pr.id,pr.suggested_price FROM product_pdvs pp JOIN products pr ON pr.id=pp.product_id
        WHERE pp.pdv_id=?1 AND pr.company_id=?2 AND pr.active=1 ORDER BY pr.id`).bind(visit.pdv_id, companyId).all<{ id: string; suggested_price: number | null }>();
  return rows.results.map((row) => ({ id: row.id, suggestedPrice: row.suggested_price }));
}

/**
 * Itens que pontuam da versão do Checklist fixada na Visita (versão publicada é imutável, então a definição já está congelada),
 * com a resposta gravada e as fotos. Item inativo e Texto não entram. Item sem resposta entra e vale 0.
 */
async function loadScoringItems(db: D1Database, companyId: string, visit: VisitRow): Promise<ChecklistScoreItem[]> {
  if (!visit.checklist_version_id) return [];
  const rows = await db.prepare(`SELECT i.label,i.answer_type,i.scoring_pillar_id,i.scoring_correct_json,a.answer_json,
      (SELECT COUNT(*) FROM visit_photos p WHERE p.company_id=i.company_id AND p.visit_id=?3 AND p.checklist_item_id=i.id AND p.upload_state IN ('WAITING','RECEIVED')) AS photo_count
    FROM checklist_items i
    LEFT JOIN visit_checklist_answers a ON a.company_id=i.company_id AND a.visit_id=?3 AND a.checklist_item_id=i.id
    WHERE i.company_id=?1 AND i.checklist_version_id=?2 AND i.active=1 AND i.scoring_pillar_id IS NOT NULL AND i.answer_type IN ('photo','yes_no','multiple_choice')
    ORDER BY i.position`).bind(companyId, visit.checklist_version_id, visit.id)
    .all<{ label: string; answer_type: "photo" | "yes_no" | "multiple_choice"; scoring_pillar_id: string; scoring_correct_json: string | null; answer_json: string | null; photo_count: number }>();
  return rows.results.map((row): ChecklistScoreItem => ({
    pillarId: row.scoring_pillar_id,
    label: row.label,
    kind: row.answer_type,
    correct: parseStoredScoring(row.scoring_pillar_id, row.scoring_correct_json)?.correct ?? undefined,
    answer: parseStoredAnswer(row.answer_json),
    photoCount: Number(row.photo_count),
  }));
}

/** Fatos da Visita lidos dos registros atuais (a correção do Admin muda estes). */
async function gatherScoreInput(db: D1Database, companyId: string, visit: VisitRow, linkedProducts: ScoreProduct[]): Promise<ScoreInput> {
  const [stockouts, validities, prices, checklistItems] = await Promise.all([
    db.prepare("SELECT product_id FROM visit_stockouts WHERE company_id=?1 AND visit_id=?2").bind(companyId, visit.id).all<{ product_id: string }>(),
    db.prepare("SELECT product_id,expiration_date FROM visit_validities WHERE company_id=?1 AND visit_id=?2").bind(companyId, visit.id).all<{ product_id: string; expiration_date: string }>(),
    db.prepare("SELECT product_id,observed_price FROM visit_price_checks WHERE company_id=?1 AND visit_id=?2").bind(companyId, visit.id).all<{ product_id: string; observed_price: number }>(),
    loadScoringItems(db, companyId, visit),
  ]);
  return {
    noProductsFound: Boolean(visit.no_products_found),
    visitDate: visit.local_date ?? visit.started_at.slice(0, 10),
    linkedProducts,
    stockoutProductIds: stockouts.results.map((row) => row.product_id),
    // A etapa de Ruptura se conclui listando Produtos ou com "Todos disponíveis" (ticket 12, item 4). Visitas anteriores à 0032 têm a marca em 0.
    stockoutStepConcluded: stockouts.results.length > 0 || Boolean(visit.all_available),
    validities: validities.results.map((row) => ({ productId: row.product_id, expirationDate: row.expiration_date })),
    priceChecks: prices.results.map((row) => ({ productId: row.product_id, observedPrice: Number(row.observed_price) })),
    checklistItems,
  };
}

export type ScoreOutcome = "created" | "exists" | "recalculated" | "skipped";

/** Pontua a Visita que acabou de ser concluída, congelando a configuração vigente e a lista de Produtos. Idempotente. */
export async function scoreCompletedVisit(db: D1Database, companyId: string, visitId: string): Promise<ScoreOutcome> {
  const visit = await loadVisit(db, companyId, visitId);
  if (!visit || visit.status !== "COMPLETED" || visit.annulled_at) return "skipped";
  const existing = await db.prepare("SELECT 1 AS ok FROM visit_scores WHERE visit_id=?1 AND company_id=?2").bind(visitId, companyId).first();
  if (existing) return "exists";
  const [stored, linkedProducts] = await Promise.all([loadScoreConfig(db, companyId), currentLinkedProducts(db, companyId, visit)]);
  const result = computeExecutionScore(await gatherScoreInput(db, companyId, visit, linkedProducts), stored.config);
  await db.prepare(`INSERT OR IGNORE INTO visit_scores
    (visit_id,company_id,score,no_score_reason,rules_version,config_id,config_version,config_json,linked_products_json,pillars_json)
    VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10)`)
    .bind(visitId, companyId, result.score, result.reason, SCORE_RULES_VERSION, stored.id, stored.version,
      JSON.stringify({ weights: stored.config.weights, checklistPillars: stored.config.checklistPillars }), JSON.stringify(linkedProducts), JSON.stringify(result.pillars)).run();
  return "created";
}

/**
 * Recalcula depois de uma correção do Admin: usa a configuração e a lista de Produtos GRAVADAS com a nota e os registros atuais.
 * Sem nota gravada ainda (conclusão anterior à migration 0028 ou falha ao pontuar), pontua agora com a configuração vigente.
 */
export async function recalculateVisitScore(db: D1Database, companyId: string, visitId: string): Promise<ScoreOutcome> {
  const visit = await loadVisit(db, companyId, visitId);
  if (!visit || visit.status !== "COMPLETED" || visit.annulled_at) return "skipped";
  const row = await db.prepare("SELECT config_json,linked_products_json FROM visit_scores WHERE visit_id=?1 AND company_id=?2")
    .bind(visitId, companyId).first<{ config_json: string; linked_products_json: string }>();
  if (!row) return scoreCompletedVisit(db, companyId, visitId);
  let linkedProducts: ScoreProduct[];
  try { linkedProducts = JSON.parse(row.linked_products_json) as ScoreProduct[]; } catch { return "skipped"; }
  const result = computeExecutionScore(await gatherScoreInput(db, companyId, visit, linkedProducts), parseScoreConfig(row.config_json));
  await db.prepare("UPDATE visit_scores SET score=?1,no_score_reason=?2,pillars_json=?3,recomputed_at=datetime('now') WHERE visit_id=?4 AND company_id=?5")
    .bind(result.score, result.reason, JSON.stringify(result.pillars), visitId, companyId).run();
  return "recalculated";
}

export async function loadVisitScore(db: D1Database, companyId: string, visitId: string): Promise<StoredVisitScore | null> {
  const row = await db.prepare(`SELECT score,no_score_reason,rules_version,config_version,pillars_json,computed_at,recomputed_at
    FROM visit_scores WHERE visit_id=?1 AND company_id=?2`).bind(visitId, companyId)
    .first<{ score: number | null; no_score_reason: string | null; rules_version: number; config_version: number; pillars_json: string; computed_at: string; recomputed_at: string | null }>();
  if (!row) return null;
  let pillars: PillarResult[] = [];
  try { pillars = JSON.parse(row.pillars_json) as PillarResult[]; } catch { pillars = []; }
  return { visitId, score: row.score, noScoreReason: row.no_score_reason, rulesVersion: row.rules_version, configVersion: row.config_version, pillars, computedAt: row.computed_at, recomputedAt: row.recomputed_at };
}

/**
 * Pontua na conclusão sem nunca derrubá-la: a Visita já está completa e o Promotor não deve ver erro por causa da nota.
 * Se falhar, a Visita fica sem linha em `visit_scores` ("nota pendente") e o Admin recalcula depois.
 */
export async function scoreCompletedVisitSafely(db: D1Database, companyId: string, visitId: string): Promise<boolean> {
  try {
    await scoreCompletedVisit(db, companyId, visitId);
    return true;
  } catch (error) {
    console.error(JSON.stringify({ error: "visit_score_failed", message: error instanceof Error ? error.message : "unknown", visitId }));
    return false;
  }
}
