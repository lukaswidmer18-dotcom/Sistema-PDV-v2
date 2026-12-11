import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { Hono } from "hono";
import type { Context } from "hono";

type Bindings = { DB: D1Database };
type Role = "admin" | "admin_terceiro" | "supervisor" | "promotor" | "promotor_terceiro" | "diretoria";
type UserRow = { id: string; company_id: string; company_name: string; username: string; email: string | null; role: Role; active: number; password_hash: string | null; must_change_password: number; temporary_password_expires_at: string | null };
type AuthContext = Context<{ Bindings: Bindings }>;

const SESSION_TTL_SECONDS = 60 * 60 * 8;
const PBKDF2_ITERATIONS = 100_000;
const app = new Hono<{ Bindings: Bindings }>().basePath("/api");

function sessionCookieName(c: AuthContext) { return c.req.url.startsWith("https://") ? "__Host-session" : "session"; }
function setSessionCookie(c: AuthContext, token: string) { setCookie(c, sessionCookieName(c), token, { httpOnly: true, secure: c.req.url.startsWith("https://"), sameSite: "Strict", path: "/", maxAge: SESSION_TTL_SECONDS }); }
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
function publicUser(user: UserRow) { return { id: user.id, companyId: user.company_id, companyName: user.company_name, username: user.username, email: user.email, role: user.role, mustChangePassword: Boolean(user.must_change_password) }; }
function cleanText(value: unknown, max = 160) { return typeof value === "string" ? value.trim().slice(0, max) : ""; }
function validCoordinates(latitude: unknown, longitude: unknown) { return typeof latitude === "number" && typeof longitude === "number" && Number.isFinite(latitude) && Number.isFinite(longitude) && latitude >= -90 && latitude <= 90 && longitude >= -180 && longitude <= 180; }
function validAccuracy(value: unknown) { return value === undefined || value === null || (typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100_000); }
function localDateForTimeZone(value: Date, timeZone: string) { const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(value); const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? ""; return get("year") + "-" + get("month") + "-" + get("day"); }
function bad(c: AuthContext, message: string, status = 400) { c.status(status as 400); return c.json({ error: message }); }
async function currentUser(c: AuthContext) { const token = getCookie(c, sessionCookieName(c)); if (!token) return null; return c.env.DB.prepare(`SELECT u.id, u.company_id, c.name AS company_name, u.username, u.email, u.role, u.active, u.password_hash, u.must_change_password, u.temporary_password_expires_at FROM sessions s JOIN users u ON u.id=s.user_id JOIN companies c ON c.id=u.company_id WHERE s.token_hash=?1 AND s.expires_at>datetime('now') AND u.active=1`).bind(await hashToken(token)).first<UserRow>(); }
async function requireUser(c: AuthContext) { const user = await currentUser(c); if (!user) { c.status(401); return null; } return user; }

app.get("/health", async (c) => { let database = "unavailable"; try { await c.env.DB.prepare("SELECT 1").first(); database = "connected"; } catch { /* report worker health even if D1 is unavailable */ } return c.json({ ok: true, service: "sistema-pdv-v2", database, timestamp: new Date().toISOString() }); });
app.get("/setup-status", async (c) => { const result = await c.env.DB.prepare("SELECT COUNT(*) AS count FROM users").first<{ count: number }>(); return c.json({ initialized: Number(result?.count ?? 0) > 0 }); });

