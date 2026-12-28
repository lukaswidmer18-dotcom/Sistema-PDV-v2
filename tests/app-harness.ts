import { createHash, pbkdf2Sync, randomBytes } from "node:crypto";
import app from "../src/index";
import { createTestDatabase } from "./d1-sqlite";

export type TestRole = "admin" | "admin_terceiro" | "supervisor" | "promotor" | "promotor_terceiro" | "diretoria";
export type TestUser = { id: string; username: string; token: string };
type UserOptions = { acceptedTerm?: boolean; id?: string; username?: string; role: TestRole; regionId?: string | null; password?: string; active?: boolean; mustChangePassword?: boolean; temporaryPasswordExpiresAt?: string | null };

export const PASSWORD_ITERATIONS = 100_000;

/** Mesmo formato PBKDF2 do Worker, para semear usuários que conseguem entrar de verdade. */
export function hashPasswordForTest(password: string) {
  const salt = randomBytes(16);
  const bits = pbkdf2Sync(password, salt, PASSWORD_ITERATIONS, 32, "sha256");
  return `pbkdf2$${PASSWORD_ITERATIONS}$${salt.toString("base64")}$${bits.toString("base64")}`;
}

export const hashTokenForTest = (token: string) => createHash("sha256").update(token).digest("base64");

/**
 * Monta o Worker real (Hono) com um banco de controle e o banco de uma Empresa, ambos com todas as migrations.
 * Os testes falam com o app por `app.request`, como o navegador falaria, sem copiar SQL dos handlers.
 */
