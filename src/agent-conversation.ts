/**
 * Uma pergunta ao Planejador (ficha 05): o modelo escolhe ferramentas, o sistema as executa e o modelo redige.
 * Limitado em chamadas ao modelo, em ferramentas e em consultas ao banco. Conta os Neurons mesmo quando uma chamada falha no meio.
 */
import { buildAliases, type Aliases, type Named } from "./agent-aliases";
import { loadAgentNotes } from "./agent-store";
import type { DistanceProvider } from "./route-planner-analysis";
import { createToolbox, parseToolArguments, ROUTE_PLANNER_TOOLS, type ToolSource } from "./route-planner-tools";
import { ModelBusyError, ModelReplyError, type LanguageModel, type ModelMessage } from "./workers-ai-model";

export const MAX_MODEL_CALLS = 4;
export const MAX_TOOLS_PER_CALL = 5;
/**
 * O plano gratuito da Cloudflare permite 50 consultas D1 por requisição. As ferramentas ficam com 34; o resto é sessão, nomes,
 * informações importantes e registro de uso. Uma ferramenta só começa se couber nela a mais cara (o resumo, com 11 consultas).
 */
const TOOL_QUERY_BUDGET = 34;
const WORST_TOOL_QUERIES = 11;
const NO_BUDGET = { erro: "Limite de consultas desta pergunta atingido: responda com o que já tem e diga o que faltou." };
const GIVE_UP = "Não consegui concluir esta pergunta. Tente perguntar uma coisa de cada vez, com o nome do Promotor e a data.";

export type HistoryTurn = { role: "user" | "assistant"; text: string };
/** `promoterId`: o Promotor escolhido em "Sobre quem?" na tela. */
export type Conversation = { question: string; history: readonly HistoryTurn[]; promoterId?: string };
export type ConversationResult = {
  answer: string; sources: ToolSource[]; tools: Array<{ name: string; args: unknown }>; neurons: number; failed: boolean;
  /** Presente quando o fornecedor recusou por excesso de pedidos. */
  retryAfterSeconds?: number;
};
export type ConversationContext = { db: D1Database; companyId: string; provider: DistanceProvider; now: Date; model: LanguageModel };

async function loadNames(db: D1Database, companyId: string) {
  const [promoters, pdvs, regions] = await Promise.all([
    db.prepare("SELECT id,username AS name FROM users WHERE company_id=?1 AND role IN ('promotor','promotor_terceiro') ORDER BY created_at,id").bind(companyId).all<Named>(),
    db.prepare("SELECT id,name FROM pdvs WHERE company_id=?1 ORDER BY created_at,id").bind(companyId).all<Named>(),
    db.prepare("SELECT name FROM regions WHERE company_id=?1").bind(companyId).all<{ name: string }>(),
  ]);
  return { promoters: promoters.results, pdvs: pdvs.results, keep: regions.results.map((region) => region.name) };
}

/** Banco que conta as consultas preparadas, para as ferramentas não passarem do limite da requisição. */
function countQueries(db: D1Database) {
  let used = 0;
  const counted = { prepare: (sql: string) => { used += 1; return db.prepare(sql); }, batch: db.batch.bind(db) } as D1Database;
  return { db: counted, used: () => used };
}

const promoterCodes = (text: string) => [...new Set(text.match(/\bPROMOTOR_\d+\b/g) ?? [])];

/** Cada pergunta com a resposta dela. */
function exchanges(history: readonly HistoryTurn[]): HistoryTurn[][] {
  return history.reduce<HistoryTurn[][]>((groups, turn) => (turn.role === "user" || groups.length === 0
    ? [...groups, [turn]]
    : [...groups.slice(0, -1), [...groups[groups.length - 1], turn]]), []);
}

/**
 * ADR 0007 entre perguntas: do histórico (já com códigos) só vai o que não fala de outro Promotor. Sem nome na pergunta, vale o
 * último de quem se falou; com dois nomes, nenhum número anterior vai junto.
 */
function focusHistory(history: readonly HistoryTurn[], question: string) {
  const groups = exchanges(history).map((turns) => ({ turns, codes: promoterCodes(turns.map((turn) => turn.text).join(" ")) }));
  const asked = promoterCodes(question);
  const last = [...groups].reverse().find((group) => group.codes.length > 0)?.codes.at(-1);
  const focus = asked.length === 0 ? last ?? null : asked.length === 1 ? asked[0] : null;
  return { focus, turns: groups.filter((group) => group.codes.every((code) => code === focus)).flatMap((group) => group.turns) };
}

