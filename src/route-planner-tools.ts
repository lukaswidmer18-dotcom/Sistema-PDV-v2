/**
 * Ferramentas da conversa do Planejador (ficha 05): as leituras das fichas 01 a 04, 08 e 09, todas só de leitura e presas à Empresa da sessão.
 *
 * O modelo vê códigos (PROMOTOR_n, PDV_n) no lugar de nomes, nunca vê coordenada nem id, e recebe dinheiro e datas já formatados para não calcular nem converter.
 * ADR 0007: uma pergunta lê no máximo um Promotor, para o agente não comparar nem ordenar Promotores por km ou custo.
 */
import type { Aliases } from "./agent-aliases";
import { loadPromoterTransport, transportLabel, FUEL_LABELS, type PromoterTransport } from "./promoter-transport";
import { formatFuelPrice, formatKmPerLiter } from "./route-cost-settings";
import { loadOrderSuggestion, loadRouteAnalysis } from "./route-planner-analysis-service";
import type { DistanceProvider, FuelEstimate } from "./route-planner-analysis";
import { validateSummaryPeriod } from "./route-planner-summary";
import { loadPlannerSummary, loadPromoterRoutes, SummaryTooLargeError } from "./route-planner-summary-service";
import type { ModelTool } from "./workers-ai-model";

export const MAX_LIST_DAYS = 31;

export type ToolContext = {
  db: D1Database; companyId: string; aliases: Aliases; promoterNames: ReadonlyMap<string, string>; provider: DistanceProvider; now: Date;
  /** Código do Promotor de quem a conversa está falando: nenhum outro pode ser lido nesta pergunta. */
  focus?: string | null;
};
/** De onde saiu um número, para o Admin conferir. Montado pelo sistema, nunca pelo modelo. */
export type ToolSource = { tool: string; label: string; source: string; calculatedAt: string };
export type ToolOutcome = { result: Record<string, unknown>; source: ToolSource | null };

class ToolError extends Error {}

const text = (description: string) => ({ type: "string", description });
const schema = (properties: Record<string, unknown>, required: string[]) => ({ type: "object", properties, required, additionalProperties: false });
const PROMOTER = text("Código do Promotor, como PROMOTOR_1");
const DATE = (description: string) => text(`${description}, no formato aaaa-mm-dd`);

export const ROUTE_PLANNER_TOOLS: readonly ModelTool[] = [
  {
    name: "listar_rotas_do_promotor",
    description: `Lista as Rotas de um Promotor em um período de até ${MAX_LIST_DAYS} dias, com data, paradas, km e custo de cada uma.`,
    parameters: schema({ promotor: PROMOTER, de: DATE("Data inicial"), ate: DATE("Data final") }, ["promotor", "de", "ate"]),
  },
  {
    name: "analisar_rota",
    description: "Analisa a Rota de um Promotor em uma data: ordem das paradas, km por trecho, custo, paradas sem coordenada e fora do caminho.",
    parameters: schema({ promotor: PROMOTER, data: DATE("Data da Rota") }, ["promotor", "data"]),
  },
  {
    name: "sugerir_ordem",
    description: "Sugere uma ordem de paradas mais curta para a Rota de um Promotor em uma data. Só sugere; não altera a Rota.",
    parameters: schema({ promotor: PROMOTER, data: DATE("Data da Rota") }, ["promotor", "data"]),
  },
  {
    name: "resumo_do_periodo",
    description: "Resumo de um período de até 92 dias: Rotas, km, custo, Visitas completas, distribuição por Classe, PDVs de Classe C visitados antes do prazo e completude dos dados.",
    parameters: schema({ de: DATE("Data inicial"), ate: DATE("Data final"), promotor: PROMOTER, regiao: text("Nome da Região") }, ["de", "ate"]),
  },
  {
    name: "transporte_do_promotor",
    description: "Como um Promotor se desloca: meio de transporte, consumo, preço do combustível ou valor da passagem.",
    parameters: schema({ promotor: PROMOTER }, ["promotor"]),
  },
];

