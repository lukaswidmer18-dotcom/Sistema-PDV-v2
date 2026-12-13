/**
 * Plano de Promotores (ticket 27, item 8): a planilha só cria. A senha provisória e o hash nascem na confirmação (import-service),
 * nunca aqui; a prévia não gera senha. Regras de nome e login espelham `POST /users` de index.ts.
 */
import { textKey } from "./import-domain";
import { emptyPlan, loadRegionsByKey, rejectRepeatedKeys, selectIn, type PendingPromoter, type Plan, type PlanInput } from "./import-plan";

export const normalizePersonName = (value: string) => value.trim().replace(/\s+/g, " ");
export const personNameKey = (value: string) => value.toLocaleLowerCase("pt-BR");
export const validPersonName = (value: string) => value.length >= 2 && value.length <= 80 && /^[\p{L}\p{M}0-9 .'-]+$/u.test(value);

type UserRef = { username_key: string; role: string; region_id: string | null };

export async function planPromoters({ db, control, companyId, rows, log }: PlanInput): Promise<Plan> {
  const plan = emptyPlan();
  const regions = await loadRegionsByKey(db, companyId, textKey);
  const users = await db.prepare("SELECT username_key,role,region_id FROM users WHERE company_id=?1").bind(companyId).all<UserRef>();
  const byKey = new Map(users.results.map((user) => [user.username_key, user]));
  const loginOf = (row: { cells: Readonly<Record<string, string>> }) => personNameKey(normalizePersonName(row.cells.usuario || row.cells.nome));
  const repeated = rejectRepeatedKeys(rows, loginOf, "Nome", "login", log);
  const candidates = rows.filter((row) => !repeated.has(row.line)).map(loginOf).filter(Boolean);
  const taken = new Set((await selectIn<{ username_key: string }>(control, (marks) => `SELECT username_key FROM auth_users WHERE username_key IN (${marks})`, [], candidates)).map((row) => row.username_key));

  for (const row of rows) {
    if (repeated.has(row.line)) continue;
    const name = normalizePersonName(row.cells.nome);
    if (!validPersonName(name)) { log.error(row.line, "Nome", "Nome inválido: use de 2 a 80 letras, números, espaço, ponto, apóstrofo ou hífen", row.cells.nome); continue; }
    const regionName = row.cells.regiao;
    if (!regionName) { log.error(row.line, "Região", "Informe a Região do Promotor"); continue; }
    const region = regions.get(textKey(regionName));
    if (!region) { log.error(row.line, "Região", `Região "${regionName}" não existe: importe as Regiões antes ou corrija o nome`, regionName); continue; }
    if (!region.active) { log.error(row.line, "Região", `Região "${regionName}" está inativa`, regionName); continue; }
    const username = normalizePersonName(row.cells.usuario || name);
    if (!validPersonName(username)) { log.error(row.line, "Usuário", "Usuário inválido: use de 2 a 80 letras, números, espaço, ponto, apóstrofo ou hífen", row.cells.usuario); continue; }
    const key = personNameKey(username);
    const sameCompany = byKey.get(key);
    if (sameCompany && (sameCompany.role === "promotor" || sameCompany.role === "promotor_terceiro") && sameCompany.region_id === region.id) {
      log.error(row.line, "Nome", "Já existe um Promotor com esse nome nesta Região: a planilha só cria, e mudar dados é na tela de Usuários", username);
      continue;
    }
    if (sameCompany || taken.has(key)) { log.error(row.line, row.cells.usuario ? "Usuário" : "Nome", "Login indisponível: escolha outro na coluna Usuário", username); continue; }
    plan.promoters.push({ line: row.line, name, username, usernameKey: key, regionId: region.id } satisfies PendingPromoter);
    log.mark(row.line, "create");
  }
  return plan;
}