app.post("/setup", async (c) => {
  const existing = await c.env.DB.prepare("SELECT COUNT(*) AS count FROM users").first<{ count: number }>(); if (Number(existing?.count ?? 0) > 0) return c.json({ error: "A conta inicial já foi criada" }, 409);
  const body = await c.req.json<{ username?: unknown; email?: unknown; companyName?: unknown }>(); const username = normalizePersonName(body.username); const email = cleanText(body.email, 160).toLowerCase(); const companyName = cleanText(body.companyName, 120);
  if (!validPersonName(username)) return bad(c, "Informe o nome da pessoa, com 2-80 caracteres"); if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return bad(c, "Informe um e-mail válido"); if (!companyName) return bad(c, "Informe o nome da Empresa");
  const companyId = crypto.randomUUID(); const userId = crypto.randomUUID(); const temporaryPassword = generateTemporaryPassword();
  await c.env.DB.batch([c.env.DB.prepare("INSERT INTO companies (id,name) VALUES (?1,?2)").bind(companyId, companyName), c.env.DB.prepare("INSERT INTO users (id,company_id,username,username_key,email,role,password_hash,must_change_password,temporary_password_expires_at) VALUES (?1,?2,?3,?4,?5,'admin',?6,1,datetime('now','+7 days'))").bind(userId, companyId, username, personNameKey(username), email || null, await hashPassword(temporaryPassword))]);
  return c.json({ user: { id: userId, companyId, companyName, username, email: email || null, role: "admin", mustChangePassword: true }, temporaryPassword, expiresInDays: 7 }, 201);
});
app.post("/login", async (c) => {
  const body = await c.req.json<{ username?: unknown; password?: unknown }>(); const username = normalizePersonName(body.username); const user = await c.env.DB.prepare("SELECT u.id,u.company_id,c.name AS company_name,u.username,u.email,u.role,u.active,u.password_hash,u.must_change_password,u.temporary_password_expires_at FROM users u JOIN companies c ON c.id=u.company_id WHERE u.username_key=?1").bind(personNameKey(username)).first<UserRow>();
  const expired = Boolean(user?.must_change_password && user.temporary_password_expires_at && user.temporary_password_expires_at <= new Date().toISOString().slice(0, 19).replace("T", " "));
  if (!validPersonName(username) || typeof body.password !== "string" || !user?.password_hash || !user.active || expired || !(await verifyPassword(body.password, user?.password_hash ?? ""))) return c.json({ error: "Usuário ou senha inválidos" }, 401);
  const token = crypto.randomUUID() + crypto.randomUUID(); await c.env.DB.prepare("INSERT INTO sessions (id,user_id,token_hash,expires_at) VALUES (?1,?2,?3,datetime('now','+8 hours'))").bind(crypto.randomUUID(), user.id, await hashToken(token)).run(); setSessionCookie(c, token); return c.json({ user: publicUser(user) });
});
app.post("/change-password", async (c) => { const user = await requireUser(c); if (!user) return c.json({ error: "Não autenticado" }, 401); const body = await c.req.json<{ password?: unknown; confirmation?: unknown }>(); if (!validNewPassword(body.password, user.username) || body.password !== body.confirmation || await verifyPassword(body.password as string, user.password_hash ?? "")) return bad(c, "A nova senha deve ter 8-128 caracteres, ser diferente da provisória e coincidir nos dois campos"); await c.env.DB.prepare("UPDATE users SET password_hash=?1,must_change_password=0,temporary_password_expires_at=NULL,first_access_at=datetime('now') WHERE id=?2").bind(await hashPassword(body.password as string), user.id).run(); return c.json({ user: { ...publicUser(user), mustChangePassword: false } }); });
app.get("/me", async (c) => { const user = await requireUser(c); return user ? c.json({ user: publicUser(user) }) : c.json({ error: "Não autenticado" }, 401); });
app.post("/logout", async (c) => { const token = getCookie(c, sessionCookieName(c)); if (token) await c.env.DB.prepare("DELETE FROM sessions WHERE token_hash=?1").bind(await hashToken(token)).run(); deleteCookie(c, sessionCookieName(c), { path: "/" }); return c.json({ ok: true }); });

app.get("/users", async (c) => { const actor = await requireUser(c); if (!actor) return c.json({ error: "Não autenticado" }, 401); if (!roleIsAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403); const rows = await c.env.DB.prepare("SELECT u.id,u.username,u.email,u.role,u.active,u.created_at,c.name AS company_name FROM users u JOIN companies c ON c.id=u.company_id WHERE u.company_id=?1 ORDER BY u.username").bind(actor.company_id).all(); return c.json({ users: rows.results }); });
app.post("/users", async (c) => { const actor = await requireUser(c); if (!actor) return c.json({ error: "Não autenticado" }, 401); if (!roleIsAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403); const body = await c.req.json<{ username?: unknown; email?: unknown; role?: unknown }>(); const username = normalizePersonName(body.username); const email = cleanText(body.email, 160).toLowerCase(); const role = body.role; if (!validPersonName(username) || !validRole(role)) return bad(c, "Informe nome e perfil válidos"); if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return bad(c, "Informe um e-mail válido"); if (actor.role === "admin_terceiro" && (role === "admin" || role === "admin_terceiro" || role === "diretoria")) return bad(c, "Esse perfil não pode criar administradores globais", 403); const id = crypto.randomUUID(); const temporaryPassword = generateTemporaryPassword(); try { await c.env.DB.prepare("INSERT INTO users (id,company_id,username,username_key,email,role,password_hash,must_change_password,temporary_password_expires_at) VALUES (?1,?2,?3,?4,?5,?6,?7,1,datetime('now','+7 days'))").bind(id, actor.company_id, username, personNameKey(username), email || null, role, await hashPassword(temporaryPassword)).run(); } catch { return bad(c, "Não foi possível criar: nome já cadastrado", 409); } return c.json({ user: { id, companyId: actor.company_id, companyName: actor.company_name, username, email: email || null, role, mustChangePassword: true }, temporaryPassword, expiresInDays: 7 }, 201); });
app.patch("/users/:id", async (c) => {
  const actor = await requireUser(c);
  if (!actor) return c.json({ error: "Não autenticado" }, 401);
  if (!roleIsAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403);
  const body = await c.req.json<{ role?: unknown; active?: unknown }>();
  const target = await c.env.DB.prepare("SELECT id FROM users WHERE id=?1 AND company_id=?2")
    .bind(c.req.param("id"), actor.company_id).first<{ id: string }>();
  if (!target) return c.json({ error: "Usuário não encontrado" }, 404);
  if (body.active === false && target.id === actor.id) return bad(c, "Você não pode desativar o próprio usuário");
  if (body.role !== undefined && !validRole(body.role)) return bad(c, "Perfil inválido");
  const statements = [
    c.env.DB.prepare("UPDATE users SET role=COALESCE(?1,role),active=COALESCE(?2,active) WHERE id=?3 AND company_id=?4")
      .bind(body.role ?? null, body.active === undefined ? null : body.active ? 1 : 0, target.id, actor.company_id),
  ];
  if (body.active === false) {
    statements.push(
      c.env.DB.prepare("DELETE FROM sessions WHERE user_id=?1").bind(target.id),
      c.env.DB.prepare("UPDATE journeys SET ended_at=COALESCE(ended_at,datetime('now')) WHERE promoter_id=?1 AND company_id=?2").bind(target.id, actor.company_id),
      c.env.DB.prepare("DELETE FROM live_locations WHERE user_id=?1 AND company_id=?2").bind(target.id, actor.company_id),
    );
  }
  await c.env.DB.batch(statements);
  return c.json({ ok: true });
});
app.delete("/users/:id", async (c) => { const actor = await requireUser(c); if (!actor) return c.json({ error: "Não autenticado" }, 401); if (actor.role !== "admin") return c.json({ error: "Somente Admin pode excluir usuários" }, 403); if (c.req.param("id") === actor.id) return bad(c, "Você não pode excluir o próprio usuário"); await c.env.DB.prepare("DELETE FROM users WHERE id=?1 AND company_id=?2").bind(c.req.param("id"), actor.company_id).run(); return c.json({ ok: true }); });
app.get("/promoters", async (c) => { const actor = await requireUser(c); if (!actor) return c.json({ error: "Não autenticado" }, 401); if (!roleIsAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403); const rows = await c.env.DB.prepare("SELECT id,username,role FROM users WHERE company_id=?1 AND active=1 AND role IN ('promotor','promotor_terceiro') ORDER BY username").bind(actor.company_id).all(); return c.json({ promoters: rows.results }); });

