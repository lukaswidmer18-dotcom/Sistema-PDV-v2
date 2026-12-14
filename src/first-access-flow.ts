/**
 * Lógica pura do primeiro acesso em etapas do app (spec acesso-e-termo, ticket 04): qual tela abrir a partir do estado
 * (senha provisória, Termo pendente, Aparelho, avisos, só envio), o "Passo n de N" e o progresso guardado no aparelho
 * para retomar depois de fechar o app. Sem React e sem rede, para testar sem navegador.
 *
 * Sequência (Promotor): Entrar, Criar senha, Termo de ciência, Aparelho, Ativar avisos; depois "Baixando sua Rota".
 * O Supervisor usa a mesma sequência sem o Termo (só o Promotor tem posição lida) e sem o passo de Aparelho.
 */
import type { DeviceState, Role, User } from "./app-types";
import type { ConsentState } from "./consent-term-domain";
import type { StorageLike } from "./promoter-drafts";

export type FirstAccessStep = "password" | "term" | "device" | "notices";

export type FirstAccessProgress = {
  /** O Aparelho foi vinculado na troca da senha deste primeiro acesso; só então o passo de Aparelho aparece. */
  needsDevice: boolean;
  deviceDone: boolean;
  /** O Promotor viu que a Empresa ainda não publicou o Termo e seguiu: a Jornada continua fechada, o servidor decide. */
  termSeen: boolean;
  noticesDone: boolean;
  /** A Rota do dia chegou e o app abriu: a sequência não volta. */
  finished: boolean;
};

export type EntryDecision =
  | { screen: "app" }
  | { screen: "checking" }
  | { screen: "sync_only"; until: string }
  | { screen: "first_access"; step: FirstAccessStep; label: string; position: number; total: number }
  | { screen: "route_download" };

const PROMOTER_ROLES: readonly Role[] = ["promotor", "promotor_terceiro"];
export const roleHasFirstAccess = (role: Role): boolean => PROMOTER_ROLES.includes(role) || role === "supervisor";
const roleNeedsTerm = (role: Role): boolean => PROMOTER_ROLES.includes(role);
const roleDownloadsRoute = (role: Role): boolean => PROMOTER_ROLES.includes(role);

export const NEEDS_NETWORK_MESSAGE = "Sem conexão. Entrar pela primeira vez e conferir a Liberação do Aparelho precisam de internet. Conecte-se e tente de novo.";

/** Textos fixos da tela "aguardando liberação" (ticket 04, spec acesso-e-termo). */
export const WAITING_RELEASE_TEXT = {
  title: "Aguardando liberação",
  intro: "Este Aparelho ainda não está liberado para o seu usuário. O pedido já foi enviado ao seu Admin.",
  codeHelp: "Diga este código ao Admin para ele achar o seu pedido.",
  newDevice: "Reinstalar o app, limpar os dados ou trocar de navegador conta como Aparelho novo e precisa de nova Liberação.",
  queue: "Seus registros não se apagam: a fila de envio fica pausada e segue quando o Aparelho for liberado.",
  stillWaiting: "Ainda aguardando a liberação. Peça ao Admin e tente de novo.",
} as const;

export type ReleaseWait = { deviceCode: string | null };

/** A recusa do login é "Aparelho não liberado"? Devolve o código de conferência do pedido; qualquer outro erro devolve `null`. */
export function releaseWaitFrom(error: { code: string | null; payload: Record<string, unknown> | null } | null | undefined): ReleaseWait | null {
  if (!error || error.code !== "device_not_authorized") return null;
  const code = error.payload?.deviceCode;
  return { deviceCode: typeof code === "string" && /^[0-9A-F]{6}$/i.test(code) ? code.toUpperCase() : null };
}

/** Código em dois grupos de 3, mais fácil de ler por telefone: "A1B 2C3". */
export function groupDeviceCode(code: string): string {
  return code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code;
}

export const progressKey = (userId: string): string => `primor:first-access:v1:${userId}`;

const flag = (value: unknown): boolean => value === true;

export function loadProgress(storage: StorageLike, userId: string): FirstAccessProgress | null {
  try {
    const raw = storage.getItem(progressKey(userId));
    const value: unknown = raw ? JSON.parse(raw) : null;
    if (typeof value !== "object" || value === null) return null;
    const record = value as Record<string, unknown>;
    return { needsDevice: flag(record.needsDevice), deviceDone: flag(record.deviceDone), termSeen: flag(record.termSeen), noticesDone: flag(record.noticesDone), finished: flag(record.finished) };
  } catch {
    return null;
  }
}

