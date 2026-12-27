/**
 * Visita encerrada sem o Promotor (pelo sistema ou pelo Admin) que ainda aceita o que ele fez antes do corte (spec fila-offline, tarefa 06).
 *
 * A rotina das 03:00 encerra como "Esquecida" a Visita que ficou aberta, e o Admin pode encerrar à força (ticket 13). Um Promotor sem sinal
 * pode ter feito registros (e até o encerramento) antes desse corte e só enviá-los dias depois: o servidor julga pelo instante do fato, então
 * o que veio de antes do corte vale e o que veio de depois é recusado (com cópia guardada pelo lote). Lógica de decisão pura mais a leitura do corte.
 */
import { forgottenAfter, normalizeDbTimestamp } from "./scheduled-time";
import { localDateInTimeZone } from "./visit-domain";

export const FORGOTTEN_VISIT_REASON = "Esquecida: encerrada pelo sistema";
export const SYSTEM_CLOSED_FLAG_REASON = "closed_by_system";
export const ADMIN_CLOSED_FLAG_REASON = "closed_by_admin";
/** `source` do evento que guarda quem encerrou à força; não é registro do Promotor. */
export const ADMIN_FORCE_CLOSE_SOURCE = "admin_force_close";

const HAS_FLAG_SQL = (reason: string) =>
  `EXISTS (SELECT 1 FROM visit_review_flags f WHERE f.visit_id=visits.id AND f.company_id=visits.company_id AND f.reason='${reason}')`;

/**
 * Condição SQL (sobre `visits`, sem apelido) da Visita encerrada sem o Promotor: incompleta, com a marca `closed_by_system` (e o motivo da
 * rotina) ou `closed_by_admin`. Um Promotor que escreva o mesmo texto de motivo não passa por esta condição: falta a marca, e todo encerramento
 * dele grava `completed_raw_at` (a rotina e o Admin não gravam), o que vale também depois de a marca ser resolvida. Visita anulada não
 * recebe mais nada, mesmo o que foi feito antes.
 */
const VISIT_CLOSED_WITHOUT_PROMOTER_SQL = `(visits.status='INCOMPLETE' AND visits.completed_raw_at IS NULL AND visits.annulled_at IS NULL
  AND ((visits.incomplete_reason='${FORGOTTEN_VISIT_REASON}' AND ${HAS_FLAG_SQL(SYSTEM_CLOSED_FLAG_REASON)}) OR ${HAS_FLAG_SQL(ADMIN_CLOSED_FLAG_REASON)}))`;

/** Visita que ainda recebe registros: em andamento, ou encerrada sem o Promotor (o instante do fato decide, na rota, se o registro cabe). */
export const VISIT_OPEN_FOR_RECORDS_SQL = `(visits.status='IN_PROGRESS' OR ${VISIT_CLOSED_WITHOUT_PROMOTER_SQL})`;

type CutoffRow = { local_date: string | null; started_at: string; completed_at: string | null; zone: string | null; by_admin: number };

/**
 * O corte da Visita encerrada sem o Promotor: o instante em que o Admin encerrou, ou 03:00 do dia seguinte (no fuso da Visita) quando foi o
 * sistema. `null` se ela não foi encerrada assim ou não dá para saber o instante.
 */
export async function closureCutoff(db: D1Database, companyId: string, visitId: string): Promise<Date | null> {
  const row = await db.prepare(`SELECT local_date,started_at,completed_at,${HAS_FLAG_SQL(ADMIN_CLOSED_FLAG_REASON)} AS by_admin,
      COALESCE(time_zone,(SELECT j.time_zone FROM journeys j WHERE j.id=visits.journey_id AND j.company_id=visits.company_id),
        (SELECT rg.time_zone FROM users u JOIN regions rg ON rg.id=u.region_id AND rg.company_id=u.company_id WHERE u.id=visits.promoter_id AND u.company_id=visits.company_id)) AS zone
    FROM visits WHERE id=?1 AND company_id=?2 AND ${VISIT_CLOSED_WITHOUT_PROMOTER_SQL}`).bind(visitId, companyId).first<CutoffRow>();
  if (!row) return null;
  if (row.by_admin) {
    const closedAt = normalizeDbTimestamp(row.completed_at);
    return closedAt ? new Date(`${closedAt.replace(" ", "T")}Z`) : null;
  }
  if (!row.zone) return null;
  const localDate = row.local_date ?? localDateInTimeZone(row.started_at, row.zone);
  return localDate ? forgottenAfter(localDate, row.zone) : null;
}

/** O fato aconteceu até o corte? Sem corte (a Visita não foi encerrada sem o Promotor) a resposta é não. */
export function happenedBeforeCutoff(cutoff: Date | null, factAt: Date): boolean {
  return cutoff !== null && factAt.getTime() <= cutoff.getTime();
}

/**
 * A Visita aceita um registro cujo fato aconteceu em `factAt`? Em andamento, sempre; encerrada sem o Promotor, só se o fato foi até o corte;
 * qualquer outro estado (concluída, incompleta pelo Promotor, anulada) não aceita.
 */
export async function visitAcceptsRecord(db: D1Database, companyId: string, visitId: string, status: string, factAt: Date): Promise<boolean> {
  if (status === "IN_PROGRESS") return true;
  if (status !== "INCOMPLETE") return false;
  return happenedBeforeCutoff(await closureCutoff(db, companyId, visitId), factAt);
}

/** O corte da Jornada que o sistema encerrou (`ended_by_system`); `null` quando ela não foi encerrada pelo sistema. */
export function journeyClosureCutoff(journey: { ended_by_system: number | null; local_date: string; time_zone: string }): Date | null {
  return journey.ended_by_system === 1 ? forgottenAfter(journey.local_date, journey.time_zone) : null;
}
