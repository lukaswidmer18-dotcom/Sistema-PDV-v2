/**
 * Revisão da Rota (spec rotas-nota-e-importacao, ticket 01).
 *
 * Cada mudança na lista de PDVs de uma Rota grava uma revisão numerada, a partir da 1, com a lista ordenada de PDVs daquele
 * momento, a origem da mudança e quem a fez. A lista é a que o app recebe: paradas não retiradas de PDV ativo.
 * A revisão nasce na MESMA `batch()` da mudança (INSERT ... SELECT lê a lista já alterada), então nunca falta nem sobra revisão.
 * O que mudou entre duas revisões (incluídos, retirados, reordenou) é calculado na leitura, a partir das duas listas.
 */
import { selectIn } from "./import-plan";
import { localDateInTimeZone } from "./visit-domain";

export type RouteRevisionSource = "created" | "manual_edit" | "import" | "region_transfer" | "pdv_deactivated" | "pdv_reactivated" | "backfill" | "route_deleted" | "repetition" | "day_off" | "copy" | "planner" | "import_undo";

export const REVISION_SOURCE_LABELS: Readonly<Record<RouteRevisionSource, string>> = {
  created: "Rota criada",
  manual_edit: "Edição pelo Admin",
  import: "Importação de planilha",
  region_transfer: "Troca de Região",
  pdv_deactivated: "PDV desativado",
  pdv_reactivated: "PDV reativado",
  backfill: "Rota anterior ao histórico",
  route_deleted: "Rota apagada",
  repetition: "Repetição",
  day_off: "Dia sem Rota",
  copy: "Cópia de Rota",
  planner: "Planejador de Rotas",
  import_undo: "Importação desfeita",
};

/** Mesmo número que o app usa de teto de PDVs por Rota na edição: protege a tela e a `batch()` do D1. */
export const MAX_ROUTE_STOPS = 300;

const PARK_OFFSET = 1_000_000;

/** Edição só de hoje em diante, no dia local da Região do Promotor: Rota de dia fechado fica travada para todos os perfis. */
export function isRouteDayEditable(routeDate: string, timeZone: string, now: Date): boolean {
  const today = localDateInTimeZone(now, timeZone);
  return today !== null && routeDate >= today;
}

export type RevisionDiff = { added: string[]; removed: string[]; reordered: boolean };

/** Compara duas listas de PDV (ids). `previous` nulo é a primeira revisão: tudo é incluído. */
export function diffRevision(previous: readonly string[] | null, next: readonly string[]): RevisionDiff {
  if (!previous) return { added: [...next], removed: [], reordered: false };
  const before = new Set(previous);
  const after = new Set(next);
  const added = next.filter((id) => !before.has(id));
  const removed = previous.filter((id) => !after.has(id));
  const keptBefore = previous.filter((id) => after.has(id));
  const keptAfter = next.filter((id) => before.has(id));
  return { added, removed, reordered: keptBefore.some((id, index) => id !== keptAfter[index]) };
}

/** Resumo do que mudou, em texto simples para o Admin e o Supervisor (nomes de PDV, nunca ids). */
export function describeChange(diff: RevisionDiff, first: boolean, names: ReadonlyMap<string, string>): string {
  const label = (id: string) => names.get(id) ?? "PDV removido do cadastro";
  if (first) return `Rota com ${diff.added.length} PDV${diff.added.length === 1 ? "" : "s"}`;
  const parts: string[] = [];
  if (diff.added.length) parts.push(`Incluiu ${diff.added.map(label).join(", ")}`);
  if (diff.removed.length) parts.push(`Retirou ${diff.removed.map(label).join(", ")}`);
  if (diff.reordered) parts.push("Mudou a ordem");
  return parts.length ? parts.join(". ") : "Sem mudança na lista de PDVs";
}

