/**
 * Troca nomes de Promotor e PDV por códigos antes de o texto ir ao modelo, e devolve os nomes na resposta (ficha 05, LGPD).
 * Puro, sem ligar para acento, caixa ou pontuação. Reconhece o nome completo; qualquer pedaço do nome de um Promotor (primeiro
 * nome, sobrenome) e pedaços de duas palavras ou mais do nome de um PDV. Pedaço que serve a mais de um vira um código
 * `_AMBIGUO_`, que não resolve para ninguém. Apelido fora do cadastro e uma palavra solta do nome de um PDV não são reconhecidos.
 * Sobrenome que também é palavra comum do trabalho ("Dias" em "a cada 15 dias") só é trocado quando vem com maiúscula.
 */
export type Named = { id: string; name: string };

export interface Aliases {
  /** Texto com os nomes trocados por PROMOTOR_n e PDV_n. */
  hide(text: string): string;
  /** Texto do modelo com os códigos de volta para os nomes. */
  show(text: string): string;
  promoterId(code: unknown): string | null;
  promoterCode(id: string): string;
  pdvCode(id: string): string;
}

const MIN_NAME_LENGTH = 3;
const PARTICLES = new Set(["de", "da", "do", "das", "dos", "e"]);
/** Sobrenomes que aparecem em minúscula como palavra comum. Lista curta de propósito: primeiro nome em minúscula continua escondido. */
const COMMON_WORDS = new Set(["branco", "campos", "dias", "luz", "monte", "paz", "porto", "serra", "vale"]);
const CODE = /\b(?:PROMOTOR|PDV)(?:_AMBIGUO)?_\d+\b/g;
/** O modelo às vezes larga o código e escreve "PDVs 2, 3 e 4". Número seguido de decimal ou unidade não é código. */
const NUMBER = String.raw`\d+(?!\d|[.,]\d|\s*(?:km|%|vezes|dias|paradas|visitas|rotas))`;
const PDV_BY_NUMBER = new RegExp(String.raw`\b(PDVs?)( +|_)(${NUMBER}(?:(?: *, *| +e +)${NUMBER})*)`, "g");

/** Só troca se todos os números da lista forem de um PDV; "PDVs 2, 3" mantém a palavra, "PDV_2, 3" vira só os nomes. */
function showPdvNumbers(text: string, names: ReadonlyMap<string, string>): string {
  return text.replace(PDV_BY_NUMBER, (match: string, word: string, separator: string, list: string) => {
    if (!list.match(/\d+/g)?.every((number) => names.has(`PDV_${number}`))) return match;
    const prefix = separator === "_" ? "" : `${word}${separator}`;
    return prefix + list.replace(/\d+/g, (number) => names.get(`PDV_${number}`) ?? number);
  });
}
const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

type Word = { value: string; start: number; end: number };
const wordsOf = (text: string): Word[] => [...text.matchAll(/[\p{L}\p{N}_]+/gu)].map((match) => ({ value: match[0], start: match.index, end: match.index + match[0].length }));

/** Texto sem acento e em minúsculas, com o índice de origem de cada posição. */
function foldWithIndex(text: string): { folded: string; origin: number[] } {
  let folded = "";
  const origin: number[] = [];
  let index = 0;
  for (const char of text) {
    for (const unit of fold(char).split("")) { folded += unit; origin.push(index); }
    index += char.length;
  }
  origin.push(text.length);
  return { folded, origin };
}

type Kind = "PROMOTOR" | "PDV";
type Candidate = { codes: Set<string>; kind: Kind; written: string };

/** Pedaços de um nome: começam e terminam fora de preposição; PDV pede duas palavras, Promotor uma de três letras ou mais. */
function fragmentsOf(name: string, kind: Kind): Array<{ key: string; written: string }> {
  const written = name.match(/[\p{L}\p{M}\p{N}_]+/gu) ?? [];
  const folded = written.map(fold);
  const found: Array<{ key: string; written: string }> = [];
  for (let from = 0; from < folded.length; from += 1) {
    for (let to = from; to < folded.length; to += 1) {
      const slice = folded.slice(from, to + 1);
      const solid = slice.filter((word) => !PARTICLES.has(word)).length;
      const short = slice.length === 1 && slice[0].length < MIN_NAME_LENGTH;
      if (PARTICLES.has(slice[0]) || PARTICLES.has(slice[slice.length - 1]) || short || solid < (kind === "PDV" ? 2 : 1)) continue;
      found.push({ key: slice.join(" "), written: written.slice(from, to + 1).join(" ") });
    }
  }
  return found;
}

