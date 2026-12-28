/**
 * Entrar com rosto ou digital (passkey; ticket 33; migration 0057, banco de controle). Vale para as contas das Empresas (`user`)
 * e para o Master (`master`). O aparelho confere o rosto, a digital ou o PIN e assina; aqui só se guarda e confere a chave pública.
 */
import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse, type AuthenticationResponseJSON, type WebAuthnCredential, type RegistrationResponseJSON } from "@simplewebauthn/server";
import { isoBase64URL } from "@simplewebauthn/server/helpers";

export type PasskeyScope = "user" | "master";
export type PasskeyOwner = { scope: PasskeyScope; id: string };
/** Endereço em que a credencial vale: o do próprio pedido. Trocar de domínio perde os cadastros (a senha continua valendo). */
export type RelyingParty = { id: string; origin: string };

export const PASSKEY_CHALLENGE_TTL_MINUTES = 5;
export const PASSKEY_LIMIT = 10;
const RP_NAME = "Primor";

export function relyingParty(requestUrl: string): RelyingParty {
  const url = new URL(requestUrl);
  return { id: url.hostname, origin: url.origin };
}

/** Nome do aparelho na lista, pelo navegador que fez o cadastro. */
export function passkeyLabel(userAgent: string | undefined): string {
  const agent = userAgent ?? "";
  if (/iPhone/.test(agent)) return "iPhone";
  if (/iPad/.test(agent)) return "iPad";
  if (/Android/.test(agent)) return "Celular Android";
  if (/Windows/.test(agent)) return "Computador Windows";
  if (/Macintosh/.test(agent)) return "Mac";
  return "Outro aparelho";
}

async function createChallenge(db: D1Database, scope: PasskeyScope, purpose: "login" | "register", ownerId: string | null, challenge: string): Promise<string> {
  await db.prepare("DELETE FROM passkey_challenges WHERE expires_at<=datetime('now')").run();
  const id = crypto.randomUUID();
  await db.prepare(`INSERT INTO passkey_challenges (id,scope,purpose,owner_id,challenge,expires_at) VALUES (?1,?2,?3,?4,?5,datetime('now','+${PASSKEY_CHALLENGE_TTL_MINUTES} minutes'))`)
    .bind(id, scope, purpose, ownerId, challenge).run();
  return id;
}

/** Uso único: o desafio some antes de a assinatura ser conferida, então duas tentativas com o mesmo nunca passam. */
async function consumeChallenge(db: D1Database, challengeId: unknown, scope: PasskeyScope, purpose: "login" | "register"): Promise<{ owner_id: string | null; challenge: string } | null> {
  if (typeof challengeId !== "string" || challengeId.length > 64) return null;
  const row = await db.prepare("SELECT owner_id,challenge FROM passkey_challenges WHERE id=?1 AND scope=?2 AND purpose=?3 AND expires_at>datetime('now')")
    .bind(challengeId, scope, purpose).first<{ owner_id: string | null; challenge: string }>();
  if (!row) return null;
  const spent = await db.prepare("DELETE FROM passkey_challenges WHERE id=?1").bind(challengeId).run();
  return Number(spent.meta.changes ?? 0) ? row : null;
}

export type PasskeyItem = { id: string; label: string; createdAt: string; lastUsedAt: string | null };

export async function listPasskeys(db: D1Database, owner: PasskeyOwner): Promise<PasskeyItem[]> {
  const rows = await db.prepare("SELECT credential_id AS id,label,created_at AS createdAt,last_used_at AS lastUsedAt FROM passkeys WHERE scope=?1 AND owner_id=?2 ORDER BY created_at")
    .bind(owner.scope, owner.id).all<PasskeyItem>();
  return rows.results;
}

export async function beginRegistration(db: D1Database, owner: PasskeyOwner, userName: string, rp: RelyingParty) {
  const existing = await listPasskeys(db, owner);
  if (existing.length >= PASSKEY_LIMIT) return null;
  const options = await generateRegistrationOptions({
    rpName: RP_NAME,
    rpID: rp.id,
    userName,
    userDisplayName: userName,
    userID: new TextEncoder().encode(owner.id),
    attestationType: "none",
    excludeCredentials: existing.map((item) => ({ id: item.id })),
    authenticatorSelection: { residentKey: "required", userVerification: "required" },
  });
  const challengeId = await createChallenge(db, owner.scope, "register", owner.id, options.challenge);
  return { challengeId, options };
}