/** Lista de PDVs da Rota agora, no formato guardado: a mesma regra de "o que o app recebe". */
const SNAPSHOT_SQL = `(SELECT COALESCE(json_group_array(pdv_id),'[]') FROM (
  SELECT rs.pdv_id AS pdv_id FROM route_stops rs JOIN pdvs p ON p.id=rs.pdv_id
  WHERE rs.route_id=r.id AND rs.removed_at IS NULL AND p.active=1 ORDER BY rs.order_index))`;

/** Grava a próxima revisão da Rota com a lista como ela está quando o statement roda. Vá sempre depois da mudança, na mesma `batch()`. */
export function revisionStatement(db: D1Database, routeId: string, source: RouteRevisionSource, actorId: string | null, note: string | null = null): D1PreparedStatement {
  return db.prepare(`INSERT INTO route_revisions (id,company_id,route_id,revision_number,source,stops_json,created_by,note)
    SELECT ?1,r.company_id,r.id,COALESCE((SELECT MAX(x.revision_number) FROM route_revisions x WHERE x.route_id=r.id),0)+1,?3,${SNAPSHOT_SQL},?4,?5
    FROM routes r WHERE r.id=?2`).bind(crypto.randomUUID(), routeId, source, actorId, note);
}

export type EditableStop = { id: string; pdv_id: string; order_index: number; removed_at: string | null };

/**
 * Instruções que levam a Rota à lista pedida (ordem incluída) e registram a revisão, para uma única `batch()`.
 * Nada é apagado: a parada que sai fica retirada (origem `manual_edit`), a que volta é reativada (mesma linha, mesmas Visitas) e só PDV
 * que nunca esteve na Rota ganha linha nova. As posições passam por valores negativos para não colidir com a restrição de ordem única.
 * `revisionAuthor` é quem aparece como autor da revisão (nulo quando é o sistema, como na geração diária da Repetição); `actorId` continua
 * sendo quem consta como quem retirou a parada.
 */
export function editStatements(db: D1Database, routeId: string, actorId: string, current: readonly EditableStop[], desired: readonly string[], source: RouteRevisionSource = "manual_edit", revisionAuthor: string | null = actorId, note: string | null = null): D1PreparedStatement[] {
  const removalReason = source === "repetition" ? "repetition" : source === "day_off" ? "day_off" : "manual_edit";
  const wanted = new Set(desired);
  const statements: D1PreparedStatement[] = [];
  for (const stop of current) {
    if (stop.removed_at || wanted.has(stop.pdv_id)) continue;
    statements.push(db.prepare(`UPDATE route_stops SET removed_at=datetime('now'),removed_by=?2,removal_reason=?4,removed_order_index=order_index,order_index=-(rowid+?3)
      WHERE id=?1 AND removed_at IS NULL`).bind(stop.id, actorId, PARK_OFFSET, removalReason));
  }
  statements.push(db.prepare("UPDATE route_stops SET order_index=-(rowid+?2) WHERE route_id=?1 AND removed_at IS NULL").bind(routeId, PARK_OFFSET));
  const byPdv = new Map(current.map((stop) => [stop.pdv_id, stop]));
  desired.forEach((pdvId, index) => {
    const stop = byPdv.get(pdvId);
    if (!stop) {
      statements.push(db.prepare("INSERT INTO route_stops (id,route_id,pdv_id,order_index) VALUES (?1,?2,?3,?4)").bind(crypto.randomUUID(), routeId, pdvId, index + 1));
    } else if (stop.removed_at) {
      statements.push(db.prepare("UPDATE route_stops SET removed_at=NULL,removed_by=NULL,removal_reason=NULL,removed_order_index=NULL,order_index=?2 WHERE id=?1").bind(stop.id, index + 1));
    } else {
      statements.push(db.prepare("UPDATE route_stops SET order_index=?2 WHERE id=?1").bind(stop.id, index + 1));
    }
  });
  statements.push(revisionStatement(db, routeId, source, revisionAuthor, note));
  return statements;
}