export function saveProgress(storage: StorageLike, userId: string, progress: FirstAccessProgress): boolean {
  try { storage.setItem(progressKey(userId), JSON.stringify(progress)); return true; } catch { return false; }
}

/**
 * Começa (ou recomeça, depois de uma redefinição de senha) o primeiro acesso quando a tela "Criar senha" abre.
 * O que a pessoa já respondeu sobre os avisos não volta a ser perguntado.
 */
export function startProgress(previous: FirstAccessProgress | null, user: Pick<User, "role" | "deviceState">): FirstAccessProgress {
  return { needsDevice: user.deviceState === "pending_bind", deviceDone: false, termSeen: false, noticesDone: previous?.noticesDone ?? false, finished: false };
}

export function markDone(progress: FirstAccessProgress, step: FirstAccessStep | "route"): FirstAccessProgress {
  if (step === "device") return { ...progress, deviceDone: true };
  if (step === "term") return { ...progress, termSeen: true };
  if (step === "notices") return { ...progress, noticesDone: true };
  if (step === "route") return { ...progress, finished: true };
  return progress;
}

/** Etapas visíveis para este usuário, na ordem. "Entrar" é o passo 1 e já passou quando a sequência abre. */
export function visibleSteps(role: Role, progress: Pick<FirstAccessProgress, "needsDevice" | "noticesDone"> | null): FirstAccessStep[] {
  const steps: FirstAccessStep[] = ["password"];
  if (roleNeedsTerm(role)) steps.push("term");
  if (progress?.needsDevice) steps.push("device");
  if (!progress?.noticesDone) steps.push("notices");
  return steps;
}

/** Posição do passo e total, contando "Entrar" como o passo 1: a tela mostra "Passo n de N". */
export function stepPosition(role: Role, progress: Pick<FirstAccessProgress, "needsDevice" | "noticesDone"> | null, step: FirstAccessStep): { position: number; total: number } {
  const steps = visibleSteps(role, progress);
  const index = steps.indexOf(step);
  return { position: (index < 0 ? 0 : index) + 2, total: steps.length + 1 };
}

export function stepLabel(role: Role, progress: Pick<FirstAccessProgress, "needsDevice" | "noticesDone"> | null, step: FirstAccessStep): string {
  const { position, total } = stepPosition(role, progress, step);
  return `Passo ${position} de ${total}`;
}

/** Estados em que o Aparelho só envia pendências (ticket 15): vêm do login e do `/me`. */
const isSyncOnly = (state: DeviceState | undefined, until: string | undefined): until is string => state === "sync_only" && typeof until === "string" && until !== "";

/**
 * Qual tela o app abre depois de saber quem é o usuário. `consent` é `null` até a primeira leitura do Termo.
 * Quem não é Promotor nem Supervisor, ou já terminou a sequência, abre o app como antes.
 */
export function decideEntry(input: { user: Pick<User, "role" | "mustChangePassword" | "deviceState" | "syncOnlyUntil">; consent: ConsentState | null; progress: FirstAccessProgress | null }): EntryDecision {
  const { user, consent, progress } = input;
  if (isSyncOnly(user.deviceState, user.syncOnlyUntil)) return { screen: "sync_only", until: user.syncOnlyUntil };
  if (!roleHasFirstAccess(user.role)) return { screen: "app" };
  const at = (step: FirstAccessStep, from: FirstAccessProgress): EntryDecision => ({ screen: "first_access", step, label: stepLabel(user.role, from, step), ...stepPosition(user.role, from, step) });
  if (user.mustChangePassword) return at("password", progress ?? startProgress(null, user));
  if (!progress || progress.finished) return { screen: "app" };
  if (roleNeedsTerm(user.role)) {
    if (!consent) return { screen: "checking" };
    if (consent.status === "pending" || (consent.status === "missing" && !progress.termSeen)) return at("term", progress);
  }
  if (progress.needsDevice && !progress.deviceDone) return at("device", progress);
  if (!progress.noticesDone) return at("notices", progress);
  return roleDownloadsRoute(user.role) ? { screen: "route_download" } : { screen: "app" };
}