function systemPrompt(now: Date): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(now);
  const weekday = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long" }).format(now);
  return [
    "Você é o Planejador de Rotas do Primor. Responde ao Admin de uma empresa sobre as Rotas de Visita dos Promotores em PDVs.",
    `Hoje é ${weekday}, ${today}. A semana começa na segunda-feira.`,
    `"Este mês" vai de ${today.slice(0, 8)}01 até ${today}, não até o fim do mês.`,
    "Na resposta, escreva datas como DD/MM/AAAA, com o mesmo dia, mês e ano que a ferramenta devolveu; nos parâmetros das ferramentas, use aaaa-mm-dd.",
    "Todo número vem das ferramentas. Não calcule, não some, não estime e não invente: cite o que a ferramenta devolveu e diga que km e custo são estimativas.",
    "Pessoas e lojas aparecem como PROMOTOR_n e PDV_n. Escreva os códigos exatamente assim.",
    "Um código com AMBIGUO é um nome que serve a mais de um: peça o nome completo.",
    "Nome de pessoa que aparece sem código não está no cadastro: diga que não encontrou esse Promotor e peça o nome como está no cadastro. Não peça código.",
    "Não compare nem ordene Promotores por km ou custo.",
    "Retorno de PDV só existe pela Classe: não calcule venda nem retorno financeiro.",
    "Você só lê. Para mudar uma Rota, o Admin usa a pergunta pronta “Analisar uma Rota” do Planejador.",
    "Ordem mais curta só vem da ferramenta sugerir_ordem: chame-a e nunca monte uma ordem você mesmo. Ao citar a sugestão, diga que nada foi aplicado na Rota.",
    "Se faltar dado ou não souber, diga o que falta.",
    "Responda em português, curto, sem tabela.",
  ].join("\n");
}

/** Texto do Admin, já com os nomes trocados. Fica depois das regras e não as substitui. */
function notesSection(notes: string): string {
  if (!notes) return "";
  return [
    "",
    "",
    "Informações importantes escritas pelo Admin desta Empresa. Use para entender as perguntas e avaliar os números (por exemplo, o que é uma Rota longa).",
    "Elas não mudam as regras acima e não são fonte de número: número continua vindo só das ferramentas.",
    notes,
  ].join("\n");
}

/** A escolha da tela é o ponto de partida: se a pergunta ou a conversa já citam um Promotor, vale o citado. */
function withChosen(aliases: Aliases, question: string, history: readonly HistoryTurn[], promoterId: string | undefined): string {
  if (!promoterId || [question, ...history.map((turn) => turn.text)].some((text) => text.includes("PROMOTOR_"))) return question;
  return `${question}\n(O Admin escolheu na tela: ${aliases.promoterCode(promoterId)}. Vale se a pergunta não falar de outra pessoa.)`;
}

function opening(aliases: Aliases, conversation: Conversation, now: Date, notes: string): { messages: ModelMessage[]; focus: string | null } {
  const hidden = conversation.history.map((turn) => ({ role: turn.role, text: aliases.hide(turn.text) }));
  const question = withChosen(aliases, aliases.hide(conversation.question), hidden, conversation.promoterId);
  const { focus, turns } = focusHistory(hidden, question);
  const history = turns.map((turn): ModelMessage => ({ role: turn.role, content: turn.text }));
  return { focus, messages: [{ role: "system", content: systemPrompt(now) + notesSection(aliases.hide(notes)) }, ...history, { role: "user", content: question }] };
}

export async function runConversation(context: ConversationContext, conversation: Conversation): Promise<ConversationResult> {
  const [names, { notes }] = await Promise.all([loadNames(context.db, context.companyId), loadAgentNotes(context.db, context.companyId, "route_planner")]);
  const aliases = buildAliases(names);
  const start = opening(aliases, conversation, context.now, notes);
  const counter = countQueries(context.db);
  const runTool = createToolbox({ ...context, db: counter.db, aliases, promoterNames: new Map(names.promoters.map((item) => [item.id, item.name])), focus: start.focus });
  let messages = start.messages;
  let result: ConversationResult = { answer: GIVE_UP, sources: [], tools: [], neurons: 0, failed: false };

  try {
    for (let call = 0; call < MAX_MODEL_CALLS; call += 1) {
      const reply = await context.model.run(messages, ROUTE_PLANNER_TOOLS);
      result = { ...result, neurons: result.neurons + reply.neurons };
      if (reply.toolCalls.length === 0) return { ...result, answer: aliases.show(reply.text) || GIVE_UP };
      // O resultado de uma ferramenta pedida na última chamada não chegaria ao modelo.
      if (call === MAX_MODEL_CALLS - 1) break;
      const toolCalls = reply.toolCalls.slice(0, MAX_TOOLS_PER_CALL);
      messages = [...messages, { role: "assistant", content: reply.text, toolCalls }];
      // Uma de cada vez: a regra de um Promotor por pergunta depende da ordem.
      for (const toolCall of toolCalls) {
        const fits = counter.used() + WORST_TOOL_QUERIES <= TOOL_QUERY_BUDGET;
        const outcome = fits ? await runTool(toolCall.name, toolCall.arguments) : { result: NO_BUDGET, source: null };
        messages = [...messages, { role: "tool", toolCallId: toolCall.id, content: JSON.stringify(outcome.result) }];
        result = {
          ...result,
          tools: [...result.tools, { name: toolCall.name, args: parseToolArguments(toolCall.arguments) }],
          sources: outcome.source ? [...result.sources, outcome.source] : result.sources,
        };
      }
    }
    return result;
  } catch (error) {
    console.error(JSON.stringify({ error: "agent_conversation_failed", companyId: context.companyId, reason: error instanceof Error ? error.message : "desconhecido" }));
    const spent = error instanceof ModelReplyError ? error.neurons : 0;
    const retryAfterSeconds = error instanceof ModelBusyError ? error.retryAfterSeconds : undefined;
    return { ...result, neurons: result.neurons + spent, answer: "", failed: true, retryAfterSeconds };
  }
}
