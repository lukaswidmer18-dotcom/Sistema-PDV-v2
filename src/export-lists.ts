/**
 * Linhas da exportação das listas (spec pendencias-e-paineis, ticket 08): cadastros, Justificativas, Revisão e Pendências,
 * com as colunas, os filtros e o escopo da tela. Coordenada, senha e identificador interno nunca vão para o arquivo.
 */
import { roleLabels } from "./app-types";
import { columnViewOfList, loadPdvs, loadProducts, loadUsers } from "./cadastro-lists";
import { PDV_COLUMNS, PRODUCT_COLUMNS, USER_COLUMNS } from "./cadastro-columns";
import { applyColumns, columnViewLabel, readColumnView, type Column, type ColumnViewState } from "./column-view";
import { pendingPromoterIds } from "./consent-term";
import { EXPORT_MAX_ROWS, type ExportPayload, type ExportRow } from "./export-domain";
import type { ExportResult, ExportScope } from "./export-visits";
import { parseListPage, type ListPageRequest } from "./list-page";
import { ADMIN_PENDING, PENDING_DEFINITIONS, SUPERVISOR_PENDING, type PendingType } from "./pending-domain";
import { pendingSources } from "./pending-service";
import { reviewReasonLabel } from "./review-reason-label";
import { listReviewFlags, type ReviewState } from "./review-queue";
import { listJustifications } from "./stop-justification";
import { REGION_COLUMNS } from "./region-columns";
import { JUSTIFICATION_COLUMNS } from "./justification-columns";
import { JUSTIFICATION_STATES, justificationStateLabel, type JustificationState } from "./stop-justification-rules";

type Provider = (db: D1Database, scope: ExportScope, query: URLSearchParams) => Promise<ExportResult>;
type Columns = NonNullable<ExportPayload["columns"]>;

const columns = (...pairs: Array<[key: string, label: string]>): Columns => pairs.map(([key, label]) => ({ key, label }));

const TOO_MANY: ExportResult = { ok: false, status: 413, error: `A exportação passa de ${EXPORT_MAX_ROWS.toLocaleString("pt-BR")} linhas. Reduza os filtros.` };

async function scopeLabel(db: D1Database, scope: ExportScope): Promise<string> {
  if (!scope.regionId) return "Empresa inteira";
  const row = await db.prepare("SELECT name FROM regions WHERE id=?1 AND company_id=?2").bind(scope.regionId, scope.companyId).first<{ name: string }>();
  return `Região ${row?.name ?? "do Supervisor"}`;
}

/** A busca da tela de cadastro, aparada como na paginação, sem página: até o teto da exportação. */
function searchRequest(query: URLSearchParams): ListPageRequest {
  const parsed = parseListPage((name) => (name === "q" ? query.get("q") ?? undefined : undefined));
  return { page: 1, pageSize: EXPORT_MAX_ROWS, query: parsed.ok ? parsed.request?.query ?? "" : "" };
}

const searchFilters = (request: ListPageRequest): ExportPayload["filters"] => [["Busca", request.query || "Nenhuma"], ["Escopo", "Empresa inteira"]];
/** O filtro por coluna e a ordem da tela, lidos da mesma query da lista. */
const viewOf = <Row>(query: URLSearchParams, list: readonly Column<Row>[]) => readColumnView((name) => query.get(name) ?? undefined, list);
const columnFilters = <Row>(view: ColumnViewState, list: readonly Column<Row>[]): ExportPayload["filters"] => {
  const label = columnViewLabel(view, list);
  return label ? [["Colunas", label]] : [];
};
/** A coluna Região filtra pelo identificador: o arquivo e o registro de exportação levam o nome. */
async function withRegionNames<Row>(db: D1Database, companyId: string, list: readonly Column<Row>[]): Promise<Column<Row>[]> {
  const found = await db.prepare("SELECT id,name FROM regions WHERE company_id=?1").bind(companyId).all<{ id: string; name: string }>();
  const options = found.results.map((region) => ({ value: region.id, label: region.name }));
  return list.map((column) => (column.key === "region" ? { ...column, options } : column));
}
const activeLabel = (active: number) => (active ? "Ativo" : "Inativo");
const passed = (result: object) => ("hasMore" in result && Boolean(result.hasMore)) || ("truncated" in result && Boolean(result.truncated));