app.get("/pdvs", async (c) => { const actor = await requireUser(c); if (!actor) return c.json({ error: "Não autenticado" }, 401); if (!roleIsAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403); const rows = await c.env.DB.prepare("SELECT * FROM pdvs WHERE company_id=?1 ORDER BY name").bind(actor.company_id).all(); return c.json({ pdvs: rows.results }); });
app.post("/pdvs", async (c) => { const actor = await requireUser(c); if (!actor) return c.json({ error: "Não autenticado" }, 401); if (!roleIsAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403); const b = await c.req.json<Record<string, unknown>>(); const name = cleanText(b.name); const clifor = cleanText(b.clifor, 60); if (!name || !clifor) return bad(c, "Nome e Código Clifor são obrigatórios"); try { const id = crypto.randomUUID(); await c.env.DB.prepare("INSERT INTO pdvs (id,company_id,name,clifor,address,neighborhood,city,state,channel,network,latitude,longitude) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12)").bind(id, actor.company_id, name, clifor, cleanText(b.address), cleanText(b.neighborhood), cleanText(b.city), cleanText(b.state, 2), cleanText(b.channel), cleanText(b.network), typeof b.latitude === "number" ? b.latitude : null, typeof b.longitude === "number" ? b.longitude : null).run(); return c.json({ id }, 201); } catch { return bad(c, "Código Clifor já cadastrado", 409); } });
app.patch("/pdvs/:id", async (c) => { const actor = await requireUser(c); if (!actor) return c.json({ error: "Não autenticado" }, 401); if (!roleIsAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403); const b = await c.req.json<Record<string, unknown>>(); await c.env.DB.prepare("UPDATE pdvs SET name=COALESCE(?1,name),address=COALESCE(?2,address),city=COALESCE(?3,city),state=COALESCE(?4,state),active=COALESCE(?5,active) WHERE id=?6 AND company_id=?7").bind(b.name ? cleanText(b.name) : null, b.address === undefined ? null : cleanText(b.address), b.city === undefined ? null : cleanText(b.city), b.state === undefined ? null : cleanText(b.state, 2), b.active === undefined ? null : b.active ? 1 : 0, c.req.param("id"), actor.company_id).run(); return c.json({ ok: true }); });
app.delete("/pdvs/:id", async (c) => { const actor = await requireUser(c); if (!actor) return c.json({ error: "Não autenticado" }, 401); if (!roleIsAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403); await c.env.DB.prepare("UPDATE pdvs SET active=0 WHERE id=?1 AND company_id=?2").bind(c.req.param("id"), actor.company_id).run(); return c.json({ ok: true }); });

