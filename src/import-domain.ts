/**
 * Carga inicial dos cadastros por planilha (ticket 27): tipos, limites, colunas de cada planilha e leitura de células.
 * Módulo puro, sem rede nem banco: o navegador (modelos, arquivo de erros) e o servidor (revalidação) usam as mesmas definições.
 */

export type ImportKind = "regions" | "products" | "pdvs" | "product_pdvs" | "promoters" | "routes";

/** Ordem da carga (ticket 27, Q7): cada etapa depende da anterior. */
export const IMPORT_ORDER: readonly ImportKind[] = ["regions", "products", "pdvs", "product_pdvs", "promoters", "routes"];

export const IMPORT_LIMITS = {
  /** O ticket fala em 10.000 linhas, provisório; 5.000 é o que foi medido localmente e cabe com folga numa gravação atômica única. */
  maxRows: 5000,
  maxFileBytes: 5 * 1024 * 1024,
  maxColumns: 30,
  maxCellLength: 500,
  /** Teto do corpo JSON no servidor: 5.000 linhas com folga. */
  maxBodyBytes: 6 * 1024 * 1024,
  /** Cada senha provisória custa um PBKDF2 (100 mil iterações) na CPU do Worker. */
  maxPromoters: 100,
  /** Instruções por `batch()` do D1; o limite real não é documentado, então a importação grande falha com clareza em vez de arriscar. */
  maxBatchStatements: 900,
  maxIssuesReturned: 300,
  /** Parâmetros por statement do D1. */
  maxParams: 100,
  provisionalPasswordDays: 7,
} as const;

/** Coluna de outra planilha que traz a mesma informação (o rótulo é o da coluna lá); `note` explica a exceção, se houver. */
export type ColumnSource = { kind: ImportKind; label: string; note?: string };
export type ColumnSpec = { key: string; label: string; required: boolean; aliases: readonly string[]; example: string; hint: string; textColumn?: boolean; sameAs?: ColumnSource };
export type ImportSpec = { kind: ImportKind; label: string; summary: string; columns: readonly ColumnSpec[] };

const SITUACAO_HINT = "Ativo ou Inativo. Vazio não muda nada.";

