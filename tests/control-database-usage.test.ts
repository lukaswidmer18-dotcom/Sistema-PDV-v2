import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { OPERATIONAL_SCHEMA } from "../src/operational-schema";

/**
 * O banco de controle guarda Empresas, Clientes, login único, sessões, Aparelhos, Master, auditoria e execuções agendadas.
 * Dado operacional vive só no banco da Empresa (ADR 0004). Este teste varre o código do Worker e falha se alguma consulta
 * feita pelo handle do banco de controle tocar tabela operacional, ou se esse handle for repassado sem estar na lista abaixo.
 */

/** `companies` existe nos dois bancos: o de controle guarda o cadastro da Empresa. Todo o resto de OPERATIONAL_SCHEMA é operacional. */
const SHARED_TABLES = new Set(["companies"]);
const OPERATIONAL_TABLES = Object.keys(OPERATIONAL_SCHEMA).filter((table) => !SHARED_TABLES.has(table));

/** Formas de chegar ao banco de controle dentro do Worker. */
const CONTROL_HANDLE = /(?:\bc\.env\.DB|\benv\.DB|\bcontrolDatabase\(c\)|\bscope\.control(?=\.(?:prepare|batch))|(?<![.\w])control(?=\.(?:prepare|batch)))/g;

const sourceFiles = readdirSync(new URL("../src/", import.meta.url)).filter((name) => name.endsWith(".ts"));
const read = (file: string) => readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");

/** Texto do SQL que sai de `<handle>.prepare(` até a próxima chamada encadeada (.bind, .first, .all, .run). */
function preparedSql(source: string, from: number) {
  const rest = source.slice(from);
  const end = rest.search(/\)\s*\.(?:bind|first|all|run)\b|\)\s*;/);
  return end === -1 ? rest.slice(0, 1500) : rest.slice(0, end);
}

type Use = { file: string; line: number; kind: "prepare" | "batch" | "passed"; sql: string; label: string };