app.get("/products", async (c) => { const actor = await requireUser(c); if (!actor) return c.json({ error: "Não autenticado" }, 401); if (!roleIsAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403); const rows = await c.env.DB.prepare("SELECT * FROM products WHERE company_id=?1 ORDER BY name").bind(actor.company_id).all(); return c.json({ products: rows.results }); });
app.post("/products", async (c) => { const actor = await requireUser(c); if (!actor) return c.json({ error: "Não autenticado" }, 401); if (!roleIsAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403); const b = await c.req.json<Record<string, unknown>>(); const name = cleanText(b.name); if (!name) return bad(c, "Nome do produto é obrigatório"); const id = crypto.randomUUID(); try { await c.env.DB.prepare("INSERT INTO products (id,company_id,name,brand,sku,suggested_price) VALUES (?1,?2,?3,?4,?5,?6)").bind(id, actor.company_id, name, cleanText(b.brand), cleanText(b.sku, 60), typeof b.suggestedPrice === "number" ? b.suggestedPrice : null).run(); return c.json({ id }, 201); } catch { return bad(c, "SKU já cadastrado", 409); } });
app.patch("/products/:id", async (c) => { const actor = await requireUser(c); if (!actor) return c.json({ error: "Não autenticado" }, 401); if (!roleIsAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403); const b = await c.req.json<Record<string, unknown>>(); await c.env.DB.prepare("UPDATE products SET name=COALESCE(?1,name),brand=COALESCE(?2,brand),active=COALESCE(?3,active) WHERE id=?4 AND company_id=?5").bind(b.name ? cleanText(b.name) : null, b.brand === undefined ? null : cleanText(b.brand), b.active === undefined ? null : b.active ? 1 : 0, c.req.param("id"), actor.company_id).run(); return c.json({ ok: true }); });

app.get("/routes", async (c) => { const actor = await requireUser(c); if (!actor) return c.json({ error: "Não autenticado" }, 401); const own = roleIsPromoter(actor.role); if (!own && !roleIsAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403); const date = cleanText(c.req.query("date"), 10); const sql = `SELECT r.id,r.route_date,r.promoter_id,u.username AS promoter_name,p.id AS pdv_id,p.name AS pdv_name,p.clifor,rs.order_index FROM routes r JOIN users u ON u.id=r.promoter_id JOIN route_stops rs ON rs.route_id=r.id JOIN pdvs p ON p.id=rs.pdv_id WHERE r.company_id=?1 ${own ? "AND r.promoter_id=?2 AND (?3='' OR r.route_date=?3)" : "AND (?2='' OR r.route_date=?2)"} ORDER BY r.route_date,u.username,rs.order_index`; const rows = own ? await c.env.DB.prepare(sql).bind(actor.company_id, actor.id, date).all() : await c.env.DB.prepare(sql).bind(actor.company_id, date).all(); return c.json({ routes: rows.results }); });
app.post("/routes", async (c) => { const actor = await requireUser(c); if (!actor) return c.json({ error: "Não autenticado" }, 401); if (!roleIsAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403); const b = await c.req.json<{ promoterId?: unknown; routeDate?: unknown; pdvIds?: unknown }>(); const promoterId = cleanText(b.promoterId); const routeDate = cleanText(b.routeDate, 10); const pdvIds = Array.isArray(b.pdvIds) ? b.pdvIds.filter((id): id is string => typeof id === "string") : []; if (!promoterId || !/^\d{4}-\d{2}-\d{2}$/.test(routeDate) || !pdvIds.length) return bad(c, "Promotor, data e pelo menos um PDV são obrigatórios"); const promoter = await c.env.DB.prepare("SELECT id FROM users WHERE id=?1 AND company_id=?2 AND active=1 AND role IN ('promotor','promotor_terceiro')").bind(promoterId, actor.company_id).first(); const pdvs = await c.env.DB.prepare(`SELECT id FROM pdvs WHERE company_id=?1 AND active=1 AND id IN (${pdvIds.map(() => "?").join(",")})`).bind(actor.company_id, ...pdvIds).all(); if (!promoter || pdvs.results.length !== new Set(pdvIds).size) return bad(c, "Promotor ou PDV inválido"); const id = crypto.randomUUID(); try { await c.env.DB.batch([c.env.DB.prepare("INSERT INTO routes (id,company_id,promoter_id,route_date,created_by) VALUES (?1,?2,?3,?4,?5)").bind(id, actor.company_id, promoterId, routeDate, actor.id), ...pdvIds.map((pdvId, index) => c.env.DB.prepare("INSERT INTO route_stops (id,route_id,pdv_id,order_index) VALUES (?1,?2,?3,?4)").bind(crypto.randomUUID(), id, pdvId, index + 1))]); } catch { return bad(c, "Já existe uma rota para esse promotor e data", 409); } return c.json({ id }, 201); });

