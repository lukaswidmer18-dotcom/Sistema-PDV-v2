import { randomBytes } from "node:crypto";
import { createAppHarness, hashPasswordForTest, hashTokenForTest, type AppHarness } from "./app-harness";
import { createTestDatabase } from "./d1-sqlite";
import type { ImportKind } from "../src/import-domain";

export type Table = { headers: string[]; rows: string[][] };

/** Cliente de teste da carga por planilha: fala HTTP com o Worker real, como o navegador. */
export function importClient(h: AppHarness, token: string | undefined, extra: { supportToken?: string; masterToken?: string } = {}) {
  const send = (path: string, body?: unknown, method = "POST") => h.request(path, { method, body, token, ...extra });
  return {
    preview: (kind: ImportKind, table: Table, fileName = "arquivo.csv") => send("/api/imports/preview", { kind, fileName, ...table }),
    commit: (kind: ImportKind, table: Table, options: { batchId?: string; confirmImpact?: boolean; fileName?: string } = {}) =>
      send("/api/imports/commit", { kind, fileName: options.fileName ?? "arquivo.csv", batchId: options.batchId ?? crypto.randomUUID(), confirmImpact: options.confirmImpact, ...table }),
    list: () => send("/api/imports", undefined, "GET"),
    raw: send,
  };
}

export const table = (headers: string[], ...rows: string[][]): Table => ({ headers, rows });

/** Acrescenta uma segunda Empresa (banco e Admin próprios) ao mesmo ambiente do harness, para testar isolamento. */
export function addSecondCompany(h: AppHarness, id = "c2") {
  const db = createTestDatabase();
  const binding = `COMPANY_${id.toUpperCase()}`;
  h.control.sqlite.exec(`INSERT INTO customers(id,name) VALUES ('cu-${id}','Cliente ${id}');
    INSERT INTO companies(id,name,customer_id,d1_binding_name,d1_provisioned) VALUES ('${id}','Empresa ${id}','cu-${id}','${binding}',1);`);
  db.sqlite.exec(`INSERT INTO companies(id,name) VALUES ('${id}','Empresa ${id}');`);
  h.env[binding] = db.d1;
  const hash = hashPasswordForTest("Senha-Forte-123");
  const userId = `admin-${id}`;
  db.sqlite.prepare("INSERT INTO users(id,company_id,username,username_key,role,password_hash) VALUES (?,?,?,?,'admin',?)").run(userId, id, `Admin ${id}`, `admin ${id}`, hash);
  h.control.sqlite.prepare("INSERT INTO auth_users(id,company_id,username,username_key,role,password_hash) VALUES (?,?,?,?,'admin',?)").run(userId, id, `Admin ${id}`, `admin ${id}`, hash);
  const token = `token-${userId}-${randomBytes(4).toString("hex")}`;
  h.control.sqlite.prepare("INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES (?,?,?,datetime('now','+8 hours'))").run(`s-${userId}`, userId, hashTokenForTest(token));
  return { db, token, userId };
}

export const count = (h: AppHarness, sql: string, ...params: Array<string | number>) => (h.company.sqlite.prepare(sql).get(...params) as { n: number }).n;

/** Data futura segura (UTC + dias), no formato dd/mm/aaaa e aaaa-mm-dd. */
export function futureDay(days: number) {
  const date = new Date(Date.now() + days * 86_400_000);
  const iso = date.toISOString().slice(0, 10);
  const [y, m, d] = iso.split("-");
  return { iso, br: `${d}/${m}/${y}` };
}