const users: Provider = async (db, scope, query) => {
  const request = searchRequest(query);
  const view = viewOf(query, USER_COLUMNS);
  const result = await columnViewOfList((page) => loadUsers(db, scope.companyId, page), USER_COLUMNS, view, request);
  if (passed(result)) return TOO_MANY;
  const pending = await pendingPromoterIds(db, scope.companyId, ["promotor", "promotor_terceiro"]);
  return {
    ok: true,
    columns: columns(["name", "Nome"], ["email", "E-mail"], ["role", "Perfil"], ["region", "Região"], ["status", "Status"], ["term", "Termo de ciência"]),
    rows: result.rows.map((user): ExportRow => ({
      name: user.username,
      email: user.email ?? "",
      role: roleLabels[user.role],
      region: user.region_name ?? "",
      status: activeLabel(user.active),
      term: user.active && pending.has(user.id) ? "Pendente" : "",
    })),
    filters: [...searchFilters(request), ...columnFilters(view, await withRegionNames(db, scope.companyId, USER_COLUMNS))],
  };
};

const pdvs: Provider = async (db, scope, query) => {
  const request = searchRequest(query);
  const view = viewOf(query, PDV_COLUMNS);
  const result = await columnViewOfList((page) => loadPdvs(db, scope.companyId, page), PDV_COLUMNS, view, request);
  if (passed(result)) return TOO_MANY;
  return {
    ok: true,
    columns: columns(["pdv", "PDV"], ["clifor", "Clifor"], ["address", "Endereço"], ["region", "Região"], ["pdvClass", "Classe"], ["status", "Status"]),
    rows: result.rows.map((pdv): ExportRow => ({
      pdv: pdv.name,
      clifor: pdv.clifor,
      address: pdv.address || [pdv.city, pdv.state].filter(Boolean).join(" / "),
      region: pdv.region_name ?? "",
      pdvClass: pdv.pdv_class ?? "C",
      status: activeLabel(pdv.active),
    })),
    filters: [...searchFilters(request), ...columnFilters(view, await withRegionNames(db, scope.companyId, PDV_COLUMNS))],
  };
};

const products: Provider = async (db, scope, query) => {
  const request = searchRequest(query);
  const view = viewOf(query, PRODUCT_COLUMNS);
  const result = await columnViewOfList((page) => loadProducts(db, scope.companyId, page), PRODUCT_COLUMNS, view, request);
  if (passed(result)) return TOO_MANY;
  return {
    ok: true,
    columns: columns(["name", "Produto"], ["brand", "Marca"], ["sku", "SKU"], ["suggested", "Preço sugerido"], ["status", "Status"]),
    rows: result.rows.map((product): ExportRow => ({
      name: product.name, brand: product.brand ?? "", sku: product.sku ?? "", suggested: product.suggested_price, status: activeLabel(product.active),
    })),
    filters: [...searchFilters(request), ...columnFilters(view, PRODUCT_COLUMNS)],
  };
};

const regions: Provider = async (db, scope, query) => {
  const rows = await db.prepare("SELECT name,time_zone,active FROM regions WHERE company_id=?1 ORDER BY name LIMIT ?2")
    .bind(scope.companyId, EXPORT_MAX_ROWS + 1).all<{ name: string; time_zone: string; active: number }>();
  if (rows.results.length > EXPORT_MAX_ROWS) return TOO_MANY;
  const view = viewOf(query, REGION_COLUMNS);
  return {
    ok: true,
    columns: columns(["region", "Região"], ["timeZone", "Fuso horário"], ["status", "Status"]),
    rows: applyColumns(rows.results, REGION_COLUMNS, view).map((region): ExportRow => ({ region: region.name, timeZone: region.time_zone, status: region.active ? "Ativa" : "Inativa" })),
    filters: [["Escopo", "Empresa inteira"], ...columnFilters(view, REGION_COLUMNS)],
  };
};

