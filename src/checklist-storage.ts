/**
 * Acesso ao banco do editor do Checklist (rascunho, publicação e leitura da configuração).
 * Versão publicada é imutável (triggers da migration 0007): desativar ou mudar um item exige uma versão nova.
 */
import type { DraftItemInput } from "./checklist-domain";
import { isReleasedType, typesForSql, type ChecklistItemType } from "./checklist-item-types";
import { parseStoredScoring, pillarsLeftWithoutItems, serializeCorrect } from "./checklist-scoring";
import { loadScoreConfig, scoringItemCounts } from "./execution-score-storage";

export type ChecklistVersionRef = { id: string; version_number: number; state: string; published_at?: string | null };
export type ChecklistItemRow = {
  id: string; position: number; label: string; answer_type: ChecklistItemType; required: number;
  min_photos: number | null; max_photos: number | null; choices: string[] | null; photo_required: number; active: number;
  /** Marca "pontua" (só o Admin lê): Pilar do Checklist e resposta certa (Sim/Não: booleano; escolha: opções; Foto: nulo). */
  scoring_pillar_id: string | null; scoring_correct: boolean | string[] | null;
};
type StoredItemRow = Omit<ChecklistItemRow, "choices" | "scoring_correct"> & { choices_json: string | null; scoring_correct_json: string | null };

export type ChecklistConfig = {
  draft: ChecklistVersionRef | null;
  current: ChecklistVersionRef | null;
  items: ChecklistItemRow[];
  /** Itens da versão exibida cujo tipo ainda não está liberado (ver `checklist-item-types`). */
  unsupportedItems: number;
};

export type StorageFailure = { ok: false; status: 404 | 409 | 422; error: string };

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function loadChecklistConfig(db: D1Database, companyId: string): Promise<ChecklistConfig> {
  const versions = await db.prepare(`SELECT id,version_number,state,published_at FROM checklist_versions
    WHERE company_id=?1 AND (state='DRAFT' OR is_current=1) ORDER BY CASE state WHEN 'DRAFT' THEN 0 ELSE 1 END,version_number DESC`)
    .bind(companyId).all<ChecklistVersionRef>();
  const draft = versions.results.find((row) => row.state === "DRAFT") ?? null;
  const current = versions.results.find((row) => row.state === "PUBLISHED") ?? null;
  const selected = draft ?? current;
  if (!selected) return { draft, current, items: [], unsupportedItems: 0 };
  const stored = await db.prepare("SELECT id,position,label,answer_type,required,min_photos,max_photos,choices_json,photo_required,active,scoring_pillar_id,scoring_correct_json FROM checklist_items WHERE company_id=?1 AND checklist_version_id=?2 ORDER BY position")
    .bind(companyId, selected.id).all<StoredItemRow>();
  const items = stored.results.map(({ choices_json, scoring_correct_json, ...row }): ChecklistItemRow => ({
    ...row, choices: parseChoices(choices_json), scoring_correct: parseStoredScoring(row.scoring_pillar_id, scoring_correct_json)?.correct ?? null,
  }));
  return { draft, current, items, unsupportedItems: items.filter((item) => !isReleasedType(item.answer_type)).length };
}

function parseChoices(json: string | null): string[] | null {
  if (!json) return null;
  try {
    const value: unknown = JSON.parse(json);
    return Array.isArray(value) && value.every((choice) => typeof choice === "string") ? value : null;
  } catch { return null; }
}

const UNSUPPORTED_DRAFT_MESSAGE = "Este checklist contém itens de um tipo que o editor não suporta. Eles seriam perdidos; a edição foi bloqueada.";
const UNRELEASED_ITEMS_SQL = `SELECT COUNT(*) AS n FROM checklist_items WHERE company_id=?1 AND checklist_version_id=?2 AND answer_type NOT IN (${typesForSql()})`;

