/**
 * Regra pura do vínculo do Aparelho ao usuário (tickets 15, 06 e 24; ADR 0003).
 *
 * No PWA o "Aparelho" é uma instalação: o cliente gera um UUID aleatório, guarda no armazenamento do PWA e o envia no login.
 * O servidor guarda só o SHA-256 desse UUID. Reinstalar, limpar dados ou trocar de navegador gera outro UUID e, por isso, exige Liberação.
 * Nada aqui toca banco ou rede; o armazenamento fica em `device-storage.ts` e a orquestração em `device-service.ts`.
 */

/** Perfis vinculados a um Aparelho. O ticket 15 cita também o Supervisor no app; ver docs/runbooks/vinculo-do-aparelho.md. */
export const DEVICE_BOUND_ROLES: readonly string[] = ["promotor", "promotor_terceiro"];
/** Prazo em que o Aparelho antigo ainda envia pendências depois da Liberação do novo (ticket 15, resposta 4). */
export const SYNC_GRACE_DAYS = 7;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isDeviceBoundRole(role: string): boolean {
  return DEVICE_BOUND_ROLES.includes(role);
}

/** Aceita só um UUID; qualquer outra coisa é tratada como "sem identificador". */
export function parseInstallId(value: unknown): string | null {
  return typeof value === "string" && UUID_PATTERN.test(value) ? value.toLowerCase() : null;
}

/** Código curto (6 caracteres) para conferir por telefone qual Aparelho pediu a Liberação. Derivado do hash; não revela o UUID. */
export function deviceShortCode(hash: string): string { return hash.slice(0, 6).toUpperCase(); }

/** SHA-256 em hexadecimal do identificador da instalação. O UUID em si nunca é guardado. */
export async function hashInstallId(installId: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(installId));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Rótulo curto e grosseiro do Aparelho a partir do User-Agent (sistema e navegador). Não identifica a pessoa nem o hardware:
 * serve só para o Admin reconhecer "Android · Chrome" ou "iPhone · Safari" na lista. Sem IMEI, sem modelo exato.
 */
export function describeDevice(userAgent: string | null | undefined): string {
  const agent = userAgent ?? "";
  const system = /iPhone|iPad|iPod/i.test(agent) ? "iPhone" : /Android/i.test(agent) ? "Android" : /Windows/i.test(agent) ? "Windows" : /Macintosh|Mac OS X/i.test(agent) ? "Mac" : /Linux/i.test(agent) ? "Linux" : "";
  const browser = /EdgA?\//i.test(agent) ? "Edge" : /OPR\/|Opera/i.test(agent) ? "Opera" : /SamsungBrowser/i.test(agent) ? "Samsung Internet" : /Firefox|FxiOS/i.test(agent) ? "Firefox" : /Chrome|CriOS/i.test(agent) ? "Chrome" : /Safari/i.test(agent) ? "Safari" : "";
  return [system, browser].filter(Boolean).join(" · ") || "Aparelho não identificado";
}

export type DeviceBinding = { hash: string };
export type RetiredDevice = { syncUntil: string | null };

export type DeviceLoginInput = {
  role: string;
  /** SHA-256 do identificador enviado no login; `null` se o cliente não enviou um UUID válido. */
  installHash: string | null;
  /** Vínculo ativo do usuário, se houver. */
  own: DeviceBinding | null;
  /** O Aparelho que está entrando já é o ativo de outro usuário da Empresa. */
  hashHeldByOtherUser: boolean;
  /** Registro desvinculado deste usuário com este mesmo Aparelho, se houver. */
  retired: RetiredDevice | null;
  /** O usuário já teve Aparelho vinculado e hoje não tem nenhum (desvinculado): novo Aparelho só com Liberação. */
  hadRetiredDevice?: boolean;
  /** Ainda é a senha provisória: o vínculo espera a troca da senha (ticket 15, comentário de 08/12). */
  passwordChangePending: boolean;
  /** Mesmo formato do `datetime('now')` do D1. */
  now: string;
};

export type DeviceBlockReason = "other_device" | "device_in_use" | "retired";
export type DeviceLoginDecision =
  | { kind: "allow"; bind: boolean }
  | { kind: "sync_only"; until: string }
  | { kind: "blocked"; reason: DeviceBlockReason }
  | { kind: "id_required" };

