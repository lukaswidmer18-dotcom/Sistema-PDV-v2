/** Plano de Produtos por PDV (ticket 27, item 7): uma linha por par Clifor + Código do Produto; nunca cria PDV nem Produto. */
import { codeKey, textKey } from "./import-domain";
import { emptyPlan, insertStatements, rejectRepeatedKeys, selectIn, type Plan, type PlanInput } from "./import-plan";

type PdvRef = { id: string; clifor: string; active: number };
type ProductRef = { id: string; sku: string; active: number };
type Link = { product_id: string; pdv_id: string };

export async function planProductPdvs({ db, companyId, rows, log }: PlanInput): Promise<Plan> {
  const plan = emptyPlan();
  const cliforKeys = [...new Set(rows.map((row) => row.cells.clifor).filter(Boolean))];
  // Casa por caixa: busca todos os PDVs e Produtos da Empresa e compara pela chave minúscula.
  const pdvRows = await db.prepare("SELECT id,clifor,active FROM pdvs WHERE company_id=?1 ORDER BY created_at,id").bind(companyId).all<PdvRef>();
  const productRows = await db.prepare("SELECT id,sku,active FROM products WHERE company_id=?1 ORDER BY created_at,id").bind(companyId).all<ProductRef>();
  const pdvs = new Map<string, PdvRef>();
  for (const pdv of pdvRows.results) if (!pdvs.has(codeKey(pdv.clifor))) pdvs.set(codeKey(pdv.clifor), pdv);
  const products = new Map<string, ProductRef>();
  for (const product of productRows.results) if (!products.has(codeKey(product.sku))) products.set(codeKey(product.sku), product);

  const repeated = rejectRepeatedKeys(rows, (row) => (row.cells.clifor && row.cells.codigo ? `${codeKey(row.cells.clifor)}\u0000${codeKey(row.cells.codigo)}` : ""), "Clifor", "par Clifor + Código", log);
  const matchedPdvIds = [...new Set(cliforKeys.map((clifor) => pdvs.get(codeKey(clifor))?.id).filter((id): id is string => Boolean(id)))];
  const linkRows = await selectIn<Link>(db, (marks) => `SELECT pp.product_id AS product_id,pp.pdv_id AS pdv_id FROM product_pdvs pp WHERE pp.pdv_id IN (${marks})`, [], matchedPdvIds);
  const linked = new Set(linkRows.map((link) => `${link.pdv_id}\u0000${link.product_id}`));
  // O vínculo que já tem Validade, Ruptura ou Preço de Visita não pode sair: o histórico aponta para ele.
  const withHistory = new Set<string>();
  for (const table of ["visit_validities", "visit_stockouts", "visit_price_checks"]) {
    const found = await selectIn<Link>(db, (marks) => `SELECT DISTINCT product_id,pdv_id FROM ${table} WHERE pdv_id IN (${marks})`, [], matchedPdvIds);
    for (const link of found) withHistory.add(`${link.pdv_id}\u0000${link.product_id}`);
  }

  const inserts: unknown[][] = [];
  for (const row of rows) {
    if (repeated.has(row.line)) continue;
    const { clifor, codigo, acao } = row.cells;
    if (!clifor) { log.error(row.line, "Clifor", "Informe o Clifor do PDV"); continue; }
    if (!codigo) { log.error(row.line, "Código do Produto", "Informe o Código do Produto"); continue; }
    const actionKey = textKey(acao);
    if (actionKey && actionKey !== "vincular" && actionKey !== "desvincular") { log.error(row.line, "Ação", "Ação inválida: use Vincular ou Desvincular", acao); continue; }
    const unlink = actionKey === "desvincular";
    const pdv = pdvs.get(codeKey(clifor));
    if (!pdv) { log.error(row.line, "Clifor", `PDV com Clifor "${clifor}" não existe: importe os PDVs antes ou corrija o Clifor`, clifor); continue; }
    const product = products.get(codeKey(codigo));
    if (!product) { log.error(row.line, "Código do Produto", `Produto "${codigo}" não existe: importe os Produtos antes ou corrija o código`, codigo); continue; }
    const pair = `${pdv.id}\u0000${product.id}`;
    if (unlink) {
      if (!linked.has(pair)) { log.mark(row.line, "unchanged"); continue; }
      if (withHistory.has(pair)) { log.error(row.line, "Ação", "Este vínculo já tem Validade, Ruptura ou Preço registrados em Visitas e não pode ser desfeito. Desative o Produto em vez de desvincular"); continue; }
      plan.statements.push(db.prepare("DELETE FROM product_pdvs WHERE product_id=?1 AND pdv_id=?2").bind(product.id, pdv.id));
      plan.changes.push({ entity: "link", op: "remove", pdvId: pdv.id, productId: product.id });
      log.mark(row.line, "update");
      continue;
    }
    if (linked.has(pair)) { log.mark(row.line, "unchanged"); continue; }
    if (!pdv.active) { log.error(row.line, "Clifor", `PDV "${clifor}" está inativo`, clifor); continue; }
    if (!product.active) { log.error(row.line, "Código do Produto", `Produto "${codigo}" está inativo`, codigo); continue; }
    inserts.push([product.id, pdv.id]);
    plan.changes.push({ entity: "link", op: "create", pdvId: pdv.id, productId: product.id });
    log.mark(row.line, "create");
  }
  plan.statements.push(...insertStatements(db, "product_pdvs", ["product_id", "pdv_id"], inserts));
  return plan;
}
