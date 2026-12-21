// Aplica as migrations de db/migrations nos bancos D1 de um ambiente: controle primeiro, depois cada Empresa, em sequência.
// Para na primeira falha e confere, depois de cada banco, que não sobrou migration pendente (o CLI pode sair com 0 sem ter aplicado tudo).
// Uso: node scripts/migrate-d1.mjs --mode staging|production
// Credencial: CLOUDFLARE_API_TOKEN e CLOUDFLARE_ACCOUNT_ID no ambiente (CI) ou o login do `cf auth login` (máquina do dono).
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { listDatabases, parsePendingMigrations } from "./migrate-d1-lib.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const cliPath = resolve(root, "node_modules/cf/bin/cf");
const migrationsDir = "db/migrations";
const CLI_TIMEOUT_MS = 10 * 60 * 1000; // uma chamada D1 travada não pode segurar a fila de publicação por horas

const modeArgument = process.argv.indexOf("--mode");
const mode = modeArgument < 0 ? "" : process.argv[modeArgument + 1];
if (mode !== "production" && mode !== "staging") {
  console.error("Informe --mode staging ou --mode production.");
  process.exit(2);
}

function runCf(args) {
  const result = spawnSync(process.execPath, [cliPath, ...args], {
    cwd: root,
    encoding: "utf8",
    windowsHide: true,
    timeout: CLI_TIMEOUT_MS,
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, CI: "true" },
  });
  if (result.error) throw result.error;
  return result;
}

function pendingOf(database) {
  const listed = runCf(["d1", "migrations", "list", database.id, "--dir", migrationsDir]);
  if (listed.status !== 0) throw new Error(`Não consegui listar as migrations de ${database.name}.\n${listed.stderr.trim()}`);
  return parsePendingMigrations(listed.stdout);
}

function migrate(database) {
  const pending = pendingOf(database);
  if (pending.length === 0) {
    console.log(`${database.name}: em dia.`);
    return;
  }
  // O horário (UTC) serve de ponto de restauração: `cf d1 time-travel` volta o banco a um instante anterior a ele.
  console.log(`${database.name}: aplicando ${pending.length} migration(s) às ${new Date().toISOString()}: ${pending.join(", ")}`);
  const applied = runCf(["d1", "migrations", "apply", database.id, "--dir", migrationsDir]);
  if (applied.status !== 0) {
    throw new Error(`Falha ao aplicar migrations em ${database.name}.\n${applied.stderr.trim() || applied.stdout.trim()}`);
  }
  const left = pendingOf(database);
  if (left.length > 0) throw new Error(`${database.name}: o CLI terminou sem erro, mas ficaram pendentes: ${left.join(", ")}`);
  console.log(`${database.name}: ok.`);
}

try {
  const configText = readFileSync(resolve(root, "cloudflare.config.ts"), "utf8");
  const companies = JSON.parse(readFileSync(resolve(root, "db/company-databases.json"), "utf8"));
  const databases = listDatabases(configText, companies, mode);
  console.log(`Ambiente ${mode}: ${databases.length} banco(s), controle primeiro.`);
  for (const database of databases) migrate(database);
  console.log("Migrations em dia em todos os bancos.");
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  console.error("Migração interrompida; os bancos seguintes não foram tocados e o Worker não deve ser publicado.");
  process.exit(1);
}
