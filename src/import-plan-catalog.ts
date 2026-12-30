/** Planos de Regiões e Produtos (ticket 27, itens 7 e 10): chave natural, atualiza só o que veio preenchido, nunca exclui. */
import { codeKey, parseDecimal, parseSituation, textKey } from "./import-domain";
import { beforeAndAfter, emptyPlan, insertStatements, loadRegionsByKey, rejectRepeatedKeys, type Plan, type PlanInput } from "./import-plan";
import { isValidTimeZone } from "./visit-domain";

const DEFAULT_TIME_ZONE = "America/Sao_Paulo";
const MAX_NAME = 120;
const MAX_TEXT = 160;
const MAX_CODE = 60;
const MAX_PRICE = 10_000_000;

export async function planRegions({ db, companyId, rows, log }: PlanInput): Promise<Plan> {
  const plan = emptyPlan();
  const existing = await loadRegionsByKey(db, companyId, textKey);
  const repeated = rejectRepeatedKeys(rows, (row) => textKey(row.cells.nome), "Nome", "Nome", log);
  const creates: unknown[][] = [];
  for (const row of rows) {
    if (repeated.has(row.line)) continue;
    const name = row.cells.nome;
    const timeZone = row.cells.fuso;
    if (!name) { log.error(row.line, "Nome", "Informe o Nome da Região"); continue; }
    if (name.length > MAX_NAME) { log.error(row.line, "Nome", `Nome com mais de ${MAX_NAME} caracteres`, name); continue; }
    if (timeZone && !isValidTimeZone(timeZone)) { log.error(row.line, "Fuso", "Fuso horário inválido: use um nome como America/Sao_Paulo", timeZone); continue; }
    const current = existing.get(textKey(name));
    if (!current) {
      const id = crypto.randomUUID();
      creates.push([id, companyId, name, timeZone || DEFAULT_TIME_ZONE]);
      plan.changes.push({ entity: "region", op: "create", id });
      log.mark(row.line, "create");
    } else if (timeZone && timeZone !== current.time_zone) {
      plan.statements.push(db.prepare("UPDATE regions SET time_zone=?1 WHERE id=?2 AND company_id=?3").bind(timeZone, current.id, companyId));
      plan.changes.push({ entity: "region", op: "update", id: current.id, before: { time_zone: current.time_zone }, after: { time_zone: timeZone } });
      log.mark(row.line, "update");
    } else log.mark(row.line, "unchanged");
  }
  plan.statements.push(...insertStatements(db, "regions", ["id", "company_id", "name", "time_zone"], creates));
  return plan;
}

type ProductRow = { id: string; sku: string; name: string; brand: string; suggested_price: number | null; active: number };

export async function planProducts({ db, companyId, rows, log }: PlanInput): Promise<Plan> {
  const plan = emptyPlan();
  const existingRows = await db.prepare("SELECT id,sku,name,brand,suggested_price,active FROM products WHERE company_id=?1 ORDER BY created_at,id").bind(companyId).all<ProductRow>();
  const existing = new Map<string, ProductRow>();
  for (const product of existingRows.results) if (!existing.has(codeKey(product.sku))) existing.set(codeKey(product.sku), product);
  const repeated = rejectRepeatedKeys(rows, (row) => codeKey(row.cells.codigo), "Código", "Código", log);
  const creates: unknown[][] = [];
  for (const row of rows) {
    if (repeated.has(row.line)) continue;
    const { codigo, nome, marca, preco, situacao } = row.cells;
    if (!codigo) { log.error(row.line, "Código", "Informe o Código do Produto"); continue; }
    if (codigo.length > MAX_CODE) { log.error(row.line, "Código", `Código com mais de ${MAX_CODE} caracteres`, codigo); continue; }
    if (nome.length > MAX_TEXT || marca.length > MAX_TEXT) { log.error(row.line, nome.length > MAX_TEXT ? "Nome" : "Marca", `Texto com mais de ${MAX_TEXT} caracteres`); continue; }
    const price = parseDecimal(preco);
    if (!price.ok || (price.value !== null && (price.value < 0 || price.value > MAX_PRICE))) { log.error(row.line, "Preço sugerido", "Preço inválido: use um número maior ou igual a zero, como 12,90", preco); continue; }
    const status = parseSituation(situacao);
    if (!status.ok) { log.error(row.line, "Situação", "Situação inválida: use Ativo ou Inativo", situacao); continue; }
    if (price.value !== null && price.value !== Math.round(price.value * 100) / 100) log.warn(row.line, "Preço sugerido", `Preço lido como ${price.value}: confira as casas decimais`, preco);
    const current = existing.get(codeKey(codigo));
    if (!current) {
      if (!nome) { log.error(row.line, "Nome", "Informe o Nome para criar o Produto"); continue; }
      const id = crypto.randomUUID();
      creates.push([id, companyId, nome, marca, codigo, price.value, status.value ?? 1]);
      plan.changes.push({ entity: "product", op: "create", id });
      log.mark(row.line, "create");
      continue;
    }
    const changes: Array<[string, unknown]> = [];
    if (nome && nome !== current.name) changes.push(["name", nome]);
    if (marca && marca !== current.brand) changes.push(["brand", marca]);
    if (price.value !== null && price.value !== current.suggested_price) changes.push(["suggested_price", price.value]);
    if (status.value !== null && status.value !== current.active) changes.push(["active", status.value]);
    if (!changes.length) { log.mark(row.line, "unchanged"); continue; }
    plan.statements.push(db.prepare(`UPDATE products SET ${changes.map(([column], index) => `${column}=?${index + 1}`).join(",")} WHERE id=?${changes.length + 1} AND company_id=?${changes.length + 2}`)
      .bind(...changes.map(([, value]) => value), current.id, companyId));
    plan.changes.push({ entity: "product", op: "update", id: current.id, ...beforeAndAfter(current, changes) });
    log.mark(row.line, "update");
  }
  plan.statements.push(...insertStatements(db, "products", ["id", "company_id", "name", "brand", "sku", "suggested_price", "active"], creates));
  return plan;
}