export const IMPORT_SPECS: Readonly<Record<ImportKind, ImportSpec>> = {
  regions: {
    kind: "regions", label: "Regiões", summary: "Chave: Nome da Região (sem diferença de caixa, acento ou espaço extra). O Supervisor é ligado à Região na tela.",
    columns: [
      { key: "nome", label: "Nome", required: true, aliases: ["regiao"], example: "Região Exemplo Norte", hint: "Único na Empresa." },
      { key: "fuso", label: "Fuso", required: false, aliases: ["fuso horario", "timezone", "time zone"], example: "America/Sao_Paulo", hint: "Padrão America/Sao_Paulo." },
    ],
  },
  products: {
    kind: "products", label: "Produtos", summary: "Chave: Código do Produto (texto, único na Empresa).",
    columns: [
      { key: "codigo", label: "Código", required: true, aliases: ["cod", "sku", "codigo do produto"], example: "PROD-0001", hint: "Texto; pode ser o código do sistema comercial.", textColumn: true },
      { key: "nome", label: "Nome", required: true, aliases: ["produto", "descricao"], example: "Produto Exemplo 500 g", hint: "Obrigatório para criar." },
      { key: "marca", label: "Marca", required: false, aliases: [], example: "Marca Exemplo", hint: "Opcional." },
      { key: "preco", label: "Preço sugerido", required: false, aliases: ["preco", "preco sugerido"], example: "12,90", hint: "Vírgula ou ponto como decimal." },
      { key: "situacao", label: "Situação", required: false, aliases: ["status"], example: "Ativo", hint: SITUACAO_HINT },
    ],
  },
  pdvs: {
    kind: "pdvs", label: "PDVs", summary: "Chave: Clifor (texto, único na Empresa). Nunca se acha PDV por nome ou endereço.",
    columns: [
      { key: "clifor", label: "Clifor", required: true, aliases: ["codigo clifor", "codigo do pdv"], example: "000123", hint: "Texto: zeros à esquerda importam.", textColumn: true },
      { key: "nome", label: "Nome", required: true, aliases: ["pdv", "loja"], example: "Mercado Exemplo Centro", hint: "Obrigatório para criar." },
      { key: "regiao", label: "Região", required: false, aliases: ["nome da regiao"], example: "Região Exemplo Norte", hint: "Nome de uma Região já importada. Sem Região, só o Admin vê o PDV.", sameAs: { kind: "regions", label: "Nome" } },
      { key: "classe", label: "Classe", required: false, aliases: [], example: "B", hint: "A, B ou C. Vazio: PDV novo nasce com C e PDV existente mantém a Classe." },
      { key: "endereco", label: "Endereço", required: false, aliases: [], example: "Rua Exemplo, 100", hint: "Opcional." },
      { key: "bairro", label: "Bairro", required: false, aliases: [], example: "Centro", hint: "Opcional." },
      { key: "municipio", label: "Município", required: false, aliases: ["cidade"], example: "Cidade Exemplo", hint: "Opcional." },
      { key: "uf", label: "UF", required: false, aliases: ["estado"], example: "SP", hint: "Sigla de uma das 27 UFs." },
      { key: "latitude", label: "Latitude", required: false, aliases: ["lat"], example: "-23.55052", hint: "De -90 a 90; vem junto com a Longitude." },
      { key: "longitude", label: "Longitude", required: false, aliases: ["lng", "lon", "long"], example: "-46.63331", hint: "De -180 a 180." },
      { key: "situacao", label: "Situação", required: false, aliases: ["status"], example: "Ativo", hint: SITUACAO_HINT },
    ],
  },
  product_pdvs: {
    kind: "product_pdvs", label: "Produtos por PDV", summary: "Uma linha por par Clifor + Código do Produto. Nunca cria PDV nem Produto.",
    columns: [
      { key: "clifor", label: "Clifor", required: true, aliases: ["codigo clifor", "codigo do pdv"], example: "000123", hint: "Clifor de um PDV já importado.", textColumn: true, sameAs: { kind: "pdvs", label: "Clifor" } },
      { key: "codigo", label: "Código do Produto", required: true, aliases: ["codigo", "cod produto", "codigo produto", "sku"], example: "PROD-0001", hint: "Código de um Produto já importado.", textColumn: true, sameAs: { kind: "products", label: "Código" } },
      { key: "acao", label: "Ação", required: false, aliases: ["acao do vinculo"], example: "Vincular", hint: "Vincular (padrão) ou Desvincular." },
    ],
  },
  promoters: {
    kind: "promoters", label: "Promotores", summary: "Só cria. O sistema gera a senha provisória, que aparece uma única vez.",
    columns: [
      { key: "nome", label: "Nome", required: true, aliases: ["promotor"], example: "Maria Exemplo da Silva", hint: "Também é o login, se a coluna Usuário ficar vazia." },
      { key: "regiao", label: "Região", required: true, aliases: ["nome da regiao"], example: "Região Exemplo Norte", hint: "Nome de uma Região já importada.", sameAs: { kind: "regions", label: "Nome" } },
      { key: "usuario", label: "Usuário", required: false, aliases: ["login"], example: "", hint: "Opcional. Vazio usa o Nome como login." },
    ],
  },
  routes: {
    kind: "routes", label: "Rotas", summary: "Cada par Promotor + data presente no arquivo substitui a lista inteira daquela Rota.",
    columns: [
      { key: "promotor", label: "Promotor", required: true, aliases: ["usuario", "login"], example: "Maria Exemplo da Silva", hint: "Login do Promotor.", sameAs: { kind: "promoters", label: "Nome", note: "ou a da coluna Usuário, se você a preencheu lá" } },
      { key: "data", label: "Data", required: true, aliases: ["dia"], example: "25/01/2027", hint: "dd/mm/aaaa ou aaaa-mm-dd; de hoje em diante." },
      { key: "clifor", label: "Clifor", required: true, aliases: ["codigo clifor"], example: "000123", hint: "Clifor de um PDV da Região do Promotor.", textColumn: true, sameAs: { kind: "pdvs", label: "Clifor" } },
      { key: "ordem", label: "Ordem", required: false, aliases: ["sequencia"], example: "1", hint: "Vazia vale a ordem das linhas; se usar, preencha todas as linhas da Rota." },
    ],
  },
};