/** Salva a lista inteira como rascunho (cria o rascunho se não existir). */
export async function saveChecklistDraft(db: D1Database, input: { companyId: string; actorId: string; items: DraftItemInput[] }): Promise<{ ok: true; draftId: string; created: boolean } | StorageFailure> {
  const { companyId, actorId, items } = input;
  const existing = await db.prepare("SELECT id FROM checklist_versions WHERE company_id=?1 AND state='DRAFT' ORDER BY version_number DESC LIMIT 1").bind(companyId).first<{ id: string }>();
  const baseVersionId = existing?.id
    ?? (await db.prepare("SELECT id FROM checklist_versions WHERE company_id=?1 AND is_current=1 LIMIT 1").bind(companyId).first<{ id: string }>())?.id;
  if (baseVersionId) {
    const others = await db.prepare(UNRELEASED_ITEMS_SQL).bind(companyId, baseVersionId).first<{ n: number }>();
    if (Number(others?.n ?? 0) > 0) return { ok: false, status: 409, error: UNSUPPORTED_DRAFT_MESSAGE };
  }
  const draftId = existing?.id ?? crypto.randomUUID();
  const statements: D1PreparedStatement[] = [];
  if (existing) {
    statements.push(db.prepare("DELETE FROM checklist_items WHERE company_id=?1 AND checklist_version_id=?2").bind(companyId, draftId));
  } else {
    const latest = await db.prepare("SELECT COALESCE(MAX(version_number),0) AS value FROM checklist_versions WHERE company_id=?1").bind(companyId).first<{ value: number }>();
    statements.push(db.prepare("INSERT INTO checklist_versions (id,company_id,version_number,state,created_by) VALUES (?1,?2,?3,'DRAFT',?4)").bind(draftId, companyId, Number(latest?.value ?? 0) + 1, actorId));
  }
  items.forEach((item, index) => statements.push(db.prepare(`INSERT INTO checklist_items
    (id,company_id,checklist_version_id,position,label,answer_type,required,min_photos,max_photos,choices_json,photo_required,active,scoring_pillar_id,scoring_correct_json)
    VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14)`)
    .bind(crypto.randomUUID(), companyId, draftId, index + 1, item.label, item.answerType, item.required ? 1 : 0, item.minPhotos, item.maxPhotos,
      item.choices ? JSON.stringify(item.choices) : null, item.photoRequired ? 1 : 0, item.active ? 1 : 0,
      item.scoring?.pillarId ?? null, serializeCorrect(item.scoring ?? null))));
  try {
    await db.batch(statements);
  } catch (error) {
    const text = errorText(error);
    if (/UNIQUE constraint failed/i.test(text)) return { ok: false, status: 409, error: "Outro rascunho foi criado ao mesmo tempo. Recarregue a página e tente de novo." };
    if (/immutable/i.test(text)) return { ok: false, status: 409, error: "Este rascunho acabou de ser publicado. Recarregue a página para editar a versão nova." };
    throw error;
  }
  return { ok: true, draftId, created: !existing };
}

/**
 * Publica o rascunho: a versão vigente deixa de ser a atual e o rascunho vira a versão publicada e vigente.
 * Tudo em um batch. A ordem importa: o índice parcial único exige uma só `is_current=1` por Empresa em cada instante.
 * As duas atualizações só valem enquanto o rascunho continua DRAFT, então duas publicações simultâneas não se atropelam.
 */
export async function publishChecklistDraft(db: D1Database, input: { companyId: string; expectedDraftId?: string }): Promise<{ ok: true; versionId: string; version: number } | StorageFailure> {
  const { companyId } = input;
  const draft = await db.prepare(`SELECT id,version_number,(SELECT COUNT(*) FROM checklist_items i WHERE i.company_id=v.company_id AND i.checklist_version_id=v.id) AS item_count
    FROM checklist_versions v WHERE company_id=?1 AND state='DRAFT' ORDER BY version_number DESC LIMIT 1`).bind(companyId).first<{ id: string; version_number: number; item_count: number }>();
  if (!draft) return { ok: false, status: 404, error: "Não há rascunho para publicar. Salve o checklist primeiro." };
  if (input.expectedDraftId && input.expectedDraftId !== draft.id) return { ok: false, status: 409, error: "O rascunho mudou. Recarregue a página antes de publicar." };
  if (Number(draft.item_count) < 1) return { ok: false, status: 422, error: "Adicione ao menos um item antes de publicar." };
  const orphaned = await pillarsWithoutItemsAfter(db, companyId, draft.id);
  if (orphaned.length) {
    return { ok: false, status: 422, error: `Pilar com peso precisa de ao menos um item ativo que pontua: ${orphaned.join(", ")}. Marque um item neste checklist ou zere o peso em Pesos da Nota.` };
  }
  const results = await db.batch([
    db.prepare(`UPDATE checklist_versions SET is_current=0 WHERE company_id=?1 AND is_current=1
      AND EXISTS (SELECT 1 FROM checklist_versions WHERE id=?2 AND company_id=?1 AND state='DRAFT')`).bind(companyId, draft.id),
    db.prepare("UPDATE checklist_versions SET state='PUBLISHED',published_at=datetime('now'),is_current=1 WHERE id=?1 AND company_id=?2 AND state='DRAFT'").bind(draft.id, companyId),
  ]);
  if (Number(results[1]?.meta?.changes ?? 0) !== 1) return { ok: false, status: 409, error: "Este rascunho já foi publicado ou mudou. Recarregue a página." };
  return { ok: true, versionId: draft.id, version: Number(draft.version_number) };
}

/** Pilares com peso na configuração vigente da Nota que ficariam sem item que pontua na versão que vai valer. */
async function pillarsWithoutItemsAfter(db: D1Database, companyId: string, versionId: string): Promise<string[]> {
  const stored = await loadScoreConfig(db, companyId);
  if (!stored.config.checklistPillars.length) return [];
  return pillarsLeftWithoutItems(stored.config.checklistPillars, await scoringItemCounts(db, companyId, versionId));
}