const justifications: Provider = async (db, scope, query) => {
  const wanted = query.get("state");
  if (wanted && !(JUSTIFICATION_STATES as readonly string[]).includes(wanted)) return { ok: false, status: 400, error: "Situação inválida" };
  const state = (wanted as JustificationState | null) ?? undefined;
  const found = await listJustifications(db, scope.companyId, { regionId: scope.regionId ?? undefined, state, limit: EXPORT_MAX_ROWS + 1 });
  if (found.length > EXPORT_MAX_ROWS) return TOO_MANY;
  const view = viewOf(query, JUSTIFICATION_COLUMNS);
  return {
    ok: true,
    columns: columns(["promoter", "Promotor"], ["pdv", "PDV"], ["clifor", "Clifor"], ["day", "Rota"], ["note", "Motivo"], ["state", "Situação"], ["reviewer", "Decidida por"], ["decidedAt", "Decidida em"], ["decisionNote", "Nota da decisão"]),
    rows: applyColumns(found, JUSTIFICATION_COLUMNS, view).map((item): ExportRow => ({
      promoter: item.promoterName,
      pdv: item.pdvName,
      clifor: item.clifor,
      day: item.routeDate,
      note: item.text,
      state: justificationStateLabel[item.state],
      reviewer: item.decidedByName ?? "",
      decidedAt: item.decidedAt,
      decisionNote: item.decisionNote ?? "",
    })),
    filters: [["Situação", state ? justificationStateLabel[state] : "Todas"], ["Escopo", await scopeLabel(db, scope)], ...columnFilters(view, JUSTIFICATION_COLUMNS)],
  };
};

type ReviewRow = {
  reason: string; created_at: string; resolved_at: string | null; resolution_note: string | null; visit_status: string;
  incomplete_reason: string | null; sequence_justification: string | null; promoter_name: string; pdv_name: string; clifor: string;
  reviewer_name: string | null; reviewer_role: string | null;
};

/** Quem revisou, com a marca que a tela mostra quando a decisão foi do Supervisor. */
const reviewerCell = ({ reviewer_name: name, reviewer_role: role }: ReviewRow) => (role === "supervisor" ? `${name ?? ""} (Supervisor)` : name ?? "");

const review: Provider = async (db, scope, query) => {
  const state: ReviewState = query.get("state") === "resolved" ? "resolved" : "pending";
  const result = await listReviewFlags(db, {
    companyId: scope.companyId, viewer: scope.regionId ? "SUPERVISOR" : "ADMIN", state, page: 1, pageSize: EXPORT_MAX_ROWS, regionId: scope.regionId ?? undefined,
  });
  if (result.hasMore) return TOO_MANY;
  const resolved = state === "resolved";
  return {
    ok: true,
    columns: columns(["reason", "Motivo"], ["createdAt", "Aberta em"], ["pdv", "PDV"], ["clifor", "Clifor"], ["promoter", "Promotor"], ["situation", "Visita"],
      ["routeNote", "Justificativa da Rota"], ["incompleteReason", "Motivo da Visita incompleta"],
      ...(resolved ? [["reviewer", "Revisada por"], ["resolvedAt", "Revisada em"], ["decisionNote", "Decisão"]] as Array<[string, string]> : [])),
    rows: (result.items as unknown as ReviewRow[]).map((item): ExportRow => ({
      reason: reviewReasonLabel(item.reason),
      createdAt: item.created_at,
      pdv: item.pdv_name,
      clifor: item.clifor,
      promoter: item.promoter_name,
      situation: item.visit_status,
      routeNote: item.sequence_justification ?? "",
      incompleteReason: item.incomplete_reason ?? "",
      ...(resolved ? { reviewer: reviewerCell(item), resolvedAt: item.resolved_at, decisionNote: item.resolution_note ?? "" } : {}),
    })),
    filters: [["Situação", resolved ? "Revisadas" : "Pendentes"], ["Escopo", await scopeLabel(db, scope)]],
  };
};

/** A lista aberta de um contador das Pendências, inteira. O Supervisor só tem os três tipos dele. */
const pending: Provider = async (db, scope, query) => {
  const allowed: readonly PendingType[] = scope.regionId ? SUPERVISOR_PENDING : ADMIN_PENDING;
  const type = allowed.find((entry) => entry === query.get("type"));
  if (!type) return { ok: false, status: 404, error: "Tipo de pendência não encontrado" };
  const found = await pendingSources(db, { companyId: scope.companyId, regionId: scope.regionId })(type).list(0, EXPORT_MAX_ROWS + 1);
  if (found.length > EXPORT_MAX_ROWS) return TOO_MANY;
  return {
    ok: true,
    columns: columns(["item", "Item"], ["detail", "Detalhe"], ["day", "Data"]),
    rows: found.map((item): ExportRow => ({ item: item.title, detail: item.detail ?? "", day: item.date })),
    filters: [["Pendência", PENDING_DEFINITIONS[type].label], ["Escopo", await scopeLabel(db, scope)]],
  };
};

export const LIST_EXPORTERS = { users, pdvs, products, regions, justifications, review, pending } satisfies Record<string, Provider>;
