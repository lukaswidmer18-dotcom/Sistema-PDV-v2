/**
 * Termo de ciência versionado por Empresa e aceite do Promotor (spec acesso-e-termo, ticket 01; migration 0034).
 *
 * Acesso ao banco operacional da Empresa; tipos, validação do texto e decisão de tela (puros) estão em src/consent-term-domain.ts.
 * Todo SQL é parametrizado e filtrado por `company_id`; a Empresa sempre vem da sessão, nunca do corpo.
 * A versão vigente é a de maior número da Empresa. Versão publicada não muda; uma versão nova derruba todos os aceites.
 */
import type { ConsentState, ConsentTerm, TermInput } from "./consent-term-domain";
export { CONSENT_BODY_MAX, CONSENT_TITLE_MAX, entryScreen, validateTermInput } from "./consent-term-domain";
export type { ConsentAcceptance, ConsentState, ConsentTerm, EntryScreen, TermInput } from "./consent-term-domain";

type TermRow = { id: string; version_number: number; title: string; body: string; published_at: string };
const toTerm = (row: TermRow): ConsentTerm => ({ id: row.id, versionNumber: row.version_number, title: row.title, body: row.body, publishedAt: row.published_at });

export async function currentTerm(db: D1Database, companyId: string): Promise<ConsentTerm | null> {
  const row = await db.prepare("SELECT id,version_number,title,body,published_at FROM consent_terms WHERE company_id=?1 ORDER BY version_number DESC LIMIT 1")
    .bind(companyId).first<TermRow>();
  return row ? toTerm(row) : null;
}

export async function listTerms(db: D1Database, companyId: string): Promise<Array<Omit<ConsentTerm, "body"> & { publishedBy: string }>> {
  const rows = await db.prepare("SELECT id,version_number,title,published_at,published_by FROM consent_terms WHERE company_id=?1 ORDER BY version_number DESC")
    .bind(companyId).all<{ id: string; version_number: number; title: string; published_at: string; published_by: string }>();
  return rows.results.map((row) => ({ id: row.id, versionNumber: row.version_number, title: row.title, publishedAt: row.published_at, publishedBy: row.published_by }));
}

/** Publica a versão seguinte numa só instrução (o número sai do próprio INSERT, sem corrida entre duas publicações). */
export async function publishTerm(db: D1Database, companyId: string, input: TermInput, publishedBy: string): Promise<ConsentTerm> {
  const id = crypto.randomUUID();
  await db.prepare(`INSERT INTO consent_terms (id,company_id,version_number,title,body,published_by)
    SELECT ?1,?2,COALESCE(MAX(version_number),0)+1,?3,?4,?5 FROM consent_terms WHERE company_id=?2`)
    .bind(id, companyId, input.title, input.body, publishedBy).run();
  const row = await db.prepare("SELECT id,version_number,title,body,published_at FROM consent_terms WHERE id=?1 AND company_id=?2").bind(id, companyId).first<TermRow>();
  if (!row) throw new Error("Termo não foi gravado");
  return toTerm(row);
}

/** Estado do termo para um usuário: sem termo publicado, pendente (nunca aceitou a vigente) ou aceito. */
export async function consentStateFor(db: D1Database, companyId: string, userId: string): Promise<ConsentState> {
  const term = await currentTerm(db, companyId);
  if (!term) return { status: "missing" };
  const accepted = await db.prepare("SELECT accepted_at FROM consent_acceptances WHERE company_id=?1 AND user_id=?2 AND term_id=?3")
    .bind(companyId, userId, term.id).first<{ accepted_at: string }>();
  return accepted ? { status: "accepted", term, acceptedAt: accepted.accepted_at } : { status: "pending", term };
}

export async function hasAcceptedCurrentTerm(db: D1Database, companyId: string, userId: string): Promise<boolean> {
  return (await consentStateFor(db, companyId, userId)).status === "accepted";
}

export type AcceptResult = { ok: true; acceptedAt: string; versionNumber: number } | { ok: false; reason: "missing" | "stale"; currentVersion?: number };

/** Aceita a versão vigente. Duas vezes a mesma versão não duplica: o aceite original é devolvido. */
export async function acceptCurrentTerm(db: D1Database, companyId: string, userId: string, version: number,
  device: { hash: string | null; label: string | null }): Promise<AcceptResult> {
  const term = await currentTerm(db, companyId);
  if (!term) return { ok: false, reason: "missing" };
  if (term.versionNumber !== version) return { ok: false, reason: "stale", currentVersion: term.versionNumber };
  await db.prepare(`INSERT OR IGNORE INTO consent_acceptances (id,company_id,user_id,term_id,version_number,device_hash,device_label)
    VALUES (?1,?2,?3,?4,?5,?6,?7)`).bind(crypto.randomUUID(), companyId, userId, term.id, term.versionNumber, device.hash, device.label).run();
  const row = await db.prepare("SELECT accepted_at FROM consent_acceptances WHERE company_id=?1 AND user_id=?2 AND term_id=?3")
    .bind(companyId, userId, term.id).first<{ accepted_at: string }>();
  return { ok: true, acceptedAt: row?.accepted_at ?? "", versionNumber: term.versionNumber };
}

/** Rótulo do Aparelho vinculado cujo hash é o da sessão (para registrar no aceite); sem vínculo, sem rótulo. */
export async function deviceLabelFor(db: D1Database, companyId: string, userId: string, hash: string | null): Promise<string | null> {
  if (!hash) return null;
  const row = await db.prepare("SELECT label FROM user_devices WHERE company_id=?1 AND user_id=?2 AND device_hash=?3 ORDER BY bound_at DESC LIMIT 1")
    .bind(companyId, userId, hash).first<{ label: string }>();
  return row?.label ?? null;
}

/** Promotores ativos da Empresa que ainda não aceitaram a versão vigente. Sem termo publicado ninguém está "pendente": não há o que aceitar. */
export async function pendingPromoterIds(db: D1Database, companyId: string, promoterRoles: readonly string[]): Promise<Set<string>> {
  const term = await currentTerm(db, companyId);
  if (!term) return new Set();
  const marks = promoterRoles.map((_, index) => `?${index + 3}`).join(",");
  const rows = await db.prepare(`SELECT u.id FROM users u WHERE u.company_id=?1 AND u.active=1 AND u.role IN (${marks})
    AND NOT EXISTS (SELECT 1 FROM consent_acceptances a WHERE a.company_id=u.company_id AND a.user_id=u.id AND a.term_id=?2)`)
    .bind(companyId, term.id, ...promoterRoles).all<{ id: string }>();
  return new Set(rows.results.map((row) => row.id));
}