export async function finishRegistration(db: D1Database, owner: PasskeyOwner, input: { challengeId: unknown; response: unknown }, rp: RelyingParty, label: string): Promise<boolean> {
  const challenge = await consumeChallenge(db, input.challengeId, owner.scope, "register");
  if (!challenge || challenge.owner_id !== owner.id) return false;
  try {
    const result = await verifyRegistrationResponse({
      response: input.response as RegistrationResponseJSON, expectedChallenge: challenge.challenge,
      expectedOrigin: rp.origin, expectedRPID: rp.id, requireUserVerification: true,
    });
    if (!result.verified) return false;
    const { credential } = result.registrationInfo;
    await db.prepare("INSERT INTO passkeys (credential_id,scope,owner_id,public_key,counter,transports,label) VALUES (?1,?2,?3,?4,?5,?6,?7)")
      .bind(credential.id, owner.scope, owner.id, isoBase64URL.fromBuffer(credential.publicKey), credential.counter, JSON.stringify(credential.transports ?? []), label).run();
    return true;
  } catch {
    // Resposta malformada, assinada para outro endereço ou credencial já cadastrada: recusa sem detalhar.
    return false;
  }
}

export async function beginLogin(db: D1Database, scope: PasskeyScope, rp: RelyingParty) {
  // Sem lista de credenciais: o aparelho oferece a conta guardada, e ninguém descobre por aqui quem tem cadastro.
  const options = await generateAuthenticationOptions({ rpID: rp.id, userVerification: "required" });
  const challengeId = await createChallenge(db, scope, "login", null, options.challenge);
  return { challengeId, options };
}

type StoredPasskey = { owner_id: string; public_key: string; counter: number; transports: string | null };

/** Devolve o id de quem assinou, ou `null`. Quem chama ainda confere se a conta pode entrar. */
export async function finishLogin(db: D1Database, scope: PasskeyScope, input: { challengeId: unknown; response: unknown }, rp: RelyingParty): Promise<string | null> {
  const challenge = await consumeChallenge(db, input.challengeId, scope, "login");
  if (!challenge) return null;
  const response = input.response as AuthenticationResponseJSON | null;
  if (!response || typeof response.id !== "string") return null;
  const stored = await db.prepare("SELECT owner_id,public_key,counter,transports FROM passkeys WHERE credential_id=?1 AND scope=?2").bind(response.id, scope).first<StoredPasskey>();
  if (!stored) return null;
  try {
    const result = await verifyAuthenticationResponse({
      response, expectedChallenge: challenge.challenge, expectedOrigin: rp.origin, expectedRPID: rp.id, requireUserVerification: true,
      credential: { id: response.id, publicKey: isoBase64URL.toBuffer(stored.public_key), counter: Number(stored.counter), transports: JSON.parse(stored.transports ?? "[]") as WebAuthnCredential["transports"] },
    });
    if (!result.verified) return null;
    await db.prepare("UPDATE passkeys SET counter=?1,last_used_at=datetime('now') WHERE credential_id=?2").bind(result.authenticationInfo.newCounter, response.id).run();
    return stored.owner_id;
  } catch {
    return null;
  }
}

export async function removePasskey(db: D1Database, owner: PasskeyOwner, credentialId: string): Promise<boolean> {
  const result = await db.prepare("DELETE FROM passkeys WHERE credential_id=?1 AND scope=?2 AND owner_id=?3").bind(credentialId, owner.scope, owner.id).run();
  return Number(result.meta.changes ?? 0) === 1;
}

/** Senha redefinida ou conta apagada: os cadastros da pessoa caem junto. */
export async function removeAllPasskeys(db: D1Database, owner: PasskeyOwner): Promise<void> {
  await db.prepare("DELETE FROM passkeys WHERE scope=?1 AND owner_id=?2").bind(owner.scope, owner.id).run();
}
