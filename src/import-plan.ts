/**
 * Núcleo comum da conferência: cada tipo de planilha vira um "plano" (problemas por linha e coluna, contagens e as instruções SQL
 * que gravariam). A prévia só calcula o plano; a confirmação calcula de novo e executa tudo numa única `batch()` do D1.
 */
import type { CellValue, FieldMap, ImportChange } from "./import-changes";
import { IMPORT_LIMITS, type ImportKind, type ImportRow } from "./import-domain";

export type IssueSeverity = "error" | "warning";
export type ImportIssue = { line: number; column: string | null; severity: IssueSeverity; message: string; value?: string };
export type Outcome = "create" | "update" | "unchanged" | "error";
export type ImportCounts = { rows: number; create: number; update: number; unchanged: number; errorRows: number; warnings: number };

/** Paradas de Rota de hoje em diante que a importação mexeria (ticket 27, item 10): exigem confirmação explícita. */
export type RouteImpact = { line: number; pdvName: string; routeStopCount: number };

/** PDV existente cuja Classe a planilha muda: aparece na conferência antes de gravar. */
export type ClassChange = { line: number; pdvName: string; from: string; to: string };

export type PendingPromoter = { line: number; name: string; username: string; usernameKey: string; regionId: string };

export type PlanActor = { id: string; name: string; supportMasterId: string | null };

export type PlanInput = { db: D1Database; control: D1Database; companyId: string; actor: PlanActor; rows: ImportRow[]; now: Date; log: PlanLog };

export type Plan = {
  statements: D1PreparedStatement[];
  fileWarnings: string[];
  impact: RouteImpact[];
  classChanges: ClassChange[];
  /** O que o lote faz, para poder desfazer depois. */
  changes: ImportChange[];
  /** Resumo guardado junto do lote no histórico, quando as contagens não bastam. */
  batchNote?: string;
  promoters: PendingPromoter[];
  /** Números por tipo que não cabem em `ImportCounts` (por exemplo, Rotas criadas e substituídas). */
  extra: Record<string, number>;
};

export const emptyPlan = (): Plan => ({ statements: [], fileWarnings: [], impact: [], classChanges: [], changes: [], promoters: [], extra: {} });

export class PlanLog {
  readonly issues: ImportIssue[] = [];
  private readonly outcomes = new Map<number, Outcome>();

  error(line: number, column: string | null, message: string, value?: string): void {
    this.issues.push({ line, column, severity: "error", message, ...(value ? { value: value.slice(0, 80) } : {}) });
    this.outcomes.set(line, "error");
  }

  warn(line: number, column: string | null, message: string, value?: string): void {
    this.issues.push({ line, column, severity: "warning", message, ...(value ? { value: value.slice(0, 80) } : {}) });
  }

  /** Resultado da linha; um erro já registrado nunca é trocado por "criar" ou "atualizar". */
  mark(line: number, outcome: Exclude<Outcome, "error">): void {
    if (this.outcomes.get(line) !== "error") this.outcomes.set(line, outcome);
  }

  hasError(line: number): boolean {
    return this.outcomes.get(line) === "error";
  }

  errorLines(): number[] {
    return [...this.outcomes].filter(([, outcome]) => outcome === "error").map(([line]) => line);
  }

  counts(rowCount: number): ImportCounts {
    const tally = { create: 0, update: 0, unchanged: 0, errorRows: 0 };
    for (const outcome of this.outcomes.values()) {
      if (outcome === "error") tally.errorRows += 1; else tally[outcome] += 1;
    }
    return { rows: rowCount, ...tally, warnings: this.issues.filter((issue) => issue.severity === "warning").length };
  }
}

/** Valores anteriores e novos só das colunas que o lote muda. */
export function beforeAndAfter(current: object, changes: ReadonlyArray<readonly [string, unknown]>): { before: FieldMap; after: FieldMap } {
  const row = current as Record<string, CellValue>;
  return {
    before: Object.fromEntries(changes.map(([column]) => [column, row[column]])),
    after: Object.fromEntries(changes.map(([column, value]) => [column, value as CellValue])),
  };
}

export function chunk<T>(items: readonly T[], size: number): T[][] {
  const groups: T[][] = [];
  for (let start = 0; start < items.length; start += size) groups.push(items.slice(start, start + size));
  return groups;
}

/** SELECT com `IN (...)` em pedaços (limite de 100 parâmetros por statement no D1). `sql` recebe a lista de `?` do IN. */
export async function selectIn<T>(db: D1Database, sql: (placeholders: string) => string, fixed: readonly unknown[], values: readonly string[]): Promise<T[]> {
  const found: T[] = [];
  const size = IMPORT_LIMITS.maxParams - fixed.length - 1;
  for (const group of chunk([...new Set(values)], size)) {
    const rows = await db.prepare(sql(group.map(() => "?").join(","))).bind(...fixed, ...group).all<T>();
    found.push(...rows.results);
  }
  return found;
}

/** INSERT de várias linhas por statement, respeitando os 100 parâmetros do D1. */
export function insertStatements(db: D1Database, table: string, columns: readonly string[], rows: ReadonlyArray<readonly unknown[]>): D1PreparedStatement[] {
  const perStatement = Math.max(1, Math.floor(IMPORT_LIMITS.maxParams / columns.length));
  const marks = `(${columns.map(() => "?").join(",")})`;
  return chunk(rows, perStatement).map((group) => db.prepare(`INSERT INTO ${table} (${columns.join(",")}) VALUES ${group.map(() => marks).join(",")}`).bind(...group.flat()));
}

export type RegionRow = { id: string; name: string; time_zone: string; active: number };

export async function loadRegionsByKey(db: D1Database, companyId: string, keyOf: (name: string) => string): Promise<Map<string, RegionRow>> {
  const rows = await db.prepare("SELECT id,name,time_zone,active FROM regions WHERE company_id=?1 ORDER BY created_at,id").bind(companyId).all<RegionRow>();
  const byKey = new Map<string, RegionRow>();
  for (const row of rows.results) if (!byKey.has(keyOf(row.name))) byKey.set(keyOf(row.name), row);
  return byKey;
}

/** Linhas que repetem uma chave dentro do arquivo: todas são recusadas, com os números das linhas (ticket 27, item 10). */
export function rejectRepeatedKeys(rows: readonly ImportRow[], keyOf: (row: ImportRow) => string, column: string, label: string, log: PlanLog): Set<number> {
  const groups = new Map<string, number[]>();
  for (const row of rows) {
    const key = keyOf(row);
    if (key) groups.set(key, [...(groups.get(key) ?? []), row.line]);
  }
  const rejected = new Set<number>();
  for (const lines of groups.values()) {
    if (lines.length < 2) continue;
    for (const line of lines) {
      rejected.add(line);
      log.error(line, column, `${label} repetido no arquivo (linhas ${lines.join(", ")}): deixe uma só linha por ${label}`);
    }
  }
  return rejected;
}

export type { ImportKind };