/** Para quem o handle foi repassado: a função cuja lista de argumentos o contém, ou o nome da propriedade (`controlDatabase: ...`). */
function passedLabel(source: string, index: number) {
  const property = source.slice(Math.max(0, index - 80), index).match(/([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(?:\([a-z, ]*\)\s*=>\s*|deps\.)?$/);
  if (property) return property[1];
  let depth = 0;
  for (let i = index - 1; i >= Math.max(0, index - 400); i -= 1) {
    const char = source[i];
    if (char === ")") depth += 1;
    else if (char === "(") {
      if (depth === 0) { const name = source.slice(Math.max(0, i - 60), i).match(/([A-Za-z_][A-Za-z0-9_]*)\s*$/); return name ? name[1] : "?"; }
      depth -= 1;
    }
  }
  return "?";
}

function controlUses(): Use[] {
  const uses: Use[] = [];
  for (const file of sourceFiles) {
    const source = read(file);
    for (const match of source.matchAll(CONTROL_HANDLE)) {
      const after = source.slice(match.index + match[0].length);
      const line = source.slice(0, match.index).split("\n").length;
      const prepare = after.match(/^\s*\.prepare\(/);
      if (prepare) { uses.push({ file, line, kind: "prepare", sql: preparedSql(source, match.index + match[0].length + prepare[0].length), label: "" }); continue; }
      if (/^\s*\.batch\(/.test(after)) { uses.push({ file, line, kind: "batch", sql: "", label: "" }); continue; } // cada `.prepare` dentro do lote é varrido por conta própria
      uses.push({ file, line, kind: "passed", sql: "", label: passedLabel(source, match.index) });
    }
  }
  return uses;
}

const tablesIn = (sql: string) => [...sql.matchAll(/\b(?:FROM|JOIN|INTO|UPDATE|DELETE\s+FROM)\s+([a-z_][a-z0-9_]*)/gi)].map((match) => match[1].toLowerCase());

/**
 * Usos permitidos do handle de controle repassado a outra função (em vez de `.prepare` direto), no formato `arquivo:destino`.
 * Quem recebe o handle só pode tocar tabelas de controle; as consultas feitas por `control.prepare` em qualquer arquivo
 * passam pela mesma varredura acima, então um destino novo que toque tabela operacional também falha.
 */
const ALLOWED_PASSED: Record<string, string> = {
  "device-routes.ts:restrictOtherSessions": "restringe sessões do usuário (tabela sessions, do controle)",
  "import-routes.ts:control": "a carga por planilha cria o login em auth_users (controle)",
  "index.ts:bindAfterPasswordChange": "lê a sessão (tabela sessions, do controle) para vincular o Aparelho depois da troca de senha",
  "index.ts:controlDatabase": "ligação do banco de controle às rotas de importação e de exportação",
  "export-routes.ts:recordDirectorateExport": "grava a exportação da Diretoria em directorate_export_log (controle)",
  "index.ts:recordLoginFailure": "soma erro no contador de login (login_attempts, controle)",
  "index.ts:clearLoginFailures": "zera o contador de login (login_attempts, controle) no login certo e na redefinição de senha",
  "index.ts:db": "contador de login (login_attempts, controle) entregue à guarda do login, que só lê essa tabela",
  "scheduled-handler.ts:cleanControl": "limpeza diária de login_attempts (controle)",
  "scheduled-handler.ts:recordRun": "registra a execução do Cron em scheduled_runs (controle)",
  "index.ts:removeAllPasskeys": "apaga os rostos cadastrados (passkeys, controle) na redefinição de senha e quando a pessoa some",
  "index.ts:loginAttemptStatus": "lê o bloqueio em login_attempts (controle) antes de conferir a senha do cadastro do rosto",
  "passkey-routes.ts:beginLogin": "grava o desafio em passkey_challenges (controle)",
  "passkey-routes.ts:finishLogin": "consome o desafio e confere a credencial em passkeys (controle)",
  "passkey-routes.ts:listPasskeys": "lê os rostos cadastrados da própria pessoa em passkeys (controle)",
  "passkey-routes.ts:beginRegistration": "lê passkeys e grava o desafio em passkey_challenges (controle)",
  "passkey-routes.ts:finishRegistration": "consome o desafio e grava em passkeys (controle)",
  "passkey-routes.ts:removePasskey": "apaga um cadastro da própria pessoa em passkeys (controle)",
  "index.ts:touchUserAccess": "grava primeiro e último acesso em user_access (controle)",
  "index.ts:recordSecurityEvent": "grava security_events (controle)",
  "security-log-routes.ts:listSecurityEvents": "lê security_events (controle) da Empresa do Admin",
  "device-key-routes.ts:registerDeviceKey": "grava o índice da chave em device_key_index (controle); a chave pública em si vai ao banco da Empresa",
  "queue-batch-routes.ts:findKeyOwner": "lê device_key_index (controle) para achar a Empresa e o usuário da chave no envio sem sessão",
  "queue-batch-routes.ts:overSignedSendLimit": "conta o pedido em signed_send_limits (controle)",
  "queue-batch-routes.ts:findSigningUser": "lê auth_users, companies e customers (controle) do dono da chave",
  "security-log-routes.ts:listUserAccess": "lê auth_users e user_access (controle) da Empresa do Admin",
  "password-recovery-routes.ts:allowRecoveryRequest": "conta os pedidos de link em password_recovery_limits (controle)",
  "password-recovery-routes.ts:issueRecoveryToken": "grava o hash do link em password_reset_tokens (controle)",
  "password-recovery-routes.ts:findRecoveryToken": "lê o link em password_reset_tokens (controle)",
  "password-recovery-routes.ts:consumeRecoveryToken": "gasta o link em password_reset_tokens (controle)",
  "password-recovery-routes.ts:removeAllPasskeys": "apaga os rostos cadastrados (passkeys, controle) na redefinição pelo link",
  "password-recovery-routes.ts:clearLoginFailures": "destrava a conta (login_attempts, controle) na redefinição pelo link",
  "password-recovery-routes.ts:recordSecurityEvent": "grava o registro de segurança (controle) na redefinição pelo link",
};

describe("uso do banco de controle", () => {
  const uses = controlUses();

  it("encontra os usos do handle de controle (a varredura não está vazia)", () => {
    expect(uses.filter((use) => use.kind === "prepare").length).toBeGreaterThan(20);
    expect(sourceFiles).toContain("index.ts");
  });

  it("nenhuma consulta feita pelo banco de controle lê ou grava tabela operacional", () => {
    const violations = uses
      .filter((use) => use.kind === "prepare" || use.kind === "batch")
      .flatMap((use) => tablesIn(use.sql).filter((table) => OPERATIONAL_TABLES.includes(table)).map((table) => `${use.file}:${use.line} usa a tabela operacional ${table} pelo banco de controle`));
    expect(violations).toEqual([]);
  });

  it("o handle de controle só é repassado a outra função nos arquivos da lista explícita", () => {
    const unexpected = uses.filter((use) => use.kind === "passed" && !(`${use.file}:${use.label}` in ALLOWED_PASSED)).map((use) => `${use.file}:${use.line} repassa o banco de controle para ${use.label}`);
    expect(unexpected, "acrescente o destino em ALLOWED_PASSED com o motivo, depois de conferir que só toca tabela de controle").toEqual([]);
  });

  it("a varredura reconheceria uma violação (prova de que o detector funciona)", () => {
    const fake = 'await c.env.DB.prepare("SELECT id FROM pdvs WHERE company_id=?1").bind(id).first()';
    const index = fake.indexOf("c.env.DB");
    const sql = preparedSql(fake, index + "c.env.DB".length + ".prepare(".length);
    expect(tablesIn(sql).filter((table) => OPERATIONAL_TABLES.includes(table))).toEqual(["pdvs"]);
  });
});
