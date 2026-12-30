/** Plano de PDVs (ticket 27, itens 7 e 10): chave Clifor, atualiza só o preenchido, Região inexistente é erro, nunca exclui. */
import { BRAZIL_STATES, codeKey, insideBrazil, parseDecimal, parseSituation, textKey } from "./import-domain";
import { beforeAndAfter, emptyPlan, insertStatements, loadRegionsByKey, rejectRepeatedKeys, selectIn, type Plan, type PlanInput } from "./import-plan";
import { roundCoordinate } from "./pdv-coordinates";
import { revisionStatements } from "./route-revisions";
import { localDateInTimeZone, validateCoordinates } from "./visit-domain";
import { parsePdvClass } from "./visit-frequency";

const MAX_CLIFOR = 60;
const MAX_TEXT = 160;

type PdvRow = { id: string; clifor: string; name: string; region_id: string | null; address: string; neighborhood: string; city: string; state: string; latitude: number | null; longitude: number | null; active: number; pdv_class: string };
type FutureStop = { stop_id: string; route_id: string; pdv_id: string; route_date: string; time_zone: string };

type ParsedCoordinates = { latitude: number; longitude: number } | null | "invalid";

function parseCoordinates(latitudeText: string, longitudeText: string, push: (column: string, message: string, value?: string) => void): ParsedCoordinates {
  if (!latitudeText && !longitudeText) return null;
  const latitude = parseDecimal(latitudeText);
  const longitude = parseDecimal(longitudeText);
  if (!latitudeText || !longitudeText) { push(latitudeText ? "Longitude" : "Latitude", "Latitude e Longitude precisam vir juntas"); return "invalid"; }
  if (!latitude.ok || latitude.value === null) { push("Latitude", "Latitude inválida: use um número como -23.55052", latitudeText); return "invalid"; }
  if (!longitude.ok || longitude.value === null) { push("Longitude", "Longitude inválida: use um número como -46.63331", longitudeText); return "invalid"; }
  if (validateCoordinates({ latitude: latitude.value, longitude: longitude.value }).length) { push("Latitude", "Coordenadas fora do intervalo válido (latitude de -90 a 90, longitude de -180 a 180)", `${latitudeText}, ${longitudeText}`); return "invalid"; }
  return { latitude: roundCoordinate(latitude.value), longitude: roundCoordinate(longitude.value) };
}

/** Paradas de Rota de hoje em diante (no dia local da Região do Promotor) dos PDVs dados. */
async function futureStops(db: D1Database, companyId: string, pdvIds: readonly string[], now: Date): Promise<FutureStop[]> {
  const rows = await selectIn<FutureStop>(db, (marks) => `SELECT rs.id AS stop_id,r.id AS route_id,rs.pdv_id AS pdv_id,r.route_date AS route_date,region.time_zone AS time_zone
    FROM route_stops rs JOIN routes r ON r.id=rs.route_id JOIN users u ON u.id=r.promoter_id
    JOIN regions region ON region.id=u.region_id AND region.company_id=u.company_id
    WHERE r.company_id=? AND rs.removed_at IS NULL AND rs.pdv_id IN (${marks})`, [companyId], pdvIds);
  return rows.filter((row) => row.route_date >= (localDateInTimeZone(now, row.time_zone) ?? "9999-12-31"));
}