/** Todo texto de exemplo de uma linha de dados do modelo, por chave de coluna. */
export function exampleCells(kind: ImportKind): Readonly<Record<string, string>> {
  return Object.fromEntries(IMPORT_SPECS[kind].columns.map((column) => [column.key, column.example]));
}

/** Frase "mesma informação de" de uma coluna, para o modelo e para a tela; vazia se a coluna não repete nada de outra planilha. */
export function sameAsText(column: ColumnSpec): string {
  const source = column.sameAs;
  if (!source) return "";
  const target = IMPORT_SPECS[source.kind];
  return `Mesma informação da coluna "${source.label}" da planilha de ${target.label} (etapa ${IMPORT_ORDER.indexOf(source.kind) + 1})${source.note ? `, ${source.note}` : ""}.`;
}

/** Frase inversa: onde a informação desta coluna volta a aparecer nas etapas seguintes. */
export function reusedInText(kind: ImportKind, column: ColumnSpec): string {
  const uses = IMPORT_ORDER.flatMap((other) => IMPORT_SPECS[other].columns
    .filter((candidate) => candidate.sameAs?.kind === kind && candidate.sameAs.label === column.label)
    .map((candidate) => `coluna "${candidate.label}" de ${IMPORT_SPECS[other].label}`));
  return uses.length ? `Use o mesmo valor na ${uses.join(" e na ")}.` : "";
}

/** Planilhas que precisam estar importadas antes desta, pela ordem da carga. */
export function mustComeBefore(kind: ImportKind): ImportKind[] {
  const needed = new Set(IMPORT_SPECS[kind].columns.flatMap((column) => (column.sameAs ? [column.sameAs.kind] : [])));
  return IMPORT_ORDER.filter((other) => needed.has(other));
}

export function isImportKind(value: unknown): value is ImportKind {
  return typeof value === "string" && (IMPORT_ORDER as readonly string[]).includes(value);
}

/** Minúsculas, sem acento, só letras e números separados por um espaço. Serve para cabeçalhos e para comparar nomes. */
export function textKey(value: string): string {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/** Chave de código (Clifor, Código do Produto): só caixa e bordas, porque zeros e símbolos importam. */
export function codeKey(value: string): string {
  return value.trim().toLowerCase();
}

export type HeaderMapping = {
  /** chave da coluna -> posição no arquivo */
  index: Readonly<Record<string, number>>;
  missing: readonly string[];
  duplicated: readonly string[];
  unknown: readonly string[];
};

export function mapHeaders(kind: ImportKind, headers: readonly string[]): HeaderMapping {
  const spec = IMPORT_SPECS[kind];
  const lookup = new Map<string, ColumnSpec>();
  for (const column of spec.columns) for (const name of [column.label, column.key, ...column.aliases]) lookup.set(textKey(name), column);
  const index: Record<string, number> = {};
  const duplicated: string[] = [];
  const unknown: string[] = [];
  headers.forEach((header, position) => {
    if (!header.trim()) return;
    const column = lookup.get(textKey(header));
    if (!column) { unknown.push(header.trim()); return; }
    if (column.key in index) { if (!duplicated.includes(column.label)) duplicated.push(column.label); return; }
    index[column.key] = position;
  });
  const missing = spec.columns.filter((column) => column.required && !(column.key in index)).map((column) => column.label);
  return { index, missing, duplicated, unknown };
}

export type DecimalResult = { ok: true; value: number | null } | { ok: false };

/** Ticket 27, "Números": vírgula ou ponto; com os dois vale o último como decimal; ponto sozinho é decimal. */
export function parseDecimal(text: string): DecimalResult {
  const cleaned = text.replace(/^R\$\s*/i, "").replace(/\s+/g, "").replace(/[−–]/g, "-");
  if (!cleaned) return { ok: true, value: null };
  if (!/^-?[\d.,]+$/.test(cleaned) || !/\d/.test(cleaned)) return { ok: false };
  const lastDot = cleaned.lastIndexOf(".");
  const lastComma = cleaned.lastIndexOf(",");
  let normalized: string;
  if (lastDot >= 0 && lastComma >= 0) {
    const decimal = lastDot > lastComma ? "." : ",";
    const thousands = decimal === "." ? "," : ".";
    if (cleaned.split(decimal).length > 2) return { ok: false };
    normalized = cleaned.split(thousands).join("").replace(decimal, ".");
  } else if (lastComma >= 0) {
    if (cleaned.split(",").length > 2) return { ok: false };
    normalized = cleaned.replace(",", ".");
  } else {
    if (cleaned.split(".").length > 2) return { ok: false };
    normalized = cleaned;
  }
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) return { ok: false };
  const value = Number(normalized);
  return Number.isFinite(value) ? { ok: true, value } : { ok: false };
}

