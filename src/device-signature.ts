/**
 * Chave e assinatura do Aparelho (spec fila-offline, tarefa 03; tickets 06, 08 e 15).
 *
 * O Aparelho gera, na instalação, um par ECDSA P-256 cuja chave privada não é exportável: ela fica no IndexedDB do PWA e nunca sai dele.
 * A chave pública vai ao servidor junto do vínculo. Cada registro da fila é assinado sobre uma forma canônica dos seus campos, então um
 * registro adulterado, sem assinatura ou assinado por outro Aparelho não confere. Este módulo é lógica pura (só WebCrypto), usada dos dois
 * lados: o app assina, o servidor confere. Guardar a chave e ler o vínculo ficam em outros módulos.
 */

/** Marca de versão da forma canônica: mudar o que a assinatura cobre exige outra marca, para nenhuma assinatura antiga valer no formato novo. */
export const SIGNATURE_DOMAIN = "primor-queue-record/1";
const ALGORITHM = { name: "ECDSA", namedCurve: "P-256" } as const;
const SIGN_PARAMS = { name: "ECDSA", hash: "SHA-256" } as const;
/** A assinatura ECDSA P-256 no formato bruto (r e s, 32 bytes cada). */
const SIGNATURE_BYTES = 64;
const BASE64URL = /^[A-Za-z0-9_-]+$/;

/** Os campos do registro que a assinatura cobre. Ficam de fora o estado e as tentativas, que só existem no aparelho. */
export type SignableRecord = {
  id: string;
  kind: string;
  visitId: string;
  sequence: number;
  formatVersion: number;
  rawAt: string;
  correctedAt: string | null;
  payload: Record<string, unknown>;
};

export type PublicKeyJwk = { kty: "EC"; crv: "P-256"; x: string; y: string };
export type DeviceKeyPair = { privateKey: CryptoKey; publicKey: PublicKeyJwk };
export type ParsedPublicKey = { jwk: PublicKeyJwk; key: CryptoKey };

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> | null {
  if (!BASE64URL.test(text)) return null;
  try {
    const padded = text.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(text.length / 4) * 4, "=");
    return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0)) as Uint8Array<ArrayBuffer>;
  } catch {
    return null;
  }
}

/**
 * JSON com as chaves em ordem, em qualquer profundidade, para o mesmo conteúdo dar o mesmo texto no aparelho e no servidor.
 * Segue o JSON: o que ele descarta (`undefined` em objeto) também some aqui, e em lista vira `null`.
 */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortKeys(value)) ?? "null";
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => sortKeys(item));
  if (!isObject(value)) return value;
  // Sem protótipo: com `{}`, uma chave `__proto__` no conteúdo trocaria o protótipo em vez de virar propriedade e ficaria fora do texto assinado.
  const sorted: Record<string, unknown> = Object.create(null);
  for (const key of Object.keys(value).sort()) sorted[key] = sortKeys(value[key]);
  return sorted;
}

/** O texto que é assinado: marca da forma, identificador da chave e os campos do registro, nesta ordem fixa. */
export function canonicalRecord(keyId: string, record: SignableRecord): string {
  return canonicalJson([
    SIGNATURE_DOMAIN, keyId, record.id, record.kind, record.visitId, record.sequence, record.formatVersion, record.rawAt, record.correctedAt, record.payload,
  ]);
}

/** Gera o par do Aparelho. A chave privada não é exportável; a pública sai como JWK para ir ao servidor. */
export async function generateDeviceKeyPair(): Promise<DeviceKeyPair> {
  const pair = await crypto.subtle.generateKey(ALGORITHM, false, ["sign", "verify"]);
  const jwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
  return { privateKey: pair.privateKey, publicKey: { kty: "EC", crv: "P-256", x: String(jwk.x), y: String(jwk.y) } };
}

/** Identificador da chave pública: SHA-256, em hexadecimal, da forma canônica dela. Não revela nada que a chave pública já não mostre. */
export async function keyIdOf(publicKey: PublicKeyJwk): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonicalJson({ kty: publicKey.kty, crv: publicKey.crv, x: publicKey.x, y: publicKey.y })));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Lê uma chave pública vinda da rede: só passa uma chave EC P-256 com `x` e `y` e sem a parte privada. Devolve só esses campos, descartando o
 * resto do objeto, e a chave pronta para conferir assinaturas; qualquer outra coisa é `null`.
 */
export async function parsePublicKey(value: unknown): Promise<ParsedPublicKey | null> {
  if (!isObject(value) || value.kty !== "EC" || value.crv !== "P-256" || "d" in value) return null;
  const { x, y } = value;
  if (typeof x !== "string" || typeof y !== "string" || !BASE64URL.test(x) || !BASE64URL.test(y)) return null;
  const jwk: PublicKeyJwk = { kty: "EC", crv: "P-256", x, y };
  try {
    return { jwk, key: await crypto.subtle.importKey("jwk", jwk, ALGORITHM, true, ["verify"]) };
  } catch {
    return null;
  }
}

/** Assina o registro com a chave privada do Aparelho. A assinatura sai em base64url. */
export async function signRecord(privateKey: CryptoKey, keyId: string, record: SignableRecord): Promise<string> {
  const signature = await crypto.subtle.sign(SIGN_PARAMS, privateKey, new TextEncoder().encode(canonicalRecord(keyId, record)));
  return toBase64Url(new Uint8Array(signature));
}

/** Confere a assinatura de um registro. Assinatura ausente, mal formada ou de outra chave dá `false`; nunca lança. */
export async function verifyRecord(publicKey: CryptoKey, keyId: string, record: SignableRecord, signature: unknown): Promise<boolean> {
  if (typeof signature !== "string") return false;
  const bytes = fromBase64Url(signature);
  if (!bytes || bytes.length !== SIGNATURE_BYTES) return false;
  try {
    return await crypto.subtle.verify(SIGN_PARAMS, publicKey, bytes, new TextEncoder().encode(canonicalRecord(keyId, record)));
  } catch {
    return false;
  }
}
