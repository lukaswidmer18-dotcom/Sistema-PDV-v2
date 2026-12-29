/**
 * Exportações em Excel e CSV (spec pendencias-e-paineis, ticket 08): o que o servidor e a tela combinam.
 * O servidor decide quais linhas e campos o perfil pode levar e registra o pedido; o arquivo nasce no navegador.
 */

export const EXPORT_REPORTS = ["visits", "boxes", "validity", "stockouts", "prices", "overdue", "performance", "score_pdvs", "score_regions", "performance_regions", "overdue_classes", "users", "pdvs", "products", "regions", "justifications", "review", "pending"] as const;
export type ExportReport = (typeof EXPORT_REPORTS)[number];
export const EXPORT_FORMATS = ["xlsx", "csv"] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

/**
 * Teto de linhas por arquivo; acima dele o servidor recusa e pede um período menor. O navegador montou 42 mil linhas sem
 * problema; o teto fica abaixo porque o servidor não foi medido nesse volume (teste de carga no ticket 08).
 */
export const EXPORT_MAX_ROWS = 20_000;

export const REPORT_LABELS: Record<ExportReport, string> = {
  visits: "Visitas", boxes: "Caixas abertas", validity: "Validade", stockouts: "Ruptura", prices: "Preço", overdue: "PDVs em atraso",
  performance: "Desempenho", score_pdvs: "Nota por PDV", score_regions: "Nota por Região", performance_regions: "Desempenho por Região", overdue_classes: "Atraso por Classe",
  users: "Usuários", pdvs: "PDVs", products: "Produtos", regions: "Regiões", justifications: "Justificativas", review: "Revisão", pending: "Pendências",
};

/** A Diretoria só leva agregados, das telas dela; os demais relatórios são do Admin e do Supervisor. */
export const DIRECTORATE_REPORTS: readonly ExportReport[] = ["performance_regions", "overdue_classes"];

/** Cadastros: telas que só o Admin abre. */
export const ADMIN_REPORTS: readonly ExportReport[] = ["users", "pdvs", "products", "regions"];

export type ExportValue = string | number | boolean | null;
export type ExportRow = Readonly<Record<string, ExportValue>>;

export type ExportPayload = {
  report: ExportReport;
  generatedAt: string;
  /** Pares "nome do filtro, valor", já em português, para a aba "Filtros" e para o registro. */
  filters: ReadonlyArray<readonly [string, string]>;
  rows: ReadonlyArray<ExportRow>;
  /** Colunas dos relatórios de Conteúdo, que mudam com a visão e os campos da Empresa. A de Visitas é fixa. */
  columns?: ReadonlyArray<{ readonly key: string; readonly label: string }>;
};

export const isExportReport = (value: unknown): value is ExportReport => (EXPORT_REPORTS as readonly unknown[]).includes(value);
export const isExportFormat = (value: unknown): value is ExportFormat => (EXPORT_FORMATS as readonly unknown[]).includes(value);