export function decideDeviceLogin(input: DeviceLoginInput): DeviceLoginDecision {
  if (!isDeviceBoundRole(input.role)) return { kind: "allow", bind: false };
  if (!input.installHash) return { kind: "id_required" };
  if (input.own?.hash === input.installHash) return { kind: "allow", bind: false };
  if (input.retired) return input.retired.syncUntil && input.retired.syncUntil > input.now ? { kind: "sync_only", until: input.retired.syncUntil } : { kind: "blocked", reason: "retired" };
  if (input.own) return { kind: "blocked", reason: "other_device" };
  if (input.hadRetiredDevice) return { kind: "blocked", reason: "retired" };
  if (input.hashHeldByOtherUser) return { kind: "blocked", reason: "device_in_use" };
  return { kind: "allow", bind: !input.passwordChangePending };
}

export const DEVICE_MESSAGES = {
  id_required: "Atualize o aplicativo e entre de novo: este acesso precisa identificar o Aparelho.",
  blocked: "Este Aparelho ainda não está liberado para o seu usuário. Enviamos o pedido de Liberação ao seu Admin; entre de novo depois que ele liberar.",
  retired: "Este Aparelho foi desvinculado do seu usuário. Enviamos o pedido de Liberação ao seu Admin; entre de novo depois que ele liberar.",
  syncOnly: "Este Aparelho foi substituído. Ele só envia os registros pendentes até",
  syncOnlyBlocked: "Este Aparelho foi substituído e só pode enviar registros pendentes.",
} as const;

/** Data de fim do prazo (D1: "AAAA-MM-DD HH:MM:SS", UTC) para mostrar ao usuário em português. */
export function formatSyncDeadline(until: string): string {
  const [date] = until.split(" ");
  const [year, month, day] = date.split("-");
  return `${day}/${month}/${year}`;
}

/**
 * Endpoints que um Aparelho substituído ainda pode chamar: só o envio de registros de Visitas que já existem. Nada novo nasce aqui.
 * Vale tudo o que a fila do aparelho pode ter guardado: formulário, resposta do Checklist, remoção do próprio registro, foto, encerramentos e o lote.
 */
const SYNC_ONLY_ROUTES: ReadonlyArray<{ method: string; pattern: RegExp }> = [
  { method: "GET", pattern: /^\/api\/me$/ },
  { method: "POST", pattern: /^\/api\/queue\/batch$/ },
  { method: "POST", pattern: /^\/api\/visits\/[^/]+\/form-records$/ },
  { method: "DELETE", pattern: /^\/api\/visits\/[^/]+\/form-records\/[^/]+$/ },
  { method: "POST", pattern: /^\/api\/visits\/[^/]+\/checklist-answers$/ },
  { method: "POST", pattern: /^\/api\/visits\/[^/]+\/photos$/ },
  { method: "POST", pattern: /^\/api\/visits\/[^/]+\/photo-records$/ },
  { method: "PUT", pattern: /^\/api\/visits\/[^/]+\/photos\/[^/]+\/bytes$/ },
  { method: "DELETE", pattern: /^\/api\/visits\/[^/]+\/photo-records\/[^/]+$/ },
  { method: "PATCH", pattern: /^\/api\/visits\/[^/]+\/finish$/ },
  { method: "PATCH", pattern: /^\/api\/visits\/[^/]+\/incomplete$/ },
];

export function isSyncOnlyRoute(method: string, path: string): boolean {
  const normalized = path.length > 1 ? path.replace(/\/+$/, "") : path;
  return SYNC_ONLY_ROUTES.some((route) => route.method === method.toUpperCase() && route.pattern.test(normalized));
}

export type SyncOnlyVerdict = { kind: "free" } | { kind: "allowed" } | { kind: "expired" } | { kind: "forbidden"; until: string };

/** `syncOnlyUntil` vem da sessão (coluna `sync_only_until`); sessão normal passa livre. */
export function syncOnlyVerdict(syncOnlyUntil: string | null | undefined, method: string, path: string, now: string): SyncOnlyVerdict {
  if (!syncOnlyUntil) return { kind: "free" };
  if (syncOnlyUntil <= now) return { kind: "expired" };
  return isSyncOnlyRoute(method, path) ? { kind: "allowed" } : { kind: "forbidden", until: syncOnlyUntil };
}