const brDate = (date: string) => date.split("-").reverse().join("/");
const money = (cents: number) => formatFuelPrice(cents);
const fuelText = (fuel: FuelEstimate | null) => (fuel ? { litros: (fuel.millilitres / 1000).toFixed(1).replace(".", ","), custo: money(fuel.costCents) } : null);
const fareText = (fare: { legs: number; costCents: number } | null) => (fare ? { passagens: fare.legs, custo: money(fare.costCents) } : null);

function transportText(transport: PromoterTransport | null) {
  if (!transport) return { meio: "Não cadastrado" };
  if (transport.mode === "carro" || transport.mode === "moto") {
    return { meio: transportLabel(transport.mode), combustivel: FUEL_LABELS[transport.fuelType], consumo: formatKmPerLiter(transport.kmPerLiterTenths), precoDoLitro: money(transport.fuelPriceCents) };
  }
  if (transport.mode === "transporte_publico") return { meio: transportLabel(transport.mode), passagem: money(transport.fareCents) };
  return { meio: transportLabel(transport.mode) };
}

/** Os resultados saem em DD/MM/AAAA e o modelo copia a data de volta: os dois formatos valem. */
const isoDate = (value: unknown) => (typeof value === "string" ? value.replace(/^(\d{2})\/(\d{2})\/(\d{4})$/, "$3-$2-$1") : undefined);

function readDate(value: unknown): string {
  const date = isoDate(value);
  if (date === undefined || !validateSummaryPeriod(date, date).ok) throw new ToolError("Data inválida: use aaaa-mm-dd");
  return date;
}

function readPeriod(from: unknown, to: unknown) {
  const check = validateSummaryPeriod(isoDate(from), isoDate(to));
  if (!check.ok) throw new ToolError(check.error);
  return { from: check.from, to: check.to };
}

type Args = Record<string, unknown>;
type Run = (args: Args) => Promise<{ result: Record<string, unknown>; label: string; source: string }>;

/** Promotor único por pergunta (ADR 0007). */
function promoterReader(context: ToolContext) {
  let seen: string | null = context.aliases.promoterId(context.focus);
  return (code: unknown) => {
    if (typeof code === "string" && code.includes("AMBIGUO")) throw new ToolError("Esse nome serve a mais de um Promotor: peça o nome completo ao Admin.");
    const id = context.aliases.promoterId(code);
    if (!id) throw new ToolError("Promotor não encontrado. Use o código que aparece na pergunta; se não houver, peça o nome completo ao Admin.");
    if (seen && seen !== id) throw new ToolError("Uma pergunta só lê um Promotor: o sistema não compara nem ordena Promotores.");
    seen = id;
    return { id, code: context.aliases.promoterCode(id), name: context.promoterNames.get(id) ?? "Promotor" };
  };
}
type ReadPromoter = ReturnType<typeof promoterReader>;

async function findRouteId(context: ToolContext, promoterId: string, date: string): Promise<string> {
  const row = await context.db.prepare("SELECT id FROM routes WHERE company_id=?1 AND promoter_id=?2 AND route_date=?3 AND deleted_at IS NULL LIMIT 1")
    .bind(context.companyId, promoterId, date).first<{ id: string }>();
  if (!row) throw new ToolError("Não há Rota desse Promotor nessa data.");
  return row.id;
}

const listRoutes = (context: ToolContext, readPromoter: ReadPromoter): Run => async (args) => {
  const promoter = readPromoter(args.promotor);
  const period = readPeriod(args.de, args.ate);
  if (Date.parse(period.to) - Date.parse(period.from) >= MAX_LIST_DAYS * 86_400_000) throw new ToolError(`A lista vai até ${MAX_LIST_DAYS} dias; para mais tempo, use o resumo.`);
  const routes = await loadPromoterRoutes(context.db, context.companyId, promoter.id, period, context.provider, context.now);
  return {
    label: `Rotas de ${promoter.name} de ${brDate(period.from)} a ${brDate(period.to)}`,
    source: context.provider.source,
    result: {
      promotor: promoter.code,
      rotas: routes.map((route) => ({
        data: brDate(route.routeDate), situacao: route.closed ? "fechada" : "planejada", paradas: route.stops, km: route.km,
        paradasSemCoordenada: route.missingStops, combustivel: fuelText(route.fuel), passagem: fareText(route.fare), avisoCusto: route.costNotice,
      })),
    },
  };
};

