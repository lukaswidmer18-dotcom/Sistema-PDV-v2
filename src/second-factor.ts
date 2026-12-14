/**
 * Núcleo comum do segundo fator (spec acesso-e-termo, ticket 02): TOTP (RFC 6238), códigos de recuperação e cifra da semente.
 * Serve o Master e os usuários da Empresa; não conhece banco nem rota. Só usa Web Crypto, que existe no Worker e no Node.
 */

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export const TOTP_PERIOD_MS = 30_000;
export const RECOVERY_CODE_COUNT = 10;
/** Papéis que entram no painel só com senha mais código (ticket 24, item 5). Supervisor e Promotor ficam só com a senha. */
const SECOND_FACTOR_ROLES: ReadonlySet<string> = new Set(["admin", "admin_terceiro", "diretoria"]);

export function roleNeedsSecondFactor(role: string): boolean {
  return SECOND_FACTOR_ROLES.has(role);
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(value), (character) => character.charCodeAt(0)) as Uint8Array<ArrayBuffer>;
}
function sameBytes(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let i = 0; i < left.length; i += 1) difference |= left[i] ^ right[i];
  return difference === 0;
}

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits) out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(text: string): Uint8Array<ArrayBuffer> {
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const char of text.toUpperCase().replace(/=+$/, "")) {
    const index = BASE32_ALPHABET.indexOf(char);
    if (index < 0) throw new Error("Invalid base32");
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

/** Semente nova de 160 bits, em base32, no formato que os aplicativos autenticadores leem. */
export function generateTotpSecret(): string {
  return base32Encode(crypto.getRandomValues(new Uint8Array(20)));
}

export function otpauthUri(accountLabel: string, issuer: string, secret: string): string {
  return `otpauth://totp/${encodeURIComponent(`${accountLabel} (${issuer})`)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

export async function totpCode(secret: string, step: number): Promise<string> {
  const key = await crypto.subtle.importKey("raw", base32Decode(secret), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const counter = new Uint8Array(8);
  let n = BigInt(step);
  for (let i = 7; i >= 0; i -= 1) {
    counter[i] = Number(n & 255n);
    n >>= 8n;
  }
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, counter));
  const offset = mac[mac.length - 1] & 15;
  const code = (((mac[offset] & 127) << 24) | (mac[offset + 1] << 16) | (mac[offset + 2] << 8) | mac[offset + 3]) % 1_000_000;
  return String(code).padStart(6, "0");
}

/**
 * Passo (janela de 30 s) a que o código pertence, ou null. Aceita o passo atual e os vizinhos para tolerar relógio de celular
 * um pouco fora; quem chama grava o passo aceito e recusa qualquer passo menor ou igual a ele, para um código nunca valer duas vezes.
 */
export async function matchTotpStep(secret: string, code: unknown, now: number = Date.now()): Promise<number | null> {
  if (typeof code !== "string" || !/^\d{6}$/.test(code)) return null;
  const step = Math.floor(now / TOTP_PERIOD_MS);
  const wanted = new TextEncoder().encode(code);
  let found: number | null = null;
  for (const delta of [-1, 0, 1]) {
    const candidate = new TextEncoder().encode(await totpCode(secret, step + delta));
    if (sameBytes(candidate, wanted) && found === null) found = step + delta;
  }
  return found;
}

/** 10 códigos de 80 bits, de uso único, no formato `ABCD-EFGH-IJKL-MNOP` (letras e números fáceis de ditar). */
export function generateRecoveryCodes(count: number = RECOVERY_CODE_COUNT): string[] {
  return Array.from({ length: count }, () => {
    const raw = base32Encode(crypto.getRandomValues(new Uint8Array(10)));
    return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}-${raw.slice(12, 16)}`;
  });
}

/** Tira traços e espaços e põe em maiúsculas; devolve null quando o texto não tem a forma de um código de recuperação. */
export function normalizeRecoveryCode(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const compact = input.replace(/[\s-]/g, "").toUpperCase();
  return /^[A-Z2-7]{16}$/.test(compact) ? compact : null;
}

/** O banco guarda só este resumo; o código em si aparece uma única vez, na ativação. */
export async function hashRecoveryCode(normalized: string): Promise<string> {
  return toBase64(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(normalized))));
}

export interface CipherKey {
  id: string;
  key: CryptoKey;
}

/** Chave AES-256 vinda de segredo do Worker (32 bytes em base64). Sem chave válida devolve null e quem chama falha fechado. */
export async function importCipherKey(base64: string | undefined, keyId: string | undefined): Promise<CipherKey | null> {
  if (!base64) return null;
  try {
    const bytes = fromBase64(base64);
    if (bytes.byteLength !== 32) return null;
    const id = (keyId ?? "").trim() || "k1";
    if (!/^[A-Za-z0-9_-]{1,32}$/.test(id)) return null;
    return { id, key: await crypto.subtle.importKey("raw", bytes, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]) };
  } catch {
    return null;
  }
}

/** AES-256-GCM com IV novo a cada cifra. Formato `<idDaChave>.<base64(iv+texto)>`; `context` (o dono da semente) entra como dado autenticado e impede trocar a semente de uma conta por outra. */
export async function encryptSecret(cipher: CipherKey, secret: string, context: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: new TextEncoder().encode(context) }, cipher.key, new TextEncoder().encode(secret)));
  return `${cipher.id}.${toBase64(new Uint8Array([...iv, ...sealed]))}`;
}

/** Lança se a chave for outra ou o texto tiver sido alterado. Lê também o formato antigo do Master (sem identificador e sem contexto). */
export async function decryptSecret(cipher: CipherKey, packed: string, context: string): Promise<string> {
  const dot = packed.indexOf(".");
  const keyId = dot > 0 ? packed.slice(0, dot) : null;
  if (keyId !== null && keyId !== cipher.id) throw new Error("A chave de cifra configurada não é a que cifrou esta semente");
  const data = fromBase64(keyId === null ? packed : packed.slice(dot + 1));
  const params: AesGcmParams = keyId === null ? { name: "AES-GCM", iv: data.slice(0, 12) } : { name: "AES-GCM", iv: data.slice(0, 12), additionalData: new TextEncoder().encode(context) };
  return new TextDecoder().decode(await crypto.subtle.decrypt(params, cipher.key, data.slice(12)));
}