/** Paradas ativas, em ordem, com o PDV de cada uma, para o aviso de "mudou ou não". */
export function activePdvOrder(stops: readonly EditableStop[]): string[] {
  return stops.filter((stop) => !stop.removed_at).sort((left, right) => left.order_index - right.order_index).map((stop) => stop.pdv_id);
}

export type RouteRevisionView = {
  number: number;
  source: RouteRevisionSource;
  sourceLabel: string;
  authorName: string | null;
  createdAt: string;
  stops: Array<{ pdvId: string; pdvName: string }>;
  added: string[];
  removed: string[];
  reordered: boolean;
  summary: string;
  /** Texto livre da revisão: hoje, o motivo de a Rota ter sido apagada. */
  note: string | null;
};

type RevisionRow = { revision_number: number; source: RouteRevisionSource; stops_json: string; created_at: string; author_name: string | null; note: string | null };

function parseStops(json: string): string[] {
  try {
    const value: unknown = JSON.parse(json);
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
  } catch { return []; }
}

/** Histórico da Rota em ordem crescente de revisão, cada uma com o que mudou em relação à anterior. */
export async function loadRevisionHistory(db: D1Database, companyId: string, routeId: string): Promise<RouteRevisionView[]> {
  const rows = await db.prepare(`SELECT v.revision_number,v.source,v.stops_json,v.created_at,v.note,u.username AS author_name
    FROM route_revisions v LEFT JOIN users u ON u.id=v.created_by AND u.company_id=v.company_id
    WHERE v.company_id=?1 AND v.route_id=?2 ORDER BY v.revision_number`).bind(companyId, routeId).all<RevisionRow>();
  const lists = rows.results.map((row) => parseStops(row.stops_json));
  const pdvRows = await selectIn<{ id: string; name: string }>(db, (marks) => `SELECT id,name FROM pdvs WHERE company_id=? AND id IN (${marks})`, [companyId], lists.flat());
  const names = new Map(pdvRows.map((pdv) => [pdv.id, pdv.name]));
  const label = (id: string) => names.get(id) ?? "PDV removido do cadastro";
  return rows.results.map((row, index) => {
    const diff = diffRevision(index === 0 ? null : lists[index - 1], lists[index]);
    return {
      number: row.revision_number,
      source: row.source,
      sourceLabel: REVISION_SOURCE_LABELS[row.source] ?? row.source,
      authorName: row.author_name,
      createdAt: row.created_at,
      stops: lists[index].map((pdvId) => ({ pdvId, pdvName: label(pdvId) })),
      added: diff.added.map(label),
      removed: diff.removed.map(label),
      reordered: diff.reordered,
      summary: describeChange(diff, index === 0, names),
      note: row.note,
    };
  });
}

/** Rotas de hoje em diante (dia local da Região do Promotor) em que o PDV é parada ativa: as que ganham revisão quando o PDV é desativado ou reativado. */
export async function futureRouteIdsOfPdv(db: D1Database, companyId: string, pdvId: string, now: Date): Promise<string[]> {
  const rows = await db.prepare(`SELECT DISTINCT r.id AS route_id,r.route_date AS route_date,region.time_zone AS time_zone
    FROM route_stops rs JOIN routes r ON r.id=rs.route_id JOIN users u ON u.id=r.promoter_id
    JOIN regions region ON region.id=u.region_id AND region.company_id=u.company_id
    WHERE r.company_id=?1 AND rs.removed_at IS NULL AND rs.pdv_id=?2`).bind(companyId, pdvId).all<{ route_id: string; route_date: string; time_zone: string }>();
  return rows.results.filter((row) => isRouteDayEditable(row.route_date, row.time_zone, now)).map((row) => row.route_id);
}

/** Uma revisão por Rota, sem repetir (a mesma Rota pode ser afetada por vários PDVs de uma vez). */
export function revisionStatements(db: D1Database, routeIds: Iterable<string>, source: RouteRevisionSource, actorId: string | null): D1PreparedStatement[] {
  return [...new Set(routeIds)].map((routeId) => revisionStatement(db, routeId, source, actorId));
}
