import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { Hono } from "hono";
import type { Context } from "hono";
import { isRealCalendarDate, isValidTimeZone, localDateInTimeZone, validateCoordinates, validateIncompleteReason, validatePriceCheck, validateStockout, validateValidity, validateVisitCompletion } from "./visit-domain";
import { coreFields, extraAnswerTypes, formSections, type AnswerType, type FormField, type FormKind } from "./form-fields-model";
import { missingRequiredCore, validateExtraAnswers } from "./form-fields-domain";
import { companyLocalDate, loadPerformance } from "./performance-service";
import { listReviewFlags, resolveReviewFlag, supervisorRegion } from "./review-queue";
import { DEGUSTATION_MAX_PDF_BYTES, checkDegustationCapacity, deriveReceiptCode, hasActivePdfContent, isPdfBytes, isUuid, normalizeReceiptCode, safePdfFilename, validateDecision, validateDegustationInput } from "./degustation-domain";
import { decideDegustation, degustationRequestExists, degustationUsage, findDegustationByReceipt, findDegustationBySubmission, insertDegustationRequest, listDegustationRequests, purgeDegustationPdf, readDegustationPdf } from "./degustation-storage";
import { verifyTurnstile } from "./turnstile";
import { allowLoginFromIp, clearLoginFailures, recordLoginFailure, type LoginScope } from "./login-throttle";
import { guardLoginAttempt } from "./login-guard";
import { batchWithSequenceRetry, classifyFormRecordInsertError, findFormRecordById, parseClientId, removeFormRecord, wasFormRecordRemoved } from "./form-record-storage";
import { HTTPException } from "hono/http-exception";
import { canAssignRole, canResetPasswordFor } from "./access-policy";
import { d1Timestamp, passwordChangePending, temporaryPasswordExpired } from "./password-policy";
import { readJsonObject } from "./json-body";
import { describeMissingSchema, missingOperationalSchema } from "./operational-schema";
import { parseDraftItems } from "./checklist-domain";
import { loadChecklistConfig, publishChecklistDraft, saveChecklistDraft } from "./checklist-storage";
import { createPhotoRoutes } from "./photo-routes";
import { createChecklistAnswerRoutes } from "./checklist-answer-routes";
import { findDuplicateCompletedVisit, flagDuplicateVisit, markSequenceSafely } from "./visit-review-marks";
import { ADMIN_CLOSED_FLAG_REASON, SYSTEM_CLOSED_FLAG_REASON, VISIT_OPEN_FOR_RECORDS_SQL, journeyClosureCutoff, happenedBeforeCutoff, visitAcceptsRecord } from "./late-closure";
import { createQueueBatchRoutes } from "./queue-batch-routes";
import { APP_OUTDATED_MESSAGE, APP_VERSION_HEADER, MIN_APP_VERSION_HEADER, isBelowMinimum, minAppVersionOf } from "./app-version";
import { createDeviceKeyRoutes } from "./device-key-routes";
import { loadVisitChecklistAnswers } from "./checklist-answer-storage";
import { checklistItemErrors, isPhotoPairingError, parseStoredAnswer, type StoredChecklistItem } from "./checklist-answer-domain";
import { R2PhotoStorage } from "./photo-r2-storage";
import { migratePhotosToR2 } from "./photo-migration";
import { D1PhotoStorage } from "./photo-storage";
import { createFrequencyRoutes } from "./frequency-routes";
import { parsePdvClass } from "./visit-frequency";
import { createDeviceRoutes } from "./device-routes";
import { createConsentRoutes } from "./consent-routes";
import { createLunchRoutes } from "./lunch-routes";
import { createJustificationRoutes } from "./stop-justification-routes";
import { hasOpenLunch, isLunchEnabled, lunchOfJourney } from "./lunch";
import { createCompanySwitchRoutes } from "./company-switch-routes";
import { routeBuildRefusal } from "./route-builder-policy";
import { createRouteBuilderPolicyRoutes } from "./route-builder-policy-routes";
import { createRoutePlannerSettingsRoutes } from "./route-planner-settings-routes";
import { createRoutePlannerRoutes } from "./route-planner-routes";
import { createRoutePlannerTransportRoutes } from "./route-planner-transport-routes";
import { createAgentRoutes } from "./agent-routes";
import { isCompanySwitchOn } from "./company-switches";
import { hideJourneyEventsInHistory, hideJourneyStartInLive } from "./gps-policy";
import { createSecondFactorRoutes } from "./second-factor-routes";
import { createSecurityLogRoutes } from "./security-log-routes";
import { listSqlParts, pageOf, parseListPage } from "./list-page";
import { parseVisitListFilters, visitFilterSql } from "./visit-list-filters";
import { loadMissedStops } from "./missed-stops";
import { mergeByDay, oldestDay } from "./missed-stops-model";
import { recordSecurityEvent, touchUserAccess, type SecurityActor } from "./security-log";
import { createMasterChallenge, masterRecoveryCodesRemaining, redeemMasterChallenge } from "./master-second-factor";
import { decryptSecret, encryptSecret, generateRecoveryCodes, generateTotpSecret, hashRecoveryCode, importCipherKey, matchTotpStep, normalizeRecoveryCode, otpauthUri, roleNeedsSecondFactor } from "./second-factor";
import { CHALLENGE_TTL_MINUTES, createChallenge, secondFactorEnabled, userFactorKey } from "./user-second-factor";
import { consentStateFor, hasAcceptedCurrentTerm, pendingPromoterIds } from "./consent-term";
import { syncOnlyVerdict } from "./device-binding";
import { bindAfterPasswordChange, currentDeviceState, gateDeviceLogin, syncOnlyNotice } from "./device-service";
import { loadScoreConfig, scoreCompletedVisitSafely } from "./execution-score-storage";
import { createScoreRoutes } from "./score-routes";
import { createContentRoutes } from "./content-routes";
import { createPendingRoutes } from "./pending-routes";
import { createOverviewRoutes } from "./overview-routes";
import { createVisitDetailRoutes, SEQUENCE_MARK_SQL } from "./visit-detail-routes";
import { createVisitForceCloseRoutes } from "./visit-force-close";
import { createVisitAnnulRoutes } from "./visit-annul";
import { createRouteRevisionRoutes } from "./route-revision-routes";
import { createRepetitionRoutes } from "./route-repetition-routes";
import { createDayOffRoutes } from "./route-day-off-routes";
import { createCopyRoutes } from "./route-copy-routes";
import { generateForPromoter, promotersWithPdv } from "./route-repetition-generation";
import { deliveryStatement, loadDeliveredStops } from "./route-revision-delivery";
import { dayOffDatesFor } from "./route-day-off";
import { latestDeliveredRoutes, loadFieldPackage, loadPackageStops, recordFieldPackage } from "./field-package-record";
import { editStatements, futureRouteIdsOfPdv, isRouteDayEditable, revisionStatement, revisionStatements, type EditableStop } from "./route-revisions";
import { undeleteStatement } from "./route-deletion";
import { createMonthRoutes } from "./month-routes";
import { createImportRoutes } from "./import-routes";
import { readCoordinatePayload } from "./pdv-coordinates";
import { parseGpsFilters } from "./gps-filters";
import { accessContext, listLocationAccess, parseAccessContext, purgeExpiredLocationData, recordLocationAccess } from "./gps-access";
import { queryGpsHistory, queryLiveLocations } from "./gps-storage";
import { createScheduledRoutes } from "./scheduled-routes";
import { handleScheduled } from "./scheduled-handler";
import { FACT_HEADERS, arrivalInstant, closingInstants, dbInstants, marksColumn, resolveFactInstant, type FactInstant } from "./fact-time";
import { classifyStart, justificationLengthOk, justificationRequiredMessage, START_JUSTIFICATION_MAX, START_REVIEW_REASONS } from "./route-order";
import { normalizeEnvironment, normalizeVersion } from "./environment-info";

type Bindings = { DB: D1Database; PHOTOS?: R2Bucket; APP_ENV?: string; APP_VERSION?: string; TURNSTILE_SITE_KEY?: string; TURNSTILE_SECRET?: string; MASTER_BOOTSTRAP_SECRET?: string; MASTER_MFA_ENCRYPTION_KEY?: string; USER_MFA_ENCRYPTION_KEY?: string; USER_MFA_KEY_ID?: string; LOGIN_RATE_LIMIT?: RateLimit } & Record<string, unknown>;
type Role = "admin" | "admin_terceiro" | "supervisor" | "promotor" | "promotor_terceiro" | "diretoria";
type UserRow = { id: string; company_id: string; company_name: string; username: string; email: string | null; role: Role; active: number; password_hash: string | null; must_change_password: number; temporary_password_expires_at: string | null; sync_only_until?: string | null; device_hash?: string | null; mfa_setup_pending?: number; support_master_id?: string; support_session_id?: string; support_reason?: string };
type MasterRow = { id: string; username: string; email: string; active: number; password_hash?: string | null; must_change_password?: number; temporary_password_expires_at?: string | null; mfa_enabled?: number; mfa_verified?: number; mfa_secret_ciphertext?: string | null };
type AuthContext = Context<{ Bindings: Bindings; Variables: { companyDb?: D1Database } }>;

const SESSION_TTL_SECONDS = 60 * 60 * 8;
const PBKDF2_ITERATIONS = 100_000;
const app = new Hono<{ Bindings: Bindings; Variables: { companyDb?: D1Database } }>().basePath("/api");