app.get("/visits", async (c) => {
  const actor = await requireUser(c);
  if (!actor) return c.json({ error: "Não autenticado" }, 401);
  const own = roleIsPromoter(actor.role);
  const sql = "SELECT v.*,u.username AS promoter_name,p.name AS pdv_name,p.clifor FROM visits v JOIN users u ON u.id=v.promoter_id JOIN pdvs p ON p.id=v.pdv_id WHERE v.company_id=?1 " + (own ? "AND v.promoter_id=?2 " : "") + "ORDER BY v.started_at DESC LIMIT 200";
  const rows = own
    ? await c.env.DB.prepare(sql).bind(actor.company_id, actor.id).all<Record<string, unknown>>()
    : await c.env.DB.prepare(sql).bind(actor.company_id).all<Record<string, unknown>>();
  if (roleIsAdmin(actor.role) && c.req.query("audit") === "1") {
    await c.env.DB.prepare("INSERT INTO location_access_log (id,company_id,viewer_id,subject_id) SELECT lower(hex(randomblob(16))),?1,?2,promoter_id FROM (SELECT DISTINCT promoter_id FROM visits WHERE company_id=?1 AND (start_latitude IS NOT NULL OR end_latitude IS NOT NULL) ORDER BY promoter_id LIMIT 100)")
      .bind(actor.company_id, actor.id).run();
  }
  const visits = roleIsAdmin(actor.role) || own ? rows.results : rows.results.map((row) => {
    const { start_latitude, start_longitude, start_accuracy, end_latitude, end_longitude, end_accuracy, ...safeVisit } = row;
    return safeVisit;
  });
  return c.json({ visits });
});
app.get("/journeys/current", async (c) => {
  const actor = await requireUser(c);
  if (!actor) return c.json({ error: "Não autenticado" }, 401);
  if (!roleIsPromoter(actor.role)) return c.json({ error: "Somente promotores usam a Jornada" }, 403);
  const journey = await c.env.DB.prepare("SELECT id,started_at,started_latitude,started_longitude,started_accuracy FROM journeys WHERE promoter_id=?1 AND company_id=?2 AND ended_at IS NULL")
    .bind(actor.id, actor.company_id).first();
  return c.json({ journey: journey ?? null });
});
app.post("/journeys/start", async (c) => {
  const actor = await requireUser(c);
  if (!actor) return c.json({ error: "Não autenticado" }, 401);
  if (!roleIsPromoter(actor.role)) return c.json({ error: "Somente promotores iniciam a Jornada" }, 403);
  const body = await c.req.json<{ latitude?: unknown; longitude?: unknown; accuracy?: unknown; locationNoticeAccepted?: unknown }>();
  if (body.locationNoticeAccepted !== true) return bad(c, "Confirme que entende o uso da localização antes de iniciar");
  const hasPosition = typeof body.latitude === "number" || typeof body.longitude === "number";
  if (hasPosition && !validCoordinates(body.latitude, body.longitude)) return bad(c, "Coordenadas inválidas");
  if (!validAccuracy(body.accuracy)) return bad(c, "Precisão inválida");
  const activeVisit = await c.env.DB.prepare("SELECT id FROM visits WHERE promoter_id=?1 AND company_id=?2 AND status='IN_PROGRESS'")
    .bind(actor.id, actor.company_id).first();
  if (activeVisit) return bad(c, "Finalize a Visita antes de iniciar a Jornada", 409);
  const region = await c.env.DB.prepare("SELECT r.id AS region_id,r.time_zone FROM users u JOIN regions r ON r.id=u.region_id AND r.company_id=u.company_id WHERE u.id=?1 AND u.company_id=?2 AND u.active=1 AND r.active=1")
    .bind(actor.id, actor.company_id).first<{ region_id: string; time_zone: string }>();
  if (!region) return bad(c, "Peça ao Admin para vincular seu usuário a uma Região ativa", 409);
  const now = new Date();
  const timestamp = now.toISOString();
  const id = crypto.randomUUID();
  try {
    await c.env.DB.prepare("INSERT INTO journeys (id,company_id,promoter_id,region_id,local_date,time_zone,started_at,started_latitude,started_longitude,started_accuracy,location_notice_accepted_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?7)")
      .bind(id, actor.company_id, actor.id, region.region_id, localDateForTimeZone(now, region.time_zone), region.time_zone, timestamp, hasPosition ? body.latitude : null, hasPosition ? body.longitude : null, typeof body.accuracy === "number" ? body.accuracy : null).run();
  } catch {
    return bad(c, "A Jornada já está aberta ou a Região do usuário mudou", 409);
  }
  return c.json({ journey: { id, started_at: timestamp } }, 201);
});
app.post("/journeys/location", async (c) => { const actor = await requireUser(c); if (!actor) return c.json({ error: "Não autenticado" }, 401); if (!roleIsPromoter(actor.role)) return c.json({ error: "Sem permissão" }, 403); const body = await c.req.json<{ journeyId?: unknown; latitude?: unknown; longitude?: unknown; accuracy?: unknown }>(); const latitude = body.latitude; const longitude = body.longitude; const accuracy = body.accuracy; if (typeof body.journeyId !== "string" || typeof latitude !== "number" || typeof longitude !== "number" || !Number.isFinite(latitude) || !Number.isFinite(longitude) || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180 || (accuracy !== undefined && (typeof accuracy !== "number" || !Number.isFinite(accuracy) || accuracy < 0 || accuracy > 100_000))) return bad(c, "Informe uma posição válida"); const journey = await c.env.DB.prepare("SELECT id FROM journeys WHERE id=?1 AND promoter_id=?2 AND company_id=?3 AND ended_at IS NULL").bind(body.journeyId, actor.id, actor.company_id).first(); if (!journey) return bad(c, "Jornada não encontrada ou encerrada", 409); await c.env.DB.prepare("INSERT INTO live_locations (user_id,company_id,journey_id,latitude,longitude,accuracy,received_at) VALUES (?1,?2,?3,?4,?5,?6,datetime('now')) ON CONFLICT(user_id) DO UPDATE SET company_id=excluded.company_id,journey_id=excluded.journey_id,latitude=excluded.latitude,longitude=excluded.longitude,accuracy=excluded.accuracy,received_at=datetime('now') WHERE datetime(live_locations.received_at,'+15 seconds')<=datetime('now')").bind(actor.id, actor.company_id, body.journeyId, latitude, longitude, typeof accuracy === "number" ? accuracy : null).run(); return c.json({ ok: true, receivedAt: new Date().toISOString() }); });
app.post("/journeys/finish", async (c) => { const actor = await requireUser(c); if (!actor) return c.json({ error: "Não autenticado" }, 401); if (!roleIsPromoter(actor.role)) return c.json({ error: "Somente promotores encerram a Jornada" }, 403); const body = await c.req.json<{ journeyId?: unknown; latitude?: unknown; longitude?: unknown; accuracy?: unknown }>(); const hasPosition = typeof body.latitude === "number" || typeof body.longitude === "number"; if (hasPosition && !validCoordinates(body.latitude, body.longitude)) return bad(c, "Coordenadas inválidas"); if (!validAccuracy(body.accuracy)) return bad(c, "Precisão inválida"); const journey = await c.env.DB.prepare("SELECT id FROM journeys WHERE id=?1 AND promoter_id=?2 AND company_id=?3 AND ended_at IS NULL").bind(body.journeyId ?? "", actor.id, actor.company_id).first(); if (!journey) return bad(c, "Jornada não encontrada ou já encerrada", 404); const activeVisit = await c.env.DB.prepare("SELECT id FROM visits WHERE promoter_id=?1 AND company_id=?2 AND status='IN_PROGRESS'").bind(actor.id, actor.company_id).first(); if (activeVisit) return bad(c, "Finalize a Visita antes de encerrar a Jornada", 409); await c.env.DB.batch([c.env.DB.prepare("UPDATE journeys SET ended_at=datetime('now'),ended_latitude=?1,ended_longitude=?2,ended_accuracy=?3 WHERE id=?4 AND promoter_id=?5 AND ended_at IS NULL").bind(hasPosition ? body.latitude : null, hasPosition ? body.longitude : null, typeof body.accuracy === "number" && Number.isFinite(body.accuracy) ? body.accuracy : null, body.journeyId, actor.id), c.env.DB.prepare("DELETE FROM live_locations WHERE user_id=?1 AND journey_id=?2").bind(actor.id, body.journeyId)]); return c.json({ ok: true }); });
app.get("/gps/live", async (c) => { const actor = await requireUser(c); if (!actor) return c.json({ error: "Não autenticado" }, 401); if (!roleIsAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403); const rows = await c.env.DB.prepare("SELECT l.user_id,u.username,l.latitude,l.longitude,l.accuracy,l.received_at,j.started_at AS journey_started_at FROM live_locations l JOIN users u ON u.id=l.user_id JOIN journeys j ON j.id=l.journey_id WHERE l.company_id=?1 AND u.active=1 AND j.ended_at IS NULL ORDER BY u.username").bind(actor.company_id).all<{ user_id: string; username: string; latitude: number; longitude: number; accuracy: number | null; received_at: string; journey_started_at: string }>(); if (c.req.query("audit") === "1" && rows.results.length) await c.env.DB.batch(rows.results.map((row) => c.env.DB.prepare("INSERT INTO location_access_log (id,company_id,viewer_id,subject_id) VALUES (?1,?2,?3,?4)").bind(crypto.randomUUID(), actor.company_id, actor.id, row.user_id))); return c.json({ locations: rows.results }); });
app.get("/gps/history", async (c) => {
  const actor = await requireUser(c);
  if (!actor) return c.json({ error: "Não autenticado" }, 401);
  if (!roleIsAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403);
  if (c.req.query("audit") === "1") {
    await c.env.DB.batch([
      c.env.DB.prepare("UPDATE journeys SET started_latitude=NULL,started_longitude=NULL,started_accuracy=NULL,ended_latitude=NULL,ended_longitude=NULL,ended_accuracy=NULL WHERE started_at < datetime('now','-12 months')"),
      c.env.DB.prepare("UPDATE visits SET start_latitude=NULL,start_longitude=NULL,start_accuracy=NULL,end_latitude=NULL,end_longitude=NULL,end_accuracy=NULL WHERE started_at < datetime('now','-12 months')"),
      c.env.DB.prepare("DELETE FROM location_access_log WHERE accessed_at < datetime('now','-12 months')"),
    ]);
  }
  if (c.req.query("audit") === "1") {
    await c.env.DB.prepare("INSERT INTO location_access_log (id,company_id,viewer_id,subject_id) SELECT lower(hex(randomblob(16))),?1,?2,promoter_id FROM (SELECT DISTINCT promoter_id FROM journeys WHERE company_id=?1 AND (started_latitude IS NOT NULL OR ended_latitude IS NOT NULL) ORDER BY promoter_id LIMIT 100)")
      .bind(actor.company_id, actor.id).run();
  }
  const rows = await c.env.DB.prepare("SELECT * FROM (SELECT j.id || ':start' AS id,j.promoter_id,u.username,'Início da Jornada' AS event,j.started_at AS captured_at,j.started_latitude AS latitude,j.started_longitude AS longitude,j.started_accuracy AS accuracy FROM journeys j JOIN users u ON u.id=j.promoter_id WHERE j.company_id=?1 AND j.started_latitude IS NOT NULL UNION ALL SELECT j.id || ':end',j.promoter_id,u.username,'Fim da Jornada',j.ended_at,j.ended_latitude,j.ended_longitude,j.ended_accuracy FROM journeys j JOIN users u ON u.id=j.promoter_id WHERE j.company_id=?1 AND j.ended_at IS NOT NULL AND j.ended_latitude IS NOT NULL) ORDER BY captured_at DESC LIMIT 100")
    .bind(actor.company_id).all();
  return c.json({ locations: rows.results });
});
app.post("/visits", async (c) => { const actor = await requireUser(c); if (!actor) return c.json({ error: "Não autenticado" }, 401); if (!roleIsPromoter(actor.role)) return c.json({ error: "Somente promotores iniciam visitas" }, 403); const journey = await c.env.DB.prepare("SELECT id FROM journeys WHERE promoter_id=?1 AND company_id=?2 AND ended_at IS NULL").bind(actor.id, actor.company_id).first(); if (!journey) return bad(c, "Abra a Jornada antes de iniciar uma Visita", 409); const b = await c.req.json<{ pdvId?: unknown; justification?: unknown; latitude?: unknown; longitude?: unknown }>(); const pdvId = cleanText(b.pdvId); const pdv = await c.env.DB.prepare("SELECT id FROM pdvs WHERE id=?1 AND company_id=?2 AND active=1").bind(pdvId, actor.company_id).first(); if (!pdv) return bad(c, "PDV não encontrado ou inativo", 404); const active = await c.env.DB.prepare("SELECT id FROM visits WHERE promoter_id=?1 AND status='IN_PROGRESS'").bind(actor.id).first(); if (active) return bad(c, "Você já tem uma visita em andamento", 409); const today = new Date().toISOString().slice(0, 10); const done = await c.env.DB.prepare("SELECT id FROM visits WHERE promoter_id=?1 AND pdv_id=?2 AND status='COMPLETED' AND substr(started_at,1,10)=?3").bind(actor.id, pdvId, today).first(); if (done) return bad(c, "Esse PDV já foi concluído hoje", 409); const route = await c.env.DB.prepare("SELECT r.id,rs.id AS route_stop_id,rs.order_index FROM routes r JOIN route_stops rs ON rs.route_id=r.id WHERE r.promoter_id=?1 AND r.route_date=?2 AND r.company_id=?3 AND rs.pdv_id=?4").bind(actor.id, today, actor.company_id, pdvId).first<{ id: string; route_stop_id: string; order_index: number }>(); const expected = await c.env.DB.prepare("SELECT rs.pdv_id,p.name FROM routes r JOIN route_stops rs ON rs.route_id=r.id JOIN pdvs p ON p.id=rs.pdv_id LEFT JOIN visits v ON v.route_stop_id=rs.id AND v.status='COMPLETED' WHERE r.promoter_id=?1 AND r.route_date=?2 AND r.company_id=?3 AND v.id IS NULL ORDER BY rs.order_index LIMIT 1").bind(actor.id, today, actor.company_id).first<{ pdv_id: string; name: string }>(); const justification = cleanText(b.justification, 500); if ((!route || expected?.pdv_id !== pdvId) && (justification.length < 10 || justification.length > 500)) return c.json({ error: expected ? `A sequência esperada começa em ${expected.name}. Informe uma justificativa de 10 a 500 caracteres.` : "Visita fora da rota exige justificativa de 10 a 500 caracteres." }, 422); const id = crypto.randomUUID(); await c.env.DB.prepare("INSERT INTO visits (id,company_id,promoter_id,pdv_id,route_stop_id,status,start_latitude,start_longitude,sequence_justification) VALUES (?1,?2,?3,?4,?5,'IN_PROGRESS',?6,?7,?8)").bind(id, actor.company_id, actor.id, pdvId, route?.route_stop_id ?? null, typeof b.latitude === "number" ? b.latitude : null, typeof b.longitude === "number" ? b.longitude : null, justification || null).run(); return c.json({ id, status: "IN_PROGRESS" }, 201); });
app.patch("/visits/:id/finish", async (c) => { const actor = await requireUser(c); if (!actor) return c.json({ error: "Não autenticado" }, 401); if (!roleIsPromoter(actor.role)) return c.json({ error: "Somente promotores encerram visitas" }, 403); const b = await c.req.json<{ boxesGenerated?: unknown; noProductsFound?: unknown; latitude?: unknown; longitude?: unknown; accuracy?: unknown }>(); const hasPosition = typeof b.latitude === "number" || typeof b.longitude === "number"; if (hasPosition && !validCoordinates(b.latitude, b.longitude)) return bad(c, "Coordenadas inválidas"); if (!validAccuracy(b.accuracy)) return bad(c, "Precisão inválida"); const visit = await c.env.DB.prepare("SELECT id FROM visits WHERE id=?1 AND company_id=?2 AND promoter_id=?3 AND status='IN_PROGRESS'").bind(c.req.param("id"), actor.company_id, actor.id).first(); if (!visit) return c.json({ error: "Visita não encontrada ou já encerrada" }, 404); const boxes = b.boxesGenerated; if (!Number.isInteger(boxes) || Number(boxes) < 0 || (b.noProductsFound !== true && b.noProductsFound !== false)) return bad(c, "Informe caixas abertas e confirme se encontrou produtos"); await c.env.DB.prepare("UPDATE visits SET status='COMPLETED',completed_at=datetime('now'),boxes_generated=?1,no_products_found=?2,end_latitude=?3,end_longitude=?4,end_accuracy=?5 WHERE id=?6").bind(boxes, b.noProductsFound ? 1 : 0, typeof b.latitude === "number" ? b.latitude : null, typeof b.longitude === "number" ? b.longitude : null, typeof b.accuracy === "number" && Number.isFinite(b.accuracy) ? b.accuracy : null, c.req.param("id")).run(); return c.json({ ok: true }); });