export function createAppHarness(companyId = "c1", harnessOptions: { seedTerm?: boolean } = {}) {
  const control = createTestDatabase();
  const company = createTestDatabase();
  const binding = `COMPANY_${companyId.replace(/[^a-zA-Z0-9]/g, "_").toUpperCase()}`;
  control.sqlite.exec(`INSERT INTO customers(id,name) VALUES ('cu-${companyId}','Cliente');
    INSERT INTO companies(id,name,customer_id,d1_binding_name,d1_provisioned) VALUES ('${companyId}','Empresa Teste','cu-${companyId}','${binding}',1);`);
  company.sqlite.exec(`INSERT INTO companies(id,name) VALUES ('${companyId}','Empresa Teste');`);
  // Termo de ciência de teste (versão 1). Promotores nascem com o aceite, para os testes de Jornada e Visita não precisarem dele; `acceptedTerm: false` testa a recusa.
  const seedTerm = harnessOptions.seedTerm !== false;
  if (seedTerm) company.sqlite.prepare("INSERT INTO consent_terms(id,company_id,version_number,title,body,published_by) VALUES ('term-1',?,1,'Termo de teste','Texto de teste do termo.','Teste')").run(companyId);
  const env: Record<string, unknown> = { DB: control.d1, [binding]: company.d1, MASTER_BOOTSTRAP_SECRET: "segredo-de-teste-123" };
  let counter = 0;

  function addRegion(id: string, name = id, timeZone = "America/Sao_Paulo") {
    company.sqlite.prepare("INSERT INTO regions(id,company_id,name,time_zone) VALUES (?,?,?,?)").run(id, companyId, name, timeZone);
  }

  function addUser(options: UserOptions): TestUser {
    counter += 1;
    const id = options.id ?? `u${counter}`;
    const username = options.username ?? `Usuario ${id}`;
    const key = username.toLocaleLowerCase("pt-BR");
    const hash = hashPasswordForTest(options.password ?? "Senha-Forte-123");
    const active = options.active === false ? 0 : 1;
    const mustChange = options.mustChangePassword ? 1 : 0;
    const expires = options.temporaryPasswordExpiresAt ?? null;
    company.sqlite.prepare(`INSERT INTO users(id,company_id,username,username_key,role,region_id,active,password_hash,must_change_password,temporary_password_expires_at)
      VALUES (?,?,?,?,?,?,?,?,?,?)`).run(id, companyId, username, key, options.role, options.regionId ?? null, active, hash, mustChange, expires);
    control.sqlite.prepare(`INSERT INTO auth_users(id,company_id,username,username_key,role,active,password_hash,must_change_password,temporary_password_expires_at)
      VALUES (?,?,?,?,?,?,?,?,?)`).run(id, companyId, username, key, options.role, active, hash, mustChange, expires);
    if (seedTerm && options.acceptedTerm !== false && (options.role === "promotor" || options.role === "promotor_terceiro")) acceptTerm(id);
    const token = `token-${id}-${randomBytes(6).toString("hex")}`;
    control.sqlite.prepare("INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES (?,?,?,datetime('now','+8 hours'))")
      .run(`s-${id}`, id, hashTokenForTest(token));
    return { id, username, token };
  }

  /** Aceite direto no banco da versão mais nova do termo (atalho de teste; o aceite pela API tem os próprios testes). */
  function acceptTerm(userId: string) {
    const term = company.sqlite.prepare("SELECT id,version_number FROM consent_terms WHERE company_id=? ORDER BY version_number DESC LIMIT 1").get(companyId) as { id: string; version_number: number } | undefined;
    if (term) company.sqlite.prepare("INSERT OR IGNORE INTO consent_acceptances(id,company_id,user_id,term_id,version_number) VALUES (?,?,?,?,?)").run(`ca-${userId}-${term.version_number}`, companyId, userId, term.id, term.version_number);
  }

  function ensureMaster() {
    control.sqlite.prepare("INSERT OR IGNORE INTO master_users(id,username,username_key,email,password_hash) VALUES ('m1','Master Teste','master teste','m@example.com','x')").run();
  }

  /** Sessão do Master (painel de clientes), sem troca de senha pendente. */
  function addMasterSession() {
    ensureMaster();
    const token = `master-${randomBytes(6).toString("hex")}`;
    control.sqlite.prepare("INSERT INTO master_sessions(id,master_user_id,token_hash,expires_at,mfa_verified) VALUES (?,?,?,datetime('now','+8 hours'),1)")
      .run(`ms-${token}`, "m1", hashTokenForTest(token));
    return token;
  }

  /** Abre uma sessão de suporte do Master na Empresa; as ações passam a valer como o primeiro Admin ativo. */
  function startSupportSession() {
    const token = `support-${randomBytes(6).toString("hex")}`;
    ensureMaster();
    control.sqlite.prepare("INSERT INTO support_sessions(id,master_user_id,company_id,reason,token_hash,expires_at) VALUES ('support-1','m1',?,'Teste de suporte autorizado',?,datetime('now','+30 minutes'))")
      .run(companyId, hashTokenForTest(token));
    return { token, sessionId: "support-1" };
  }

  type RequestOptions = { method?: string; body?: unknown; rawBody?: string; token?: string; supportToken?: string; masterToken?: string; query?: Record<string, string>; headers?: Record<string, string> };
  async function request(path: string, options: RequestOptions = {}) {
    const cookies = [options.token ? `session=${options.token}` : "", options.supportToken ? `support-session=${options.supportToken}` : "", options.masterToken ? `master-session=${options.masterToken}` : ""].filter(Boolean).join("; ");
    const url = options.query ? `${path}?${new URLSearchParams(options.query)}` : path;
    const body = options.rawBody ?? (options.body === undefined ? undefined : JSON.stringify(options.body));
    const response = await app.request(url, { method: options.method ?? "GET", headers: { ...(options.headers ?? {}), ...(cookies ? { cookie: cookies } : {}), ...(body === undefined ? {} : { "content-type": "application/json" }) }, body }, env);
    const text = await response.text();
    let json: any = null;
    try { json = text ? JSON.parse(text) : null; } catch { /* corpo não-JSON */ }
    return { status: response.status, json, text, headers: response.headers };
  }

  return { control, company, env, companyId, binding, addRegion, addUser, acceptTerm, addMasterSession, startSupportSession, request };
}

export type AppHarness = ReturnType<typeof createAppHarness>;
