import type { StorageLike } from "./promoter-drafts";

/**
 * Identificador da instalação do PWA (o "Aparelho" do ticket 15): UUID aleatório guardado no armazenamento persistente do PWA e enviado no login.
 * Não usa fingerprinting. Limpar os dados, reinstalar ou trocar de navegador gera outro UUID e, por isso, exige Liberação do Admin.
 * "Sair" não apaga este valor: o Aparelho continua o mesmo.
 */
export const INSTALL_ID_KEY = "primor:install-id:v1";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function getInstallId(storage: StorageLike, generate: () => string = () => crypto.randomUUID()): string | null {
  try {
    const stored = storage.getItem(INSTALL_ID_KEY);
    if (stored && UUID_PATTERN.test(stored)) return stored;
    const created = generate();
    if (!UUID_PATTERN.test(created)) return null;
    storage.setItem(INSTALL_ID_KEY, created);
    return created;
  } catch {
    return null;
  }
}