app.get("/summary", async (c) => { const actor = await requireUser(c); if (!actor) return c.json({ error: "Não autenticado" }, 401); const company = actor.company_id; const [today, pending, promoters, total, covered] = await Promise.all([c.env.DB.prepare("SELECT COUNT(*) AS n FROM visits WHERE company_id=?1 AND substr(started_at,1,10)=date('now','localtime')").bind(company).first<{ n: number }>(), c.env.DB.prepare("SELECT COUNT(*) AS n FROM visits WHERE company_id=?1 AND status='IN_PROGRESS'").bind(company).first<{ n: number }>(), c.env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE company_id=?1 AND active=1 AND role IN ('promotor','promotor_terceiro')").bind(company).first<{ n: number }>(), c.env.DB.prepare("SELECT COUNT(*) AS n FROM visits WHERE company_id=?1").bind(company).first<{ n: number }>(), c.env.DB.prepare("SELECT COUNT(DISTINCT pdv_id) AS n FROM visits WHERE company_id=?1 AND status='COMPLETED' AND substr(started_at,1,10)=date('now','localtime')").bind(company).first<{ n: number }>()]); return c.json({ visitsToday: Number(today?.n ?? 0), pendingReview: Number(pending?.n ?? 0), activePromoters: Number(promoters?.n ?? 0), coverage: Number(total?.n ?? 0) ? Math.round((Number(covered?.n ?? 0) / Number(total?.n ?? 1)) * 100) : 0 }); });

app.post("/users/:id/reset-password", async (c) => {
  const actor = await requireUser(c);
  if (!actor) return c.json({ error: "Não autenticado" }, 401);
  if (!roleIsAdmin(actor.role)) return c.json({ error: "Sem permissão" }, 403);

  const target = await c.env.DB.prepare("SELECT id,username,role,active FROM users WHERE id=?1 AND company_id=?2")
    .bind(c.req.param("id"), actor.company_id)
    .first<{ id: string; username: string; role: Role; active: number }>();
  if (!target) return c.json({ error: "Usuário não encontrado" }, 404);
  if (target.id === actor.id) return bad(c, "Outro Admin deve redefinir sua senha");
  if (target.role === "diretoria") return bad(c, "A senha da Diretoria só pode ser redefinida pelo dono do produto");
  if (!target.active) return bad(c, "Ative o usuário antes de redefinir a senha", 409);

  const temporaryPassword = generateTemporaryPassword();
  const passwordHash = await hashPassword(temporaryPassword);
  const results = await c.env.DB.batch([
    c.env.DB.prepare("UPDATE users SET password_hash=?1,must_change_password=1,temporary_password_expires_at=datetime('now','+7 days') WHERE id=?2 AND company_id=?3 AND role=?4 AND active=1 AND id<>?5")
      .bind(passwordHash, target.id, actor.company_id, target.role, actor.id),
    c.env.DB.prepare("DELETE FROM sessions WHERE user_id=?1 AND EXISTS (SELECT 1 FROM users WHERE id=?1 AND password_hash=?2)")
      .bind(target.id, passwordHash),
  ]);

  if (Number(results[0]?.meta?.changes ?? 0) !== 1) return c.json({ error: "A conta mudou durante a operação; tente novamente" }, 409);
  return c.json({ temporaryPassword, expiresInDays: 7 });
});

app.notFound((c) => c.json({ error: "Rota da API não encontrada" }, 404));
app.onError((error, c) => { console.error(JSON.stringify({ error: error.name, message: error.message, path: c.req.path })); return c.json({ error: "Erro interno" }, 500); });
export default app;