function isoFromParts(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date.toISOString().slice(0, 10);
}

/**
 * Dia de calendário, sem fuso: dd/mm/aaaa, aaaa-mm-dd ou o número de série que o Excel grava para uma data.
 * Devolve aaaa-mm-dd ou null.
 */
export function parseCalendarDate(text: string): string | null {
  const value = text.trim();
  let match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
  if (match) return isoFromParts(Number(match[3]), Number(match[2]), Number(match[1]));
  match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (match) return isoFromParts(Number(match[1]), Number(match[2]), Number(match[3]));
  if (/^\d{5}(\.0+)?$/.test(value)) {
    const serial = Math.trunc(Number(value));
    if (serial >= 36526 && serial <= 73050) return new Date(Date.UTC(1899, 11, 30) + serial * 86_400_000).toISOString().slice(0, 10);
  }
  return null;
}

export type SituationResult = { ok: true; value: 0 | 1 | null } | { ok: false };

/** Situação vazia não muda; só "Ativo" e "Inativo" valem (ticket 27, item 10). */
export function parseSituation(text: string): SituationResult {
  const key = textKey(text);
  if (!key) return { ok: true, value: null };
  if (key === "ativo") return { ok: true, value: 1 };
  if (key === "inativo") return { ok: true, value: 0 };
  return { ok: false };
}

export const BRAZIL_STATES: readonly string[] = ["AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO"];

/** Caixa de limites aproximada do Brasil; coordenada fora dela é só aviso (ticket 27, "Valores fora do conjunto"). */
export function insideBrazil(latitude: number, longitude: number): boolean {
  return latitude >= -34 && latitude <= 6 && longitude >= -74 && longitude <= -28;
}

const FORMULA_START = /^[=+\-@\t\r]/;
const PLAIN_NUMBER = /^[+-]?\d+([.,]\d+)?$/;

/** Neutraliza injeção de fórmula na saída (CSV): texto que começa com = + - @ tab ou CR leva um apóstrofo; número puro não é alterado. */
export function neutralizeFormula(value: string): string {
  return FORMULA_START.test(value) && !PLAIN_NUMBER.test(value) ? `'${value}` : value;
}

