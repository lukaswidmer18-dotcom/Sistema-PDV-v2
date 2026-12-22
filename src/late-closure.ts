/**
 * Visita encerrada pelo sistema que ainda aceita o que o Promotor fez antes do corte (spec fila-offline, tarefa 06).
 *
 * A rotina das 03:00 encerra como "Esquecida" a Visita que ficou aberta. Um Promotor sem sinal pode ter feito registros (e até o
 * encerramento) antes desse corte e só enviá-los dias depois: o servidor julga pelo instante do fato, então o que veio de antes do
 * corte vale e o que veio de depois é recusado (com cópia guardada pelo lote). Lógica de decisão pura mais a leitura do corte.
 */
import { forgottenAfter } from "./scheduled-time";
import { localDateInTimeZone } from "./visit-domain";

export const FORGOTTEN_VISIT_REASON = "Esquecida: encerrada pelo sistema";
export const SYSTEM_CLOSED_FLAG_REASON = "closed_by_system";

/**
 * Condição SQL (sobre `visits`, sem apelido) da Visita que o sistema encerrou: incompleta, com o motivo da rotina e a marca `closed_by_system`.
 * Um Promotor que escreva o mesmo texto de motivo não passa por esta condição: falta a marca, e todo encerramento dele grava `completed_raw_at`
 * (a rotina das 03:00 não grava), o que vale também depois de o Admin resolver a marca.
 */
export const VISIT_SYSTEM_CLOSED_SQL = `(visits.status='INCOMPLETE' AND visits.incomplete_reason='${FORGOTTEN_VISIT_REASON}' AND visits.completed_raw_at IS NULL
  AND EXISTS (SELECT 1 FROM visit_review_flags f WHERE f.visit_id=visits.id AND f.company_id=visits.company_id AND f.reason='${SYSTEM_CLOSED_FLAG_REASON}'))`;

/** Visita que ainda recebe registros: em andamento, ou encerrada pelo sistema (o instante do fato decide, na rota, se o registro cabe). */
export const VISIT_OPEN_FOR_RECORDS_SQL = `(visits.status='IN_PROGRESS' OR ${VISIT_SYSTEM_CLOSED_SQL})`;

type CutoffRow = { local_date: string | null; started_at: string; zone: string | null };

/** O corte (03:00 do dia seguinte, no fuso da Visita) da Visita que o sistema encerrou; `null` se ela não foi encerrada pelo sistema ou não tem fuso. */
export async function systemClosureCutoff(db: D1Database, companyId: string, visitId: string): Promise<Date | null> {
  const row = await db.prepare(`SELECT local_date,started_at,
      COALESCE(time_zone,(SELECT j.time_zone FROM journeys j WHERE j.id=visits.journey_id AND j.company_id=visits.company_id),
        (SELECT rg.time_zone FROM users u JOIN regions rg ON rg.id=u.region_id AND rg.company_id=u.company_id WHERE u.id=visits.promoter_id AND u.company_id=visits.company_id)) AS zone
    FROM visits WHERE id=?1 AND company_id=?2 AND ${VISIT_SYSTEM_CLOSED_SQL}`).bind(visitId, companyId).first<CutoffRow>();
  if (!row?.zone) return null;
  const localDate = row.local_date ?? localDateInTimeZone(row.started_at, row.zone);
  return localDate ? forgottenAfter(localDate, row.zone) : null;
}

/** O fato aconteceu até o corte? Sem corte (a Visita não foi encerrada pelo sistema) a resposta é não. */
export function happenedBeforeCutoff(cutoff: Date | null, factAt: Date): boolean {
  return cutoff !== null && factAt.getTime() <= cutoff.getTime();
}

/**
 * A Visita aceita um registro cujo fato aconteceu em `factAt`? Em andamento, sempre; encerrada pelo sistema, só se o fato foi até o corte;
 * qualquer outro estado (concluída, incompleta pelo Promotor, anulada) não aceita.
 */
export async function visitAcceptsRecord(db: D1Database, companyId: string, visitId: string, status: string, factAt: Date): Promise<boolean> {
  if (status === "IN_PROGRESS") return true;
  if (status !== "INCOMPLETE") return false;
  return happenedBeforeCutoff(await systemClosureCutoff(db, companyId, visitId), factAt);
}

/** O corte da Jornada que o sistema encerrou (`ended_by_system`); `null` quando ela não foi encerrada pelo sistema. */
export function journeyClosureCutoff(journey: { ended_by_system: number | null; local_date: string; time_zone: string }): Date | null {
  return journey.ended_by_system === 1 ? forgottenAfter(journey.local_date, journey.time_zone) : null;
}