const analyzeRoute = (context: ToolContext, readPromoter: ReadPromoter): Run => async (args) => {
  const promoter = readPromoter(args.promotor);
  const date = readDate(args.data);
  const routeId = await findRouteId(context, promoter.id, date);
  const analysis = await loadRouteAnalysis(context.db, context.companyId, routeId, context.provider, context.now);
  if (!analysis) throw new ToolError("Não há Rota desse Promotor nessa data.");
  const pdv = (item: { pdvId: string }) => context.aliases.pdvCode(item.pdvId);
  return {
    label: `Rota de ${promoter.name} em ${brDate(date)}`,
    source: analysis.source,
    result: {
      promotor: promoter.code,
      data: brDate(date),
      paradas: analysis.stops.map(pdv),
      kmTotal: analysis.totalKm,
      trechos: analysis.legs.map((leg) => ({ de: context.aliases.pdvCode(leg.fromPdvId), para: context.aliases.pdvCode(leg.toPdvId), km: leg.km })),
      semCoordenada: analysis.missing.map(pdv),
      motivoSemKm: analysis.reason,
      foraDoCaminho: analysis.outOfWay.map((item) => ({ pdv: pdv(item), desvioKm: item.detourKm })),
      transporte: analysis.transport.label ?? "Não cadastrado",
      combustivel: fuelText(analysis.fuel),
      passagem: fareText(analysis.fare),
      avisoCusto: analysis.costNotice,
    },
  };
};

const suggestOrder = (context: ToolContext, readPromoter: ReadPromoter): Run => async (args) => {
  const promoter = readPromoter(args.promotor);
  const date = readDate(args.data);
  const routeId = await findRouteId(context, promoter.id, date);
  const order = await loadOrderSuggestion(context.db, context.companyId, routeId, context.provider, context.now);
  if (!order) throw new ToolError("Não há Rota desse Promotor nessa data.");
  const codes = (items: ReadonlyArray<{ pdvId: string }>) => items.map((item) => context.aliases.pdvCode(item.pdvId));
  return {
    label: `Ordem sugerida para a Rota de ${promoter.name} em ${brDate(date)}`,
    source: order.source,
    result: {
      promotor: promoter.code, data: brDate(date), temSugestao: order.suggested, motivo: order.reason,
      atual: { ordem: codes(order.current.order), km: order.current.km },
      sugerida: { ordem: codes(order.proposed.order), km: order.proposed.km },
      kmEconomizados: order.savedKm, podeAplicar: order.canApply, motivoNaoAplicar: order.applyBlockedReason,
      aviso: "Nada foi aplicado na Rota. Diga isso na resposta: quem aplica é o Admin, na pergunta pronta “Analisar uma Rota” do Planejador.",
    },
  };
};

async function findRegion(context: ToolContext, name: unknown): Promise<{ id: string; name: string } | null> {
  if (name === undefined || name === null || name === "") return null;
  const wanted = String(name).trim().toLocaleLowerCase("pt-BR");
  const regions = await context.db.prepare("SELECT id,name FROM regions WHERE company_id=?1").bind(context.companyId).all<{ id: string; name: string }>();
  const found = regions.results.find((region) => region.name.toLocaleLowerCase("pt-BR") === wanted);
  if (!found) throw new ToolError(`Região não encontrada. Regiões: ${regions.results.map((region) => region.name).join(", ")}`);
  return found;
}

type Summary = Awaited<ReturnType<typeof loadPlannerSummary>>;

