/**
 * Chave do agente por Empresa, registro de uso (migration 0056) e informações importantes (0061). Banco operacional, tudo filtrado por Empresa.
 */
import { DEFAULT_DAILY_NEURON_LIMIT, type AgentKey, type AgentNotesRecord } from "./agent-catalog";

export type AgentSwitch = { enabled: boolean; dailyNeuronLimit: number };
export type UsageRating = "bom" | "ruim";
export type UsageStart = { id: string; companyId: string; agentKey: AgentKey; userId: string; question: string; model: string };
export type UsageResult = { answer: string; tools: ReadonlyArray<{ name: string; args: unknown }>; neurons: number; status: "ok" | "erro" };

/** Neurons guardados para uma pergunta em andamento; o valor real substitui no fim. */
export const RESERVED_NEURONS = 100;

/** Sem linha, o agente está desligado. */
export async function loadAgentSwitch(db: D1Database, companyId: string, key: AgentKey): Promise<AgentSwitch> {
  const row = await db.prepare("SELECT enabled,daily_neuron_limit FROM company_agents WHERE company_id=?1 AND agent_key=?2")
    .bind(companyId, key).first<{ enabled: number; daily_neuron_limit: number }>();
  return row ? { enabled: row.enabled === 1, dailyNeuronLimit: row.daily_neuron_limit } : { enabled: false, dailyNeuronLimit: DEFAULT_DAILY_NEURON_LIMIT };
}

export async function saveAgentSwitch(db: D1Database, companyId: string, key: AgentKey, value: AgentSwitch, updatedBy: string): Promise<void> {
  await db.prepare(`INSERT INTO company_agents(company_id,agent_key,enabled,daily_neuron_limit,updated_by,updated_at) VALUES (?1,?2,?3,?4,?5,datetime('now'))
    ON CONFLICT(company_id,agent_key) DO UPDATE SET enabled=excluded.enabled,daily_neuron_limit=excluded.daily_neuron_limit,updated_by=excluded.updated_by,updated_at=excluded.updated_at`)
    .bind(companyId, key, value.enabled ? 1 : 0, value.dailyNeuronLimit, updatedBy).run();
}

/** Sem linha, não há texto. O nome de quem alterou vem do cadastro da própria Empresa. */
export async function loadAgentNotes(db: D1Database, companyId: string, key: AgentKey): Promise<AgentNotesRecord> {
  const row = await db.prepare(`SELECT n.notes,n.updated_at,u.username AS updated_by_name
    FROM company_agent_notes n LEFT JOIN users u ON u.id=n.updated_by AND u.company_id=n.company_id WHERE n.company_id=?1 AND n.agent_key=?2`)
    .bind(companyId, key).first<{ notes: string; updated_at: string; updated_by_name: string | null }>();
  return row ? { notes: row.notes, updatedAt: row.updated_at, updatedBy: row.updated_by_name } : { notes: "", updatedAt: null, updatedBy: null };
}

export async function saveAgentNotes(db: D1Database, companyId: string, key: AgentKey, notes: string, actorId: string): Promise<void> {
  await db.prepare(`INSERT INTO company_agent_notes(company_id,agent_key,notes,updated_by,updated_at) VALUES (?1,?2,?3,?4,datetime('now'))
    ON CONFLICT(company_id,agent_key) DO UPDATE SET notes=excluded.notes,updated_by=excluded.updated_by,updated_at=excluded.updated_at`)
    .bind(companyId, key, notes, actorId).run();
}

/** Neurons gastos hoje. O dia é o UTC, o mesmo em que a franquia do Workers AI reinicia. */
export async function neuronsUsedToday(db: D1Database, companyId: string, key: AgentKey): Promise<number> {
  const row = await db.prepare("SELECT COALESCE(SUM(neurons),0) AS total FROM agent_usage_log WHERE company_id=?1 AND agent_key=?2 AND created_at>=date('now')")
    .bind(companyId, key).first<{ total: number }>();
  return row?.total ?? 0;
}

export async function usageTotals(db: D1Database, companyId: string, key: AgentKey) {
  const row = await db.prepare(`SELECT COUNT(*) AS questions,COALESCE(SUM(neurons),0) AS neurons FROM agent_usage_log
    WHERE company_id=?1 AND agent_key=?2 AND created_at>=datetime('now','-30 days')`).bind(companyId, key).first<{ questions: number; neurons: number }>();
  return { neuronsToday: await neuronsUsedToday(db, companyId, key), neuronsLast30Days: row?.neurons ?? 0, questionsLast30Days: row?.questions ?? 0 };
}

/**
 * Abre o registro da pergunta só se o limite do dia ainda não acabou, numa instrução só: perguntas ao mesmo tempo não passam juntas.
 * Devolve falso quando o limite acabou.
 */
export async function reserveUsage(db: D1Database, entry: UsageStart, dailyNeuronLimit: number): Promise<boolean> {
  const result = await db.prepare(`INSERT INTO agent_usage_log(id,company_id,agent_key,user_id,question,model,neurons,status)
    SELECT ?1,?2,?3,?4,?5,?6,?7,'pendente'
    WHERE (SELECT COALESCE(SUM(neurons),0) FROM agent_usage_log WHERE company_id=?2 AND agent_key=?3 AND created_at>=date('now'))<?8`)
    .bind(entry.id, entry.companyId, entry.agentKey, entry.userId, entry.question, entry.model, RESERVED_NEURONS, dailyNeuronLimit).run();
  return (result.meta.changes ?? 0) > 0;
}

export async function finishUsage(db: D1Database, companyId: string, id: string, result: UsageResult): Promise<void> {
  await db.prepare("UPDATE agent_usage_log SET answer=?1,tools_json=?2,neurons=?3,status=?4 WHERE id=?5 AND company_id=?6")
    .bind(result.answer, JSON.stringify(result.tools), result.neurons, result.status, id, companyId).run();
}

/** Só quem perguntou dá a nota. Devolve falso quando a resposta não existe para essa pessoa. */
export async function rateUsage(db: D1Database, companyId: string, userId: string, id: string, rating: UsageRating): Promise<boolean> {
  const result = await db.prepare("UPDATE agent_usage_log SET rating=?1 WHERE id=?2 AND company_id=?3 AND user_id=?4").bind(rating, id, companyId, userId).run();
  return (result.meta.changes ?? 0) > 0;
}