export async function planPdvs({ db, companyId, actor, rows, now, log }: PlanInput): Promise<Plan> {
  const plan = emptyPlan();
  const regions = await loadRegionsByKey(db, companyId, textKey);
  const existingRows = await db.prepare("SELECT id,clifor,name,region_id,address,neighborhood,city,state,latitude,longitude,active,pdv_class FROM pdvs WHERE company_id=?1 ORDER BY created_at,id").bind(companyId).all<PdvRow>();
  const existing = new Map<string, PdvRow>();
  for (const pdv of existingRows.results) if (!existing.has(codeKey(pdv.clifor))) existing.set(codeKey(pdv.clifor), pdv);
  const repeated = rejectRepeatedKeys(rows, (row) => codeKey(row.cells.clifor), "Clifor", "Clifor", log);
  const creates: unknown[][] = [];
  const sensitive: Array<{ line: number; pdv: PdvRow; moves: boolean }> = [];
  const reactivated: string[] = [];
  const removedByPdv = new Map<string, number>();
  let withoutRegion = 0;
  let withoutCoordinates = 0;

  for (const row of rows) {
    if (repeated.has(row.line)) continue;
    const { clifor, nome, regiao, classe, endereco, bairro, municipio, uf, latitude, longitude, situacao } = row.cells;
    const fail = (column: string, message: string, value?: string) => log.error(row.line, column, message, value);
    if (!clifor) { fail("Clifor", "Linha sem Clifor: o Clifor é a chave do PDV e não se acha PDV por nome ou endereço"); continue; }
    if (clifor.length > MAX_CLIFOR) { fail("Clifor", `Clifor com mais de ${MAX_CLIFOR} caracteres`, clifor); continue; }
    if ([nome, endereco, bairro, municipio, regiao].some((text) => text.length > MAX_TEXT)) { fail("Nome", `Texto com mais de ${MAX_TEXT} caracteres`); continue; }
    let region: { id: string } | null = null;
    if (regiao) {
      const found = regions.get(textKey(regiao));
      if (!found) { fail("Região", `Região "${regiao}" não existe: importe as Regiões antes ou corrija o nome`, regiao); continue; }
      if (!found.active) { fail("Região", `Região "${regiao}" está inativa`, regiao); continue; }
      region = found;
    }
    // Célula vazia: PDV novo vale C e PDV existente mantém a Classe.
    let pdvClass: string | null = null;
    if (classe) {
      const parsed = parsePdvClass(classe);
      if (!parsed.ok) { fail("Classe", parsed.error, classe); continue; }
      pdvClass = parsed.value;
    }
    const state = uf.toUpperCase();
    if (uf && !BRAZIL_STATES.includes(state)) { fail("UF", "UF inválida: use a sigla de um dos 27 estados, como SP", uf); continue; }
    const status = parseSituation(situacao);
    if (!status.ok) { fail("Situação", "Situação inválida: use Ativo ou Inativo", situacao); continue; }
    const coordinates = parseCoordinates(latitude, longitude, (column, message, value) => fail(column, message, value));
    if (coordinates === "invalid") continue;
    if (coordinates && !insideBrazil(coordinates.latitude, coordinates.longitude)) log.warn(row.line, "Latitude", "Coordenada fora do Brasil: confira se latitude e longitude não estão trocadas", `${latitude}, ${longitude}`);

    const current = existing.get(codeKey(clifor));
    if (!current) {
      if (!nome) { fail("Nome", "Informe o Nome para criar o PDV"); continue; }
      if (!region) { log.warn(row.line, "Região", "PDV sem Região: só o Admin vai vê-lo até receber uma"); withoutRegion += 1; }
      if (!coordinates) withoutCoordinates += 1;
      const id = crypto.randomUUID();
      creates.push([id, companyId, nome, clifor, region?.id ?? null, endereco, bairro, municipio, state, coordinates?.latitude ?? null, coordinates?.longitude ?? null, status.value ?? 1, pdvClass ?? "C"]);
      plan.changes.push({ entity: "pdv", op: "create", id });
      log.mark(row.line, "create");
      continue;
    }
    const changes: Array<[string, unknown]> = [];
    if (nome && nome !== current.name) changes.push(["name", nome]);
    if (region && region.id !== current.region_id) changes.push(["region_id", region.id]);
    if (endereco && endereco !== current.address) changes.push(["address", endereco]);
    if (bairro && bairro !== current.neighborhood) changes.push(["neighborhood", bairro]);
    if (municipio && municipio !== current.city) changes.push(["city", municipio]);
    if (uf && state !== current.state) changes.push(["state", state]);
    if (coordinates && (coordinates.latitude !== current.latitude || coordinates.longitude !== current.longitude)) changes.push(["latitude", coordinates.latitude], ["longitude", coordinates.longitude]);
    if (status.value !== null && status.value !== current.active) changes.push(["active", status.value]);
    if (pdvClass && pdvClass !== current.pdv_class) {
      changes.push(["pdv_class", pdvClass]);
      plan.classChanges.push({ line: row.line, pdvName: current.name, from: current.pdv_class, to: pdvClass });
    }
    if (!changes.length) { log.mark(row.line, "unchanged"); continue; }
    const moves = Boolean(current.region_id && region && region.id !== current.region_id);
    const deactivates = status.value === 0 && current.active === 1;
    if (moves || deactivates) sensitive.push({ line: row.line, pdv: current, moves });
    if (status.value === 1 && current.active === 0) reactivated.push(current.id);
    plan.statements.push(db.prepare(`UPDATE pdvs SET ${changes.map(([column], index) => `${column}=?${index + 1}`).join(",")} WHERE id=?${changes.length + 1} AND company_id=?${changes.length + 2}`)
      .bind(...changes.map(([, value]) => value), current.id, companyId));
    plan.changes.push({ entity: "pdv", op: "update", id: current.id, ...beforeAndAfter(current, changes) });
    log.mark(row.line, "update");
  }

  // Rotas de hoje em diante cuja lista muda (troca de Região, PDV desativado ou reativado) ganham revisão, depois do UPDATE do PDV.
  const revisions: Array<{ routeIds: string[]; source: "region_transfer" | "pdv_deactivated" | "pdv_reactivated" }> = [];
  if (reactivated.length) {
    const back = await futureStops(db, companyId, reactivated, now);
    revisions.push({ routeIds: back.map((stop) => stop.route_id), source: "pdv_reactivated" });
  }
  if (sensitive.length) {
    const stops = await futureStops(db, companyId, sensitive.map((item) => item.pdv.id), now);
    const removals: D1PreparedStatement[] = [];
    for (const item of sensitive) {
      const own = stops.filter((stop) => stop.pdv_id === item.pdv.id);
      if (!own.length) continue;
      plan.impact.push({ line: item.line, pdvName: item.pdv.name, routeStopCount: own.length });
      revisions.push({ routeIds: own.map((stop) => stop.route_id), source: item.moves ? "region_transfer" : "pdv_deactivated" });
      const reason = item.moves ? "mudança de Região" : "PDV desativado";
      log.warn(item.line, item.moves ? "Região" : "Situação", `${own.length} parada(s) de Rota de hoje em diante: ${item.moves ? "serão removidas das Rotas" : "ficam nas Rotas, mas o PDV inativo sai do app"} (${reason}). Exige confirmação`);
      if (item.moves) removedByPdv.set(item.pdv.id, own.length);
      if (item.moves) removals.push(...own.map((stop) => db.prepare(`UPDATE route_stops SET removed_at=datetime('now'),removed_by=?2,removal_reason='region_transfer',removed_order_index=order_index,order_index=-(rowid+1000000)
        WHERE id=?1 AND route_id IN (SELECT id FROM routes WHERE company_id=?3) AND removed_at IS NULL`).bind(stop.stop_id, actor.id, companyId)));
    }
    // As paradas saem antes de a Região mudar: o gatilho de integridade exige Promotor e PDV na mesma Região.
    plan.statements.unshift(...removals);
  }
  plan.changes = plan.changes.map((change) => (change.entity === "pdv" && change.op === "update" && removedByPdv.has(change.id) ? { ...change, removedStops: removedByPdv.get(change.id) } : change));
  plan.statements.push(...insertStatements(db, "pdvs", ["id", "company_id", "name", "clifor", "region_id", "address", "neighborhood", "city", "state", "latitude", "longitude", "active", "pdv_class"], creates));
  // Uma revisão por Rota: a primeira origem registrada vale (troca de Região antes de desativação antes de reativação).
  const revised = new Set<string>();
  for (const source of ["region_transfer", "pdv_deactivated", "pdv_reactivated"] as const) {
    const routeIds = revisions.filter((item) => item.source === source).flatMap((item) => item.routeIds).filter((id) => !revised.has(id));
    routeIds.forEach((id) => revised.add(id));
    plan.statements.push(...revisionStatements(db, routeIds, source, actor.id));
  }
  if (withoutRegion) plan.fileWarnings.push(`${withoutRegion} PDV(s) novo(s) ficam sem Região: só o Admin os vê até receberem uma.`);
  if (withoutCoordinates) plan.fileWarnings.push(`${withoutCoordinates} PDV(s) novo(s) ficam sem coordenada, e sem coordenada não há sinal de distância na Visita. A geocodificação por endereço ainda não existe: digite latitude e longitude na tela de PDVs.`);
  const classChanged = plan.classChanges.length;
  if (classChanged) {
    plan.extra.classChanged = classChanged;
    plan.batchNote = classChanged === 1 ? "1 PDV mudou de Classe" : `${classChanged} PDVs mudaram de Classe`;
  }
  return plan;
}