const fullKey = (name: string) => wordsOf(fold(name)).map((word) => word.value).join(" ");

function addCandidate(map: Map<string, Candidate>, key: string, kind: Kind, code: string, written: string): void {
  const current = map.get(key);
  // Entre Promotor e PDV com o mesmo pedaço vale o Promotor, que é dado pessoal.
  if (!current) map.set(key, { codes: new Set([code]), kind, written });
  else if (current.kind === kind) current.codes.add(code);
}

type Coded = { code: string; kind: Kind; name: string };

/** Chave de texto para código: nome completo ganha de pedaço; pedaço de mais de um vira código ambíguo. */
function buildIndex(items: readonly Coded[], keep: ReadonlySet<string>) {
  const full = new Map<string, Candidate>();
  const parts = new Map<string, Candidate>();
  for (const item of items) {
    const key = fullKey(item.name);
    if (key.length >= MIN_NAME_LENGTH) addCandidate(full, key, item.kind, item.code, item.name);
    for (const part of fragmentsOf(item.name, item.kind)) {
      if (!keep.has(part.key)) addCandidate(parts, part.key, item.kind, item.code, part.written);
    }
  }
  const index = new Map<string, string>();
  const ambiguous = new Map<string, string>();
  for (const [key, candidate] of new Map([...parts, ...full])) {
    const [code] = candidate.codes;
    if (candidate.codes.size === 1) { index.set(key, code); continue; }
    const unknown = `${candidate.kind}_AMBIGUO_${ambiguous.size + 1}`;
    ambiguous.set(unknown, candidate.written);
    index.set(key, unknown);
  }
  return { index, ambiguous, maxWords: [...index.keys()].reduce((max, key) => Math.max(max, key.split(" ").length), 1) };
}

type Index = ReturnType<typeof buildIndex>;

/** Da esquerda para a direita, o trecho mais longo de palavras que é um nome. Olha só as palavras, não a pontuação entre elas. */
function replaceNames(text: string, { index, maxWords }: Index): string {
  const { folded, origin } = foldWithIndex(text);
  const words = wordsOf(folded);
  let result = "";
  let copied = 0;
  for (let at = 0; at < words.length;) {
    let used = 1;
    for (let size = Math.min(maxWords, words.length - at); size >= 1; size -= 1) {
      const key = words.slice(at, at + size).map((word) => word.value).join(" ");
      const code = index.get(key);
      if (!code) continue;
      const first = text[origin[words[at].start]];
      if (size === 1 && COMMON_WORDS.has(key) && first === first.toLowerCase()) continue;
      result += text.slice(copied, origin[words[at].start]) + code;
      copied = origin[words[at + size - 1].end];
      used = size;
      break;
    }
    at += used;
  }
  return result + text.slice(copied);
}

/** `keep`: textos que não são nome de ninguém (Regiões), para um sobrenome igual não os engolir. */
export function buildAliases(input: { promoters: readonly Named[]; pdvs: readonly Named[]; keep?: readonly string[] }): Aliases {
  const promoterCodes = new Map(input.promoters.map((item, index) => [item.id, `PROMOTOR_${index + 1}`]));
  const pdvCodes = new Map(input.pdvs.map((item, index) => [item.id, `PDV_${index + 1}`]));
  const coded: Coded[] = [
    ...input.promoters.map((item) => ({ code: promoterCodes.get(item.id) ?? "", kind: "PROMOTOR" as const, name: item.name.trim() })),
    ...input.pdvs.map((item) => ({ code: pdvCodes.get(item.id) ?? "", kind: "PDV" as const, name: item.name.trim() })),
  ];
  const built = buildIndex(coded, new Set((input.keep ?? []).map(fullKey)));
  const names = new Map([...built.ambiguous, ...coded.map((item) => [item.code, item.name] as const)]);
  const promoterIds = new Map([...promoterCodes].map(([id, code]) => [code, id]));
  return {
    hide: (text) => replaceNames(text, built),
    show: (text) => showPdvNumbers(text, names).replace(CODE, (code) => names.get(code) ?? code),
    promoterId: (code) => (typeof code === "string" ? promoterIds.get(code.trim().toUpperCase()) ?? null : null),
    promoterCode: (id) => promoterCodes.get(id) ?? "PROMOTOR",
    pdvCode: (id) => pdvCodes.get(id) ?? "PDV",
  };
}