/** Uma linha de CSV do Excel em português: separador `;`, aspas duplicadas, texto protegido contra fórmula. */
export function toCsvLine(cells: readonly string[]): string {
  return cells.map((cell) => {
    const safe = neutralizeFormula(cell);
    return /[";\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  }).join(";");
}

export function toCsv(rows: readonly (readonly string[])[]): string {
  return `﻿${rows.map(toCsvLine).join("\r\n")}\r\n`;
}

export type ImportGrid = { headers: string[]; rows: string[][] };

export type ImportRow = { line: number; cells: Readonly<Record<string, string>> };

export type GridCheck = { ok: true; grid: ImportGrid } | { ok: false; error: string };

/** Confere a forma do que o navegador enviou: o servidor não confia no limite que o cliente já aplicou. */
export function checkGridShape(headers: unknown, rows: unknown): GridCheck {
  if (!Array.isArray(headers) || !headers.length || !headers.every((header) => typeof header === "string")) return { ok: false, error: "O arquivo precisa ter uma linha de cabeçalho" };
  if (headers.length > IMPORT_LIMITS.maxColumns) return { ok: false, error: `O arquivo tem colunas demais (máximo ${IMPORT_LIMITS.maxColumns})` };
  if (!Array.isArray(rows)) return { ok: false, error: "Linhas do arquivo inválidas" };
  if (rows.length > IMPORT_LIMITS.maxRows + 1000) return { ok: false, error: `O arquivo tem linhas demais (máximo ${IMPORT_LIMITS.maxRows})` };
  const normalized: string[][] = [];
  for (let position = 0; position < rows.length; position += 1) {
    const row = rows[position];
    if (!Array.isArray(row) || row.length > IMPORT_LIMITS.maxColumns || !row.every((value) => typeof value === "string")) return { ok: false, error: `Linha ${position + 2} inválida` };
    if (row.some((value: string) => value.length > IMPORT_LIMITS.maxCellLength)) return { ok: false, error: `Linha ${position + 2} tem uma célula com mais de ${IMPORT_LIMITS.maxCellLength} caracteres` };
    normalized.push(row.map((value: string) => value.replace(/ /g, " ").trim()));
  }
  const used = normalized.filter((row) => row.some(Boolean)).length;
  if (used > IMPORT_LIMITS.maxRows) return { ok: false, error: `O arquivo tem ${used} linhas; o máximo é ${IMPORT_LIMITS.maxRows}. Divida em arquivos menores` };
  return { ok: true, grid: { headers: (headers as string[]).map((header) => header.trim()), rows: normalized } };
}

function cellsOf(keys: readonly string[], raw: readonly string[], mapping: HeaderMapping): Record<string, string> {
  const cells: Record<string, string> = {};
  for (const key of keys) cells[key] = key in mapping.index ? raw[mapping.index[key]] ?? "" : "";
  return cells;
}

/** A linha de exemplo que vem no modelo: todas as colunas lidas com o texto de exemplo, e ao menos uma com valor. */
function isExampleRow(kind: ImportKind, cells: Readonly<Record<string, string>>, mapping: HeaderMapping): boolean {
  const example = exampleCells(kind);
  const present = IMPORT_SPECS[kind].columns.filter((column) => column.key in mapping.index);
  return present.some((column) => cells[column.key] !== "") && present.every((column) => cells[column.key] === example[column.key]);
}

/** Linhas com conteúdo, com o número da linha da planilha (cabeçalho = 1) e as células pelas chaves das colunas. A linha de exemplo do modelo fica de fora. */
export function extractRows(kind: ImportKind, grid: ImportGrid, mapping: HeaderMapping): ImportRow[] {
  const keys = IMPORT_SPECS[kind].columns.map((column) => column.key);
  const rows: ImportRow[] = [];
  grid.rows.forEach((raw, position) => {
    if (!raw.some(Boolean)) return;
    const cells = cellsOf(keys, raw, mapping);
    if (isExampleRow(kind, cells, mapping)) return;
    rows.push({ line: position + 2, cells });
  });
  return rows;
}

/** Números das linhas (cabeçalho = 1) que são a linha de exemplo do modelo e foram ignoradas. */
export function exampleRowLines(kind: ImportKind, grid: ImportGrid, mapping: HeaderMapping): number[] {
  const keys = IMPORT_SPECS[kind].columns.map((column) => column.key);
  const lines: number[] = [];
  grid.rows.forEach((raw, position) => {
    if (raw.some(Boolean) && isExampleRow(kind, cellsOf(keys, raw, mapping), mapping)) lines.push(position + 2);
  });
  return lines;
}