function summaryText(context: ToolContext, summary: Summary) {
  const totals = (part: Summary["planned"]) => ({
    rotas: part.routes, km: part.km, combustivel: fuelText(part.fuel), passagem: fareText(part.fare), paradasSemCoordenada: part.missingStops,
  });
  const classC = summary.classCAboveFrequency;
  return {
    fechadas: { ...totals(summary.closed), visitasCompletas: summary.closed.completedVisits, kmPorVisitaCompleta: summary.closed.kmPerCompletedVisit, porClasse: summary.closed.byClass },
    planejadas: totals(summary.planned),
    avisoCusto: summary.costNotice,
    classeCAntesDoPrazo: {
      intervaloDias: classC.limitDays, totalPdvs: classC.totalPdvs, totalVisitas: classC.totalOccurrences,
      pdvs: classC.items.slice(0, 10).map((item) => ({ pdv: context.aliases.pdvCode(item.pdvId), vezes: item.count })),
    },
    completude: { percentual: summary.completeness.percent, falta: summary.completeness.missing },
    retorno: summary.returnBasis,
  };
}

const summarize = (context: ToolContext, readPromoter: ReadPromoter): Run => async (args) => {
  const period = readPeriod(args.de, args.ate);
  const promoter = args.promotor ? readPromoter(args.promotor) : null;
  const region = await findRegion(context, args.regiao);
  const filters = { regionId: region?.id ?? null, promoterId: promoter?.id ?? null };
  const summary = await loadPlannerSummary(context.db, context.companyId, period, filters, context.provider, context.now);
  const scope = `${promoter ? ` de ${promoter.name}` : ""}${region ? ` na Região ${region.name}` : ""}`;
  return {
    label: `Resumo${scope} de ${brDate(period.from)} a ${brDate(period.to)}`,
    source: summary.source,
    result: { periodo: { de: brDate(period.from), ate: brDate(period.to) }, ...(promoter ? { promotor: promoter.code } : {}), ...summaryText(context, summary) },
  };
};

const readTransport = (context: ToolContext, readPromoter: ReadPromoter): Run => async (args) => {
  const promoter = readPromoter(args.promotor);
  const { transport } = await loadPromoterTransport(context.db, context.companyId, promoter.id);
  return { label: `Transporte de ${promoter.name}`, source: "cadastro", result: { promotor: promoter.code, transporte: transportText(transport) } };
};

const BUILDERS: Record<string, (context: ToolContext, readPromoter: ReadPromoter) => Run> = {
  listar_rotas_do_promotor: listRoutes,
  analisar_rota: analyzeRoute,
  sugerir_ordem: suggestOrder,
  resumo_do_periodo: summarize,
  transporte_do_promotor: readTransport,
};

export function parseToolArguments(raw: string): Args | null {
  try {
    const value: unknown = JSON.parse(raw || "{}");
    return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Args : null;
  } catch { return null; }
}

/** Uma caixa de ferramentas por pergunta. Erro de uso volta como `erro` para o modelo; falha do sistema sobe. */
export function createToolbox(context: ToolContext) {
  const readPromoter = promoterReader(context);
  return async function runTool(name: string, rawArguments: string): Promise<ToolOutcome> {
    const fail = (erro: string): ToolOutcome => ({ result: { erro }, source: null });
    if (!Object.hasOwn(BUILDERS, name)) return fail("Essa ferramenta não existe. Use só as ferramentas declaradas.");
    const args = parseToolArguments(rawArguments);
    if (!args) return fail("Argumentos inválidos: envie um objeto JSON.");
    try {
      const { result, label, source } = await BUILDERS[name](context, readPromoter)(args);
      return { result: { ...result, fonte: source }, source: { tool: name, label, source, calculatedAt: context.now.toISOString() } };
    } catch (error) {
      if (error instanceof ToolError || error instanceof SummaryTooLargeError) return fail(error.message);
      throw error;
    }
  };
}
