import type { StorageLike } from "./promoter-drafts";

/** Dados mínimos do Promotor para abrir o app sem rede com a Rota salva (abertura a frio offline). */
export type RememberedPromoter = {
  id: string;
  companyId: string;
  companyName: string;
  username: string;
  email: string | null;
  role: "promotor" | "promotor_terceiro";
  mustChangePassword: false;
};

export const REMEMBERED_PROMOTER_KEY = "primor:last-promoter:v1";
const isPromoterRole = (role: unknown): role is RememberedPromoter["role"] => role === "promotor" || role === "promotor_terceiro";

export function rememberPromoter(storage: StorageLike, user: { id: string; companyId: string; companyName: string; username: string; email?: string | null; role: string }): boolean {
  if (!isPromoterRole(user.role)) return false;
  const value: RememberedPromoter = { id: user.id, companyId: user.companyId, companyName: user.companyName, username: user.username, email: user.email ?? null, role: user.role, mustChangePassword: false };
  try { storage.setItem(REMEMBERED_PROMOTER_KEY, JSON.stringify(value)); return true; } catch { return false; }
}

export function loadRememberedPromoter(storage: StorageLike): RememberedPromoter | null {
  try {
    const raw = storage.getItem(REMEMBERED_PROMOTER_KEY);
    const value: unknown = raw ? JSON.parse(raw) : null;
    if (typeof value !== "object" || value === null) return null;
    const { id, companyId, companyName, username, email, role } = value as Record<string, unknown>;
    if (typeof id !== "string" || !id || typeof companyId !== "string" || typeof companyName !== "string" || typeof username !== "string" || !isPromoterRole(role)) return null;
    return { id, companyId, companyName, username, email: typeof email === "string" ? email : null, role, mustChangePassword: false };
  } catch {
    return null;
  }
}

export function forgetPromoter(storage: StorageLike): void {
  try { storage.removeItem(REMEMBERED_PROMOTER_KEY); } catch { /* sem armazenamento: nada a esquecer */ }
}

/** O Promotor lembrado só abre offline se houver um pacote de Rota salvo e ainda válido para ele. */
export async function offlinePromoterSession(storage: StorageLike, hasValidPackage: (promoterId: string) => Promise<boolean>): Promise<RememberedPromoter | null> {
  const promoter = loadRememberedPromoter(storage);
  if (!promoter) return null;
  try { return (await hasValidPackage(promoter.id)) ? promoter : null; } catch { return null; }
}