function sessionCookieName(c: AuthContext) { return c.req.url.startsWith("https://") ? "__Host-session" : "session"; }
function setSessionCookie(c: AuthContext, token: string) { setCookie(c, sessionCookieName(c), token, { httpOnly: true, secure: c.req.url.startsWith("https://"), sameSite: "Strict", path: "/", maxAge: SESSION_TTL_SECONDS }); }
function clearPrivateCookie(c: AuthContext, name: string) { deleteCookie(c, name, { path: "/", secure: c.req.url.startsWith("https://") }); }
function masterCookieName(c: AuthContext) { return c.req.url.startsWith("https://") ? "__Host-master-session" : "master-session"; }
function supportCookieName(c: AuthContext) { return c.req.url.startsWith("https://") ? "__Host-support-session" : "support-session"; }
function setPrivateCookie(c: AuthContext, name: string, token: string, maxAge: number) { setCookie(c, name, token, { httpOnly: true, secure: c.req.url.startsWith("https://"), sameSite: "Strict", path: "/", maxAge }); }
function bytesToBase64(bytes: Uint8Array) { let binary = ""; for (const byte of bytes) binary += String.fromCharCode(byte); return btoa(binary); }
function base64ToBytes(value: string) { return Uint8Array.from(atob(value), (character) => character.charCodeAt(0)); }
function bytesEqual(left: Uint8Array, right: Uint8Array) { if (left.length !== right.length) return false; let difference = 0; for (let i = 0; i < left.length; i += 1) difference |= left[i] ^ right[i]; return difference === 0; }
async function hashPassword(password: string, salt = crypto.getRandomValues(new Uint8Array(16))) { const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]); const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: PBKDF2_ITERATIONS, hash: "SHA-256" }, key, 256); return `pbkdf2$${PBKDF2_ITERATIONS}$${bytesToBase64(salt)}$${bytesToBase64(new Uint8Array(bits))}`; }
async function verifyPassword(password: string, stored: string) { const [algorithm, iterations, saltValue, hashValue] = stored.split("$"); if (algorithm !== "pbkdf2" || Number(iterations) !== PBKDF2_ITERATIONS || !saltValue || !hashValue) return false; const candidate = await hashPassword(password, base64ToBytes(saltValue)); return bytesEqual(base64ToBytes(candidate.split("$")[3]), base64ToBytes(hashValue)); }
async function hashToken(token: string) { return bytesToBase64(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)))); }
function normalizePersonName(value: unknown) { return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : ""; }
function personNameKey(value: string) { return value.toLocaleLowerCase("pt-BR"); }
function validPersonName(value: string) { return value.length >= 2 && value.length <= 80 && /^[\p{L}\p{M}0-9 .'-]+$/u.test(value); }
function validNewPassword(password: unknown, username?: string) { if (typeof password !== "string" || password.length < 8 || password.length > 128) return false; const common = new Set(["password", "senha123", "12345678", "primor123", "admin123"]); return !common.has(password.toLowerCase()) && password.toLowerCase() !== username?.toLowerCase(); }
function generateTemporaryPassword() { const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789"; return Array.from(crypto.getRandomValues(new Uint8Array(10)), (value) => alphabet[value % alphabet.length]).join(""); }
function roleIsAdmin(role: Role) { return role === "admin" || role === "admin_terceiro"; }
function roleIsPromoter(role: Role) { return role === "promotor" || role === "promotor_terceiro"; }
function validRole(value: unknown): value is Role { return ["admin", "admin_terceiro", "supervisor", "promotor", "promotor_terceiro", "diretoria"].includes(value as Role); }
function publicUser(user: UserRow) { return { id: user.id, companyId: user.company_id, companyName: user.company_name, username: user.username, email: user.email, role: user.role, mustChangePassword: Boolean(user.must_change_password), ...(user.mfa_setup_pending ? { mfaSetupRequired: true } : {}), support: Boolean(user.support_master_id), ...(user.sync_only_until ? { syncOnlyUntil: user.sync_only_until } : {}) }; }
function cleanText(value: unknown, max = 160) { return typeof value === "string" ? value.trim().slice(0, max) : ""; }
function validAccuracy(value: unknown) { return value === undefined || value === null || (typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100_000); }
/**
 * Depois de mudança de cadastro (Região ou situação do Promotor, PDV reativado ou trocado de Região), confere a Repetição dos Promotores afetados:
 * as Rotas de amanhã em diante que são da Repetição voltam a incluir o PDV ou passam a pular a entrada. A mudança já foi gravada; uma falha aqui não a desfaz,
 * e a rotina diária confere de novo.
 */
async function refreshRepetitions(db: D1Database, companyId: string, promoterIds: readonly string[], actorId: string): Promise<void> {
  for (const promoterId of promoterIds) {
    try { await generateForPromoter(db, companyId, promoterId, { actorId, now: new Date() }); }
    catch { console.error("Falha ao conferir a Repetição de Rotas depois da mudança de cadastro"); }
  }
}
type RouteImpactRow = { route_stop_id: string; route_id: string; route_date: string; promoter_name: string; pdv_name: string; time_zone: string };
async function findFutureRouteStops(db: D1Database, sql: string, ...values: unknown[]) {
  const rows = await db.prepare(sql).bind(...values).all<RouteImpactRow>();
  const now = new Date();
  return rows.results.filter((row) => row.route_date >= (localDateInTimeZone(now, row.time_zone) ?? "9999-12-31"));
}
function shiftCalendarDate(value: string, days: number) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}
function mfaKey(c:AuthContext){return importCipherKey(c.env.MASTER_MFA_ENCRYPTION_KEY,"master");}
async function encryptMfaSecret(c:AuthContext,secret:string,masterId:string){const key=await mfaKey(c);if(!key)throw new Error("MASTER_MFA_ENCRYPTION_KEY must be a base64 encoded 32-byte key");return encryptSecret(key,secret,`master:${masterId}`);}
async function decryptMfaSecret(c:AuthContext,value:string,masterId:string){const key=await mfaKey(c);if(!key)throw new Error("MASTER_MFA_ENCRYPTION_KEY is unavailable");return decryptSecret(key,value,`master:${masterId}`);}
function bad(c: AuthContext, message: string, status = 400) { c.status(status as 400); return c.json({ error: message }); }
/** UUID do registro da fila que motivou esta chamada (envio em lote); `null` se faltar ou não for um UUID. */
function queueRecordId(c: AuthContext): string | null { return parseClientId(c.req.header("x-queue-record-id")) ?? null; }
/** Reenvio do registro que já fechou esta Visita: o efeito pedido já aconteceu, então devolve repetição em vez de "já encerrada". */
async function closingReplay(c: AuthContext, actor: UserRow, visitId: string): Promise<Response | null> {
  const recordId = queueRecordId(c);
  if (!recordId) return null;
  const closed = await operationDatabase(c).prepare("SELECT 1 AS ok FROM visits WHERE id=?1 AND company_id=?2 AND promoter_id=?3 AND closing_record_id=?4 AND status IN ('COMPLETED','INCOMPLETE')")
    .bind(visitId, actor.company_id, actor.id, recordId).first();
  return closed ? c.json({ ok: true, duplicate: true }) : null;
}
const VISIT_ALREADY_CLOSED = { error: "Visita não encontrada ou já encerrada", code: "visit_closed" } as const;
/**
 * O encerramento do Promotor (feito antes do corte, enviado depois) substituiu o da rotina das 03:00 ou o do Admin: a marca "encerrada pelo
 * sistema" ou "pelo Admin" ainda aberta deixa de valer e sai da revisão. Marca já resolvida pelo Admin fica como está (o banco não deixa apagá-la).
 * Roda depois de todo encerramento aceito, porque o Admin pode ter encerrado entre a leitura da Visita e a gravação.
 */
async function clearClosedWithoutPromoterFlag(db: D1Database, companyId: string, visitId: string): Promise<void> {
  // O encerramento já valeu: uma falha aqui não o desfaz nem vira 500 para o aparelho (que reenviaria), só fica no log.
  try {
    await db.prepare(`DELETE FROM visit_review_flags WHERE company_id=?1 AND visit_id=?2 AND reason IN (?3,?4) AND active=1
      AND EXISTS (SELECT 1 FROM visits WHERE id=?2 AND company_id=?1 AND completed_raw_at IS NOT NULL)`).bind(companyId, visitId, SYSTEM_CLOSED_FLAG_REASON, ADMIN_CLOSED_FLAG_REASON).run();
  } catch (error) { console.error("Falha ao limpar a marca de encerramento sem o Promotor", error instanceof Error ? error.message : "erro desconhecido"); }
}
const DUPLICATE_VISIT_REFUSAL = { error: "Já existe uma Visita completa para este PDV neste dia", code: "duplicate_visit" } as const;
/** A segunda Visita completa do mesmo Promotor, PDV e dia é recusada (com cópia guardada pelo lote) e a primeira recebe a marca para o Admin. */
async function refuseIfDuplicateVisit(c: AuthContext, actor: { company_id: string; id: string }, visit: { id: string; pdv_id: string }, localDate: string): Promise<Response | null> {
  const duplicate = await findDuplicateCompletedVisit(operationDatabase(c), { companyId: actor.company_id, promoterId: actor.id, pdvId: visit.pdv_id, localDate, visitId: visit.id });
  if (!duplicate) return null;
  await flagDuplicateVisit(operationDatabase(c), actor.company_id, duplicate.id);
  return c.json(DUPLICATE_VISIT_REFUSAL, 409);
}
const isUniqueViolation = (error: unknown): boolean => /UNIQUE constraint failed/i.test(error instanceof Error ? error.message : "");
/**
 * Envio sem sessão da fila (spec fila-offline, tarefa 03): depois de conferir a assinatura, o lote chama a rota do fato por dentro do Worker como o
 * dono da chave. Só esta chamada interna carrega o segredo abaixo, que nasce no primeiro uso, vive só na memória deste Worker e nunca sai dele:
 * um cliente não o conhece, então não consegue se passar por outro usuário mandando os cabeçalhos.
 */
let internalActorSecret: string | null = null;
function internalSecret(): string {
  internalActorSecret ??= Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return internalActorSecret;
}
/**
 * Quando o fato aconteceu (spec fila-offline, tarefa 06). Só a chamada interna do lote leva o segredo do Worker junto dos instantes do registro;
 * pedido de fora (direto ou com os cabeçalhos no próprio lote) vale pela chegada, e ninguém escolhe o próprio horário.
 */
function factInstant(c: AuthContext): FactInstant {
  const now = new Date();
  const given = c.req.header(FACT_HEADERS.secret);
  const raw = c.req.header(FACT_HEADERS.rawAt);
  if (!given || internalActorSecret === null || given !== internalActorSecret || !raw || Number.isNaN(Date.parse(raw))) return arrivalInstant(now);
  const corrected = c.req.header(FACT_HEADERS.correctedAt);
  return resolveFactInstant({ rawAt: raw, correctedAt: corrected && !Number.isNaN(Date.parse(corrected)) ? corrected : null }, now);
}
/** A Jornada deste Promotor com o UUID dado (reenvio do início pela fila), ou `null`. */
function journeyOfPromoter(db: D1Database, companyId: string, promoterId: string, id: string) {
  return db.prepare("SELECT id,local_date,time_zone,started_at,ended_at FROM journeys WHERE id=?1 AND company_id=?2 AND promoter_id=?3").bind(id, companyId, promoterId).first();
}
const INTERNAL_SECRET_HEADER = "x-internal-actor-secret";
const INTERNAL_USER_HEADER = "x-internal-actor-user";
function internalActorId(c: AuthContext): string | null {
  const given = c.req.header(INTERNAL_SECRET_HEADER);
  const user = c.req.header(INTERNAL_USER_HEADER);
  return given && user && internalActorSecret !== null && given === internalActorSecret ? user : null;
}
async function currentUser(c: AuthContext) {
  const internalId = internalActorId(c);
  if (internalId) return internalUser(c, internalId);
  const supportToken = getCookie(c, supportCookieName(c));
  if (supportToken) {
    const support = await c.env.DB.prepare(`SELECT ss.id,ss.company_id,ss.master_user_id,ss.reason FROM support_sessions ss JOIN master_users m ON m.id=ss.master_user_id AND m.active=1
      WHERE ss.token_hash=?1 AND ss.expires_at>datetime('now') AND ss.ended_at IS NULL`).bind(await hashToken(supportToken)).first<{id:string;company_id:string;master_user_id:string;reason:string}>();
    if(!support)return null;
    const db=await sessionCompanyDatabase(c,support.company_id);c.set("companyDb",db);
    const user=await db.prepare(`SELECT u.id,u.company_id,c.name AS company_name,'Suporte Primor' AS username,NULL AS email,'admin' AS role,u.active,NULL AS password_hash,0 AS must_change_password,NULL AS temporary_password_expires_at,?2 AS support_master_id,?3 AS support_session_id,?4 AS support_reason
      FROM users u JOIN companies c ON c.id=u.company_id WHERE u.company_id=?1 AND u.role='admin' AND u.active=1 ORDER BY u.created_at LIMIT 1`).bind(support.company_id,support.master_user_id,support.id,support.reason).first<UserRow>();
    return user;
  }
  const token = getCookie(c, sessionCookieName(c)); if (!token) return null;
  const user=await c.env.DB.prepare(`SELECT u.id,u.company_id,c.name AS company_name,u.username,u.email,u.role,u.active,u.password_hash,u.must_change_password,u.temporary_password_expires_at,s.sync_only_until,s.device_hash,s.mfa_setup_pending FROM sessions s JOIN auth_users u ON u.id=s.user_id JOIN companies c ON c.id=u.company_id JOIN customers cu ON cu.id=c.customer_id WHERE s.token_hash=?1 AND s.expires_at>datetime('now') AND u.active=1 AND c.status='active' AND cu.status='active'`).bind(await hashToken(token)).first<UserRow>();
  if(user)c.set("companyDb",await sessionCompanyDatabase(c,user.company_id));
  return user;
}
/** O usuário do envio sem sessão. Usuário desativado também passa (o prazo e o instante já foram julgados pela assinatura); Empresa e Cliente precisam estar ativos. */
async function internalUser(c: AuthContext, userId: string) {
  const user = await c.env.DB.prepare(`SELECT u.id,u.company_id,c.name AS company_name,u.username,u.email,u.role,u.active,u.password_hash,u.must_change_password,u.temporary_password_expires_at FROM auth_users u JOIN companies c ON c.id=u.company_id JOIN customers cu ON cu.id=c.customer_id WHERE u.id=?1 AND c.status='active' AND cu.status='active'`).bind(userId).first<UserRow>();
  if (user) c.set("companyDb", await sessionCompanyDatabase(c, user.company_id));
  return user;
}
async function companyDatabase(c:AuthContext,companyId:string){
  const row=await c.env.DB.prepare("SELECT d1_binding_name,d1_provisioned FROM companies WHERE id=?1").bind(companyId).first<{d1_binding_name:string|null;d1_provisioned:number}>();
  if(!row||!row.d1_provisioned)throw new Error("Banco D1 da Empresa ainda não foi provisionado");
  const binding=row?.d1_binding_name;
  if(binding!==companyBindingName(companyId))throw new Error("Binding D1 da Empresa inválido");
  const db=c.env[binding];
  if(!db||typeof (db as D1Database).prepare!=="function")throw new Error("Banco D1 da Empresa não está provisionado");
  return db as D1Database;
}
/** Banco da Empresa da sessão. Sem banco utilizável a requisição falha fechada (503 controlado) e nunca cai no banco de controle. */
async function sessionCompanyDatabase(c:AuthContext,companyId:string){
  try{return await companyDatabase(c,companyId);}
  catch(error){
    console.error(JSON.stringify({error:"company_database_unavailable",companyId,reason:error instanceof Error?error.message:"desconhecido",path:c.req.path}));
    throw new HTTPException(503,{res:c.json({error:"Empresa sem banco operacional provisionado",code:"company_database_unavailable"},503)});
  }
}
function companyBindingName(companyId:string){return `COMPANY_${companyId.replace(/[^a-zA-Z0-9]/g,"_").toUpperCase()}`;}
function operationDatabase(c:AuthContext){
  const db=c.get("companyDb");
  if(!db)throw new Error("Banco da Empresa não definido nesta requisição: a rota precisa autenticar com requireUser antes de acessar dados operacionais");
  return db;
}
async function syncAuthUser(c:AuthContext,db:D1Database,userId:string){
  const user=await db.prepare("SELECT id,company_id,username,username_key,email,role,active,password_hash,must_change_password,temporary_password_expires_at,created_at FROM users WHERE id=?1").bind(userId).first<{id:string;company_id:string;username:string;username_key:string;email:string|null;role:Role;active:number;password_hash:string|null;must_change_password:number;temporary_password_expires_at:string|null;created_at:string}>();
  if(!user){await c.env.DB.prepare("DELETE FROM auth_users WHERE id=?1").bind(userId).run();await c.env.DB.prepare("DELETE FROM sessions WHERE user_id=?1").bind(userId).run();await c.env.DB.batch([c.env.DB.prepare("DELETE FROM user_second_factor WHERE user_id=?1").bind(userId),c.env.DB.prepare("DELETE FROM user_recovery_codes WHERE user_id=?1").bind(userId),c.env.DB.prepare("DELETE FROM login_challenges WHERE user_id=?1").bind(userId)]);return;}
  await c.env.DB.prepare(`INSERT INTO auth_users (id,company_id,username,username_key,email,role,active,password_hash,must_change_password,temporary_password_expires_at,created_at)
    VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11) ON CONFLICT(id) DO UPDATE SET company_id=excluded.company_id,username=excluded.username,username_key=excluded.username_key,email=excluded.email,role=excluded.role,active=excluded.active,password_hash=excluded.password_hash,must_change_password=excluded.must_change_password,temporary_password_expires_at=excluded.temporary_password_expires_at`)
    .bind(user.id,user.company_id,user.username,user.username_key,user.email,user.role,user.active,user.password_hash,user.must_change_password,user.temporary_password_expires_at,user.created_at).run();
  if(!user.active)await c.env.DB.prepare("DELETE FROM sessions WHERE user_id=?1").bind(userId).run();
}
/** Enquanto a senha for provisória, só /me e /change-password usam `allowPasswordChange`; o resto recebe 403 `password_change_required`. */
async function requireUser(c: AuthContext, options: { allowPasswordChange?: boolean; allowMfaSetup?: boolean } = {}) {
  const user = await currentUser(c); if (!user) { c.status(401); return null; }
  const syncOnly = syncOnlyVerdict(user.sync_only_until, c.req.method, c.req.path, d1Timestamp(new Date()));
  if (syncOnly.kind === "expired") { c.status(401); return null; }
  if (syncOnly.kind === "forbidden") throw new HTTPException(403, { res: c.json({ error: `${syncOnlyNotice(syncOnly.until)} Não é possível usar o app neste Aparelho.`, code: "device_sync_only" }, 403) });
  if (!options.allowPasswordChange && passwordChangePending(user)) throw new HTTPException(403, { res: c.json({ error: "Crie sua senha pessoal para continuar", code: "password_change_required" }, 403) });
  if (user.mfa_setup_pending && !options.allowMfaSetup && !options.allowPasswordChange) throw new HTTPException(403, { res: c.json({ error: "Configure o autenticador para continuar", code: "mfa_setup_required" }, 403) });
  return user;
}
async function currentMaster(c: AuthContext) { const token = getCookie(c, masterCookieName(c)); if (!token) return null; return c.env.DB.prepare(`SELECT m.id,m.username,m.email,m.active,m.password_hash,m.must_change_password,m.temporary_password_expires_at,m.mfa_enabled,s.mfa_verified,m.mfa_secret_ciphertext FROM master_sessions s JOIN master_users m ON m.id=s.master_user_id WHERE s.token_hash=?1 AND s.expires_at>datetime('now') AND m.active=1`).bind(await hashToken(token)).first<MasterRow>(); }
async function requireMaster(c: AuthContext) { const master = await currentMaster(c); if (!master) { c.status(401); return null; } if (master.must_change_password || !master.mfa_verified) { c.status(403); return null; } return master; }
// O dono da plataforma é o primeiro Master (quem fez o bootstrap, guardado em master_bootstrap_claim). Só ele ativa, desativa e redefine a senha de contas Master; ninguém redefine a dele.
/** Id do dono da plataforma (o Master do bootstrap) ou null quando a plataforma não tem dono registrado. */
async function platformOwnerId(c: AuthContext) {
  const claim = await c.env.DB.prepare("SELECT master_user_id AS id FROM master_bootstrap_claim WHERE singleton=1").first<{ id: string }>();
  return claim?.id ?? null;
}
async function writeMasterAudit(c: AuthContext, masterId: string, action: string, options: { customerId?: string; companyId?: string; supportSessionId?: string; detail?: string } = {}) {
  await c.env.DB.prepare(`INSERT INTO master_audit_log (id,master_user_id,customer_id,company_id,support_session_id,action,detail) VALUES (?1,?2,?3,?4,?5,?6,?7)`)
    .bind(crypto.randomUUID(), masterId, options.customerId ?? null, options.companyId ?? null, options.supportSessionId ?? null, action, options.detail ?? null).run();
}
// Versão mínima do app em toda resposta (spec fila-offline, tarefa 04): o app abaixo dela não inicia Visita, mas segue enviando a fila.
app.use("*", async (c, next) => {
  await next();
  c.header(MIN_APP_VERSION_HEADER, String(minAppVersionOf(c.env)));
});
// Corpo declarado como JSON precisa ser um objeto válido; `null`, lista ou texto solto nunca chegam aos handlers (evita 500 em `body.campo`).
// Só vale para content-type JSON: uploads binários e formulários passam direto.
app.use("*", async (c, next) => {
  if (["POST", "PUT", "PATCH"].includes(c.req.method) && /json/i.test(c.req.header("content-type") ?? "") && (await c.req.text()).trim() && !(await readJsonObject(c.req))) return bad(c, "Corpo da requisição inválido");
  await next();
});
app.use("*", async (c, next) => {
  const token = getCookie(c, supportCookieName(c));
  if (!token || c.req.path.startsWith("/api/master/")) { await next(); return; }
  const support = await c.env.DB.prepare(`SELECT ss.id,ss.master_user_id,ss.company_id FROM support_sessions ss JOIN master_users m ON m.id=ss.master_user_id AND m.active=1 WHERE ss.token_hash=?1 AND ss.expires_at>datetime('now') AND ss.ended_at IS NULL`)
    .bind(await hashToken(token)).first<{ id: string; master_user_id: string; company_id: string }>();
  if (!support) { await next(); return; }
  const auditId=crypto.randomUUID(); const detail=`${c.req.method} ${c.req.path} (iniciada)`;
  await c.env.DB.prepare(`INSERT INTO master_audit_log (id,master_user_id,company_id,support_session_id,action,detail) VALUES (?1,?2,?3,?4,'support.request',?5)`)
    .bind(auditId,support.master_user_id,support.company_id,support.id,detail).run();
  await next();
  await c.env.DB.prepare("UPDATE master_audit_log SET detail=?1 WHERE id=?2").bind(`${c.req.method} ${c.req.path} → ${c.res.status}`,auditId).run();
});

app.get("/master/status", async (c) => {
  const count = await c.env.DB.prepare("SELECT COUNT(*) AS count FROM master_users").first<{ count: number }>();
  return c.json({ initialized: Number(count?.count ?? 0) > 0, bootstrapAvailable: Boolean(c.env.MASTER_BOOTSTRAP_SECRET), mfaSetupAvailable: Boolean(await mfaKey(c)) });
});
app.post("/master/bootstrap", async (c) => {
  if (!c.env.MASTER_BOOTSTRAP_SECRET) return c.json({ error: "Configuração inicial do Master indisponível" }, 503);
  const body = await readJsonObject<{ setupSecret?: unknown; username?: unknown; email?: unknown; password?: unknown }>(c.req); if (!body) return bad(c, "Corpo da requisição inválido");
  const count = await c.env.DB.prepare("SELECT COUNT(*) AS count FROM master_users").first<{ count: number }>();
  if (Number(count?.count ?? 0) !== 0) return c.json({ error: "O acesso Master inicial já foi criado" }, 409);
  if (typeof body.setupSecret !== "string" || !bytesEqual(new TextEncoder().encode(body.setupSecret), new TextEncoder().encode(c.env.MASTER_BOOTSTRAP_SECRET))) return c.json({ error: "Credencial inicial inválida" }, 401);
  const username = normalizePersonName(body.username); const email = cleanText(body.email, 160).toLowerCase();
  if (!validPersonName(username) || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !validNewPassword(body.password, username)) return bad(c, "Informe nome, e-mail e senha forte válidos");
  const id = crypto.randomUUID();
  try {
    await c.env.DB.batch([
      c.env.DB.prepare("INSERT INTO master_users (id,username,username_key,email,password_hash,must_change_password,temporary_password_expires_at) VALUES (?1,?2,?3,?4,?5,1,datetime('now','+7 days'))").bind(id, username, personNameKey(username), email, await hashPassword(body.password as string)),
      c.env.DB.prepare("INSERT INTO master_bootstrap_claim (singleton,master_user_id) VALUES (1,?1)").bind(id),
    ]);
  } catch { return bad(c, "A configuração inicial do Master já foi usada ou o nome já existe", 409); }
  await writeMasterAudit(c, id, "master.bootstrap");
  return c.json({ ok: true }, 201);
});
app.post("/master/login", async (c) => {
  const body = await readJsonObject<{ username?: unknown; password?: unknown }>(c.req); if (!body) return bad(c, "Corpo da requisição inválido"); const username = normalizePersonName(body.username);
  if (!await allowLoginFromIp(c.env.LOGIN_RATE_LIMIT, c.req.header("CF-Connecting-IP"), "master")) return tooManyAttempts(c);
  const subject = validPersonName(username) ? personNameKey(username) : null;
  const blocked = await loginRefusal(c, "master", subject, "Nome ou senha invalidos");
  if (blocked) return blocked;
  const master = await c.env.DB.prepare("SELECT id,username,email,active,password_hash,must_change_password,temporary_password_expires_at,mfa_enabled FROM master_users WHERE username_key=?1")
    .bind(personNameKey(username)).first<MasterRow & { password_hash: string | null }>();
  const expired = Boolean(master?.must_change_password && master.temporary_password_expires_at && master.temporary_password_expires_at <= new Date().toISOString().slice(0, 19).replace("T", " "));
  if (!validPersonName(username) || typeof body.password !== "string" || !master?.active || expired || !master.password_hash || !(await verifyPassword(body.password, master.password_hash))) {
    if (subject) await noteLoginFailure(c, "master", subject);
    return c.json({ error: "Nome ou senha invalidos" }, 401);
  }
  if (!await mfaKey(c)) return c.json(MASTER_FACTOR_UNAVAILABLE, 503);
  if (master.mfa_enabled) return c.json({ mfa: { required: true, challengeToken: await createMasterChallenge(c.env.DB, master.id), expiresInMinutes: CHALLENGE_TTL_MINUTES } });
  return openMasterSession(c, master, { verified: false });
});
/** Segundo passo do login do Master: o código do aplicativo ou um de recuperação abre a sessão verificada. */
app.post("/master/login/mfa", async (c) => {
  if (!await allowLoginFromIp(c.env.LOGIN_RATE_LIMIT, c.req.header("CF-Connecting-IP"), "master")) return tooManyAttempts(c);
  const body = await readJsonObject<{ challengeToken?: unknown; code?: unknown; recoveryCode?: unknown }>(c.req); if (!body) return bad(c, "Corpo da requisição inválido");
  const key = await mfaKey(c); if (!key) return c.json(MASTER_FACTOR_UNAVAILABLE, 503);
  const result = await redeemMasterChallenge(c.env.DB, key, body.challengeToken, { code: body.code, recoveryCode: body.recoveryCode });
  if (!result.ok && result.reason === "key_mismatch") return c.json(MASTER_FACTOR_UNAVAILABLE, 503);
  if (!result.ok && result.reason === "invalid_challenge") return c.json({ error: "A entrada expirou. Informe nome e senha de novo.", code: "mfa_challenge_invalid" }, 401);
  if (!result.ok) {
    const refused = result.masterId ? await c.env.DB.prepare("SELECT username FROM master_users WHERE id=?1").bind(result.masterId).first<{ username: string }>() : null;
    if (refused) await noteLoginFailure(c, "master", personNameKey(refused.username));
    return c.json({ error: "Código inválido ou já usado. Confira o horário do celular ou use um código de recuperação.", code: "mfa_code_invalid" }, 401);
  }
  const master = await c.env.DB.prepare("SELECT id,username,email,must_change_password FROM master_users WHERE id=?1 AND active=1").bind(result.masterId).first<{ id: string; username: string; email: string; must_change_password: number }>();
  if (!master) return c.json({ error: "Nome ou senha invalidos" }, 401);
  if (result.usedRecoveryCode) await writeMasterAudit(c, master.id, "master.mfa.recovery_used", { detail: `Restam ${result.recoveryCodesRemaining ?? 0} códigos de recuperação` });
  return openMasterSession(c, master, { verified: true, recoveryCodesRemaining: result.recoveryCodesRemaining });
});
app.post("/master/change-password", async (c) => {
  const master = await currentMaster(c); if (!master) return c.json({ error: "Nao autenticado" }, 401);
  if (!master.must_change_password) return c.json({ error: "A conta nao precisa trocar a senha temporaria" }, 409);
  const body = await readJsonObject<{ password?: unknown; confirmation?: unknown }>(c.req); if (!body) return bad(c, "Corpo da requisição inválido");
  if (!validNewPassword(body.password, master.username) || body.password !== body.confirmation || !master.password_hash || await verifyPassword(body.password as string, master.password_hash)) return bad(c, "A nova senha deve ter 8-128 caracteres, ser diferente da temporaria e coincidir nos dois campos");
  const updated = await c.env.DB.prepare("UPDATE master_users SET password_hash=?1,must_change_password=0,temporary_password_expires_at=NULL WHERE id=?2 AND must_change_password=1").bind(await hashPassword(body.password as string), master.id).run();
  if (!updated.meta.changes) return c.json({ error: "A senha temporaria ja foi usada" }, 409);
  await writeMasterAudit(c, master.id, "master.password.changed");
  return c.json({ user: { id: master.id, username: master.username, email: master.email, mustChangePassword: false } });
});
app.post("/master/mfa/setup", async (c) => {
  const master=await currentMaster(c);if(!master)return c.json({error:"Não autenticado"},401);
  if(master.mfa_enabled||master.mfa_verified)return c.json({error:"MFA já configurado nesta conta"},409);
  if(!await mfaKey(c))return c.json({error:"Configure MASTER_MFA_ENCRYPTION_KEY antes de habilitar o Master"},503);
  const secret=generateTotpSecret();
  await c.env.DB.prepare("UPDATE master_users SET mfa_pending_ciphertext=?1 WHERE id=?2 AND mfa_enabled=0").bind(await encryptMfaSecret(c,secret,master.id),master.id).run();
  
  return c.json({secret,otpauthUri:otpauthUri(master.email,"Primor",secret)});
});
app.post("/master/mfa/confirm", async (c) => {
  const master=await currentMaster(c);if(!master)return c.json({error:"Não autenticado"},401);
  if(master.mfa_enabled||master.mfa_verified)return c.json({error:"MFA já configurado nesta conta"},409);
  const body = await readJsonObject<{code?:unknown}>(c.req); if (!body) return bad(c, "Corpo da requisição inválido");const stored=await c.env.DB.prepare("SELECT mfa_pending_ciphertext FROM master_users WHERE id=?1 AND active=1").bind(master.id).first<{mfa_pending_ciphertext:string|null}>();
  if(!stored?.mfa_pending_ciphertext)return c.json({error:"Inicie a configuração do autenticador novamente"},409);
  let secret:string;try{secret=await decryptMfaSecret(c,stored.mfa_pending_ciphertext,master.id);}catch{return c.json({error:"Configuração de criptografia MFA indisponível"},503);}
  const otpStep=await matchTotpStep(secret,body.code);if(otpStep===null)return bad(c,"Código inválido; confira o horário do autenticador",401);
  const recoveryCodes=generateRecoveryCodes();const stmts=await Promise.all(recoveryCodes.map(async code=>c.env.DB.prepare("INSERT INTO master_recovery_codes (id,master_user_id,code_hash) VALUES (?1,?2,?3)").bind(crypto.randomUUID(),master.id,await hashRecoveryCode(normalizeRecoveryCode(code) as string))));
  const packed=await encryptMfaSecret(c,secret,master.id);const sessionToken=getCookie(c,masterCookieName(c));
  await c.env.DB.batch([
    ...stmts,
    c.env.DB.prepare("UPDATE master_users SET mfa_secret_ciphertext=?1,mfa_pending_ciphertext=NULL,mfa_enabled=1,last_totp_step=?2 WHERE id=?3 AND mfa_enabled=0").bind(packed,otpStep,master.id),
    c.env.DB.prepare("UPDATE master_sessions SET mfa_verified=1,expires_at=datetime('now','+8 hours') WHERE token_hash=?1 AND master_user_id=?2").bind(await hashToken(sessionToken??""),master.id),
  ]);
  await writeMasterAudit(c,master.id,"master.mfa.enabled");
  return c.json({recoveryCodes});
});
app.get("/master/team", async (c) => {
  if (!await requireMaster(c)) return c.json({ error: "Não autenticado" }, 401);
  const rows = await c.env.DB.prepare("SELECT m.id,m.username,m.email,m.active,m.created_at,m.last_login_at,CASE WHEN b.master_user_id IS NULL THEN 0 ELSE 1 END AS is_owner FROM master_users m LEFT JOIN master_bootstrap_claim b ON b.master_user_id=m.id ORDER BY m.username").all();
  return c.json({ users: rows.results });
});
app.post("/master/team", async (c) => {
  const master = await requireMaster(c); if (!master) return c.json({ error: "Nao autenticado" }, 401);
  const body = await readJsonObject<{ username?: unknown; email?: unknown }>(c.req); if (!body) return bad(c, "Corpo da requisição inválido"); const username = normalizePersonName(body.username); const email = cleanText(body.email,160).toLowerCase();
  if (!validPersonName(username) || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return bad(c,"Informe nome e e-mail validos");
  const id = crypto.randomUUID(); const temporaryPassword = generateTemporaryPassword();
  try { await c.env.DB.prepare("INSERT INTO master_users (id,username,username_key,email,password_hash,must_change_password,temporary_password_expires_at) VALUES (?1,?2,?3,?4,?5,1,datetime('now','+7 days'))").bind(id,username,personNameKey(username),email,await hashPassword(temporaryPassword)).run(); }
  catch { return bad(c,"Ja existe uma conta Master com esse nome",409); }
  await writeMasterAudit(c,master.id,"master.user.create",{detail:`Conta criada para ${username}`});
  return c.json({ id, temporaryPassword, expiresInDays: 7 },201);
});
app.patch("/master/team/:id", async (c) => {
  const master = await requireMaster(c); if (!master) return c.json({ error: "Não autenticado" }, 401);
  const id = c.req.param("id"); const body = await readJsonObject<{active?:unknown}>(c.req); if (!body) return bad(c, "Corpo da requisição inválido");
  if (typeof body.active !== "boolean") return bad(c,"Informe o novo estado da conta");
  if (id===master.id&&!body.active) return bad(c,"Não é possível desativar a própria conta",409);
  const ownerId = await platformOwnerId(c);
  if (ownerId && ownerId !== master.id) {
    const alvo = id === ownerId ? "a conta do dono da plataforma" : `a conta ${id}`;
    await writeMasterAudit(c,master.id,"master.user.protected_attempt",{detail:`${master.username} tentou ${body.active?"reativar":"desativar"} ${alvo}`});
    return bad(c,"Só o dono da plataforma ativa ou desativa contas Master",403);
  }
  const result = await c.env.DB.prepare("UPDATE master_users SET active=?1 WHERE id=?2").bind(body.active?1:0,id).run();
  if (!result.meta.changes) return c.json({error:"Conta Master não encontrada"},404);
  if (!body.active) { await c.env.DB.prepare("DELETE FROM master_sessions WHERE master_user_id=?1").bind(id).run(); await c.env.DB.prepare("UPDATE support_sessions SET ended_at=datetime('now') WHERE master_user_id=?1 AND ended_at IS NULL").bind(id).run(); }
  await writeMasterAudit(c,master.id,"master.user.update",{detail:`Conta ${id} ${body.active?"ativada":"desativada"}`});
  return c.json({ok:true});
});
app.post("/master/team/:id/reset-password", async (c) => {
  const master = await requireMaster(c); if (!master) return c.json({ error: "Não autenticado" }, 401);
  const id=c.req.param("id"); const ownerId=await platformOwnerId(c);
  if(id===master.id)return bad(c,ownerId===master.id?"A senha do dono da plataforma só se redefine pelo acesso à Cloudflare do projeto":"Peça ao dono da plataforma para redefinir a sua senha",409);
  if(ownerId&&ownerId!==master.id){
    const alvo=id===ownerId?"a senha do dono da plataforma":`a senha da conta ${id}`;
    await writeMasterAudit(c,master.id,"master.user.protected_attempt",{detail:`${master.username} tentou redefinir ${alvo}`});
    return bad(c,"Só o dono da plataforma redefine a senha de contas Master",403);
  }
  const temporaryPassword=generateTemporaryPassword();
  const result=await c.env.DB.prepare("UPDATE master_users SET password_hash=?1,must_change_password=1,temporary_password_expires_at=datetime('now','+7 days') WHERE id=?2 AND active=1").bind(await hashPassword(temporaryPassword),id).run();
  if(!result.meta.changes)return c.json({error:"Conta ativa não encontrada"},404);
  await c.env.DB.prepare("DELETE FROM master_sessions WHERE master_user_id=?1").bind(id).run();
  const unlocked = await c.env.DB.prepare("SELECT username FROM master_users WHERE id=?1").bind(id).first<{ username: string }>();
  if (unlocked) await clearLoginFailures(c.env.DB, "master", personNameKey(unlocked.username));
  await writeMasterAudit(c,master.id,"master.password.reset",{detail:`Senha redefinida para conta ${id}`});
  return c.json({temporaryPassword});
});
app.get("/master/me", async (c) => { const master = await currentMaster(c); return master ? c.json({ user: { id: master.id, username: master.username, email: master.email, mustChangePassword: Boolean(master.must_change_password), mfaSetupRequired: !master.mfa_verified, ...(master.mfa_verified && master.mfa_enabled ? { recoveryCodesRemaining: await masterRecoveryCodesRemaining(c.env.DB, master.id) } : {}) } }) : c.json({ error: "Nao autenticado" }, 401); });
app.post("/master/logout", async (c) => {
  const master = await currentMaster(c); const token = getCookie(c, masterCookieName(c));
  if (token) await c.env.DB.prepare("DELETE FROM master_sessions WHERE token_hash=?1").bind(await hashToken(token)).run();
  if (master) await c.env.DB.prepare("UPDATE support_sessions SET ended_at=datetime('now') WHERE master_user_id=?1 AND ended_at IS NULL").bind(master.id).run();
  if (master) await writeMasterAudit(c, master.id, "master.logout");
  clearPrivateCookie(c, masterCookieName(c)); clearPrivateCookie(c, supportCookieName(c));
  return c.json({ ok: true });
});
app.get("/master/customers", async (c) => {
  if (!await requireMaster(c)) return c.json({ error: "Não autenticado" }, 401);
  const rows = await c.env.DB.prepare(`SELECT cu.id,cu.name,cu.contact_name,cu.contact_email,cu.phone,cu.plan_name,cu.billing_status,cu.billing_notes,cu.next_billing_at,cu.status,cu.created_at,
    COUNT(co.id) AS company_count,GROUP_CONCAT(co.name,' · ') AS company_names
    FROM customers cu LEFT JOIN companies co ON co.customer_id=cu.id GROUP BY cu.id ORDER BY cu.name`).all();
  return c.json({ customers: rows.results });
});
app.get("/master/companies", async (c) => {
  if (!await requireMaster(c)) return c.json({ error: "Não autenticado" }, 401);
  const rows = await c.env.DB.prepare(`SELECT co.id,co.customer_id,co.name,co.status,co.plan_name,cu.name AS customer_name,cu.status AS customer_status,co.d1_provisioned,
    cu.contact_name,cu.contact_email,
    (SELECT COUNT(*) FROM auth_users u WHERE u.company_id=co.id AND u.role='admin' AND u.active=1) AS has_admin
    FROM companies co JOIN customers cu ON cu.id=co.customer_id ORDER BY cu.name,co.name`).all();
  return c.json({ companies: rows.results });
});
app.post("/master/customers", async (c) => {
  const master = await requireMaster(c); if (!master) return c.json({ error: "Não autenticado" }, 401);
  const body = await readJsonObject<{ name?: unknown; companyName?: unknown; contactName?: unknown; contactEmail?: unknown; phone?: unknown; planName?: unknown; billingNotes?: unknown; nextBillingAt?: unknown }>(c.req); if (!body) return bad(c, "Corpo da requisição inválido");
  const name = cleanText(body.name, 140); const companyName = cleanText(body.companyName, 140); const contactName=normalizePersonName(body.contactName); const contactEmail=cleanText(body.contactEmail,160).toLowerCase();
  if (!name || !companyName) return bad(c, "Informe o nome do Cliente e da primeira Empresa");
  if (!validPersonName(contactName)) return bad(c, "Informe o nome valido do primeiro administrador");
  if (!contactEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) return bad(c, "Informe o e-mail valido do primeiro administrador");
  const customerId = crypto.randomUUID(); const companyId = crypto.randomUUID();
  await c.env.DB.batch([
    c.env.DB.prepare("INSERT INTO customers (id,name,contact_name,contact_email,phone,plan_name,billing_notes,next_billing_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8)").bind(customerId,name,contactName||null,contactEmail||null,cleanText(body.phone,50)||null,cleanText(body.planName,100)||null,cleanText(body.billingNotes,500)||null,cleanText(body.nextBillingAt,30)||null),
    c.env.DB.prepare("INSERT INTO companies (id,name,customer_id,plan_name) VALUES (?1,?2,?3,?4)").bind(companyId,companyName,customerId,cleanText(body.planName,100)||null),
  ]);
  await writeMasterAudit(c, master.id, "customer.create", { customerId, companyId });
  return c.json({ customerId, companyId }, 201);
});
app.patch("/master/customers/:id", async (c) => {
  const master = await requireMaster(c); if (!master) return c.json({ error: "Não autenticado" }, 401);
  const id = c.req.param("id"); const current = await c.env.DB.prepare("SELECT id,status FROM customers WHERE id=?1").bind(id).first<{ id: string; status: string }>();
  if (!current) return c.json({ error: "Cliente não encontrado" }, 404);
  const body = await readJsonObject<{ name?: unknown; contactName?: unknown; contactEmail?: unknown; phone?: unknown; planName?: unknown; billingStatus?: unknown; billingNotes?: unknown; nextBillingAt?: unknown; status?: unknown }>(c.req); if (!body) return bad(c, "Corpo da requisição inválido");
  if (body.billingStatus !== undefined && !["manual","paid","pending","overdue"].includes(String(body.billingStatus))) return bad(c, "Status de cobrança inválido");
  if (body.status !== undefined && !["active","suspended"].includes(String(body.status))) return bad(c, "Status do Cliente inválido");
  if (body.nextBillingAt !== undefined && body.nextBillingAt !== "" && !isRealCalendarDate(String(body.nextBillingAt))) return bad(c,"Informe a próxima cobrança como uma data válida (AAAA-MM-DD)");
  const contactEmail = body.contactEmail === undefined ? undefined : cleanText(body.contactEmail,160).toLowerCase();
  if (!contactEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) return bad(c, "Informe o e-mail valido do primeiro administrador");
  await c.env.DB.prepare(`UPDATE customers SET name=COALESCE(?1,name),contact_name=COALESCE(?2,contact_name),contact_email=COALESCE(?3,contact_email),phone=COALESCE(?4,phone),plan_name=COALESCE(?5,plan_name),billing_status=COALESCE(?6,billing_status),billing_notes=COALESCE(?7,billing_notes),next_billing_at=COALESCE(?8,next_billing_at),status=COALESCE(?9,status),updated_at=datetime('now') WHERE id=?10`)
    .bind(body.name === undefined ? null : cleanText(body.name,140),body.contactName === undefined ? null : cleanText(body.contactName,120),contactEmail === undefined ? null : contactEmail,body.phone === undefined ? null : cleanText(body.phone,50),body.planName === undefined ? null : cleanText(body.planName,100),body.billingStatus ?? null,body.billingNotes === undefined ? null : cleanText(body.billingNotes,500),body.nextBillingAt === undefined ? null : cleanText(body.nextBillingAt,30),body.status ?? null,id).run();
  await writeMasterAudit(c, master.id, "customer.update", { customerId: id, detail: "Dados comerciais atualizados" });
  return c.json({ ok: true });
});
app.post("/master/customers/:id/companies", async (c) => {
  const master = await requireMaster(c); if (!master) return c.json({ error: "Não autenticado" }, 401);
  const customerId = c.req.param("id"); const customer = await c.env.DB.prepare("SELECT id,plan_name,status FROM customers WHERE id=?1").bind(customerId).first<{ id: string; plan_name: string | null; status: string }>();
  if (!customer) return c.json({ error: "Cliente não encontrado" }, 404);
  const body = await readJsonObject<{ name?: unknown; planName?: unknown }>(c.req); if (!body) return bad(c, "Corpo da requisição inválido"); const name = cleanText(body.name,140); if (!name) return bad(c, "Informe o nome da Empresa");
  const companyId = crypto.randomUUID();
  await c.env.DB.prepare("INSERT INTO companies (id,name,customer_id,plan_name,status) VALUES (?1,?2,?3,?4,?5)").bind(companyId,name,customerId,cleanText(body.planName,100)||customer.plan_name,customer.status).run();
  await writeMasterAudit(c, master.id, "company.create", { customerId, companyId });
  return c.json({ companyId }, 201);
});
app.patch("/master/companies/:id", async (c) => {
  const master = await requireMaster(c); if (!master) return c.json({ error: "Não autenticado" }, 401);
  const companyId = c.req.param("id"); const company = await c.env.DB.prepare("SELECT id,customer_id FROM companies WHERE id=?1").bind(companyId).first<{ id: string; customer_id: string | null }>();
  if (!company) return c.json({ error: "Empresa não encontrada" }, 404);
  const body = await readJsonObject<{ name?: unknown; status?: unknown; planName?: unknown }>(c.req); if (!body) return bad(c, "Corpo da requisição inválido");
  if (body.status !== undefined && !["active","suspended"].includes(String(body.status))) return bad(c, "Status da Empresa inválido");
  if (body.name !== undefined && !cleanText(body.name,140)) return bad(c,"Informe o nome da Empresa");
  await c.env.DB.prepare("UPDATE companies SET name=COALESCE(?1,name),status=COALESCE(?2,status),plan_name=COALESCE(?3,plan_name) WHERE id=?4")
    .bind(body.name === undefined ? null : cleanText(body.name,140),body.status ?? null,body.planName === undefined ? null : cleanText(body.planName,100),companyId).run();
  await writeMasterAudit(c,master.id,"company.update",{customerId:company.customer_id ?? undefined,companyId,detail:"Empresa atualizada"});
  return c.json({ ok: true });
});
app.post("/master/companies/:id/admin", async (c) => {
  const master = await requireMaster(c); if (!master) return c.json({ error: "Não autenticado" }, 401);
  const companyId = c.req.param("id"); const company = await c.env.DB.prepare("SELECT id,customer_id FROM companies WHERE id=?1").bind(companyId).first<{ id: string; customer_id: string | null }>();
  if (!company) return c.json({ error: "Empresa não encontrada" }, 404);
  let db:D1Database;
  try{db=await companyDatabase(c,companyId);}catch{return c.json({error:"Provisione o banco da Empresa antes de criar o primeiro Admin"},409);}
  const existing = await db.prepare("SELECT COUNT(*) AS count FROM users WHERE company_id=?1 AND role='admin'").bind(companyId).first<{ count: number }>();
  if (Number(existing?.count ?? 0)) return c.json({ error: "Esta Empresa já tem um Admin" }, 409);
  const body = await readJsonObject<{ username?: unknown; email?: unknown }>(c.req); if (!body) return bad(c, "Corpo da requisição inválido"); const username = normalizePersonName(body.username); const email = cleanText(body.email,160).toLowerCase();
  if (!validPersonName(username) || (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) return bad(c, "Informe nome e e-mail válidos");
  const id = crypto.randomUUID(); const temporaryPassword = generateTemporaryPassword();
  if(await c.env.DB.prepare("SELECT id FROM auth_users WHERE username_key=?1").bind(personNameKey(username)).first())return bad(c,"Login indisponível",409);
  try { await db.prepare(`INSERT INTO users (id,company_id,username,username_key,email,role,password_hash,must_change_password,temporary_password_expires_at) VALUES (?1,?2,?3,?4,?5,'admin',?6,1,datetime('now','+7 days'))`).bind(id,companyId,username,personNameKey(username),email||null,await hashPassword(temporaryPassword)).run(); }
  catch { return bad(c, "Não foi possível criar: nome já cadastrado", 409); }
  await syncAuthUser(c,db,id);
  await writeMasterAudit(c, master.id, "company.first_admin.create", { customerId: company.customer_id ?? undefined, companyId });
  return c.json({ user: { id, username, email: email||null }, temporaryPassword, expiresInDays: 7 }, 201);
});
app.post("/master/companies/:id/provision", async (c) => {
  const master=await requireMaster(c);if(!master)return c.json({error:"Não autenticado"},401);
  const companyId=c.req.param("id");const company=await c.env.DB.prepare("SELECT id,customer_id,name FROM companies WHERE id=?1").bind(companyId).first<{id:string;customer_id:string|null;name:string}>();
  if(!company)return c.json({error:"Empresa não encontrada"},404);
  const binding=companyBindingName(companyId);const db=c.env[binding] as D1Database|undefined;
  if(!db||typeof db.prepare!=="function")return c.json({error:"Este ambiente ainda não tem o banco desta Empresa no Worker publicado. Falta criar o banco, registrá-lo em db/company-databases.json e publicar (docs/runbooks/acesso-master-central.md). Homologação e produção não compartilham Empresas nem bancos.",code:"company_binding_missing"},409);
  let missing:string[];
  try{missing=await missingOperationalSchema(db);}catch{return c.json({error:"Banco da Empresa não pôde ser lido para conferir o esquema"},409);}
  if(missing.length)return c.json({error:describeMissingSchema(missing),missing},409);
  try{
    const local=await db.prepare("SELECT id,name FROM companies WHERE id=?1").bind(companyId).first<{id:string;name:string}>();
    if(!local||local.name!==company.name)return c.json({error:"O banco não contém o cadastro esperado desta Empresa"},409);
  }catch{return c.json({error:"Banco não encontrado ou sem o cadastro da Empresa"},409);}
  await c.env.DB.prepare("UPDATE companies SET d1_binding_name=?1,d1_provisioned=1 WHERE id=?2").bind(binding,companyId).run();
  await writeMasterAudit(c,master.id,"company.database.provision",{customerId:company.customer_id??undefined,companyId,detail:"Binding validado e banco operacional ativado"});
  return c.json({ok:true,binding});
});
app.post("/master/companies/:id/photos/migrate", async (c) => {
  const master=await requireMaster(c);if(!master)return c.json({error:"Não autenticado"},401);
  const companyId=c.req.param("id");
  const company=await c.env.DB.prepare("SELECT id,customer_id FROM companies WHERE id=?1").bind(companyId).first<{id:string;customer_id:string|null}>();
  if(!company)return c.json({error:"Empresa não encontrada"},404);
  if(!c.env.PHOTOS)return c.json({error:"O bucket de fotos (R2) não está ligado a esta versão do Worker"},409);
  let db:D1Database;
  try{db=await companyDatabase(c,companyId);}catch{return c.json({error:"Empresa sem banco operacional provisionado"},409);}
  const body=await readJsonObject<{limit?:unknown;after?:unknown}>(c.req)??{};
  const result=await migratePhotosToR2(db,c.env.PHOTOS,companyId,{limit:typeof body.limit==="number"?body.limit:undefined,after:typeof body.after==="string"?body.after:undefined});
  await writeMasterAudit(c,master.id,"company.photos.migrate",{customerId:company.customer_id??undefined,companyId,detail:`${result.migrated} migradas, ${result.divergent.length} divergentes, ${result.remaining} restantes`});
  return c.json(result);
});
app.get("/master/audit", async (c) => {
  if (!await requireMaster(c)) return c.json({ error: "Não autenticado" }, 401);
  const rows = await c.env.DB.prepare(`SELECT a.id,a.action,a.detail,a.created_at,m.username AS master_name,cu.name AS customer_name,co.name AS company_name
    FROM master_audit_log a JOIN master_users m ON m.id=a.master_user_id LEFT JOIN customers cu ON cu.id=a.customer_id LEFT JOIN companies co ON co.id=a.company_id ORDER BY a.created_at DESC LIMIT 200`).all();
  return c.json({ entries: rows.results });
});
app.post("/master/support/start", async (c) => {
  const master = await requireMaster(c); if (!master) return c.json({ error: "Não autenticado" }, 401);
  const body = await readJsonObject<{ companyId?: unknown; reason?: unknown }>(c.req); if (!body) return bad(c, "Corpo da requisição inválido"); const companyId = cleanText(body.companyId,80); const reason = cleanText(body.reason,500);
  if (!companyId || reason.length < 10) return bad(c, "Selecione uma Empresa e descreva o motivo do suporte (mínimo de 10 caracteres)");
  const company = await c.env.DB.prepare("SELECT id,name,customer_id FROM companies WHERE id=?1").bind(companyId).first<{ id: string; name: string; customer_id: string | null }>();
  if (!company) return c.json({ error: "Empresa não encontrada" }, 404);
  const supportDb=await companyDatabase(c,companyId);
  const admin = await supportDb.prepare("SELECT id FROM users WHERE company_id=?1 AND role='admin' AND active=1 LIMIT 1").bind(companyId).first<{ id: string }>();
  if (!admin) return c.json({ error: "Crie o Admin da Empresa antes de iniciar o suporte" }, 409);
  const token = crypto.randomUUID() + crypto.randomUUID(); const sessionId = crypto.randomUUID();
  await c.env.DB.prepare("UPDATE support_sessions SET ended_at=datetime('now') WHERE master_user_id=?1 AND ended_at IS NULL").bind(master.id).run();
  await c.env.DB.prepare("INSERT INTO support_sessions (id,master_user_id,company_id,reason,token_hash,expires_at) VALUES (?1,?2,?3,?4,?5,datetime('now','+30 minutes'))")
    .bind(sessionId,master.id,companyId,reason,await hashToken(token)).run();
  await writeMasterAudit(c, master.id, "support.start", { customerId: company.customer_id ?? undefined, companyId, supportSessionId: sessionId, detail: reason });
  setPrivateCookie(c, supportCookieName(c), token, 30 * 60);
  return c.json({ company: company.name, expiresInMinutes: 30 });
});
app.get("/master/support/current", async (c) => {
  const token = getCookie(c, supportCookieName(c)); if (!token) return c.json({ active: false });
  const session = await c.env.DB.prepare(`SELECT ss.id,ss.reason,ss.expires_at,co.id AS company_id,co.name AS company_name,m.username AS master_name FROM support_sessions ss JOIN companies co ON co.id=ss.company_id JOIN master_users m ON m.id=ss.master_user_id WHERE ss.token_hash=?1 AND ss.expires_at>datetime('now') AND ss.ended_at IS NULL`)
    .bind(await hashToken(token)).first();
  return c.json({ active: Boolean(session), session: session ?? null });
});
app.post("/master/support/end", async (c) => {
  const token = getCookie(c, supportCookieName(c));
  if (token) {
    const support = await c.env.DB.prepare("SELECT id,master_user_id,company_id FROM support_sessions WHERE token_hash=?1 AND ended_at IS NULL").bind(await hashToken(token)).first<{ id: string; master_user_id: string; company_id: string }>();
    if (support) { await c.env.DB.prepare("UPDATE support_sessions SET ended_at=datetime('now') WHERE id=?1").bind(support.id).run(); await writeMasterAudit(c,support.master_user_id,"support.end",{companyId:support.company_id,supportSessionId:support.id}); }
  }
  clearPrivateCookie(c, supportCookieName(c)); return c.json({ ok: true });
});

app.get("/health", async (c) => { let database = "unavailable"; try { await c.env.DB.prepare("SELECT 1").first(); database = "connected"; } catch { /* report worker health even if D1 is unavailable */ } return c.json({ ok: true, service: "sistema-pdv-v2", environment: normalizeEnvironment(c.env.APP_ENV), version: normalizeVersion(c.env.APP_VERSION), database, timestamp: new Date().toISOString() }); });
app.get("/setup-status", async (c) => c.json({ initialized: true }));

/** Abre a sessão completa (ou restrita à configuração do autenticador) e monta a resposta de login. */
async function openLoginSession(c: AuthContext, user: UserRow, options: { deviceHash: string | null; syncOnlyUntil: string | null; deviceState: string; setupPending: boolean; recoveryCodesRemaining?: number }) {
  await clearLoginFailures(c.env.DB, "user", personNameKey(user.username));
  await touchUserAccess(c.env.DB, { userId: user.id, companyId: user.company_id, role: user.role });
  if (user.must_change_password) await recordSecurityEvent(c.env.DB, { companyId: user.company_id, userId: user.id, userName: user.username, type: "temporary_password_login" });
  const token = crypto.randomUUID() + crypto.randomUUID();
  await c.env.DB.prepare("INSERT INTO sessions (id,user_id,token_hash,expires_at,device_hash,sync_only_until,mfa_setup_pending) VALUES (?1,?2,?3,datetime('now','+8 hours'),?4,?5,?6)").bind(crypto.randomUUID(), user.id, await hashToken(token), options.deviceHash, options.syncOnlyUntil, options.setupPending ? 1 : 0).run();
  setSessionCookie(c, token);
  return c.json({ user: { ...publicUser({ ...user, mfa_setup_pending: options.setupPending ? 1 : 0 }), deviceState: options.deviceState, ...(options.syncOnlyUntil ? { syncOnlyUntil: options.syncOnlyUntil } : {}) }, device: { state: options.deviceState, ...(options.syncOnlyUntil ? { syncOnlyUntil: options.syncOnlyUntil, notice: syncOnlyNotice(options.syncOnlyUntil) } : {}) }, ...(options.recoveryCodesRemaining === undefined ? {} : { recoveryCodesRemaining: options.recoveryCodesRemaining }) });
}
/** Admin, Admin Terceiro e Diretoria: depois da senha vem o segundo fator. Sem chave de cifra no ambiente o login fecha (503), nunca abre só com a senha. */
async function secondFactorStep(c: AuthContext, user: UserRow, gate: { deviceHash: string | null; syncOnlyUntil: string | null; state: string }) {
  if (!roleNeedsSecondFactor(user.role)) return null;
  if (!await userFactorKey(c.env)) return c.json({ error: "A verificação em duas etapas não está disponível neste ambiente. Avise o dono do produto.", code: "second_factor_unavailable" }, 503);
  if (!await secondFactorEnabled(c.env.DB, user.id)) return openLoginSession(c, user, { deviceHash: gate.deviceHash, syncOnlyUntil: gate.syncOnlyUntil, deviceState: gate.state, setupPending: true });
  const challengeToken = await createChallenge(c.env.DB, { userId: user.id, deviceHash: gate.deviceHash, syncOnlyUntil: gate.syncOnlyUntil });
  return c.json({ mfa: { required: true, challengeToken, expiresInMinutes: CHALLENGE_TTL_MINUTES } });
}
/** Quem agiu, para o registro de segurança: o Master em sessão de suporte vale como suporte, nunca como o Admin que ele emula. */
function securityActor(actor: UserRow): SecurityActor { return actor.support_master_id ? { kind: "master", id: actor.support_master_id, name: actor.username } : { kind: "user", id: actor.id, name: actor.username }; }
/**
 * Soma um erro de login. O erro que bloqueia a conta (o 5º) apaga os desafios de segundo fator ainda abertos, para quem já tinha a
 * senha não continuar tentando códigos neles durante o bloqueio, e, para uma pessoa da Empresa, entra no registro de segurança
 * (uma vez por bloqueio).
 */
async function noteLoginFailure(c: AuthContext, scope: LoginScope, subject: string) {
  const result = await recordLoginFailure(c.env.DB, scope, subject);
  if (!result.lockedNow) return;
  if (scope === "master") {
    const master = await c.env.DB.prepare("SELECT id FROM master_users WHERE username_key=?1").bind(subject).first<{ id: string }>();
    if (master) await c.env.DB.prepare("DELETE FROM master_login_challenges WHERE master_user_id=?1").bind(master.id).run();
    return;
  }
  const user = await c.env.DB.prepare("SELECT id,company_id,username FROM auth_users WHERE username_key=?1").bind(subject).first<{ id: string; company_id: string; username: string }>();
  if (!user) return;
  await c.env.DB.prepare("DELETE FROM login_challenges WHERE user_id=?1").bind(user.id).run();
  await recordSecurityEvent(c.env.DB, { companyId: user.company_id, userId: user.id, userName: user.username, type: "account_locked" });
}
/** Abre a sessão do Master. Sem o autenticador verificado ela nasce restrita: só troca de senha e configuração do autenticador respondem. */
async function openMasterSession(c: AuthContext, master: { id: string; username: string; email: string; must_change_password?: number }, options: { verified: boolean; recoveryCodesRemaining?: number }) {
  await clearLoginFailures(c.env.DB, "master", personNameKey(master.username));
  const token = crypto.randomUUID() + crypto.randomUUID();
  await c.env.DB.prepare("INSERT INTO master_sessions (id,master_user_id,token_hash,expires_at,mfa_verified) VALUES (?1,?2,?3,datetime('now','+8 hours'),?4)").bind(crypto.randomUUID(), master.id, await hashToken(token), options.verified ? 1 : 0).run();
  await c.env.DB.prepare("UPDATE master_users SET last_login_at=datetime('now') WHERE id=?1").bind(master.id).run();
  setPrivateCookie(c, masterCookieName(c), token, SESSION_TTL_SECONDS);
  await writeMasterAudit(c, master.id, options.verified ? "master.login" : "master.login.setup_pending");
  return c.json({ user: { id: master.id, username: master.username, email: master.email, mustChangePassword: Boolean(master.must_change_password), mfaSetupRequired: !options.verified }, ...(options.recoveryCodesRemaining === undefined ? {} : { recoveryCodesRemaining: options.recoveryCodesRemaining }) });
}
const MASTER_FACTOR_UNAVAILABLE = { error: "A verificação em duas etapas não está disponível neste ambiente. Avise o dono do produto.", code: "second_factor_unavailable" } as const;
/** Limite por IP excedido: a mesma recusa serve ao login das pessoas e ao do Master. */
function tooManyAttempts(c: AuthContext) {
  c.header("retry-after", "60");
  return c.json({ error: "Muitas tentativas. Aguarde um minuto e tente de novo.", code: "too_many_requests" }, 429);
}
/** Antes de conferir a senha: conta bloqueada (mesmo 401 de senha errada), Turnstile exigido ou Turnstile fora do ar. */
async function loginRefusal(c: AuthContext, scope: LoginScope, subject: string | null, genericError: string) {
  if (!subject) return null;
  const decision = await guardLoginAttempt({ db: c.env.DB, scope, subject, env: c.env, token: c.req.header("x-turnstile-token"), ip: c.req.header("CF-Connecting-IP"), hostname: new URL(c.req.url).hostname });
  if (decision.kind === "proceed") return null;
  if (decision.kind === "locked") return c.json({ error: genericError }, 401);
  if (decision.kind === "challenge") return c.json({ error: "Confirme a verificação de segurança para continuar.", code: "turnstile_required", siteKey: decision.siteKey }, 403);
  return c.json({ error: "A verificação de segurança está indisponível. Tente de novo em alguns minutos.", code: "turnstile_unavailable" }, 503);
}
app.post("/login", async (c) => {
  const body = await readJsonObject<{ username?: unknown; password?: unknown; deviceId?: unknown }>(c.req); if (!body) return bad(c, "Corpo da requisição inválido"); const username = normalizePersonName(body.username);
  if (!await allowLoginFromIp(c.env.LOGIN_RATE_LIMIT, c.req.header("CF-Connecting-IP"), "user")) return tooManyAttempts(c);
  const subject = validPersonName(username) ? personNameKey(username) : null;
  const blocked = await loginRefusal(c, "user", subject, "Usuário ou senha inválidos");
  if (blocked) return blocked;
  const refuseLogin = async () => { if (subject) await noteLoginFailure(c, "user", subject); return c.json({ error: "Usuário ou senha inválidos" }, 401); };
  const user = await c.env.DB.prepare("SELECT u.id,u.company_id,c.name AS company_name,u.username,u.email,u.role,u.active,u.password_hash,u.must_change_password,u.temporary_password_expires_at FROM auth_users u JOIN companies c ON c.id=u.company_id JOIN customers cu ON cu.id=c.customer_id WHERE u.username_key=?1 AND c.status='active' AND cu.status='active'").bind(personNameKey(username)).first<UserRow>();
  const expired = Boolean(user && temporaryPasswordExpired(user, new Date()));
  if (!validPersonName(username) || typeof body.password !== "string" || !user?.password_hash || !user.active || expired || !(await verifyPassword(body.password, user?.password_hash ?? ""))) return refuseLogin();
  let db:D1Database;
  try { db=await companyDatabase(c,user.company_id); } catch { return c.json({error:"Empresa sem banco operacional provisionado"},503); }
  const localUser=await db.prepare("SELECT id,company_id,password_hash,active FROM users WHERE id=?1 AND company_id=?2").bind(user.id,user.company_id).first<{id:string;company_id:string;password_hash:string|null;active:number}>();
  if(!localUser?.active||!localUser.password_hash||!(await verifyPassword(body.password,localUser.password_hash)))return refuseLogin();
  await syncAuthUser(c,db,user.id);
  const gate = await gateDeviceLogin({ db, user, rawInstallId: body.deviceId, userAgent: c.req.header("user-agent"), passwordChangePending: passwordChangePending(user) });
  if (gate.kind === "refused") return c.json(gate.refusal.body, gate.refusal.status);
  const factorStep = await secondFactorStep(c, user, gate);
  if (factorStep) return factorStep;
  return openLoginSession(c, user, { deviceHash: gate.deviceHash, syncOnlyUntil: gate.syncOnlyUntil, deviceState: gate.state, setupPending: false });
});
app.post("/change-password", async (c) => { const user = await requireUser(c, { allowPasswordChange: true }); if (!user) return c.json({ error: "Não autenticado" }, 401); const body = await readJsonObject<{ password?: unknown; confirmation?: unknown }>(c.req); if (!body) return bad(c, "Corpo da requisição inválido"); if (!validNewPassword(body.password, user.username) || body.password !== body.confirmation || await verifyPassword(body.password as string, user.password_hash ?? "")) return bad(c, "A nova senha deve ter 8-128 caracteres, ser diferente da provisória e coincidir nos dois campos"); await operationDatabase(c).prepare("UPDATE users SET password_hash=?1,must_change_password=0,temporary_password_expires_at=NULL,first_access_at=datetime('now') WHERE id=?2").bind(await hashPassword(body.password as string), user.id).run(); await syncAuthUser(c,operationDatabase(c),user.id); const sessionToken = getCookie(c, sessionCookieName(c)); const deviceRefusal = await bindAfterPasswordChange(operationDatabase(c), c.env.DB, user, sessionToken ? await hashToken(sessionToken) : null, c.req.header("user-agent")); if (deviceRefusal) { await c.env.DB.prepare("DELETE FROM sessions WHERE token_hash=?1").bind(await hashToken(sessionToken as string)).run(); clearPrivateCookie(c, sessionCookieName(c)); return c.json(deviceRefusal.body, deviceRefusal.status); } return c.json({ user: { ...publicUser(user), mustChangePassword: false } }); });
app.get("/me", async (c) => {
  const user = await requireUser(c, { allowPasswordChange: true });
  if (!user) return c.json({ error: "Não autenticado" }, 401);
  const deviceState = user.support_master_id ? "not_applicable" : await currentDeviceState(operationDatabase(c), user, { deviceHash: user.device_hash ?? null, syncOnlyUntil: user.sync_only_until ?? null });
  return c.json({ user: { ...publicUser(user), deviceState } });
});
app.post("/logout", async (c) => { const token = getCookie(c, sessionCookieName(c)); if (token) await c.env.DB.prepare("DELETE FROM sessions WHERE token_hash=?1").bind(await hashToken(token)).run(); clearPrivateCookie(c, sessionCookieName(c)); return c.json({ ok: true }); });

app.get("/checklist/config", async (c) => {
  const actor = await requireUser(c); if (!actor) return c.json({ error: "Não autenticado" }, 401);
  if (!roleIsAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403);
  const db = operationDatabase(c);
  const [config, photoStorage] = await Promise.all([loadChecklistConfig(db, actor.company_id), new D1PhotoStorage(db).usage(actor.company_id)]);
  return c.json({ ...config, photoStorage });
});
app.put("/checklist/draft", async (c) => {
  const actor = await requireUser(c); if (!actor) return c.json({ error: "Não autenticado" }, 401);
  if (!roleIsAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403);
  const body = await readJsonObject<{ items?: unknown }>(c.req); if (!body) return bad(c, "Corpo da requisição inválido");
  // A marca "pontua" só aceita Pilares que existem na configuração da Nota.
  const pillarIds = new Set((await loadScoreConfig(operationDatabase(c), actor.company_id)).config.checklistPillars.map((pillar) => pillar.id));
  const parsed = parseDraftItems(body.items, undefined, pillarIds);
  if (!parsed.items) return bad(c, parsed.error, parsed.status);
  const saved = await saveChecklistDraft(operationDatabase(c), { companyId: actor.company_id, actorId: actor.id, items: parsed.items });
  if (!saved.ok) return bad(c, saved.error, saved.status);
  return c.json({ draftId: saved.draftId, itemCount: parsed.items.length });
});
app.patch("/checklist/draft/publish", async (c) => {
  const actor = await requireUser(c); if (!actor) return c.json({ error: "Não autenticado" }, 401);
  if (!roleIsAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403);
  let body: { draftId?: unknown } = {}; try { body = await c.req.json(); } catch { /* corpo vazio: publica o rascunho atual */ }
  const published = await publishChecklistDraft(operationDatabase(c), { companyId: actor.company_id, expectedDraftId: typeof body.draftId === "string" ? body.draftId : undefined });
  if (!published.ok) return bad(c, published.error, published.status);
  return c.json({ ok: true, versionId: published.versionId, version: published.version });
});

async function companyFormFields(db:D1Database,companyId:string):Promise<Record<FormKind,FormField[]>> {
  const rows = await db.prepare("SELECT form_kind,field_key,label,answer_type,required,active FROM form_field_configs WHERE company_id=?1 ORDER BY form_kind,position")
    .bind(companyId).all<{form_kind:FormKind;field_key:string;label:string;answer_type:AnswerType;required:number;active:number}>();
  const forms = Object.fromEntries(formSections.map(({kind}) => {
    const stored = rows.results.filter((row) => row.form_kind === kind);
    const fields:FormField[] = stored.length ? stored.map((row) => ({
      key:row.field_key,label:row.label,answerType:row.answer_type,required:Boolean(row.required),active:Boolean(row.active),
      locked:coreFields[kind].some((field) => field.key === row.field_key),
      adjustable:coreFields[kind].some((field) => field.key === row.field_key && field.adjustable),
    })) : coreFields[kind].map((field) => ({...field}));
    return [kind,fields];
  })) as Record<FormKind,FormField[]>;
  return forms;
}

async function loadVisitFormRecords(db:D1Database,companyId:string,visitId:string){
  const [records,extraRows]=await Promise.all([db.prepare(`
    SELECT v.id,v.event_id,'validity' AS kind,v.product_id,p.name AS product_name,v.expiration_date,v.quantity,
      NULL AS observation,NULL AS observed_price,NULL AS competitor_name,NULL AS competitor_price,v.created_at AS created_at
    FROM visit_validities v LEFT JOIN products p ON p.id=v.product_id AND p.company_id=v.company_id
    WHERE v.company_id=?1 AND v.visit_id=?2
    UNION ALL
    SELECT s.id,s.event_id,'stockout',s.product_id,p.name,NULL,NULL,s.observation,NULL,NULL,NULL,s.created_at
    FROM visit_stockouts s LEFT JOIN products p ON p.id=s.product_id AND p.company_id=s.company_id
    WHERE s.company_id=?1 AND s.visit_id=?2
    UNION ALL
    SELECT pc.id,pc.event_id,'price',pc.product_id,p.name,NULL,NULL,NULL,pc.observed_price,pc.competitor_name,pc.competitor_price,pc.created_at
    FROM visit_price_checks pc LEFT JOIN products p ON p.id=pc.product_id AND p.company_id=pc.company_id
    WHERE pc.company_id=?1 AND pc.visit_id=?2
    ORDER BY created_at DESC`)
    .bind(companyId,visitId).all<{id:string;event_id:string;kind:FormKind;product_id:string;product_name:string|null;expiration_date:string|null;quantity:number|null;observation:string|null;observed_price:number|null;competitor_name:string|null;competitor_price:number|null;created_at:string}>(),
    db.prepare("SELECT event_id,field_key,label_snapshot,answer_json FROM visit_form_extra_answers WHERE company_id=?1 AND visit_id=?2 ORDER BY created_at")
      .bind(companyId,visitId).all<{event_id:string;field_key:string;label_snapshot:string;answer_json:string}>(),
  ]);
  const extrasByEvent=new Map<string,Array<{key:string;label:string;value:string|number|boolean}>>();
  for(const row of extraRows.results){
    let value:unknown;try{value=JSON.parse(row.answer_json);}catch{continue;}
    if(typeof value!=="string"&&typeof value!=="number"&&typeof value!=="boolean")continue;
    const existing=extrasByEvent.get(row.event_id)??[];
    existing.push({key:row.field_key,label:row.label_snapshot,value});extrasByEvent.set(row.event_id,existing);
  }
  return records.results.map((record)=>({...record,extras:extrasByEvent.get(record.event_id)??[]}));
}

app.get("/form-fields/config", async (c) => {
  const actor = await requireUser(c); if (!actor) return c.json({ error: "Não autenticado" }, 401);
  if (!roleIsAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403);
  return c.json({forms:await companyFormFields(operationDatabase(c),actor.company_id)});
});

app.put("/form-fields/:kind", async (c) => {
  const actor = await requireUser(c); if (!actor) return c.json({ error: "Não autenticado" }, 401);
  if (!roleIsAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403);
  const kind = c.req.param("kind") as FormKind;
  if (!formSections.some((section) => section.kind === kind)) return bad(c,"Formulário inválido");
  const body = await readJsonObject<{fields?:unknown}>(c.req); if (!body) return bad(c, "Corpo da requisição inválido");
  if (!Array.isArray(body.fields) || body.fields.length < coreFields[kind].length || body.fields.length > 40) return bad(c,"Informe os campos essenciais e até 40 campos no total");
  const fields:FormField[] = [];
  const seen = new Set<string>();
  for (const raw of body.fields) {
    if (!raw || typeof raw !== "object") return bad(c,"Campo inválido");
    const field = raw as Record<string,unknown>;
    const key = typeof field.key === "string" ? field.key : "";
    const label = typeof field.label === "string" ? field.label.trim() : "";
    if (!key || seen.has(key) || !label || label.length > 120 || typeof field.required !== "boolean" || typeof field.active !== "boolean") return bad(c,"Chave, rótulo ou estado inválido");
    const core = coreFields[kind].find((item) => item.key === key);
    if (core) {
      if (field.answerType !== core.answerType) return bad(c,"Campos essenciais não podem mudar de tipo");
      if (!core.adjustable && (field.required !== core.required || field.active !== true)) return bad(c,"Campos essenciais não podem mudar de tipo, obrigatoriedade ou estado");
    } else if (!/^extra_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(key) || !extraAnswerTypes.some((item) => item.value === field.answerType)) return bad(c,"Tipo ou chave de campo extra inválido");
    seen.add(key);
    fields.push({key,label,answerType:field.answerType as AnswerType,required:field.required,active:field.active,locked:Boolean(core),...(core?.adjustable?{adjustable:true}:{})});
  }
  if (coreFields[kind].some((field) => !seen.has(field.key))) return bad(c,"Todos os campos essenciais devem estar presentes");
  const db = operationDatabase(c);
  await db.batch([
    db.prepare("DELETE FROM form_field_configs WHERE company_id=?1 AND form_kind=?2").bind(actor.company_id,kind),
    ...fields.map((field,index) => db.prepare("INSERT INTO form_field_configs (id,company_id,form_kind,field_key,label,answer_type,required,active,position) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9)")
      .bind(crypto.randomUUID(),actor.company_id,kind,field.key,field.label,field.answerType,field.required?1:0,field.active?1:0,index+1)),
  ]);
  return c.json({ok:true,fields});
});

app.get("/regions", async (c) => {
  const actor = await requireUser(c);
  if (!actor) return c.json({ error: "Não autenticado" }, 401);
  if (roleIsAdmin(actor.role)) {
    const rows = await operationDatabase(c).prepare("SELECT id,name,time_zone,active FROM regions WHERE company_id=?1 ORDER BY name")
      .bind(actor.company_id).all();
    return c.json({ regions: rows.results });
  }
  if (actor.role === "supervisor" || roleIsPromoter(actor.role)) {
    const rows = await operationDatabase(c).prepare(`SELECT r.id,r.name,r.time_zone,r.active FROM users u
      JOIN regions r ON r.id=u.region_id AND r.company_id=u.company_id
      WHERE u.id=?1 AND u.company_id=?2 AND r.active=1`)
      .bind(actor.id, actor.company_id).all();
    return c.json({ regions: rows.results });
  }
  return c.json({ regions: [] });
});

app.get("/field/package", async (c) => {
  const actor = await requireUser(c);
  if (!actor) return c.json({ error: "Não autenticado" }, 401);
  if (!roleIsPromoter(actor.role)) return c.json({ error: "Somente Promotores recebem o pacote de campo" }, 403);
  const region = await operationDatabase(c).prepare(`SELECT r.id,r.name,r.time_zone FROM users u
    JOIN regions r ON r.id=u.region_id AND r.company_id=u.company_id
    WHERE u.id=?1 AND u.company_id=?2 AND u.active=1 AND r.active=1`)
    .bind(actor.id, actor.company_id).first<{ id: string; name: string; time_zone: string }>();
  if (!region) return c.json({ error: "Seu usuário precisa de uma Região ativa para baixar o pacote" }, 409);
  const localDate = localDateInTimeZone(new Date(), region.time_zone);
  if (!localDate) return c.json({ error: "Fuso horário da Região inválido" }, 409);
  const fromDate = shiftCalendarDate(localDate, -2);
  const throughDate = shiftCalendarDate(localDate, 1);
  const visitFromDate = shiftCalendarDate(localDate, -6);

  // Registra a revisão entregue de cada Rota de hoje em diante ANTES de ler as Rotas: se o Admin editar no meio, a revisão registrada nunca é mais nova que a lista enviada.
  await operationDatabase(c).batch([deliveryStatement(operationDatabase(c), actor.company_id, actor.id, localDate, throughDate, actor.device_hash ?? null)]);

  const [routeRows, pdvRows, productRows, checklistVersion, visits, formFields, deletedRoutes, deliveredRoutes, dayOffDates] = await Promise.all([
    operationDatabase(c).prepare(`SELECT r.id,r.route_date,r.promoter_id,u.username AS promoter_name,p.id AS pdv_id,p.name AS pdv_name,p.clifor,rs.order_index
      FROM routes r JOIN users u ON u.id=r.promoter_id JOIN route_stops rs ON rs.route_id=r.id
      JOIN pdvs p ON p.id=rs.pdv_id
      WHERE r.company_id=?1 AND r.promoter_id=?2 AND r.route_date BETWEEN ?3 AND ?4
        AND rs.removed_at IS NULL AND p.active=1 AND p.region_id=?5
      ORDER BY r.route_date,rs.order_index`)
      .bind(actor.company_id, actor.id, fromDate, throughDate, region.id).all(),
    operationDatabase(c).prepare(`SELECT id,name,clifor,address,city,state FROM pdvs
      WHERE company_id=?1 AND region_id=?2 AND active=1 ORDER BY name`)
      .bind(actor.company_id, region.id).all(),
    operationDatabase(c).prepare(`SELECT pp.pdv_id,pr.id,pr.name,pr.brand,pr.sku FROM product_pdvs pp
      JOIN pdvs p ON p.id=pp.pdv_id JOIN products pr ON pr.id=pp.product_id
      WHERE p.company_id=?1 AND p.region_id=?2 AND p.active=1 AND pr.company_id=?1 AND pr.active=1
      ORDER BY pp.pdv_id,pr.name`)
      .bind(actor.company_id, region.id).all(),
    operationDatabase(c).prepare(`SELECT id,version_number FROM checklist_versions
      WHERE company_id=?1 AND state='PUBLISHED' AND is_current=1 LIMIT 1`)
      .bind(actor.company_id).first<{ id: string; version_number: number }>(),
    operationDatabase(c).prepare(`SELECT v.id,v.status,v.started_at,v.completed_at,v.local_date,v.boxes_generated,v.no_products_found,
        v.sequence_justification,v.annulled_at,v.annulment_reason,?3 AS promoter_name,p.id AS pdv_id,p.name AS pdv_name,p.clifor
      FROM visits v JOIN pdvs p ON p.id=v.pdv_id
      WHERE v.company_id=?1 AND v.promoter_id=?2 AND (v.started_at>=datetime('now','-10 days') OR v.annulled_at>=datetime('now','-10 days'))
      ORDER BY v.started_at DESC LIMIT 500`)
      .bind(actor.company_id, actor.id, actor.username).all(),
    companyFormFields(operationDatabase(c),actor.company_id),
    // Rotas de hoje em diante que o Admin apagou: o app avisa em texto neutro (só a data; o motivo fica com o Admin).
    operationDatabase(c).prepare("SELECT route_date FROM routes WHERE company_id=?1 AND promoter_id=?2 AND route_date BETWEEN ?3 AND ?4 AND deleted_at IS NOT NULL ORDER BY route_date")
      .bind(actor.company_id, actor.id, localDate, throughDate).all<{ route_date: string }>(),
    latestDeliveredRoutes(operationDatabase(c), actor.company_id, actor.id, localDate, throughDate, actor.device_hash ?? null),
    dayOffDatesFor(operationDatabase(c), actor.company_id, { id: actor.id, region_id: region.id }, localDate, throughDate),
  ]);
  // A versão do pacote: o que foi entregue agora. A Visita iniciada com este pacote, mesmo sem rede e depois de a Rota mudar, é julgada por ela.
  const packageId = await recordFieldPackage(operationDatabase(c), {
    companyId: actor.company_id, promoterId: actor.id, deviceHash: actor.device_hash ?? null, localDate,
    routes: deliveredRoutes, dayOffDates: [...dayOffDates].sort(), checklistVersionId: checklistVersion?.id ?? null,
  });
  const checklistItems = checklistVersion
    ? await operationDatabase(c).prepare(`SELECT id,position,label,answer_type,required,min_photos,max_photos,choices_json,photo_required
        FROM checklist_items WHERE company_id=?1 AND checklist_version_id=?2 AND active=1 ORDER BY position`)
      .bind(actor.company_id, checklistVersion.id).all()
    : { results: [] };
  const recentVisits = visits.results.filter((visit) => {
    const { local_date, started_at, annulled_at } = visit as { local_date?: string | null; started_at: string; annulled_at?: string | null };
    const date = local_date ?? localDateInTimeZone(started_at, region.time_zone);
    // Anulação recente leva junto a Visita antiga: é por este pacote que o Promotor lê o motivo (ticket 14).
    const annulledOn = annulled_at ? localDateInTimeZone(annulled_at, region.time_zone) : null;
    return Boolean((date && date >= visitFromDate && date <= localDate) || (annulledOn && annulledOn >= visitFromDate));
  });
  const activeVisit = recentVisits.find((visit) => (visit as {status:string}).status === "IN_PROGRESS") as {id:string}|undefined;
  const formRecords=activeVisit?await loadVisitFormRecords(operationDatabase(c),actor.company_id,activeVisit.id):[];
  const checklistAnswers=activeVisit?await loadVisitChecklistAnswers(operationDatabase(c),actor.company_id,activeVisit.id):[];
  return c.json({
    packageId,
    generatedAt: new Date().toISOString(),
    validUntil: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString(),
    promoter: { id: actor.id, regionId: region.id, regionName: region.name, timeZone: region.time_zone, localDate },
    routeWindow: { from: fromDate, through: throughDate },
    routes: routeRows.results,
    deletedRoutes: deletedRoutes.results.map((row) => ({ routeDate: row.route_date })),
    dayOffDates: [...dayOffDates].sort(),
    pdvs: pdvRows.results,
    products: productRows.results,
    formFields,
    formRecords,
    checklistAnswers,
    checklist: checklistVersion ? { id: checklistVersion.id, version: checklistVersion.version_number, items: checklistItems.results } : null,
    visits: recentVisits,
  });
});

app.post("/regions", async (c) => {
  const actor = await requireUser(c);
  if (!actor) return c.json({ error: "Não autenticado" }, 401);
  if (!roleIsAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403);
  let body: { name?: unknown; timeZone?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return bad(c, "Corpo da requisição inválido");
  }
  const name = cleanText(body.name, 120);
  const timeZone = cleanText(body.timeZone, 80);
  if (!name) return bad(c, "Informe o nome da Região");
  if (!isValidTimeZone(timeZone)) return bad(c, "Informe um fuso horário válido");
  const id = crypto.randomUUID();
  try {
    await operationDatabase(c).prepare("INSERT INTO regions (id,company_id,name,time_zone) VALUES (?1,?2,?3,?4)")
      .bind(id, actor.company_id, name, timeZone).run();
  } catch {
    return bad(c, "Já existe uma Região com esse nome", 409);
  }
  return c.json({ id }, 201);
});

app.patch("/regions/:id", async (c) => {
  const actor = await requireUser(c);
  if (!actor) return c.json({ error: "Não autenticado" }, 401);
  if (!roleIsAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403);
  let body: { name?: unknown; timeZone?: unknown; active?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return bad(c, "Corpo da requisição inválido");
  }
  const region = await operationDatabase(c).prepare("SELECT id,name,time_zone,active FROM regions WHERE id=?1 AND company_id=?2")
    .bind(c.req.param("id"), actor.company_id)
    .first<{ id: string; name: string; time_zone: string; active: number }>();
  if (!region) return c.json({ error: "Região não encontrada" }, 404);
  if (body.active !== undefined && typeof body.active !== "boolean") return bad(c, "Estado ativo inválido");

  const name = body.name === undefined ? region.name : cleanText(body.name, 120);
  const timeZone = body.timeZone === undefined ? region.time_zone : cleanText(body.timeZone, 80);
  if (!name) return bad(c, "Informe o nome da Região");
  if (!isValidTimeZone(timeZone)) return bad(c, "Informe um fuso horário válido");
  const active = body.active === undefined ? Boolean(region.active) : body.active;
  if (!active && region.active) {
    const attached = await operationDatabase(c).prepare(`SELECT
      (SELECT COUNT(*) FROM users WHERE company_id=?1 AND region_id=?2 AND active=1) +
      (SELECT COUNT(*) FROM pdvs WHERE company_id=?1 AND region_id=?2 AND active=1) AS count`)
      .bind(actor.company_id, region.id).first<{ count: number }>();
    if (Number(attached?.count ?? 0) > 0) return bad(c, "Transfira ou desative os usuários e PDVs antes de desativar a Região", 409);
  }
  try {
    await operationDatabase(c).prepare("UPDATE regions SET name=?1,time_zone=?2,active=?3 WHERE id=?4 AND company_id=?5")
      .bind(name, timeZone, active ? 1 : 0, region.id, actor.company_id).run();
  } catch {
    return bad(c, "Já existe uma Região com esse nome", 409);
  }
  return c.json({ ok: true });
});

app.get("/users", async (c) => {
  const actor = await requireUser(c);
  if (!actor) return c.json({ error: "Não autenticado" }, 401);
  if (!roleIsAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403);
  const paging = parseListPage((name) => c.req.query(name));
  if (!paging.ok) return bad(c, paging.error);
  const parts = listSqlParts(paging.request, ["u.username", "u.email"], 2);
  const rows = await operationDatabase(c).prepare(`SELECT u.id,u.username,u.email,u.role,u.region_id,r.name AS region_name,u.active,u.created_at,c.name AS company_name FROM users u JOIN companies c ON c.id=u.company_id LEFT JOIN regions r ON r.id=u.region_id AND r.company_id=u.company_id WHERE u.company_id=?1${parts.where} ORDER BY u.username,u.id${parts.tail}`).bind(actor.company_id, ...parts.values).all<{ id: string; role: Role }>();
  const { rows: users, ...meta } = pageOf(rows.results, paging.request);
  const pending = users.length ? await pendingPromoterIds(operationDatabase(c), actor.company_id, ["promotor", "promotor_terceiro"]) : new Set<string>();
  return c.json({ users: users.map((user) => ({ ...user, consent_pending: pending.has(user.id) })), ...meta });
});
app.post("/users", async (c) => {
  const actor = await requireUser(c);
  if (!actor) return c.json({ error: "Não autenticado" }, 401);
  if (!roleIsAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403);
  let body: { username?: unknown; email?: unknown; role?: unknown; regionId?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return bad(c, "Corpo da requisição inválido");
  }
  const username = normalizePersonName(body.username);
  const email = cleanText(body.email, 160).toLowerCase();
  const role = body.role;
  if (!validPersonName(username) || !validRole(role)) return bad(c, "Informe nome e perfil válidos");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return bad(c, "Informe um e-mail válido");
  if (!canAssignRole(actor.role, role)) {
    return bad(c, "Esse perfil não pode criar administradores globais", 403);
  }
  const needsRegion = role === "supervisor" || roleIsPromoter(role);
  const regionId = typeof body.regionId === "string" ? cleanText(body.regionId, 80) : "";
  if (needsRegion && !regionId) return bad(c, "Selecione a Região do usuário");
  if (!needsRegion && body.regionId !== undefined && body.regionId !== null) return bad(c, "Esse perfil não pertence a uma Região");
  if (regionId) {
    const region = await operationDatabase(c).prepare("SELECT id FROM regions WHERE id=?1 AND company_id=?2 AND active=1")
      .bind(regionId, actor.company_id).first();
    if (!region) return bad(c, "Região não encontrada ou inativa", 404);
  }

  const duplicate=await c.env.DB.prepare("SELECT id FROM auth_users WHERE username_key=?1").bind(personNameKey(username)).first();
  if(duplicate)return bad(c,"Login indisponível",409);

  const id = crypto.randomUUID();
  const temporaryPassword = generateTemporaryPassword();
  try {
    await operationDatabase(c).prepare(`INSERT INTO users
      (id,company_id,username,username_key,email,role,region_id,password_hash,must_change_password,temporary_password_expires_at)
      VALUES (?1,?2,?3,?4,?5,?6,?7,?8,1,datetime('now','+7 days'))`)
      .bind(id, actor.company_id, username, personNameKey(username), email || null, role,
        regionId || null, await hashPassword(temporaryPassword)).run();
  } catch {
    return bad(c, "Não foi possível criar: nome já cadastrado", 409);
  }
  await syncAuthUser(c,operationDatabase(c),id);
  return c.json({ user: { id, companyId: actor.company_id, companyName: actor.company_name, username, email: email || null, role, mustChangePassword: true }, temporaryPassword, expiresInDays: 7 }, 201);
});
app.get("/users/:id/region-impact", async (c) => {
  const actor = await requireUser(c);
  if (!actor) return c.json({ error: "Não autenticado" }, 401);
  if (!roleIsAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403);
  const user = await operationDatabase(c).prepare("SELECT id FROM users WHERE id=?1 AND company_id=?2")
    .bind(c.req.param("id"), actor.company_id).first();
  if (!user) return c.json({ error: "Usuário não encontrado" }, 404);
  const routeStops = await findFutureRouteStops(operationDatabase(c), `SELECT rs.id AS route_stop_id,r.id AS route_id,r.route_date,u.username AS promoter_name,p.name AS pdv_name,region.time_zone
    FROM routes r JOIN route_stops rs ON rs.route_id=r.id JOIN users u ON u.id=r.promoter_id
    JOIN pdvs p ON p.id=rs.pdv_id JOIN regions region ON region.id=u.region_id AND region.company_id=u.company_id
    WHERE r.company_id=?1 AND u.id=?2 AND rs.removed_at IS NULL ORDER BY r.route_date,p.name`, actor.company_id, c.req.param("id"));
  return c.json({ routeStops });
});
app.patch("/users/:id", async (c) => {
  const actor = await requireUser(c);
  if (!actor) return c.json({ error: "Não autenticado" }, 401);
  if (!roleIsAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403);
  let body: { role?: unknown; active?: unknown; regionId?: unknown; confirmedRouteStopIds?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return bad(c, "Corpo da requisição inválido");
  }
  const target = await operationDatabase(c).prepare("SELECT id,username,role,region_id,active FROM users WHERE id=?1 AND company_id=?2")
    .bind(c.req.param("id"), actor.company_id)
    .first<{ id: string; username: string; role: Role; region_id: string | null; active: number }>();
  if (!target) return c.json({ error: "Usuário não encontrado" }, 404);
  if (body.active !== undefined && typeof body.active !== "boolean") return bad(c, "Estado ativo inválido");
  if (body.active === false && target.id === actor.id) return bad(c, "Você não pode desativar o próprio usuário");
  if (body.role !== undefined && !validRole(body.role)) return bad(c, "Perfil inválido");

  const role = body.role === undefined ? target.role : body.role;
  if (!canAssignRole(actor.role, role)) {
    return bad(c, "Esse perfil não pode atribuir esse perfil global", 403);
  }
  const canBelongToRegion = role === "supervisor" || roleIsPromoter(role);
  const hasRegionUpdate = Object.prototype.hasOwnProperty.call(body, "regionId");
  if (hasRegionUpdate && body.regionId !== null && typeof body.regionId !== "string") return bad(c, "Região inválida");
  const requestedRegionId = hasRegionUpdate
    ? (typeof body.regionId === "string" ? cleanText(body.regionId, 80) || null : null)
    : target.region_id;
  if (hasRegionUpdate && body.regionId !== null && !requestedRegionId) return bad(c, "Região inválida");
  if (hasRegionUpdate && requestedRegionId && !canBelongToRegion) return bad(c, "Esse perfil não pode pertencer a uma Região");
  if (canBelongToRegion && !requestedRegionId) return bad(c, "Selecione a Região do usuário");
  const leavesRegion = Boolean(target.region_id && (!canBelongToRegion || requestedRegionId !== target.region_id));

  if (requestedRegionId && canBelongToRegion) {
    const region = await operationDatabase(c).prepare("SELECT id FROM regions WHERE id=?1 AND company_id=?2 AND active=1")
      .bind(requestedRegionId, actor.company_id).first();
    if (!region) return bad(c, "Região não encontrada ou inativa", 404);
  }
  const roleChanged = role !== target.role;
  const deactivating = body.active === false && target.active === 1;
  if (roleChanged || hasRegionUpdate || deactivating) {
    const activeJourney = await operationDatabase(c).prepare("SELECT id FROM journeys WHERE promoter_id=?1 AND company_id=?2 AND ended_at IS NULL LIMIT 1")
      .bind(target.id, actor.company_id).first();
    if (activeJourney) return bad(c, "Encerre a Jornada antes de alterar ou desativar o usuário", 409);
  }

  const regionId = canBelongToRegion ? requestedRegionId : null;
  const active = body.active === undefined ? target.active : body.active ? 1 : 0;
  const routeStops = leavesRegion ? await findFutureRouteStops(operationDatabase(c), `SELECT rs.id AS route_stop_id,r.id AS route_id,r.route_date,u.username AS promoter_name,p.name AS pdv_name,region.time_zone
    FROM routes r JOIN route_stops rs ON rs.route_id=r.id JOIN users u ON u.id=r.promoter_id
    JOIN pdvs p ON p.id=rs.pdv_id JOIN regions region ON region.id=u.region_id AND region.company_id=u.company_id
    WHERE r.company_id=?1 AND u.id=?2 AND rs.removed_at IS NULL ORDER BY r.route_date,p.name`, actor.company_id, target.id) : [];
  const confirmedIds = Array.isArray(body.confirmedRouteStopIds)
    ? body.confirmedRouteStopIds.filter((id): id is string => typeof id === "string") : [];
  if (routeStops.some((stop) => !confirmedIds.includes(stop.route_stop_id))) {
    return c.json({ error: "Confirme a remoção das paradas de hoje e futuras", routeStops }, 409);
  }
  await operationDatabase(c).batch([
    ...routeStops.map((stop) => operationDatabase(c).prepare("UPDATE route_stops SET removed_at=datetime('now'),removed_by=?2,removal_reason=?3,removed_order_index=order_index,order_index=-order_index WHERE id=?1 AND route_id IN (SELECT id FROM routes WHERE company_id=?4) AND removed_at IS NULL").bind(stop.route_stop_id, actor.id, "region_transfer", actor.company_id)),
    operationDatabase(c).prepare("UPDATE users SET role=?1,active=?2,region_id=?3,deactivated_at=CASE WHEN ?2=0 THEN COALESCE(deactivated_at,datetime('now')) ELSE NULL END WHERE id=?4 AND company_id=?5")
      .bind(role, active, regionId, target.id, actor.company_id),
    ...revisionStatements(operationDatabase(c), routeStops.map((stop) => stop.route_id), "region_transfer", actor.id),
  ]);
  await syncAuthUser(c,operationDatabase(c),target.id);
  if (roleChanged || hasRegionUpdate || body.active !== undefined) await refreshRepetitions(operationDatabase(c), actor.company_id, [target.id], actor.id);
  if (deactivating) await recordSecurityEvent(c.env.DB, { companyId: actor.company_id, userId: target.id, userName: target.username, type: "user_deactivated", actor: securityActor(actor) });
  return c.json({ ok: true });
});
app.delete("/users/:id", async (c) => { const actor = await requireUser(c); if (!actor) return c.json({ error: "Não autenticado" }, 401); if (actor.role !== "admin") return c.json({ error: "Somente Admin pode excluir usuários" }, 403); if (c.req.param("id") === actor.id) return bad(c, "Você não pode excluir o próprio usuário"); const removed = await operationDatabase(c).prepare("DELETE FROM users WHERE id=?1 AND company_id=?2").bind(c.req.param("id"), actor.company_id).run(); if (Number(removed.meta?.changes ?? 0) === 0) return bad(c, "Usuário não encontrado", 404); await syncAuthUser(c,operationDatabase(c),c.req.param("id")); return c.json({ ok: true }); });
app.get("/promoters", async (c) => { const actor = await requireUser(c); if (!actor) return c.json({ error: "Não autenticado" }, 401); if (!roleIsAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403); const rows = await operationDatabase(c).prepare("SELECT id,username,role,region_id FROM users WHERE company_id=?1 AND active=1 AND role IN ('promotor','promotor_terceiro') ORDER BY username").bind(actor.company_id).all(); return c.json({ promoters: rows.results }); });

app.get("/pdvs", async (c) => {
  const actor = await requireUser(c);
  if (!actor) return c.json({ error: "Não autenticado" }, 401);
  if (!roleIsAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403);
  const paging = parseListPage((name) => c.req.query(name));
  if (!paging.ok) return bad(c, paging.error);
  const parts = listSqlParts(paging.request, ["p.name", "p.clifor", "p.city", "p.address"], 2);
  const rows = await operationDatabase(c).prepare(`SELECT p.id,p.name,p.clifor,p.address,p.city,p.state,p.active,p.pdv_class,p.latitude,p.longitude,p.region_id,r.name AS region_name,r.time_zone AS region_time_zone FROM pdvs p LEFT JOIN regions r ON r.id=p.region_id AND r.company_id=p.company_id WHERE p.company_id=?1${parts.where} ORDER BY p.name,p.id${parts.tail}`).bind(actor.company_id, ...parts.values).all();
  const { rows: pdvs, ...meta } = pageOf(rows.results, paging.request);
  return c.json({ pdvs, ...meta });
});
app.post("/pdvs", async (c) => {
  const actor = await requireUser(c);
  if (!actor) return c.json({ error: "Não autenticado" }, 401);
  if (!roleIsAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403);
  let body: Record<string, unknown>;
  try {
    body = await c.req.json();
  } catch {
    return bad(c, "Corpo da requisição inválido");
  }
  const name = cleanText(body.name);
  const clifor = cleanText(body.clifor, 60);
  const regionId = typeof body.regionId === "string" ? cleanText(body.regionId, 80) : "";
  if (!name || !clifor || !regionId) return bad(c, "Nome, Código Clifor e Região são obrigatórios");
  const coordinates = readCoordinatePayload(body);
  if (!coordinates.ok) return bad(c, coordinates.error, 422);
  const pdvClass = body.pdvClass === undefined ? { ok: true as const, value: "C" as const } : parsePdvClass(body.pdvClass);
  if (!pdvClass.ok) return bad(c, pdvClass.error, 422);
  const pdvCoordinates = coordinates.patch.kind === "set" ? coordinates.patch : { latitude: null, longitude: null };
  const region = await operationDatabase(c).prepare("SELECT id FROM regions WHERE id=?1 AND company_id=?2 AND active=1")
    .bind(regionId, actor.company_id).first();
  if (!region) return bad(c, "Região não encontrada ou inativa", 404);
  try {
    const id = crypto.randomUUID();
    await operationDatabase(c).prepare(`INSERT INTO pdvs
      (id,company_id,name,clifor,address,neighborhood,city,state,channel,network,latitude,longitude,region_id,pdv_class)
      VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14)`)
      .bind(id, actor.company_id, name, clifor, cleanText(body.address), cleanText(body.neighborhood),
        cleanText(body.city), cleanText(body.state, 2), cleanText(body.channel), cleanText(body.network),
        pdvCoordinates.latitude, pdvCoordinates.longitude, regionId, pdvClass.value).run();
    return c.json({ id }, 201);
  } catch {
    return bad(c, "Código Clifor já cadastrado", 409);
  }
});
app.get("/pdvs/:id/region-impact", async (c) => {
  const actor = await requireUser(c);
  if (!actor) return c.json({ error: "Não autenticado" }, 401);
  if (!roleIsAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403);
  const pdv = await operationDatabase(c).prepare("SELECT id FROM pdvs WHERE id=?1 AND company_id=?2")
    .bind(c.req.param("id"), actor.company_id).first();
  if (!pdv) return c.json({ error: "PDV não encontrado" }, 404);
  const routeStops = await findFutureRouteStops(operationDatabase(c), `SELECT rs.id AS route_stop_id,r.id AS route_id,r.route_date,u.username AS promoter_name,p.name AS pdv_name,region.time_zone
    FROM routes r JOIN route_stops rs ON rs.route_id=r.id JOIN users u ON u.id=r.promoter_id
    JOIN pdvs p ON p.id=rs.pdv_id JOIN regions region ON region.id=u.region_id AND region.company_id=u.company_id
    WHERE r.company_id=?1 AND p.id=?2 AND rs.removed_at IS NULL ORDER BY r.route_date,u.username`, actor.company_id, c.req.param("id"));
  return c.json({ routeStops });
});
app.patch("/pdvs/:id", async (c) => {
  const actor = await requireUser(c);
  if (!actor) return c.json({ error: "Não autenticado" }, 401);
  if (!roleIsAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403);
  let body: Record<string, unknown>;
  try {
    body = await c.req.json();
  } catch {
    return bad(c, "Corpo da requisição inválido");
  }
  if (body.active !== undefined && typeof body.active !== "boolean") return bad(c, "Estado ativo inválido");
  const coordinates = readCoordinatePayload(body);
  if (!coordinates.ok) return bad(c, coordinates.error, 422);
  const coordinatesUpdate = coordinates.patch.kind === "set" ? coordinates.patch : null;
  const pdvClass = body.pdvClass === undefined ? null : parsePdvClass(body.pdvClass);
  if (pdvClass && !pdvClass.ok) return bad(c, pdvClass.error, 422);
  const pdv = await operationDatabase(c).prepare("SELECT id,active FROM pdvs WHERE id=?1 AND company_id=?2")
    .bind(c.req.param("id"), actor.company_id).first<{ id: string; active: number }>();
  if (!pdv) return c.json({ error: "PDV não encontrado" }, 404);

  let regionId: string | null = null;
  let leavesRegion = false;
  const hasRegionUpdate = Object.prototype.hasOwnProperty.call(body, "regionId");
  if (hasRegionUpdate) {
    if (typeof body.regionId !== "string") return bad(c, "PDV precisa pertencer a uma Região");
    regionId = cleanText(body.regionId, 80);
    if (!regionId) return bad(c, "PDV precisa pertencer a uma Região");
    const current = await operationDatabase(c).prepare("SELECT region_id FROM pdvs WHERE id=?1 AND company_id=?2")
      .bind(pdv.id, actor.company_id).first<{ region_id: string | null }>();
    leavesRegion = Boolean(current?.region_id && current.region_id !== regionId);
    if (regionId) {
      const region = await operationDatabase(c).prepare("SELECT id FROM regions WHERE id=?1 AND company_id=?2 AND active=1")
        .bind(regionId, actor.company_id).first();
      if (!region) return bad(c, "Região não encontrada ou inativa", 404);
    }
  }
  const routeStops = leavesRegion ? await findFutureRouteStops(operationDatabase(c), `SELECT rs.id AS route_stop_id,r.id AS route_id,r.route_date,u.username AS promoter_name,p.name AS pdv_name,region.time_zone
    FROM routes r JOIN route_stops rs ON rs.route_id=r.id JOIN users u ON u.id=r.promoter_id
    JOIN pdvs p ON p.id=rs.pdv_id JOIN regions region ON region.id=u.region_id AND region.company_id=u.company_id
    WHERE r.company_id=?1 AND p.id=?2 AND rs.removed_at IS NULL ORDER BY r.route_date,u.username`, actor.company_id, pdv.id) : [];
  const confirmedIds = Array.isArray(body.confirmedRouteStopIds)
    ? body.confirmedRouteStopIds.filter((id): id is string => typeof id === "string") : [];
  if (routeStops.some((stop) => !confirmedIds.includes(stop.route_stop_id))) {
    return c.json({ error: "Confirme a remoção das paradas de hoje e futuras", routeStops }, 409);
  }
  const toggles = body.active !== undefined && (body.active ? 1 : 0) !== pdv.active;
  const transferredRouteIds = routeStops.map((stop) => stop.route_id);
  const toggledRouteIds = toggles ? await futureRouteIdsOfPdv(operationDatabase(c), actor.company_id, pdv.id, new Date()) : [];
  const toggledSource = body.active ? "pdv_reactivated" : "pdv_deactivated";
  const updatePdv = operationDatabase(c).prepare(`UPDATE pdvs SET
    name=COALESCE(?1,name),address=COALESCE(?2,address),city=COALESCE(?3,city),state=COALESCE(?4,state),
    active=COALESCE(?5,active),region_id=CASE WHEN ?6=1 THEN ?7 ELSE region_id END,
    latitude=CASE WHEN ?10=1 THEN ?11 ELSE latitude END,longitude=CASE WHEN ?10=1 THEN ?12 ELSE longitude END,
    pdv_class=COALESCE(?13,pdv_class),activated_at=CASE WHEN ?5=1 AND active=0 THEN datetime('now') ELSE activated_at END
    WHERE id=?8 AND company_id=?9`)
    .bind(body.name ? cleanText(body.name) : null,
      body.address === undefined ? null : cleanText(body.address),
      body.city === undefined ? null : cleanText(body.city),
      body.state === undefined ? null : cleanText(body.state, 2),
      body.active === undefined ? null : body.active ? 1 : 0,
      hasRegionUpdate ? 1 : 0, regionId, pdv.id, actor.company_id,
      coordinatesUpdate ? 1 : 0, coordinatesUpdate?.latitude ?? null, coordinatesUpdate?.longitude ?? null,
      pdvClass?.ok ? pdvClass.value : null);
  await operationDatabase(c).batch([
    ...routeStops.map((stop) => operationDatabase(c).prepare("UPDATE route_stops SET removed_at=datetime('now'),removed_by=?2,removal_reason=?3,removed_order_index=order_index,order_index=-order_index WHERE id=?1 AND route_id IN (SELECT id FROM routes WHERE company_id=?4) AND removed_at IS NULL").bind(stop.route_stop_id, actor.id, "region_transfer", actor.company_id)),
    updatePdv,
    ...revisionStatements(operationDatabase(c), transferredRouteIds, "region_transfer", actor.id),
    ...revisionStatements(operationDatabase(c), toggledRouteIds.filter((id) => !transferredRouteIds.includes(id)), toggledSource, actor.id),
  ]);
  if (toggles || hasRegionUpdate) await refreshRepetitions(operationDatabase(c), actor.company_id, await promotersWithPdv(operationDatabase(c), actor.company_id, pdv.id), actor.id);
  return c.json({ ok: true });
});
app.delete("/pdvs/:id", async (c) => {
  const actor = await requireUser(c);
  if (!actor) return c.json({ error: "Não autenticado" }, 401);
  if (!roleIsAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403);
  const pdv = await operationDatabase(c).prepare("SELECT id,active FROM pdvs WHERE id=?1 AND company_id=?2").bind(c.req.param("id"), actor.company_id).first<{ id: string; active: number }>();
  if (!pdv) return bad(c, "PDV não encontrado", 404);
  // Desativar o PDV muda a lista que o app recebe: as Rotas de hoje em diante com ele ganham revisão.
  const routeIds = pdv.active ? await futureRouteIdsOfPdv(operationDatabase(c), actor.company_id, pdv.id, new Date()) : [];
  await operationDatabase(c).batch([
    operationDatabase(c).prepare("UPDATE pdvs SET active=0 WHERE id=?1 AND company_id=?2").bind(pdv.id, actor.company_id),
    ...revisionStatements(operationDatabase(c), routeIds, "pdv_deactivated", actor.id),
  ]);
  return c.json({ ok: true });
});

app.get("/products", async (c) => {
  const actor = await requireUser(c);
  if (!actor) return c.json({ error: "Não autenticado" }, 401);
  if (!roleIsAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403);
  const paging = parseListPage((name) => c.req.query(name));
  if (!paging.ok) return bad(c, paging.error);
  const parts = listSqlParts(paging.request, ["name", "brand", "sku"], 2);
  const rows = await operationDatabase(c).prepare(`SELECT id,name,brand,sku,suggested_price,active FROM products WHERE company_id=?1${parts.where} ORDER BY name,id${parts.tail}`).bind(actor.company_id, ...parts.values).all();
  const { rows: products, ...meta } = pageOf(rows.results, paging.request);
  return c.json({ products, ...meta });
});
app.post("/products", async (c) => {
  const actor = await requireUser(c);
  if (!actor) return c.json({ error: "Não autenticado" }, 401);
  if (!roleIsAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403);
  let body: Record<string, unknown>;
  try { body = await c.req.json(); } catch { return bad(c, "Corpo da requisição inválido"); }
  const name = cleanText(body.name);
  const sku = cleanText(body.sku, 60);
  const suggestedPrice = body.suggestedPrice;
  if (!name || !sku) return bad(c, "Nome e Código do Produto são obrigatórios");
  if (suggestedPrice !== undefined && suggestedPrice !== null
    && (typeof suggestedPrice !== "number" || !Number.isFinite(suggestedPrice) || suggestedPrice < 0)) {
    return bad(c, "Preço sugerido deve ser um número maior ou igual a zero");
  }
  const id = crypto.randomUUID();
  try {
    await operationDatabase(c).prepare("INSERT INTO products (id,company_id,name,brand,sku,suggested_price) VALUES (?1,?2,?3,?4,?5,?6)")
      .bind(id, actor.company_id, name, cleanText(body.brand), sku, suggestedPrice ?? null).run();
    return c.json({ id }, 201);
  } catch { return bad(c, "SKU já cadastrado", 409); }
});
app.patch("/products/:id", async (c) => { const actor = await requireUser(c); if (!actor) return c.json({ error: "Não autenticado" }, 401); if (!roleIsAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403); const b = await readJsonObject(c.req); if (!b) return bad(c, "Corpo da requisição inválido"); const updated = await operationDatabase(c).prepare("UPDATE products SET name=COALESCE(?1,name),brand=COALESCE(?2,brand),active=COALESCE(?3,active) WHERE id=?4 AND company_id=?5").bind(b.name ? cleanText(b.name) : null, b.brand === undefined ? null : cleanText(b.brand), b.active === undefined ? null : b.active ? 1 : 0, c.req.param("id"), actor.company_id).run(); if (Number(updated.meta?.changes ?? 0) === 0) return bad(c, "Produto não encontrado", 404); return c.json({ ok: true }); });

app.get("/pdvs/:id/products", async (c) => {
  const actor = await requireUser(c);
  if (!actor) return c.json({ error: "Não autenticado" }, 401);
  if (!roleIsAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403);
  const pdvId = c.req.param("id");
  const pdv = await operationDatabase(c).prepare("SELECT id FROM pdvs WHERE id=?1 AND company_id=?2")
    .bind(pdvId, actor.company_id).first();
  if (!pdv) return c.json({ error: "PDV não encontrado" }, 404);
  const rows = await operationDatabase(c).prepare(`SELECT pr.id,pr.name,pr.brand,pr.sku,pr.suggested_price,pr.active
    FROM product_pdvs pp JOIN products pr ON pr.id=pp.product_id
    WHERE pp.pdv_id=?1 AND pr.company_id=?2 ORDER BY pr.name`).bind(pdvId, actor.company_id).all();
  return c.json({ products: rows.results });
});

app.put("/pdvs/:id/products", async (c) => {
  const actor = await requireUser(c);
  if (!actor) return c.json({ error: "Não autenticado" }, 401);
  if (!roleIsAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403);
  let body: { productIds?: unknown };
  try { body = await c.req.json(); } catch { return bad(c, "Corpo da requisição inválido"); }
  if (!Array.isArray(body.productIds) || body.productIds.length > 500
    || !body.productIds.every((id) => typeof id === "string" && id.length > 0)) {
    return bad(c, "Envie uma lista válida de Produtos");
  }
  const productIds = body.productIds as string[];
  if (new Set(productIds).size !== productIds.length) return bad(c, "A lista contém Produtos repetidos");
  const pdvId = c.req.param("id");
  const pdv = await operationDatabase(c).prepare("SELECT id FROM pdvs WHERE id=?1 AND company_id=?2 AND active=1")
    .bind(pdvId, actor.company_id).first();
  if (!pdv) return c.json({ error: "PDV não encontrado ou inativo" }, 404);
  if (productIds.length) {
    const available = await operationDatabase(c).prepare("SELECT id FROM products WHERE company_id=?1 AND active=1")
      .bind(actor.company_id).all<{ id: string }>();
    const availableIds = new Set(available.results.map((product) => product.id));
    if (productIds.some((productId) => !availableIds.has(productId))) return bad(c, "Há Produto inexistente, inativo ou de outra Empresa", 422);
  }
  try {
    await operationDatabase(c).batch([
      operationDatabase(c).prepare("DELETE FROM product_pdvs WHERE pdv_id=?1").bind(pdvId),
      ...productIds.map((productId) => operationDatabase(c).prepare("INSERT INTO product_pdvs (product_id,pdv_id) VALUES (?1,?2)").bind(productId, pdvId)),
    ]);
  } catch { return bad(c, "Não foi possível atualizar os Produtos do PDV", 409); }
  return c.json({ ok: true, linkedProducts: productIds.length });
});

app.get("/routes", async (c) => {
  const actor = await requireUser(c);
  if (!actor) return c.json({ error: "Não autenticado" }, 401);
  const own = roleIsPromoter(actor.role);
  if (!own && !roleIsAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403);
  const date = cleanText(c.req.query("date"), 10);
  const from = cleanText(c.req.query("from"), 10);
  const to = cleanText(c.req.query("to"), 10);
  if ((from || to) && (!isRealCalendarDate(from) || !isRealCalendarDate(to))) return bad(c, "Informe um intervalo de datas válido");
  if (from && to && Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`) > 90 * 24 * 60 * 60 * 1000) return bad(c, "O intervalo máximo para consultar Rotas é de 90 dias");
  const clauses = ["r.company_id=?1", "rs.removed_at IS NULL"];
  const values: unknown[] = [actor.company_id];
  const addValue = (value: string) => { values.push(value); return `?${values.length}`; };
  if (own) clauses.push(`r.promoter_id=${addValue(actor.id)}`);
  if (from && to) clauses.push(`r.route_date>=${addValue(from)} AND r.route_date<=${addValue(to)}`);
  else if (date) clauses.push(`r.route_date=${addValue(date)}`);
  const rows = await operationDatabase(c).prepare(`SELECT r.id,rs.id AS route_stop_id,r.route_date,r.promoter_id,u.username AS promoter_name,p.id AS pdv_id,p.name AS pdv_name,p.clifor,rs.order_index
    FROM routes r JOIN users u ON u.id=r.promoter_id JOIN route_stops rs ON rs.route_id=r.id JOIN pdvs p ON p.id=rs.pdv_id
    WHERE ${clauses.join(" AND ")} ORDER BY r.route_date,u.username,rs.order_index`).bind(...values).all();
  return c.json({ routes: rows.results });
});
/** Sem aceite da versão vigente do Termo de ciência o servidor recusa abrir a Jornada e gravar Leitura de localização (spec acesso-e-termo, ticket 01). */
async function refuseWithoutConsent(c: AuthContext, actor: { id: string; company_id: string }, action: string) {
  const state = await consentStateFor(operationDatabase(c), actor.company_id, actor.id);
  if (state.status === "accepted") return null;
  if (state.status === "missing") return c.json({ error: `Sua Empresa ainda não publicou o Termo de ciência. Fale com o Admin para poder ${action}.`, code: "consent_term_missing" }, 409);
  return c.json({ error: `Leia e aceite o Termo de ciência para ${action}.`, code: "consent_term_required", version: state.term.versionNumber }, 403);
}
/**
 * O trabalho segue, mas nenhuma coordenada é gravada: o corpo perde a posição quando a chave "Localização" da Empresa está desligada
 * ou quando o aceite caiu (versão nova do termo) no meio do dia.
 */
async function dropLocationWithoutConsent(c: AuthContext, actor: { id: string; company_id: string }, body: { latitude?: unknown; longitude?: unknown; accuracy?: unknown }) {
  if (await isCompanySwitchOn(operationDatabase(c), actor.company_id, "location")
    && await hasAcceptedCurrentTerm(operationDatabase(c), actor.company_id, actor.id)) return;
  body.latitude = undefined; body.longitude = undefined; body.accuracy = undefined;
}
app.get("/journeys/current", async (c) => {
  const actor = await requireUser(c);
  if (!actor) return c.json({ error: "Não autenticado" }, 401);
  if (!roleIsPromoter(actor.role)) return c.json({ error: "Somente Promotores têm Jornada" }, 403);
  const journey = await operationDatabase(c).prepare(`SELECT id,local_date,time_zone,started_at,started_latitude,started_longitude,started_accuracy,location_notice_accepted_at,ended_at
    FROM journeys WHERE company_id=?1 AND promoter_id=?2 AND ended_at IS NULL LIMIT 1`)
    .bind(actor.company_id, actor.id).first<{ id: string }>();
  // Almoço: só o estado (opção ligada e, se houver, os dois instantes). Nunca coordenada.
  const lunchOn = await isLunchEnabled(operationDatabase(c), actor.company_id);
  const lunch = lunchOn && journey ? await lunchOfJourney(operationDatabase(c), actor.company_id, journey.id) : null;
  const locationEnabled = await isCompanySwitchOn(operationDatabase(c), actor.company_id, "location");
  return c.json({ journey, lunchEnabled: lunchOn, lunch, locationEnabled });
});

app.post("/journeys", async (c) => {
  const actor = await requireUser(c);
  if (!actor) return c.json({ error: "Não autenticado" }, 401);
  if (!roleIsPromoter(actor.role)) return c.json({ error: "Somente Promotores iniciam Jornada" }, 403);
  let body: { locationNoticeAccepted?: unknown; latitude?: unknown; longitude?: unknown; accuracy?: unknown; clientId?: unknown };
  try { body = await c.req.json(); } catch { return bad(c, "Corpo da requisição inválido"); }
  // `clientId`: o UUID da Jornada gerado no aparelho (início pela fila). Com ele o início é idempotente e a Jornada nasce com o instante do fato.
  const clientId = parseClientId(body.clientId);
  if (clientId === null) return bad(c, "Identificador do envio inválido");
  // Reenvio de um início já aceito: devolve a original antes de qualquer porta que possa ter mudado depois (consentimento, Região).
  const ownJourney = clientId ? await journeyOfPromoter(operationDatabase(c), actor.company_id, actor.id, clientId) : null;
  if (ownJourney) return c.json({ journey: ownJourney, duplicate: true }, 200);
  const consentRefusal = await refuseWithoutConsent(c, actor, "iniciar a Jornada");
  if (consentRefusal) return consentRefusal;
  await dropLocationWithoutConsent(c, actor, body);
  const coordinates = validateCoordinates({
    latitude: typeof body.latitude === "number" ? body.latitude : null,
    longitude: typeof body.longitude === "number" ? body.longitude : null,
  });
  if (coordinates.length) return bad(c, coordinates[0], 422);
  if (!validAccuracy(body.accuracy)) return bad(c, "Precisão de localização inválida", 422);
  const region = await operationDatabase(c).prepare(`SELECT r.id,r.time_zone FROM users u
    JOIN regions r ON r.id=u.region_id AND r.company_id=u.company_id
    WHERE u.id=?1 AND u.company_id=?2 AND u.active=1 AND r.active=1`)
    .bind(actor.id, actor.company_id).first<{ id: string; time_zone: string }>();
  if (!region || !isValidTimeZone(region.time_zone)) return bad(c, "Seu usuário precisa de uma Região ativa com fuso válido", 409);
  const fact = factInstant(c);
  const localDate = localDateInTimeZone(fact.at, region.time_zone);
  if (!localDate) return bad(c, "Não foi possível determinar a data local da Região", 409);
  const open = await operationDatabase(c).prepare(`SELECT id,local_date,time_zone,started_at,ended_at FROM journeys
    WHERE company_id=?1 AND promoter_id=?2 AND ended_at IS NULL LIMIT 1`)
    .bind(actor.company_id, actor.id).first<{ id: string }>();
  // Início pela fila com outra Jornada aberta: devolver a aberta como se fosse esta deixaria as Visitas do aparelho sem Jornada.
  // A aberta ser a própria (reenvio que chegou junto com o original) é repetição.
  if (open && clientId) return open.id === clientId ? c.json({ journey: open, duplicate: true }, 200) : c.json({ error: "Há outra Jornada aberta. Encerre-a antes de iniciar esta.", code: "journey_already_open" }, 409);
  if (open) return c.json({ journey: open }, 200);
  const activeVisit = await operationDatabase(c).prepare("SELECT id FROM visits WHERE company_id=?1 AND promoter_id=?2 AND status='IN_PROGRESS' LIMIT 1")
    .bind(actor.company_id, actor.id).first();
  if (activeVisit) return bad(c, "Encerre a Visita em andamento antes de iniciar outra Jornada", 409);
  const sameDay = await operationDatabase(c).prepare("SELECT id FROM journeys WHERE company_id=?1 AND promoter_id=?2 AND local_date=?3 LIMIT 1")
    .bind(actor.company_id, actor.id, localDate).first<{ id: string }>();
  if (sameDay) {
    const replay = clientId && sameDay.id === clientId ? await journeyOfPromoter(operationDatabase(c), actor.company_id, actor.id, clientId) : null;
    return replay ? c.json({ journey: replay, duplicate: true }, 200) : bad(c, "Já existe uma Jornada registrada para hoje", 409);
  }
  const id = clientId ?? crypto.randomUUID();
  const instants = dbInstants(fact);
  const startedAt = instants.at;
  try {
    await operationDatabase(c).prepare(`INSERT INTO journeys
      (id,company_id,promoter_id,region_id,local_date,time_zone,started_at,started_latitude,started_longitude,started_accuracy,location_notice_accepted_at,
       started_raw_at,started_received_at,start_clock_marks)
      VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?7,?11,?12,?13)`)
      .bind(id, actor.company_id, actor.id, region.id, localDate, region.time_zone, startedAt,
        typeof body.latitude === "number" ? body.latitude : null,
        typeof body.longitude === "number" ? body.longitude : null,
        typeof body.accuracy === "number" ? body.accuracy : null,
        instants.rawAt, instants.receivedAt, marksColumn(fact)).run();
  } catch (cause) {
    // Dois envios do mesmo UUID ao mesmo tempo: o que perdeu a corrida acha a Jornada que o outro criou.
    const created = clientId ? await journeyOfPromoter(operationDatabase(c), actor.company_id, actor.id, clientId) : null;
    if (created) return c.json({ journey: created, duplicate: true }, 200);
    // Só restrição do banco é recusa; qualquer outra falha (banco lento, conexão perdida) sobe como 500 e o lote tenta depois.
    if (/constraint/i.test(cause instanceof Error ? cause.message : "")) return bad(c, "Não foi possível iniciar a Jornada", 409);
    throw cause;
  }
  return c.json({ journey: { id, local_date: localDate, time_zone: region.time_zone, started_at: startedAt, location_notice_accepted_at: startedAt, ended_at: null } }, 201);
});

app.patch("/journeys/:id/finish", async (c) => {
  const actor = await requireUser(c);
  if (!actor) return c.json({ error: "Não autenticado" }, 401);
  if (!roleIsPromoter(actor.role)) return c.json({ error: "Somente Promotores encerram Jornada" }, 403);
  let body: { latitude?: unknown; longitude?: unknown; accuracy?: unknown };
  try { body = await c.req.json(); } catch { return bad(c, "Corpo da requisição inválido"); }
  const coordinates = validateCoordinates({
    latitude: typeof body.latitude === "number" ? body.latitude : null,
    longitude: typeof body.longitude === "number" ? body.longitude : null,
  });
  if (coordinates.length) return bad(c, coordinates[0], 422);
  if (!validAccuracy(body.accuracy)) return bad(c, "Precisão de localização inválida", 422);
  const journey = await operationDatabase(c).prepare("SELECT started_at,ended_at,ended_record_id,ended_by_system,local_date,time_zone FROM journeys WHERE id=?1 AND company_id=?2 AND promoter_id=?3")
    .bind(c.req.param("id"), actor.company_id, actor.id).first<{ started_at: string; ended_at: string | null; ended_record_id: string | null; ended_by_system: number; local_date: string; time_zone: string }>();
  // Reenvio do registro que já encerrou esta Jornada: o efeito pedido já aconteceu.
  if (journey?.ended_at && queueRecordId(c) && journey.ended_record_id === queueRecordId(c)) return c.json({ ok: true, duplicate: true, endedAt: journey.ended_at });
  // Só as Visitas desta Jornada travam o encerramento: o fato de ontem chega depois de o Promotor já ter iniciado a Visita de hoje.
  const activeVisit = await operationDatabase(c).prepare("SELECT id FROM visits WHERE company_id=?1 AND promoter_id=?2 AND status='IN_PROGRESS' AND (journey_id=?3 OR journey_id IS NULL) LIMIT 1")
    .bind(actor.company_id, actor.id, c.req.param("id")).first();
  if (activeVisit) return bad(c, "Encerre a Visita em andamento antes de encerrar a Jornada", 409);
  if (await hasOpenLunch(operationDatabase(c), actor.company_id, c.req.param("id"))) return c.json({ error: "Registre o retorno do Almoço antes de encerrar a Jornada", code: "lunch_open" }, 409);
  await dropLocationWithoutConsent(c, actor, body);
  const fact = factInstant(c);
  const closing = closingInstants(fact, journey?.started_at ?? "");
  const endedAt = closing.at;
  // Jornada que o sistema encerrou às 03:00: o encerramento feito antes do corte vale, com o horário original, mesmo chegando dias depois.
  const replacesSystemEnd = journey?.ended_at && journey.ended_by_system === 1 && happenedBeforeCutoff(journeyClosureCutoff(journey), fact.at) ? 1 : 0;
  const result = await operationDatabase(c).prepare(`UPDATE journeys SET ended_at=?1,ended_latitude=?2,ended_longitude=?3,ended_accuracy=?4,
      ended_raw_at=?8,ended_received_at=?9,end_clock_marks=?10,ended_record_id=?11,ended_by_system=0,end_reason=NULL
    WHERE id=?5 AND company_id=?6 AND promoter_id=?7 AND (ended_at IS NULL OR (ended_by_system=1 AND ?12=1))
      AND NOT EXISTS (SELECT 1 FROM journey_lunches l WHERE l.journey_id=journeys.id AND l.company_id=journeys.company_id AND l.returned_at IS NULL
        AND EXISTS (SELECT 1 FROM lunch_settings s WHERE s.company_id=journeys.company_id AND s.enabled=1))`)
    .bind(endedAt, typeof body.latitude === "number" ? body.latitude : null,
      typeof body.longitude === "number" ? body.longitude : null,
      typeof body.accuracy === "number" ? body.accuracy : null,
      c.req.param("id"), actor.company_id, actor.id, closing.rawAt, closing.receivedAt, closing.marks, queueRecordId(c), replacesSystemEnd).run();
  if (Number(result.meta.changes) !== 1) {
    // Dois envios do mesmo registro ao mesmo tempo: o que perdeu a corrida acha a Jornada que o outro encerrou.
    const closed = queueRecordId(c)
      ? await operationDatabase(c).prepare("SELECT ended_at,ended_record_id FROM journeys WHERE id=?1 AND company_id=?2 AND promoter_id=?3")
        .bind(c.req.param("id"), actor.company_id, actor.id).first<{ ended_at: string | null; ended_record_id: string | null }>()
      : null;
    if (closed?.ended_at && closed.ended_record_id === queueRecordId(c)) return c.json({ ok: true, duplicate: true, endedAt: closed.ended_at });
    return c.json({ error: "Jornada não encontrada ou já encerrada", code: "journey_closed" }, 404);
  }
  await operationDatabase(c).prepare("DELETE FROM live_locations WHERE user_id=?1 AND journey_id=?2")
    .bind(actor.id, c.req.param("id")).run();
  // Retenção de 12 meses das coordenadas (lote limitado); nunca bloqueia o encerramento do Promotor.
  try { await purgeExpiredLocationData(operationDatabase(c), actor.company_id); } catch (error) { console.error("Falha na limpeza de coordenadas vencidas", error instanceof Error ? error.message : "erro desconhecido"); }
  return c.json({ ok: true, endedAt });
});

app.post("/journeys/location", async (c) => {
  const actor = await requireUser(c);
  if (!actor) return c.json({ error: "Não autenticado" }, 401);
  if (!roleIsPromoter(actor.role)) return c.json({ error: "Sem permissão" }, 403);
  let body: { journeyId?: unknown; latitude?: unknown; longitude?: unknown; accuracy?: unknown };
  try { body = await c.req.json(); } catch { return bad(c, "Corpo da requisição inválido"); }
  if (typeof body.journeyId !== "string") return bad(c, "Jornada inválida");
  const coordinateErrors = validateCoordinates({
    latitude: typeof body.latitude === "number" ? body.latitude : null,
    longitude: typeof body.longitude === "number" ? body.longitude : null,
  });
  if (coordinateErrors.length) return bad(c, coordinateErrors[0], 422);
  if (typeof body.latitude !== "number" || typeof body.longitude !== "number" || !validAccuracy(body.accuracy)) {
    return bad(c, "Informe uma posição e precisão válidas", 422);
  }
  if (!await isCompanySwitchOn(operationDatabase(c), actor.company_id, "location")) {
    return c.json({ error: "A localização está desligada para a sua Empresa", code: "location_disabled" }, 409);
  }
  const consentRefusal = await refuseWithoutConsent(c, actor, "enviar sua posição");
  if (consentRefusal) return consentRefusal;
  const journey = await operationDatabase(c).prepare(`SELECT id FROM journeys WHERE id=?1 AND promoter_id=?2
    AND company_id=?3 AND ended_at IS NULL AND location_notice_accepted_at IS NOT NULL`)
    .bind(body.journeyId, actor.id, actor.company_id).first();
  if (!journey) return bad(c, "Jornada não encontrada, encerrada ou sem aviso de localização confirmado", 409);
  await operationDatabase(c).prepare(`INSERT INTO live_locations (user_id,company_id,journey_id,latitude,longitude,accuracy,received_at)
    VALUES (?1,?2,?3,?4,?5,?6,datetime('now'))
    ON CONFLICT(user_id) DO UPDATE SET company_id=excluded.company_id,journey_id=excluded.journey_id,
      latitude=excluded.latitude,longitude=excluded.longitude,accuracy=excluded.accuracy,received_at=datetime('now')
    WHERE datetime(live_locations.received_at,'+15 seconds')<=datetime('now')`)
    .bind(actor.id, actor.company_id, body.journeyId, body.latitude, body.longitude,
      typeof body.accuracy === "number" ? body.accuracy : null).run();
  return c.json({ ok: true, receivedAt: new Date().toISOString() });
});

// Posições individuais: só Admin. A consulta é registrada SEMPRE no servidor (um registro por consultor, Promotor e dia, só dos
// Promotores devolvidos); se o registro falhar, as posições não são devolvidas. GET nunca apaga nada (retenção em /journeys/:id/finish).
async function auditLocationAccess(c: AuthContext, actor: UserRow, subjectIds: string[]) {
  try {
    await recordLocationAccess(operationDatabase(c), { companyId: actor.company_id, viewerId: actor.id, subjectIds, context: accessContext(actor.support_master_id) });
    return true;
  } catch (error) {
    console.error("Falha ao registrar o acesso às posições", error instanceof Error ? error.message : "erro desconhecido");
    return false;
  }
}
const GPS_AUDIT_FAILURE = "Não foi possível registrar a consulta de localização. Tente novamente.";

app.get("/gps/live", async (c) => {
  const actor = await requireUser(c);
  if (!actor) return c.json({ error: "Não autenticado" }, 401);
  if (!roleIsAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403);
  const filters = parseGpsFilters((name) => c.req.query(name), { now: new Date(), withRange: false });
  if (!filters.ok) return bad(c, filters.error);
  // Chave "Localização" desligada: nada é consultado nem auditado, o painel recebe a lista vazia.
  if (!await isCompanySwitchOn(operationDatabase(c), actor.company_id, "location")) return c.json({ locations: [], truncated: false, limit: filters.value.limit, disabled: true });
  const live = await queryLiveLocations(operationDatabase(c), actor.company_id, filters.value);
  const rows = await isCompanySwitchOn(operationDatabase(c), actor.company_id, "journey_times") ? live.rows : hideJourneyStartInLive(live.rows);
  if (!await auditLocationAccess(c, actor, rows.map((row) => row.user_id))) return bad(c, GPS_AUDIT_FAILURE, 500);
  return c.json({ locations: rows, truncated: live.truncated, limit: filters.value.limit });
});

app.get("/gps/history", async (c) => {
  const actor = await requireUser(c);
  if (!actor) return c.json({ error: "Não autenticado" }, 401);
  if (!roleIsAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403);
  const filters = parseGpsFilters((name) => c.req.query(name), { now: new Date(), withRange: true });
  if (!filters.ok) return bad(c, filters.error);
  if (!await isCompanySwitchOn(operationDatabase(c), actor.company_id, "location")) {
    return c.json({ locations: [], truncated: false, limit: filters.value.limit, from: filters.value.from, to: filters.value.to, disabled: true });
  }
  const history = await queryGpsHistory(operationDatabase(c), actor.company_id, filters.value);
  const rows = await isCompanySwitchOn(operationDatabase(c), actor.company_id, "journey_times") ? history.rows : hideJourneyEventsInHistory(history.rows);
  if (!await auditLocationAccess(c, actor, rows.map((row) => row.user_id))) return bad(c, GPS_AUDIT_FAILURE, 500);
  return c.json({ locations: rows, truncated: history.truncated, limit: filters.value.limit, from: filters.value.from, to: filters.value.to });
});

app.get("/gps/access-log", async (c) => {
  const actor = await requireUser(c);
  if (!actor) return c.json({ error: "Não autenticado" }, 401);
  if (!roleIsAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403);
  const page = Number(c.req.query("page") ?? 1);
  const pageSize = Number(c.req.query("pageSize") ?? 25);
  if (!Number.isInteger(page) || page < 1 || page > 100_000) return bad(c, "Página inválida");
  if (!Number.isInteger(pageSize) || pageSize < 10 || pageSize > 100) return bad(c, "Tamanho da página deve ficar entre 10 e 100");
  const { items, hasMore } = await listLocationAccess(operationDatabase(c), actor.company_id, { page, pageSize });
  // Sessão de suporte: mostra o usuário do Master (base de controle) em vez do Admin cujo id a sessão usa.
  const masterIds = [...new Set(items.map((item) => parseAccessContext(item.context).supportMasterId).filter((id): id is string => Boolean(id)))];
  const masters = new Map<string, string>();
  if (masterIds.length) {
    const rows = await c.env.DB.prepare(`SELECT id,username FROM master_users WHERE id IN (SELECT value FROM json_each(?1))`).bind(JSON.stringify(masterIds)).all<{ id: string; username: string }>();
    for (const row of rows.results) masters.set(row.id, row.username);
  }
  return c.json({
    items: items.map(({ context, ...item }) => {
      const parsed = parseAccessContext(context);
      return { ...item, context, via_support: Boolean(parsed.supportMasterId), support_master_id: parsed.supportMasterId, support_master_name: parsed.supportMasterId ? masters.get(parsed.supportMasterId) ?? null : null };
    }),
    page, pageSize, hasMore,
  });
});

app.post("/routes", async (c) => {
  const actor = await requireUser(c);
  if (!actor) return c.json({ error: "Não autenticado" }, 401);
  const buildRefusal = await routeBuildRefusal(operationDatabase(c), actor);
  if (buildRefusal) return c.json(buildRefusal, 403);
  let body: { promoterId?: unknown; routeDate?: unknown; pdvIds?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return bad(c, "Corpo da requisição inválido");
  }
  const promoterId = cleanText(body.promoterId);
  const routeDate = cleanText(body.routeDate, 10);
  const pdvIds = Array.isArray(body.pdvIds) ? body.pdvIds.filter((id): id is string => typeof id === "string") : [];
  if (!promoterId || !isRealCalendarDate(routeDate) || !pdvIds.length) {
    return bad(c, "Promotor, data e pelo menos um PDV são obrigatórios");
  }
  if (new Set(pdvIds).size !== pdvIds.length) return bad(c, "A Rota não pode repetir PDVs");
  const promoter = await operationDatabase(c).prepare(`SELECT u.id,u.region_id,r.time_zone FROM users u
    JOIN regions r ON r.id=u.region_id AND r.company_id=u.company_id AND r.active=1
    WHERE u.id=?1 AND u.company_id=?2 AND u.active=1 AND u.role IN ('promotor','promotor_terceiro')`)
    .bind(promoterId, actor.company_id).first<{ id: string; region_id: string | null; time_zone: string }>();
  const pdvs = await operationDatabase(c).prepare(`SELECT id,region_id FROM pdvs
    WHERE company_id=?1 AND active=1 AND id IN (${pdvIds.map(() => "?").join(",")})`)
    .bind(actor.company_id, ...pdvIds).all<{ id: string; region_id: string | null }>();
  if (!promoter || !promoter.region_id || pdvs.results.length !== new Set(pdvIds).size || pdvs.results.some((pdv) => !pdv.region_id)) return bad(c, "Promotor ou PDV inválido");
  if (pdvs.results.some((pdv) => pdv.region_id !== promoter.region_id)) {
    return bad(c, "Todos os PDVs da Rota devem pertencer à Região do Promotor");
  }
  if (!isRouteDayEditable(routeDate, promoter.time_zone, new Date())) {
    return c.json({ error: "Dia fechado: a Rota só pode ser criada de hoje em diante, no dia local da Região do Promotor", code: "route_day_closed" }, 409);
  }

  const existingRoute = await operationDatabase(c).prepare("SELECT id,deleted_at FROM routes WHERE company_id=?1 AND promoter_id=?2 AND route_date=?3")
    .bind(actor.company_id, promoterId, routeDate).first<{ id: string; deleted_at: string | null }>();
  if (existingRoute) {
    const activeStop = await operationDatabase(c).prepare("SELECT id FROM route_stops WHERE route_id=?1 AND removed_at IS NULL LIMIT 1")
      .bind(existingRoute.id).first();
    if (activeStop) return bad(c, "Já existe uma rota ativa para esse promotor e data", 409);
  }
  const id = existingRoute?.id ?? crypto.randomUUID();
  try {
    if (existingRoute) {
      // Rota que já existiu e ficou sem paradas ativas (apagada, ou com todos os PDVs retirados): volta pela mesma linha. PDV que já esteve nela
      // é reativado (mesma parada, mesmas Visitas), e a trilha de revisões continua.
      const stopRows = await operationDatabase(c).prepare("SELECT id,pdv_id,order_index,removed_at FROM route_stops WHERE route_id=?1").bind(id).all<EditableStop>();
      await operationDatabase(c).batch([
        ...(existingRoute.deleted_at ? [undeleteStatement(operationDatabase(c), id)] : []),
        ...editStatements(operationDatabase(c), id, actor.id, stopRows.results, pdvIds, "created"),
      ]);
    } else {
      await operationDatabase(c).batch([
        operationDatabase(c).prepare("INSERT INTO routes (id,company_id,promoter_id,route_date,created_by) VALUES (?1,?2,?3,?4,?5)")
          .bind(id, actor.company_id, promoterId, routeDate, actor.id),
        ...pdvIds.map((pdvId, index) => operationDatabase(c).prepare("INSERT INTO route_stops (id,route_id,pdv_id,order_index) VALUES (?1,?2,?3,?4)")
          .bind(crypto.randomUUID(), id, pdvId, index + 1)),
        revisionStatement(operationDatabase(c), id, "created", actor.id),
      ]);
    }
  } catch {
    return bad(c, "Já existe uma rota para esse promotor e data", 409);
  }
  return c.json({ id }, 201);
});

app.get("/visits", async (c) => {
  const actor = await requireUser(c);
  if (!actor) return c.json({ error: "Não autenticado" }, 401);
  if (!roleIsAdmin(actor.role) && actor.role !== "supervisor" && !roleIsPromoter(actor.role)) {
    return c.json({ error: "Sem permissão para consultar visitas individuais" }, 403);
  }
  const own = roleIsPromoter(actor.role);
  const supervisor = actor.role === "supervisor";
  // Só o Promotor recebe coordenada na lista (as dele). O Admin vê a posição no detalhe da Visita, que grava o registro de acesso.
  const showLocation = own && await isCompanySwitchOn(operationDatabase(c), actor.company_id, "location");
  if (supervisor) {
    const region = await operationDatabase(c).prepare("SELECT region_id FROM users WHERE id=?1 AND company_id=?2 AND active=1")
      .bind(actor.id, actor.company_id).first<{ region_id: string | null }>();
    if (!region?.region_id) return c.json({ error: "Supervisor sem Região atribuída" }, 403);
  }
  const pageValue = c.req.query("page");
  const page = pageValue === undefined ? null : Number(pageValue);
  const pageSizeValue = c.req.query("pageSize");
  const pageSize = pageSizeValue === undefined ? 50 : Number(pageSizeValue);
  if (page !== null && (!Number.isInteger(page) || page < 1 || page > 100_000)) return bad(c, "Página inválida");
  if (page !== null && (!Number.isInteger(pageSize) || pageSize < 10 || pageSize > 100)) return bad(c, "Tamanho da página deve ficar entre 10 e 100");
  const filtering = parseVisitListFilters((name) => c.req.query(name));
  if (!filtering.ok) return bad(c, filtering.error);
  // Paradas sem Visita (pendencias-e-paineis, ticket 15): só no painel, paginado, e quando a Situação pedida as inclui.
  const withStops = page !== null && !own && c.req.query("missedStops") === "1" && ["", "NOT_ATTENDED"].includes(filtering.value.status);
  const offset = page === null ? 0 : (page - 1) * pageSize;
  const values: unknown[] = [actor.company_id];
  if (own || supervisor) values.push(actor.id);
  // No painel a Visita anulada só aparece no filtro "Anulada"; o Promotor continua vendo a dele.
  const filterSql = visitFilterSql(filtering.value, values.length + 1, !own);
  values.push(...filterSql.values);
  let limitClause = "LIMIT 200";
  if (page !== null) {
    // Com paradas, a página só é cortada depois de intercalar: lê as Visitas desde o começo.
    values.push(withStops ? offset + pageSize + 1 : pageSize + 1);
    const limitIndex = values.length;
    values.push(withStops ? 0 : offset);
    limitClause = `LIMIT ?${limitIndex} OFFSET ?${values.length}`;
  }
  const locationColumns = showLocation ? ",v.start_latitude,v.start_longitude,v.start_accuracy,v.end_latitude,v.end_longitude,v.end_accuracy" : "";
  const sql = `SELECT v.id,v.pdv_id,v.promoter_id,v.route_stop_id,v.local_date,v.annulled_at,v.annulment_reason,v.status,v.started_at,v.completed_at,v.boxes_generated,v.sequence_justification,v.incomplete_reason${locationColumns},u.username AS promoter_name,p.name AS pdv_name,p.clifor,
      ${SEQUENCE_MARK_SQL}
    FROM visits v JOIN users u ON u.id=v.promoter_id JOIN pdvs p ON p.id=v.pdv_id
    LEFT JOIN journeys j ON j.id=v.journey_id AND j.company_id=v.company_id
    WHERE v.company_id=?1 ${own ? "AND v.promoter_id=?2" : ""}
      ${supervisor ? "AND COALESCE(j.region_id,u.region_id)=(SELECT region_id FROM users WHERE id=?2 AND company_id=?1)" : ""}
      ${filterSql.sql}
    ORDER BY v.started_at DESC ${limitClause}`;
  const rows = await operationDatabase(c).prepare(sql).bind(...values).all();
  let listed: Array<Record<string, unknown>> = rows.results;
  if (withStops) {
    const limit = offset + pageSize + 1;
    // Lista de Visitas cheia: parada mais antiga que a última delas não cabe nesta página, então nem é lida.
    const stops = await loadMissedStops(operationDatabase(c), { companyId: actor.company_id, supervisorId: supervisor ? actor.id : null,
      filters: filtering.value, notBefore: listed.length === limit ? oldestDay(listed) : "", limit });
    listed = mergeByDay(listed, stops).slice(offset);
  }
  const hasMore = page !== null && listed.length > pageSize;
  const pageRows = page !== null ? listed.slice(0, pageSize) : listed;
  const visits = showLocation ? pageRows : pageRows.map((row) => {
    const { start_latitude, start_longitude, start_accuracy, end_latitude, end_longitude, end_accuracy, ...safeVisit } = row as Record<string, unknown>;
    return safeVisit;
  });
  return c.json({ visits, ...(page === null ? {} : { page, pageSize, hasMore }) });
});
app.get("/visits/:id/form-records", async (c) => {
  const actor=await requireUser(c);
  if(!actor)return c.json({error:"Não autenticado"},401);
  if(!roleIsAdmin(actor.role)&&actor.role!=="supervisor"&&!roleIsPromoter(actor.role))return c.json({error:"Sem permissão"},403);
  const visit=await operationDatabase(c).prepare(`SELECT v.id,v.promoter_id,COALESCE(j.region_id,u.region_id) AS region_id
    FROM visits v JOIN users u ON u.id=v.promoter_id AND u.company_id=v.company_id
    LEFT JOIN journeys j ON j.id=v.journey_id AND j.company_id=v.company_id
    WHERE v.id=?1 AND v.company_id=?2`)
    .bind(c.req.param("id"),actor.company_id).first<{id:string;promoter_id:string;region_id:string|null}>();
  if(!visit)return c.json({error:"Visita não encontrada"},404);
  if(roleIsPromoter(actor.role)&&visit.promoter_id!==actor.id)return c.json({error:"Sem permissão"},403);
  if(actor.role==="supervisor"){
    const region=await operationDatabase(c).prepare("SELECT region_id FROM users WHERE id=?1 AND company_id=?2 AND active=1")
      .bind(actor.id,actor.company_id).first<{region_id:string|null}>();
    if(!region?.region_id||region.region_id!==visit.region_id)return c.json({error:"Sem permissão"},403);
  }
  return c.json({records:await loadVisitFormRecords(operationDatabase(c),actor.company_id,visit.id)});
});
app.get("/performance", async (c) => {
  const actor=await requireUser(c);
  if(!actor)return c.json({error:"Não autenticado"},401);
  if(!roleIsAdmin(actor.role)&&actor.role!=="supervisor"&&actor.role!=="diretoria")return c.json({error:"Sem permissão"},403);
  const from=c.req.query("from")??"";const to=c.req.query("to")??"";
  const days=(Date.parse(`${to}T00:00:00Z`)-Date.parse(`${from}T00:00:00Z`))/86_400_000;
  if(!isRealCalendarDate(from)||!isRealCalendarDate(to)||!Number.isInteger(days)||days<0||days>30)return bad(c,"Escolha um período válido de até 31 dias");
  let regionId:string|undefined;
  if(actor.role==="supervisor"){
    const row=await operationDatabase(c).prepare("SELECT region_id FROM users WHERE id=?1 AND company_id=?2 AND active=1")
      .bind(actor.id,actor.company_id).first<{region_id:string|null}>();
    if(!row?.region_id)return c.json({error:"Supervisor sem Região ativa"},403);
    regionId=row.region_id;
  }
  const scope=actor.role==="diretoria"?{kind:"aggregate" as const}:regionId?{kind:"region" as const,regionId}:{kind:"company" as const};
  return c.json(await loadPerformance(operationDatabase(c),{companyId:actor.company_id,from,to,...scope}));
});
app.get("/review", async (c) => {
  const actor=await requireUser(c);
  if(!actor)return c.json({error:"Não autenticado"},401);
  if(!roleIsAdmin(actor.role)&&actor.role!=="supervisor")return c.json({error:"Sem permissão"},403);
  const page=Number(c.req.query("page")??"1");
  if(!Number.isInteger(page)||page<1||page>1000)return bad(c,"Página inválida");
  const supervisor=actor.role==="supervisor";
  const regionId=supervisor?await supervisorRegion(operationDatabase(c),actor.id,actor.company_id):null;
  if(supervisor&&!regionId)return c.json({error:"Supervisor sem Região ativa"},403);
  return c.json(await listReviewFlags(operationDatabase(c),{companyId:actor.company_id,viewer:supervisor?"SUPERVISOR":"ADMIN",state:c.req.query("state")==="resolved"?"resolved":"pending",page,regionId:regionId??undefined}));
});
app.patch("/review/:id/resolve", async (c) => {
  const actor=await requireUser(c);
  if(!actor)return c.json({error:"Não autenticado"},401);
  if(!roleIsAdmin(actor.role)&&actor.role!=="supervisor")return c.json({error:"Sem permissão"},403);
  const body=await readJsonObject<{note?:unknown}>(c.req);if(!body)return bad(c,"Corpo da requisição inválido");
  const note=typeof body.note==="string"?body.note.trim():"";
  if(note.length<5||note.length>500)return bad(c,"Informe uma decisão de 5 a 500 caracteres");
  const outcome=await resolveReviewFlag(operationDatabase(c),{flagId:c.req.param("id"),note,actor:{id:actor.id,role:actor.role,companyId:actor.company_id,supportSessionId:actor.support_session_id}});
  return outcome.ok?c.json({ok:true}):bad(c,outcome.error,outcome.status);
});
app.post("/visits", async (c) => {
  const actor = await requireUser(c);
  if (!actor) return c.json({ error: "Não autenticado" }, 401);
  if (!roleIsPromoter(actor.role)) return c.json({ error: "Somente promotores iniciam visitas" }, 403);
  if (isBelowMinimum(c.req.header(APP_VERSION_HEADER), minAppVersionOf(c.env))) return c.json({ error: APP_OUTDATED_MESSAGE, code: "app_outdated" }, 426);

  let body: { pdvId?: unknown; justification?: unknown; clientId?: unknown; packageId?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return bad(c, "Corpo da requisição inválido");
  }
  const pdvId = cleanText(body.pdvId);
  // `clientId`: o UUID da Visita gerado no aparelho (início pela fila). Com ele o início é idempotente e a Visita nasce com o instante do fato.
  const clientId = parseClientId(body.clientId);
  if (clientId === null) return bad(c, "Identificador do envio inválido");
  // `packageId`: a versão do pacote que o aparelho tinha ao iniciar; "fora da rota", o Checklist e a lista de Produtos vêm dela.
  const packageId = parseClientId(body.packageId);
  if (packageId === null) return bad(c, "Identificador do pacote inválido");
  const ownVisitReply = async (): Promise<Response | null> => {
    if (!clientId) return null;
    const own = await operationDatabase(c).prepare("SELECT id,status,checklist_version_id FROM visits WHERE id=?1 AND company_id=?2 AND promoter_id=?3")
      .bind(clientId, actor.company_id, actor.id).first<{ id: string; status: string; checklist_version_id: string | null }>();
    return own ? c.json({ id: own.id, status: own.status, checklistVersionId: own.checklist_version_id, duplicate: true }, 200) : null;
  };
  const earlyReplay = await ownVisitReply();
  if (earlyReplay) return earlyReplay;
  const fact = factInstant(c);
  const journey = await operationDatabase(c).prepare(`SELECT id,region_id,local_date,time_zone FROM journeys
    WHERE company_id=?1 AND promoter_id=?2 AND ended_at IS NULL LIMIT 1`)
    .bind(actor.company_id, actor.id).first<{ id: string; region_id: string; local_date: string; time_zone: string }>();
  if (!journey) return bad(c, "Inicie a Jornada antes da Visita", 409);
  if (await hasOpenLunch(operationDatabase(c), actor.company_id, journey.id)) return c.json({ error: "Registre o retorno do Almoço antes de iniciar uma Visita", code: "lunch_open" }, 409);
  const currentLocalDate = localDateInTimeZone(fact.at, journey.time_zone);
  if (!currentLocalDate || currentLocalDate !== journey.local_date) return bad(c, "A Jornada é de outro dia. Encerre-a e inicie uma nova Jornada", 409);
  const pdv = await operationDatabase(c).prepare("SELECT id,region_id FROM pdvs WHERE id=?1 AND company_id=?2 AND active=1")
    .bind(pdvId, actor.company_id).first<{ id: string; region_id: string | null }>();
  if (!pdv) return bad(c, "PDV não encontrado ou inativo", 404);
  if (pdv.region_id !== journey.region_id) return bad(c, "O PDV não pertence à Região da sua Jornada", 403);

  const active = await operationDatabase(c).prepare("SELECT id FROM visits WHERE promoter_id=?1 AND status='IN_PROGRESS'")
    .bind(actor.id).first<{ id: string }>();
  // A em andamento ser a própria (reenvio que chegou junto com o original) é repetição.
  if (active) return (active.id === clientId ? await ownVisitReply() : null) ?? bad(c, "Você já tem uma visita em andamento", 409);

  const today = journey.local_date;
  const done = await operationDatabase(c).prepare(`SELECT id FROM visits WHERE company_id=?1 AND promoter_id=?2 AND pdv_id=?3
    AND status='COMPLETED' AND annulled_at IS NULL AND COALESCE(local_date,substr(started_at,1,10))=?4`)
    .bind(actor.company_id, actor.id, pdvId, today).first();
  if (done) return bad(c, "Esse PDV já foi concluído hoje", 409);

  // Ordem da Rota (rotas-nota-e-importacao/11): sair da ordem, ou da Rota, exige justificativa, nunca bloqueia, e a Visita nasce "a revisar".
  // A Rota é a que o app do Promotor recebeu (revisão entregue): PDV que o Admin retirou depois da entrega continua "na rota".
  // Sem entrega registrada (nenhum pacote baixado com essa Rota), vale a lista atual.
  // Com o id do pacote que o aparelho tinha, vale a revisão daquele pacote (a Rota pode ter mudado depois do download). Id desconhecido ou de outro Promotor cai na regra sem pacote.
  const pack = packageId ? await loadFieldPackage(operationDatabase(c), actor.company_id, actor.id, packageId) : null;
  const delivered = (pack ? await loadPackageStops(operationDatabase(c), actor.company_id, pack, today) : null)
    ?? await loadDeliveredStops(operationDatabase(c), actor.company_id, actor.id, today);
  const routeStops = delivered?.stops ?? (await operationDatabase(c).prepare(`SELECT rs.id AS route_stop_id,rs.pdv_id,p.name AS pdv_name,
      EXISTS (SELECT 1 FROM visits v WHERE v.route_stop_id=rs.id AND v.status='COMPLETED' AND v.annulled_at IS NULL) AS completed
    FROM routes r JOIN route_stops rs ON rs.route_id=r.id JOIN pdvs p ON p.id=rs.pdv_id AND p.company_id=r.company_id
    WHERE r.promoter_id=?1 AND r.route_date=?2 AND r.company_id=?3 AND rs.removed_at IS NULL ORDER BY rs.order_index`)
    .bind(actor.id, today, actor.company_id).all<{ route_stop_id: string; pdv_id: string; pdv_name: string; completed: number }>())
    .results.map((stop) => ({ routeStopId: stop.route_stop_id, pdvId: stop.pdv_id, pdvName: stop.pdv_name, completed: stop.completed === 1 }));
  const placement = classifyStart(pdvId, routeStops);
  const justification = cleanText(body.justification, START_JUSTIFICATION_MAX);
  if (placement.kind !== "in_order" && !justificationLengthOk(justification)) {
    return c.json({ error: justificationRequiredMessage(placement), code: placement.kind }, 422);
  }

  const id = clientId ?? crypto.randomUUID();
  const instants = dbInstants(fact);
  const db=operationDatabase(c);
  // A Visita guarda a versão publicada do Checklist de quando começou; null só se a Empresa nunca publicou (conclusão simples).
  // Quando o aparelho tinha um pacote, é o Checklist daquele pacote (o que ele mostrou ao Promotor), ainda que outra versão tenha sido publicada depois.
  const packChecklist = pack?.checklistVersionId
    ? await db.prepare("SELECT id FROM checklist_versions WHERE id=?1 AND company_id=?2 AND state='PUBLISHED'").bind(pack.checklistVersionId, actor.company_id).first<{ id: string }>()
    : null;
  // Pacote baixado antes de qualquer publicação não mostrou Checklist: a Visita também não tem, em vez de pegar uma versão que o aparelho nunca viu.
  const publishedChecklist = pack ? packChecklist : await db.prepare("SELECT id FROM checklist_versions WHERE company_id=?1 AND state='PUBLISHED' AND is_current=1 LIMIT 1")
    .bind(actor.company_id).first<{ id: string }>();
  // O Almoço aberto entra na própria condição do INSERT: uma saída para o almoço feita no meio do pedido derruba a Visita em vez de coexistir com ela.
  const statements=[db.prepare(`INSERT INTO visits
    (id,company_id,promoter_id,pdv_id,route_stop_id,journey_id,local_date,time_zone,status,sequence_justification,checklist_version_id,route_revision_id,
     started_at,started_raw_at,started_received_at,start_clock_marks,package_id,products_snapshot_at)
    SELECT ?1,?2,?3,?4,?5,?6,?7,?8,'IN_PROGRESS',?9,?10,?11,?12,?13,?14,?15,?16,?12
    WHERE NOT EXISTS (SELECT 1 FROM journey_lunches l WHERE l.journey_id=?6 AND l.company_id=?2 AND l.returned_at IS NULL
      AND EXISTS (SELECT 1 FROM lunch_settings s WHERE s.company_id=?2 AND s.enabled=1))`)
    .bind(id, actor.company_id, actor.id, pdvId, placement.routeStopId, journey.id, today, journey.time_zone, justification || null, publishedChecklist?.id ?? null, delivered?.revisionId ?? null, instants.at, instants.rawAt, instants.receivedAt, marksColumn(fact), pack?.id ?? null),
    // Os Produtos vinculados ao PDV ficam fixados na Visita: a nota e os formulários dela usam esta lista, não os vínculos de depois.
    db.prepare(`INSERT INTO visit_products (visit_id,company_id,product_id)
      SELECT ?1,?2,pp.product_id FROM product_pdvs pp JOIN products pr ON pr.id=pp.product_id AND pr.company_id=?2 AND pr.active=1
      WHERE pp.pdv_id=?3 AND EXISTS (SELECT 1 FROM visits WHERE id=?1 AND company_id=?2)`).bind(id, actor.company_id, pdvId)];
  if(placement.kind!=="in_order")statements.push(db.prepare("INSERT INTO visit_review_flags (id,company_id,visit_id,reason,audience) SELECT ?1,?2,?3,?4,'BOTH' WHERE EXISTS (SELECT 1 FROM visits WHERE id=?3 AND company_id=?2)")
    .bind(crypto.randomUUID(),actor.company_id,id,START_REVIEW_REASONS[placement.kind]));
  let started: Awaited<ReturnType<typeof db.batch>>;
  try { started = await db.batch(statements); }
  catch (cause) {
    // Início da mesma Visita por dois envios ao mesmo tempo, ou UUID que já é de outro Promotor: uma Visita de outro nunca é devolvida.
    const taken = clientId ? await db.prepare("SELECT promoter_id FROM visits WHERE id=?1").bind(clientId).first<{ promoter_id: string }>() : null;
    if (!taken) throw cause;
    if (taken.promoter_id === actor.id) return c.json({ id, status: "IN_PROGRESS", checklistVersionId: publishedChecklist?.id ?? null, duplicate: true }, 200);
    return c.json({ error: "Identificador da Visita já usado", code: "visit_id_taken" }, 409);
  }
  if (Number(started[0]?.meta.changes) !== 1) return c.json({ error: "Registre o retorno do Almoço antes de iniciar uma Visita", code: "lunch_open" }, 409);
  return c.json({ id, status: "IN_PROGRESS", checklistVersionId: publishedChecklist?.id ?? null }, 201);
});
app.post("/visits/:id/form-records", async (c) => {
  const actor=await requireUser(c);
  if(!actor)return c.json({error:"Não autenticado"},401);
  if(!roleIsPromoter(actor.role))return c.json({error:"Somente Promotores registram formulários"},403);
  let body:Record<string,unknown>;
  try {body=await c.req.json<Record<string,unknown>>();}catch{return bad(c,"Corpo da requisição inválido");}
  const kind=body.kind;
  if(kind!=="validity"&&kind!=="stockout"&&kind!=="price")return bad(c,"Formulário inválido");
  const productId=typeof body.productId==="string"?body.productId.trim():"";
  if(!productId)return bad(c,"Selecione um Produto");
  const clientId=parseClientId(body.clientId);
  if(clientId===null)return bad(c,"Identificador do envio inválido");
  const db=operationDatabase(c);
  const fact=factInstant(c);
  const visit=await db.prepare("SELECT id,pdv_id,status,products_snapshot_at FROM visits WHERE id=?1 AND company_id=?2 AND promoter_id=?3")
    .bind(c.req.param("id"),actor.company_id,actor.id).first<{id:string;pdv_id:string;status:string;products_snapshot_at:string|null}>();
  if(!visit)return c.json({error:"Visita não encontrada ou encerrada",code:"visit_closed"},404);
  // Reenvio do mesmo envio (rede lenta, sessão renovada): devolve o registro que já existe em vez de duplicar.
  if(clientId){
    const existing=await findFormRecordById(db,actor.company_id,visit.id,kind,clientId);
    if(existing)return c.json({id:existing.id,eventId:existing.eventId,duplicate:true});
    // Criado e depois removido: o reenvio da criação não pode recriar o registro (nem virar "Visita encerrada" se a Visita já fechou).
    if(await wasFormRecordRemoved(db,actor.company_id,visit.id,clientId))return c.json({id:clientId,duplicate:true,removed:true});
  }
  // Visita que o sistema encerrou às 03:00 ainda aceita o que o Promotor fez antes do corte (ele estava sem sinal); depois do corte, não.
  if(!(await visitAcceptsRecord(db,actor.company_id,visit.id,visit.status,fact.at)))return c.json({error:"Visita não encontrada ou encerrada",code:"visit_closed"},404);
  // O vínculo atual continua exigido (a chave do banco liga o registro a ele). Visita com a lista de Produtos fixada no início só aceita Produto que já estava nela:
  // vínculo feito depois do início não entra no universo da nota daquela Visita.
  const product=await db.prepare(`SELECT 1 AS ok FROM product_pdvs pp JOIN products p ON p.id=pp.product_id AND p.company_id=?3 AND p.active=1
    WHERE pp.pdv_id=?1 AND pp.product_id=?2
      AND (?4 IS NULL OR EXISTS (SELECT 1 FROM visit_products vp WHERE vp.visit_id=?4 AND vp.product_id=?2))`)
    .bind(visit.pdv_id,productId,actor.company_id,visit.products_snapshot_at?visit.id:null).first();
  if(!product)return c.json({error:"Produto não vinculado a este PDV",code:"product_not_linked"},422);
  const formFields=await companyFormFields(db,actor.company_id);
  const {answers,errors:extraErrors}=validateExtraAnswers(formFields[kind].filter((field)=>!field.locked),body.extras??{});
  if(extraErrors.length)return c.json({error:extraErrors.join("; "),code:"form_fields_changed"},422);
  const missingCore=missingRequiredCore(formFields[kind],{observation:body.observation,competitor_name:body.competitorName,competitor_price:body.competitorPrice});
  if(missingCore.length)return c.json({error:missingCore.join("; "),code:"form_fields_changed"},422);

  const recordId=clientId??crypto.randomUUID();const eventId=crypto.randomUUID();
  const eventType=kind==="validity"?"validity_recorded":kind==="stockout"?"stockout_recorded":"price_recorded";
  let coreStatement:D1PreparedStatement;let corePayload:Record<string,unknown>;
  if(kind==="validity"){
    const expirationDate=typeof body.expirationDate==="string"?body.expirationDate:"";
    const quantity=typeof body.quantity==="number"?body.quantity:NaN;
    const errors=validateValidity({productBelongsToPdv:true,expirationDate,quantity});
    if(errors.length)return c.json({error:errors.join("; ")},422);
    coreStatement=db.prepare("INSERT INTO visit_validities (id,company_id,visit_id,event_id,product_id,pdv_id,expiration_date,quantity) VALUES (?1,?2,?3,?4,?5,?6,?7,?8)")
      .bind(recordId,actor.company_id,visit.id,eventId,productId,visit.pdv_id,expirationDate,quantity);
    corePayload={expirationDate,quantity};
  }else if(kind==="stockout"){
    if(body.observation!==undefined&&typeof body.observation!=="string")return bad(c,"Observação inválida");
    const observation=typeof body.observation==="string"?body.observation.trim():"";
    const errors=validateStockout({productIds:[productId],linkedProductIds:new Set([productId]),observation});
    if(errors.length)return c.json({error:errors.join("; ")},422);
    coreStatement=db.prepare("INSERT INTO visit_stockouts (id,company_id,visit_id,event_id,product_id,pdv_id,observation) VALUES (?1,?2,?3,?4,?5,?6,?7)")
      .bind(recordId,actor.company_id,visit.id,eventId,productId,visit.pdv_id,observation);
    corePayload={observation};
  }else{
    const observedPrice=typeof body.observedPrice==="number"?body.observedPrice:NaN;
    const competitorName=typeof body.competitorName==="string"?body.competitorName.trim():null;
    const competitorPrice=body.competitorPrice===undefined||body.competitorPrice===null?null:typeof body.competitorPrice==="number"?body.competitorPrice:NaN;
    const errors=validatePriceCheck({productBelongsToPdv:true,observedPrice,competitorName,competitorPrice});
    if(errors.length)return c.json({error:errors.join("; ")},422);
    coreStatement=db.prepare("INSERT INTO visit_price_checks (id,company_id,visit_id,event_id,product_id,pdv_id,observed_price,competitor_name,competitor_price) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9)")
      .bind(recordId,actor.company_id,visit.id,eventId,productId,visit.pdv_id,observedPrice,competitorName,competitorPrice);
    corePayload={observedPrice,competitorName,competitorPrice};
  }
  const happenedAt=fact.at.toISOString();
  // O evento só entra com a Visita ainda aberta para registros: se o encerramento passou entre a conferência e a escrita, o registro do núcleo
  // (que exige o evento) falha junto, o lote desfaz tudo e o reenvio é recusado como Visita encerrada.
  const event=db.prepare(`INSERT INTO visit_events (id,company_id,visit_id,sequence_number,event_type,happened_at,format_version,payload_json,raw_at,received_at)
    SELECT ?1,?2,?3,COALESCE((SELECT MAX(sequence_number)+1 FROM visit_events WHERE company_id=?2 AND visit_id=?3),1),?4,?5,1,?6,?7,?8
    WHERE EXISTS (SELECT 1 FROM visits WHERE id=?3 AND company_id=?2 AND ${VISIT_OPEN_FOR_RECORDS_SQL})`)
    .bind(eventId,actor.company_id,visit.id,eventType,happenedAt,JSON.stringify({productId,...corePayload,extras:Object.fromEntries(answers.map((answer)=>[answer.key,answer.value]))}),fact.rawAt.toISOString(),fact.receivedAt.toISOString());
  const extraStatements=answers.map((answer)=>db.prepare("INSERT INTO visit_form_extra_answers (id,company_id,visit_id,event_id,form_kind,field_key,label_snapshot,answer_type,answer_json) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9)")
    .bind(crypto.randomUUID(),actor.company_id,visit.id,eventId,kind,answer.key,answer.label,answer.answerType,JSON.stringify(answer.value)));
  try {await batchWithSequenceRetry(db,()=>[event,coreStatement,...extraStatements]);}
  catch(cause){
    const failure=classifyFormRecordInsertError(cause);
    if(failure==="product_already_recorded"){
      // Dois envios do mesmo UUID ao mesmo tempo: o perdedor bate na chave do Produto antes da chave do id, mas o registro que o servidor tem é o dele.
      const existing=await findFormRecordById(db,actor.company_id,visit.id,kind,recordId);
      if(existing)return c.json({id:existing.id,eventId:existing.eventId,duplicate:true});
      return c.json({error:"Este Produto já foi registrado neste formulário. Remova o registro anterior se precisar corrigir.",code:failure},409);
    }
    if(failure==="concurrent_submit")return c.json({error:"Dois envios chegaram ao mesmo tempo. Confira a lista de registros e salve de novo se faltar algum.",code:failure},409);
    if(failure==="duplicate_client_id"){
      const existing=await findFormRecordById(db,actor.company_id,visit.id,kind,recordId);
      return existing?c.json({id:existing.id,eventId:existing.eventId,duplicate:true}):c.json({error:"Identificador do envio já usado",code:failure},409);
    }
    throw cause;
  }
  if(visit.status==="INCOMPLETE")await markSequenceSafely(db,actor.company_id,visit.id);
  return c.json({id:recordId,eventId},201);
});
app.delete("/visits/:id/form-records/:recordId", async (c) => {
  const actor=await requireUser(c);
  if(!actor)return c.json({error:"Não autenticado"},401);
  if(!roleIsPromoter(actor.role))return c.json({error:"Somente Promotores removem registros da própria Visita"},403);
  const result=await removeFormRecord(operationDatabase(c),{companyId:actor.company_id,promoterId:actor.id,visitId:c.req.param("id"),recordId:c.req.param("recordId"),removalId:queueRecordId(c)??undefined,fact:factInstant(c)});
  if(result.status==="already_removed")return c.json({ok:true,duplicate:true,eventId:result.eventId});
  if(result.status==="visit_not_found")return c.json({error:"Visita não encontrada ou encerrada",code:"visit_closed"},404);
  if(result.status==="record_not_found")return c.json({error:"Registro não encontrado; atualize a lista",code:"record_not_found"},404);
  return c.json({ok:true,eventId:result.eventId});
});
app.patch("/visits/:id/finish", async (c) => {
  const actor = await requireUser(c);
  if (!actor) return c.json({ error: "Não autenticado" }, 401);
  if (!roleIsPromoter(actor.role)) return c.json({ error: "Somente promotores encerram visitas" }, 403);

  let body: {
    boxesGenerated?: unknown;
    noProductsFound?: unknown;
    allAvailable?: unknown;
    latitude?: unknown;
    longitude?: unknown;
    accuracy?: unknown;
  };
  try {
    body = await c.req.json();
  } catch {
    return bad(c, "Corpo da requisição inválido");
  }
  const visit = await operationDatabase(c).prepare(
    `SELECT id,status,pdv_id,journey_id,local_date,started_at,checklist_version_id,time_zone FROM visits WHERE id=?1 AND company_id=?2 AND promoter_id=?3 AND ${VISIT_OPEN_FOR_RECORDS_SQL}`,
  ).bind(c.req.param("id"), actor.company_id, actor.id).first<{
    id: string;
    status: string;
    pdv_id: string;
    journey_id: string | null;
    local_date: string | null;
    started_at: string;
    checklist_version_id: string | null;
    time_zone: string | null;
  }>();
  if (!visit) return (await closingReplay(c, actor, c.req.param("id"))) ?? c.json(VISIT_ALREADY_CLOSED, 404);
  // O fim da Visita é o instante do fato (encerramento feito sem sinal), nunca antes do início.
  const fact = factInstant(c);
  // Visita que o sistema encerrou às 03:00: o encerramento feito antes do corte vale, com o horário original; feito depois, é recusado.
  if (!(await visitAcceptsRecord(operationDatabase(c), actor.company_id, visit.id, visit.status, fact.at))) return (await closingReplay(c, actor, visit.id)) ?? c.json(VISIT_ALREADY_CLOSED, 404);
  const closing = closingInstants(fact, visit.started_at);

  const boxes = body.boxesGenerated;
  if (!Number.isInteger(boxes) || Number(boxes) < 0
    || (body.noProductsFound !== true && body.noProductsFound !== false)) {
    return bad(c, "Informe caixas abertas e confirme se encontrou produtos");
  }
  if ((body.latitude !== undefined && body.latitude !== null && typeof body.latitude !== "number")
    || (body.longitude !== undefined && body.longitude !== null && typeof body.longitude !== "number")) {
    return c.json({ error: "Coordenadas inválidas" }, 422);
  }
  const coordinates = validateCoordinates({
    latitude: typeof body.latitude === "number" ? body.latitude : null,
    longitude: typeof body.longitude === "number" ? body.longitude : null,
  });
  if (coordinates.length) return c.json({ error: coordinates[0] }, 422);
  if (!validAccuracy(body.accuracy)) return c.json({ error: "Precisão de localização inválida" }, 422);
  if (body.allAvailable !== undefined && typeof body.allAvailable !== "boolean") return bad(c, "Informe Todos disponíveis como verdadeiro ou falso");
  const allAvailable = body.allAvailable === true;
  await dropLocationWithoutConsent(c, actor, body);

  const formCounts=await operationDatabase(c).prepare(`SELECT
    (SELECT COUNT(*) FROM visit_validities WHERE company_id=?1 AND visit_id=?2) AS validity_count,
    (SELECT COUNT(*) FROM visit_stockouts WHERE company_id=?1 AND visit_id=?2) AS stockout_count,
    (SELECT COUNT(*) FROM visit_price_checks WHERE company_id=?1 AND visit_id=?2) AS price_count`)
    .bind(actor.company_id,visit.id).first<{validity_count:number;stockout_count:number;price_count:number}>();
  if(body.noProductsFound && (Number(formCounts?.validity_count??0)+Number(formCounts?.stockout_count??0)+Number(formCounts?.price_count??0)>0))
    return bad(c,"Há registros de produtos nesta Visita. Desmarque 'Não encontrei produtos' para concluir",422);
  if(!body.noProductsFound && Number(formCounts?.validity_count??0)<1)
    return bad(c,"Registre ao menos uma Validade ou confirme que não encontrou produtos",422);
  if(allAvailable && body.noProductsFound)return bad(c,"Todos disponíveis não vale com 'Não encontrei produtos'",422);
  if(allAvailable && Number(formCounts?.stockout_count??0)>0)
    return bad(c,"Há Ruptura registrada nesta Visita. Desmarque 'Todos disponíveis' para concluir",422);

  if (visit.checklist_version_id) {
    if (!visit.time_zone) return bad(c, "Fuso da Região não definido para esta Visita", 409);
    const localDate = localDateInTimeZone(visit.started_at, visit.time_zone);
    if (!localDate) return bad(c, "Fuso da Região inválido para esta Visita", 409);

    const [facade, items] = await Promise.all([
      operationDatabase(c).prepare("SELECT COUNT(*) AS count FROM visit_photos WHERE company_id=?1 AND visit_id=?2 AND photo_type='facade' AND upload_state IN ('WAITING','RECEIVED')")
        .bind(actor.company_id, visit.id).first<{ count: number }>(),
      operationDatabase(c).prepare(`SELECT i.id,i.label,i.answer_type,i.required,i.min_photos,i.max_photos,i.choices_json,i.photo_required,a.answer_json,
          (SELECT COUNT(*) FROM visit_photos p WHERE p.company_id=i.company_id AND p.visit_id=?3 AND p.checklist_item_id=i.id AND p.upload_state IN ('WAITING','RECEIVED')) AS photo_count
        FROM checklist_items i
        LEFT JOIN visit_checklist_answers a ON a.company_id=i.company_id AND a.visit_id=?3 AND a.checklist_item_id=i.id
        WHERE i.company_id=?1 AND i.checklist_version_id=?2 AND i.active=1 ORDER BY i.position`)
        .bind(actor.company_id, visit.checklist_version_id, visit.id).all<StoredChecklistItem & { answer_json: string | null; photo_count: number }>(),
    ]);

    let completedRequiredChecklistCount = 0;
    const checklistErrors: string[] = [];
    const photoPairingErrors: string[] = [];
    for (const item of items.results) {
      // A mesma função que valida a resposta ao gravá-la (checklist-answer-domain).
      const errors = checklistItemErrors(item, parseStoredAnswer(item.answer_json), Number(item.photo_count));
      if (!errors.length && item.required) completedRequiredChecklistCount += 1;
      // Resposta sem a foto que exige (e foto sem resposta) trava o encerramento também no item opcional.
      const pairing = errors.filter(isPhotoPairingError);
      if (pairing.length) photoPairingErrors.push(`${pairing[0]}: ${item.label}`);
      if (errors.length > pairing.length && item.required) checklistErrors.push(item.label);
    }

    const validationErrors = validateVisitCompletion({
      facadePhotoCount: Number(facade?.count ?? 0),
      validityCount: Number(formCounts?.validity_count ?? 0),
      noProductsFound: body.noProductsFound,
      allAvailable,
      boxesGenerated: Number(boxes),
      requiredChecklistCount: items.results.filter((item) => Boolean(item.required)).length,
      completedRequiredChecklistCount,
      stockoutCount: Number(formCounts?.stockout_count ?? 0),
      priceCheckCount: Number(formCounts?.price_count ?? 0),
    });
    if (checklistErrors.length) validationErrors.push(`Checklist obrigatório incompleto: ${checklistErrors.join(", ")}`);
    validationErrors.push(...photoPairingErrors);
    if (validationErrors.length) return c.json({ error: "A Visita ainda não pode ser concluída", details: validationErrors }, 422);

    const duplicated = await refuseIfDuplicateVisit(c, actor, visit, localDate);
    if (duplicated) return duplicated;

    try {
    const updated = await operationDatabase(c).prepare(`UPDATE visits SET status='COMPLETED',completed_at=?12,local_date=?1,
        boxes_generated=?2,no_products_found=?3,end_latitude=?4,end_longitude=?5,end_accuracy=?6,all_available=?10,closing_record_id=?11,
        completed_raw_at=?13,completed_received_at=?14,end_clock_marks=?15,incomplete_reason=NULL
        WHERE id=?7 AND company_id=?8 AND promoter_id=?9 AND ${VISIT_OPEN_FOR_RECORDS_SQL}`)
        .bind(localDate, Number(boxes), body.noProductsFound ? 1 : 0,
          typeof body.latitude === "number" ? body.latitude : null,
          typeof body.longitude === "number" ? body.longitude : null,
          typeof body.accuracy === "number" ? body.accuracy : null,
          visit.id, actor.company_id, actor.id, allAvailable ? 1 : 0, queueRecordId(c), closing.at, closing.rawAt, closing.receivedAt, closing.marks).run();
      if (Number(updated.meta.changes) !== 1) return (await closingReplay(c, actor, visit.id)) ?? c.json(VISIT_ALREADY_CLOSED, 409);
    } catch (error) {
      // Duas Visitas do mesmo dia concluídas ao mesmo tempo passam as duas pela conferência; o índice único pega a segunda.
      if (isUniqueViolation(error)) {
        const duplicated = await refuseIfDuplicateVisit(c, actor, visit, localDate);
        if (duplicated) return duplicated;
      }
      return c.json({ error: "Não foi possível concluir a Visita" }, 500);
    }
    await clearClosedWithoutPromoterFlag(operationDatabase(c), actor.company_id, visit.id);
    await markSequenceSafely(operationDatabase(c), actor.company_id, visit.id);
    await scoreCompletedVisitSafely(operationDatabase(c), actor.company_id, visit.id);
    return c.json({ ok: true, localDate });
  }

  // Sem checklist publicado a fachada também é obrigatória: é ela que abre o trabalho do Promotor na Visita.
  const facadeOnly = await operationDatabase(c).prepare("SELECT COUNT(*) AS count FROM visit_photos WHERE company_id=?1 AND visit_id=?2 AND photo_type='facade' AND upload_state IN ('WAITING','RECEIVED')")
    .bind(actor.company_id, visit.id).first<{ count: number }>();
  if (Number(facadeOnly?.count ?? 0) < 1) return c.json({ error: "A Visita ainda não pode ser concluída", details: ["Foto de fachada obrigatória"] }, 422);
  if (visit.local_date) {
    const duplicated = await refuseIfDuplicateVisit(c, actor, visit, visit.local_date);
    if (duplicated) return duplicated;
  }
  let updated: D1Result;
  try {
    updated = await operationDatabase(c).prepare(`UPDATE visits SET status='COMPLETED',completed_at=?11,boxes_generated=?1,
    no_products_found=?2,end_latitude=?3,end_longitude=?4,end_accuracy=?5,all_available=?9,closing_record_id=?10,
    completed_raw_at=?12,completed_received_at=?13,end_clock_marks=?14,incomplete_reason=NULL WHERE id=?6 AND company_id=?7 AND promoter_id=?8 AND ${VISIT_OPEN_FOR_RECORDS_SQL}`)
    .bind(Number(boxes), body.noProductsFound ? 1 : 0,
      typeof body.latitude === "number" ? body.latitude : null,
      typeof body.longitude === "number" ? body.longitude : null,
      typeof body.accuracy === "number" ? body.accuracy : null,
      visit.id, actor.company_id, actor.id, allAvailable ? 1 : 0, queueRecordId(c), closing.at, closing.rawAt, closing.receivedAt, closing.marks).run();
  } catch (error) {
    if (visit.local_date && isUniqueViolation(error)) {
      const duplicated = await refuseIfDuplicateVisit(c, actor, visit, visit.local_date);
      if (duplicated) return duplicated;
    }
    throw error;
  }
  if (Number(updated.meta.changes) !== 1) return (await closingReplay(c, actor, visit.id)) ?? c.json(VISIT_ALREADY_CLOSED, 409);
  await clearClosedWithoutPromoterFlag(operationDatabase(c), actor.company_id, visit.id);
  await markSequenceSafely(operationDatabase(c), actor.company_id, visit.id);
  await scoreCompletedVisitSafely(operationDatabase(c), actor.company_id, visit.id);
  return c.json({ ok: true });
});

app.patch("/visits/:id/incomplete", async (c) => {
  const actor = await requireUser(c);
  if (!actor) return c.json({ error: "Não autenticado" }, 401);
  if (!roleIsPromoter(actor.role)) return c.json({ error: "Somente promotores encerram visitas" }, 403);

  let body: { reason?: unknown; latitude?: unknown; longitude?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return bad(c, "Corpo da requisição inválido");
  }
  if (typeof body.reason !== "string") return bad(c, "Informe o motivo para encerrar a Visita como incompleta");
  const reason = body.reason.trim();
  const reasonErrors = validateIncompleteReason(reason);
  if (reasonErrors.length) return c.json({ error: reasonErrors[0] }, 422);
  if ((body.latitude !== undefined && body.latitude !== null && typeof body.latitude !== "number")
    || (body.longitude !== undefined && body.longitude !== null && typeof body.longitude !== "number")) {
    return c.json({ error: "Coordenadas inválidas" }, 422);
  }
  const coordinateErrors = validateCoordinates({
    latitude: typeof body.latitude === "number" ? body.latitude : null,
    longitude: typeof body.longitude === "number" ? body.longitude : null,
  });
  if (coordinateErrors.length) return c.json({ error: coordinateErrors[0] }, 422);
  await dropLocationWithoutConsent(c, actor, body);

  const visit = await operationDatabase(c).prepare(`SELECT id,status,journey_id,local_date,started_at,time_zone,checklist_version_id
    FROM visits WHERE id=?1 AND company_id=?2 AND promoter_id=?3 AND ${VISIT_OPEN_FOR_RECORDS_SQL}`)
    .bind(c.req.param("id"), actor.company_id, actor.id)
    .first<{ id: string; status: string; journey_id: string | null; local_date: string | null; started_at: string; time_zone: string | null; checklist_version_id: string | null }>();
  if (!visit) return (await closingReplay(c, actor, c.req.param("id"))) ?? c.json(VISIT_ALREADY_CLOSED, 404);
  const fact = factInstant(c);
  if (!(await visitAcceptsRecord(operationDatabase(c), actor.company_id, visit.id, visit.status, fact.at))) return (await closingReplay(c, actor, visit.id)) ?? c.json(VISIT_ALREADY_CLOSED, 404);

  const v2Visit = Boolean(visit.journey_id || visit.local_date || visit.checklist_version_id);
  const localDate = v2Visit && visit.time_zone ? localDateInTimeZone(visit.started_at, visit.time_zone) : null;
  if (v2Visit && !localDate) return bad(c, "Fuso da Região inválido para esta Visita", 409);
  const facade = v2Visit
    ? await operationDatabase(c).prepare(`SELECT COUNT(*) AS count FROM visit_photos
        WHERE company_id=?1 AND visit_id=?2 AND photo_type='facade' AND upload_state IN ('WAITING','RECEIVED')`)
      .bind(actor.company_id, visit.id).first<{ count: number }>()
    : null;
  const needsAdminReview = v2Visit && Number(facade?.count ?? 0) === 0;

  const closing = closingInstants(fact, visit.started_at);
  const statements = [operationDatabase(c).prepare(`UPDATE visits SET status='INCOMPLETE',completed_at=?9,
      local_date=COALESCE(?1,local_date),incomplete_reason=?2,end_latitude=?3,end_longitude=?4,closing_record_id=?8,
      completed_raw_at=?10,completed_received_at=?11,end_clock_marks=?12
      WHERE id=?5 AND company_id=?6 AND promoter_id=?7 AND ${VISIT_OPEN_FOR_RECORDS_SQL}`)
    .bind(localDate, reason, typeof body.latitude === "number" ? body.latitude : null,
      typeof body.longitude === "number" ? body.longitude : null,
      visit.id, actor.company_id, actor.id, queueRecordId(c), closing.at, closing.rawAt, closing.receivedAt, closing.marks)];
  if (needsAdminReview) {
    statements.push(operationDatabase(c).prepare(`INSERT OR IGNORE INTO visit_review_flags
        (id,company_id,visit_id,reason,audience) SELECT ?1,?2,?3,'incomplete_without_facade','ADMIN'
        WHERE EXISTS (SELECT 1 FROM visits WHERE id=?3 AND company_id=?2 AND status='INCOMPLETE' AND annulled_at IS NULL)`)
      .bind(crypto.randomUUID(), actor.company_id, visit.id));
  }
  const results = await operationDatabase(c).batch(statements);
  if (Number(results[0]?.meta?.changes ?? 0) !== 1) return (await closingReplay(c, actor, visit.id)) ?? c.json(VISIT_ALREADY_CLOSED, 409);
  await clearClosedWithoutPromoterFlag(operationDatabase(c), actor.company_id, visit.id);
  await markSequenceSafely(operationDatabase(c), actor.company_id, visit.id);
  return c.json({ ok: true, status: "INCOMPLETE", ...(localDate ? { localDate } : {}) });
});

app.get("/summary", async (c) => {
  const actor = await requireUser(c);
  if (!actor) return c.json({ error: "Não autenticado" }, 401);
  if (!roleIsAdmin(actor.role)) return c.json({ error: "Resumo individual da Empresa não disponível para este perfil" }, 403);
  const company = actor.company_id;
  const reportDate = cleanText(c.req.query("date"), 10);
  const date = isRealCalendarDate(reportDate) ? reportDate : await companyLocalDate(operationDatabase(c), company);
  const [today, inProgress, promoters, routeStops, completedStops] = await Promise.all([
    operationDatabase(c).prepare("SELECT COUNT(*) AS n FROM visits WHERE company_id=?1 AND annulled_at IS NULL AND COALESCE(local_date,substr(started_at,1,10))=?2")
      .bind(company, date).first<{ n: number }>(),
    operationDatabase(c).prepare("SELECT COUNT(*) AS n FROM visits WHERE company_id=?1 AND status='IN_PROGRESS'")
      .bind(company).first<{ n: number }>(),
    operationDatabase(c).prepare("SELECT COUNT(*) AS n FROM users WHERE company_id=?1 AND active=1 AND role IN ('promotor','promotor_terceiro')")
      .bind(company).first<{ n: number }>(),
    operationDatabase(c).prepare(`SELECT COUNT(*) AS n FROM routes r JOIN route_stops rs ON rs.route_id=r.id
      WHERE r.company_id=?1 AND r.route_date=?2 AND rs.removed_at IS NULL`)
      .bind(company, date).first<{ n: number }>(),
    operationDatabase(c).prepare(`SELECT COUNT(DISTINCT v.route_stop_id) AS n FROM visits v
      JOIN route_stops rs ON rs.id=v.route_stop_id AND rs.removed_at IS NULL
      JOIN routes r ON r.id=rs.route_id
      WHERE v.company_id=?1 AND r.route_date=?2 AND v.status='COMPLETED' AND v.annulled_at IS NULL`)
      .bind(company, date).first<{ n: number }>(),
  ]);
  const totalStops = Number(routeStops?.n ?? 0);
  return c.json({
    visitsToday: Number(today?.n ?? 0),
    inProgress: Number(inProgress?.n ?? 0),
    activePromoters: Number(promoters?.n ?? 0),
    coverage: totalStops ? Math.round((Number(completedStops?.n ?? 0) / totalStops) * 100) : 0,
  });
});

app.post("/users/:id/reset-password", async (c) => {
  const actor = await requireUser(c);
  if (!actor) return c.json({ error: "Não autenticado" }, 401);
  if (!roleIsAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403);

  const target = await operationDatabase(c).prepare("SELECT id,username,role,active FROM users WHERE id=?1 AND company_id=?2")
    .bind(c.req.param("id"), actor.company_id)
    .first<{ id: string; username: string; role: Role; active: number }>();
  if (!target) return c.json({ error: "Usuário não encontrado" }, 404);
  if (target.id === actor.id) return bad(c, "Outro Admin deve redefinir sua senha");
  if (target.role === "diretoria") return bad(c, "A senha da Diretoria só pode ser redefinida pelo dono do produto");
  if (!canResetPasswordFor(actor.role, target.role)) return bad(c, "Esse perfil não pode redefinir a senha de administradores", 403);
  if (!target.active) return bad(c, "Ative o usuário antes de redefinir a senha", 409);

  const temporaryPassword = generateTemporaryPassword();
  const passwordHash = await hashPassword(temporaryPassword);
  const updated = await operationDatabase(c).prepare("UPDATE users SET password_hash=?1,must_change_password=1,temporary_password_expires_at=datetime('now','+7 days') WHERE id=?2 AND company_id=?3 AND role=?4 AND active=1 AND id<>?5")
    .bind(passwordHash, target.id, actor.company_id, target.role, actor.id).run();
  if (Number(updated.meta.changes ?? 0) !== 1) return c.json({ error: "A conta mudou durante a operação; tente novamente" }, 409);
  await syncAuthUser(c,operationDatabase(c),target.id);
  await c.env.DB.prepare("DELETE FROM sessions WHERE user_id=?1").bind(target.id).run();
  await clearLoginFailures(c.env.DB, "user", personNameKey(target.username));
  await recordSecurityEvent(c.env.DB, { companyId: actor.company_id, userId: target.id, userName: target.username, type: "password_reset", actor: securityActor(actor) });
  return c.json({ temporaryPassword, expiresInDays: 7 });
});

function publicNoStore(c: AuthContext) { c.header("cache-control", "no-store"); }
async function publicDegustationCompany(c: AuthContext, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return c.env.DB.prepare(`SELECT c.id,c.name FROM companies c JOIN customers cu ON cu.id=c.customer_id
    WHERE c.id=?1 AND c.status='active' AND cu.status='active' AND c.d1_provisioned=1`)
    .bind(id).first<{ id: string; name: string }>();
}
async function requireDegustationAdmin(c: AuthContext) {
  const actor = await requireUser(c);
  if (!actor) return { error: c.json({ error: "Não autenticado" }, 401) };
  if (!roleIsAdmin(actor.role)) return { error: c.json({ error: "Sem permissão" }, 403) };
  return { actor };
}

app.get("/public/degustation/:companyId/config", async (c) => {
  publicNoStore(c);
  const company = await publicDegustationCompany(c, c.req.param("companyId"));
  if (!company) return c.json({ error: "Link indisponível" }, 404);
  const available = Boolean(c.env.TURNSTILE_SECRET && c.env.TURNSTILE_SITE_KEY);
  return c.json({ companyName: company.name, siteKey: available ? c.env.TURNSTILE_SITE_KEY : null, available, maxPdfBytes: DEGUSTATION_MAX_PDF_BYTES });
});

app.post("/public/degustation/:companyId", async (c) => {
  publicNoStore(c);
  const company = await publicDegustationCompany(c, c.req.param("companyId"));
  if (!company) return c.json({ error: "Link indisponível" }, 404);
  if (!c.env.TURNSTILE_SECRET || !c.env.TURNSTILE_SITE_KEY) return bad(c, "Solicitações temporariamente indisponíveis", 503);
  // Tamanho, formulário e verificação humana são conferidos ANTES de ler o corpo: um robô não gasta CPU nem memória do Worker.
  const declaredLength = Number(c.req.header("content-length"));
  if (!Number.isFinite(declaredLength) || declaredLength <= 0) return bad(c, "Envio inválido. Atualize a página e tente de novo.", 411);
  if (declaredLength > DEGUSTATION_MAX_PDF_BYTES + 256 * 1024) return bad(c, "O PDF deve ter até 5 MB", 413);
  const submissionId = c.req.header("x-submission-id");
  if (!isUuid(submissionId)) return bad(c, "Envio inválido. Atualize a página e tente de novo.");
  const db = await companyDatabase(c, company.id);
  const receipt = await deriveReceiptCode(c.env.TURNSTILE_SECRET, company.id, submissionId);
  // Reenvio do mesmo formulário (a resposta se perdeu na rede móvel): devolve o mesmo código, sem criar outro pedido.
  if (await findDegustationBySubmission(db, company.id, submissionId)) return c.json({ receipt });
  const human = await verifyTurnstile({ secret: c.env.TURNSTILE_SECRET, token: c.req.header("x-turnstile-token"), remoteIp: c.req.header("CF-Connecting-IP"), expectedAction: "degustation_request", expectedHostname: new URL(c.req.url).hostname });
  if (!human.ok) return bad(c, human.reason === "unavailable" ? "Não foi possível conferir a verificação de segurança. Tente novamente." : "Conclua a verificação de segurança e envie de novo", human.reason === "unavailable" ? 503 : 403);
  const body = await c.req.raw.formData().catch(() => null);
  if (!body) return bad(c, "Formulário inválido");
  const parsed = validateDegustationInput(Object.fromEntries(Array.from(body.entries()).filter(([, value]) => typeof value === "string")));
  if (!parsed.value) return bad(c, parsed.error || "Dados inválidos");
  const pdf = body.get("ordersPdf");
  if (!(pdf instanceof File) || pdf.size === 0) return bad(c, "Anexe o PDF dos pedidos ao PDV");
  if (pdf.size > DEGUSTATION_MAX_PDF_BYTES) return bad(c, "O PDF deve ter até 5 MB", 413);
  const bytes = new Uint8Array(await pdf.arrayBuffer());
  if (!isPdfBytes(bytes)) return bad(c, "O anexo precisa ser um arquivo PDF válido");
  if (hasActivePdfContent(bytes)) return bad(c, "O PDF contém script ou arquivo embutido e não pode ser aceito. Gere o PDF de novo, sem anexos.");
  const gate = checkDegustationCapacity(await degustationUsage(db, company.id), bytes.length);
  if (!gate.ok) return bad(c, gate.error, gate.status);
  try {
    await insertDegustationRequest(db, { id: crypto.randomUUID(), companyId: company.id, receiptHash: await hashToken(receipt), submissionId, input: parsed.value, pdf: { filename: safePdfFilename(pdf.name), bytes } });
  } catch (error) {
    // Dois envios simultâneos do mesmo formulário: o segundo bate no índice único e recebe o mesmo código.
    if (await findDegustationBySubmission(db, company.id, submissionId)) return c.json({ receipt });
    throw error;
  }
  return c.json({ receipt, status: "PENDING" }, 201);
});

// POST (e não GET) para o código de acompanhamento não ficar na URL, em histórico do navegador ou em log.
app.post("/public/degustation/:companyId/status", async (c) => {
  publicNoStore(c);
  const company = await publicDegustationCompany(c, c.req.param("companyId"));
  if (!company) return c.json({ error: "Link indisponível" }, 404);
  const body = await readJsonObject<{ receipt?: unknown }>(c.req);
  const receipt = normalizeReceiptCode(typeof body?.receipt === "string" ? body.receipt : undefined);
  if (!receipt) return bad(c, "Código inválido. Confira os 20 caracteres.");
  const row = await findDegustationByReceipt(await companyDatabase(c, company.id), company.id, await hashToken(receipt));
  return row ? c.json({ request: row }) : c.json({ error: "Solicitação não encontrada" }, 404);
});

app.get("/degustation/requests", async (c) => {
  const auth = await requireDegustationAdmin(c); if (!auth.actor) return auth.error;
  const page = Math.min(1000, Math.max(1, Math.trunc(Number(c.req.query("page"))) || 1));
  const requested = c.req.query("status");
  const status = requested === "APPROVED" || requested === "REJECTED" ? requested : "PENDING";
  return c.json(await listDegustationRequests(operationDatabase(c), { companyId: auth.actor.company_id, status, page, query: cleanText(c.req.query("q"), 80) }));
});

app.get("/degustation/requests/:id/pdf", async (c) => {
  const auth = await requireDegustationAdmin(c); if (!auth.actor) return auth.error;
  const id = c.req.param("id");
  const pdf = isUuid(id) ? await readDegustationPdf(operationDatabase(c), auth.actor.company_id, id) : { status: "missing" as const };
  if (pdf.status === "missing") return c.json({ error: "PDF não encontrado" }, 404);
  if (pdf.status === "purged") return c.json({ error: "O anexo foi excluído depois da análise." }, 410);
  if (pdf.status === "corrupt") { console.error(JSON.stringify({ error: "degustation_pdf_corrupt", request: id })); return c.json({ error: "O anexo está incompleto. Peça ao vendedor para enviar a solicitação de novo." }, 500); }
  return new Response(pdf.bytes, { headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="${safePdfFilename(pdf.filename)}"`, "cache-control": "private, no-store", "x-content-type-options": "nosniff" } });
});

app.patch("/degustation/requests/:id/decision", async (c) => {
  const auth = await requireDegustationAdmin(c); if (!auth.actor) return auth.error;
  const decision = validateDecision(await readJsonObject<{ status?: unknown; note?: unknown }>(c.req) ?? {});
  if (!decision.status || !decision.note) return bad(c, decision.error || "Decisão inválida");
  const saved = await decideDegustation(operationDatabase(c), { id: c.req.param("id"), companyId: auth.actor.company_id, actorId: auth.actor.id, supportSessionId: auth.actor.support_session_id ?? null, status: decision.status, note: decision.note });
  if (saved) return c.json({ ok: true });
  return await degustationRequestExists(operationDatabase(c), auth.actor.company_id, c.req.param("id"))
    ? c.json({ error: "Solicitação já analisada" }, 409)
    : c.json({ error: "Solicitação não encontrada" }, 404);
});

// Depois da decisão o PDF (dado de terceiros) pode ser apagado; o registro e a decisão ficam.
app.delete("/degustation/requests/:id/pdf", async (c) => {
  const auth = await requireDegustationAdmin(c); if (!auth.actor) return auth.error;
  const id = c.req.param("id");
  const db = operationDatabase(c);
  if (!isUuid(id) || !(await degustationRequestExists(db, auth.actor.company_id, id))) return c.json({ error: "Solicitação não encontrada" }, 404);
  const purged = await purgeDegustationPdf(db, auth.actor.company_id, id);
  return purged ? c.json({ ok: true }) : c.json({ error: "Só dá para excluir o anexo de um pedido já analisado, e uma vez." }, 409);
});
app.route("/", createChecklistAnswerRoutes<{ Bindings: Bindings; Variables: { companyDb?: D1Database } }>({ requireUser, operationDatabase, roleIsPromoter, factInstant }));
/** Chama por dentro do Worker a rota que trata o registro. `extraHeaders` e `dropCookies` são só do envio sem sessão. */
function dispatchQueueRecord(c: AuthContext, request: { method: "POST" | "PATCH" | "DELETE"; path: string; body: Record<string, unknown>; recordId: string; fact?: { rawAt: string; correctedAt: string | null } }, extraHeaders: Record<string, string>, dropCookies = false): Promise<Response> {
  const headers = new Headers(c.req.raw.headers);
  headers.delete("content-length");
  if (dropCookies) headers.delete("cookie");
  headers.set("content-type", "application/json");
  headers.set("x-queue-record-id", request.recordId);
  // Os instantes do fato vêm só do registro: o que o pedido do lote trouxesse nestes cabeçalhos é descartado.
  for (const name of [FACT_HEADERS.secret, FACT_HEADERS.rawAt, FACT_HEADERS.correctedAt]) headers.delete(name);
  if (request.fact) {
    headers.set(FACT_HEADERS.secret, internalSecret());
    headers.set(FACT_HEADERS.rawAt, request.fact.rawAt);
    if (request.fact.correctedAt) headers.set(FACT_HEADERS.correctedAt, request.fact.correctedAt);
  }
  for (const [name, value] of Object.entries(extraHeaders)) headers.set(name, value);
  let executionContext: Parameters<typeof app.request>[3];
  try { executionContext = c.executionCtx; } catch { executionContext = undefined; }
  const init: RequestInit = { method: request.method, headers, ...(request.method === "DELETE" ? {} : { body: JSON.stringify(request.body) }) };
  return Promise.resolve(app.request(new URL(`/api${request.path}`, c.req.url).toString(), init, c.env, executionContext));
}
/**
 * Lote da fila do Promotor: cada registro chama a rota que já trata aquele fato, com a mesma sessão, então a validação é uma só.
 * `x-queue-record-id` leva o UUID do registro às rotas de encerramento, que não têm identificador próprio no corpo.
 */
app.route("/", createQueueBatchRoutes<{ Bindings: Bindings; Variables: { companyDb?: D1Database } }>({
  requireUser, operationDatabase, roleIsAdmin, roleIsPromoter,
  controlDatabase: (c) => c.env.DB,
  companyDatabase: (c, companyId) => sessionCompanyDatabase(c, companyId),
  dispatch: (c, request) => dispatchQueueRecord(c, request, {}),
  // Sem sessão: nenhum cookie do pedido vai junto, e a rota do fato roda como o dono da chave.
  dispatchAs: (c, request, user) => dispatchQueueRecord(c, request, { [INTERNAL_SECRET_HEADER]: internalSecret(), [INTERNAL_USER_HEADER]: user.id }, true),
}));
app.route("/", createDeviceKeyRoutes<{ Bindings: Bindings; Variables: { companyDb?: D1Database } }>({ requireUser, operationDatabase }));
app.route("/", createPhotoRoutes<{ Bindings: Bindings; Variables: { companyDb?: D1Database } }>({ requireUser, operationDatabase, roleIsAdmin, roleIsPromoter, factInstant, createStorage: (db, c) => (c.env.PHOTOS ? new R2PhotoStorage(db, c.env.PHOTOS) : new D1PhotoStorage(db)) }));

app.route("/", createFrequencyRoutes<{ Bindings: Bindings; Variables: { companyDb?: D1Database } }>({ requireUser, operationDatabase, roleIsAdmin }));
app.route("/", createSecondFactorRoutes<{ Bindings: Bindings; Variables: { companyDb?: D1Database } }>({
  requireUser: (c, options) => requireUser(c, { allowMfaSetup: options.allowMfaSetup }),
  sessionTokenHash: async (c) => { const token = getCookie(c, sessionCookieName(c)); return token ? hashToken(token) : null; },
  factorKey: (c) => userFactorKey(c.env),
  completeLogin: async (c, input) => {
    const user = await c.env.DB.prepare("SELECT u.id,u.company_id,c.name AS company_name,u.username,u.email,u.role,u.active,u.password_hash,u.must_change_password,u.temporary_password_expires_at FROM auth_users u JOIN companies c ON c.id=u.company_id JOIN customers cu ON cu.id=c.customer_id WHERE u.id=?1 AND u.active=1 AND c.status='active' AND cu.status='active'").bind(input.userId).first<UserRow>();
    if (!user) return c.json({ error: "Usuário ou senha inválidos" }, 401);
    return openLoginSession(c, user, { deviceHash: input.deviceHash, syncOnlyUntil: input.syncOnlyUntil, deviceState: "not_applicable", setupPending: false, recoveryCodesRemaining: input.recoveryCodesRemaining });
  },
  requireMaster, audit: (c, masterId, action, options) => writeMasterAudit(c, masterId, action, options),
  beforeAttempt: async (c) => (await allowLoginFromIp(c.env.LOGIN_RATE_LIMIT, c.req.header("CF-Connecting-IP"), "user") ? null : tooManyAttempts(c)),
  onCodeRefused: async (c, userId) => {
    const row = await c.env.DB.prepare("SELECT username FROM auth_users WHERE id=?1").bind(userId).first<{ username: string }>();
    if (row) await noteLoginFailure(c, "user", personNameKey(row.username));
  },
}));
app.route("/", createConsentRoutes<{ Bindings: Bindings; Variables: { companyDb?: D1Database } }>({ requireUser, operationDatabase, roleIsAdmin, roleIsPromoter, requireMaster, companyDatabase, audit: (c, masterId, action, options) => writeMasterAudit(c, masterId, action, options) }));
app.route("/", createLunchRoutes<{ Bindings: Bindings; Variables: { companyDb?: D1Database } }>({ requireUser, operationDatabase, roleIsAdmin, roleIsPromoter, requireMaster, companyDatabase, audit: (c, masterId, action, options) => writeMasterAudit(c, masterId, action, options) }));
app.route("/", createCompanySwitchRoutes<{ Bindings: Bindings; Variables: { companyDb?: D1Database } }>({ requireUser, operationDatabase, requireMaster, companyDatabase, audit: (c, masterId, action, options) => writeMasterAudit(c, masterId, action, options) }));
app.route("/", createDeviceRoutes<{ Bindings: Bindings; Variables: { companyDb?: D1Database } }>({ requireUser, operationDatabase, roleIsAdmin }));
app.route("/", createJustificationRoutes<{ Bindings: Bindings; Variables: { companyDb?: D1Database } }>({ requireUser, operationDatabase, roleIsAdmin, roleIsPromoter, factInstant }));
app.route("/", createMonthRoutes<{ Bindings: Bindings; Variables: { companyDb?: D1Database } }>({ requireUser, operationDatabase, roleIsPromoter }));
app.route("/", createScoreRoutes<{ Bindings: Bindings; Variables: { companyDb?: D1Database } }>({ requireUser, operationDatabase, roleIsAdmin, roleIsPromoter }));
app.route("/", createPendingRoutes<{ Bindings: Bindings; Variables: { companyDb?: D1Database } }>({ requireUser, operationDatabase, roleIsAdmin }));
app.route("/", createOverviewRoutes<{ Bindings: Bindings; Variables: { companyDb?: D1Database } }>({ requireUser, operationDatabase, roleIsAdmin }));
app.route("/", createVisitDetailRoutes<{ Bindings: Bindings; Variables: { companyDb?: D1Database } }>({ requireUser, operationDatabase, roleIsAdmin }));
app.route("/", createVisitForceCloseRoutes<{ Bindings: Bindings; Variables: { companyDb?: D1Database } }>({ requireUser, operationDatabase, roleIsAdmin }));
app.route("/", createVisitAnnulRoutes<{ Bindings: Bindings; Variables: { companyDb?: D1Database } }>({ requireUser, operationDatabase, roleIsAdmin }));
app.route("/", createContentRoutes<{ Bindings: Bindings; Variables: { companyDb?: D1Database } }>({ requireUser, operationDatabase, roleIsAdmin }));
app.route("/", createRouteBuilderPolicyRoutes<{ Bindings: Bindings; Variables: { companyDb?: D1Database } }>({ requireUser, operationDatabase }));
app.route("/", createRoutePlannerSettingsRoutes<{ Bindings: Bindings; Variables: { companyDb?: D1Database } }>({ requireUser, operationDatabase }));
app.route("/", createRoutePlannerRoutes<{ Bindings: Bindings; Variables: { companyDb?: D1Database } }>({ requireUser, operationDatabase }));
app.route("/", createRoutePlannerTransportRoutes<{ Bindings: Bindings; Variables: { companyDb?: D1Database } }>({ requireUser, operationDatabase }));
app.route("/", createAgentRoutes<{ Bindings: Bindings; Variables: { companyDb?: D1Database } }>({ requireUser, operationDatabase, requireMaster, companyDatabase, audit: (c, masterId, action, options) => writeMasterAudit(c, masterId, action, options) }));
app.route("/", createRouteRevisionRoutes<{ Bindings: Bindings; Variables: { companyDb?: D1Database } }>({ requireUser, operationDatabase, roleIsAdmin }));
app.route("/", createRepetitionRoutes<{ Bindings: Bindings; Variables: { companyDb?: D1Database } }>({ requireUser, operationDatabase, roleIsAdmin }));
app.route("/", createDayOffRoutes<{ Bindings: Bindings; Variables: { companyDb?: D1Database } }>({ requireUser, operationDatabase, roleIsAdmin }));
app.route("/", createCopyRoutes<{ Bindings: Bindings; Variables: { companyDb?: D1Database } }>({ requireUser, operationDatabase, roleIsAdmin }));
app.route("/", createScheduledRoutes<{ Bindings: Bindings; Variables: { companyDb?: D1Database } }>({ requireMaster, audit: (c, masterId, action, options) => writeMasterAudit(c, masterId, action, options) }));
app.route("/", createImportRoutes<{ Bindings: Bindings; Variables: { companyDb?: D1Database } }>({ requireUser, operationDatabase, controlDatabase: (c) => c.env.DB, roleIsAdmin, hashPassword, generateTemporaryPassword }));

app.route("/", createSecurityLogRoutes<{ Bindings: Bindings; Variables: { companyDb?: D1Database } }>({ requireUser }));

app.notFound((c) => c.json({ error: "Rota da API não encontrada" }, 404));
app.onError((error, c) => { if (error instanceof HTTPException) return error.getResponse(); console.error(JSON.stringify({ error: error.name, message: error.message, path: c.req.path })); return c.json({ error: "Erro interno" }, 500); });
// O Worker responde HTTP (fetch) e roda as rotinas agendadas (scheduled). `app` continua sendo o app Hono, usado direto pelos testes.
export default Object.assign(app, { scheduled: handleScheduled });
