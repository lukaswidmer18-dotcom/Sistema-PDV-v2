import { spawnSync } from "node:child_process";
import { randomBytes, randomInt, webcrypto } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const configPath = resolve(root, "cloudflare.config.ts");
const cliPath = resolve(root, "node_modules/cf/bin/cf");
const passwordIterations = 100_000;
const passwordAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
const modeArgument = process.argv.indexOf("--mode");
const mode = modeArgument < 0 ? "production" : process.argv[modeArgument + 1];
if (modeArgument < 0 || (mode !== "production" && mode !== "staging")) {
  throw new Error("Informe --mode staging ou --mode production.");
}

function readDatabaseId(selectedMode) {
  const config = readFileSync(configPath, "utf8");
  const databaseConstant = selectedMode === "staging" ? "stagingDatabase" : "productionDatabase";
  const match = config.match(new RegExp(`const\\s+${databaseConstant}\\s*=\\s*\\{\\s*id:\\s*["']([0-9a-f-]{36})["']`, "i"));
  if (!match) throw new Error("D1 do ambiente selecionado não encontrado em cloudflare.config.ts.");
  return match[1];
}

function runD1(args) {
  const result = spawnSync(process.execPath, [cliPath, "d1", "query", readDatabaseId(mode), ...args], {
    cwd: root,
    encoding: "utf8",
    windowsHide: true,
  });

  if (result.error) throw result.error;
  if (result.status !== 0) {
    const detail = result.stderr.trim() || result.stdout.trim();
    throw new Error(`O comando D1 falhou${detail ? `: ${detail}` : "."}`);
  }

  try {
    return JSON.parse(result.stdout);
  } catch {
    throw new Error("O CLI D1 retornou uma resposta inesperada; nenhuma senha foi exibida.");
  }
}

function queryRows(response) {
  if (!Array.isArray(response) || !Array.isArray(response[0]?.results)) {
    throw new Error("A resposta do D1 não trouxe os resultados esperados.");
  }
  return response[0].results;
}

function normalizeUsername(value) {
  return value.trim().replace(/\s+/g, " ");
}

function generateTemporaryPassword() {
  return Array.from({ length: 10 }, () => passwordAlphabet[randomInt(passwordAlphabet.length)]).join("");
}

async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await webcrypto.subtle.importKey("raw", Buffer.from(password, "utf8"), "PBKDF2", false, ["deriveBits"]);
  const derived = await webcrypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: passwordIterations, hash: "SHA-256" },
    key,
    256,
  );
  return `pbkdf2$${passwordIterations}$${salt.toString("base64")}$${Buffer.from(derived).toString("base64")}`;
}

function requireResetCli() {
  if (!existsSync(cliPath)) {
    throw new Error("Dependências ausentes. Rode npm ci antes de usar este comando.");
  }
}

async function main() {
  requireResetCli();
  console.log(`Ambiente: ${mode}`);
  const readline = createInterface({ input: stdin, output: stdout });

  try {
    const username = normalizeUsername(await readline.question("Nome exato do Admin a redefinir: "));
    if (!username) throw new Error("Informe o nome do Admin.");
    const usernameKey = username.toLocaleLowerCase("pt-BR");

    const candidates = queryRows(runD1([
      "--sql",
      "SELECT u.id, u.username, u.role, u.active, c.name AS company_name FROM users u JOIN companies c ON c.id = u.company_id WHERE u.username_key = ?1",
      "--params",
      usernameKey,
    ]));

    if (candidates.length !== 1) throw new Error("Não encontrei exatamente um usuário com esse nome.");
    const target = candidates[0];
    if (target.role !== "admin" || Number(target.active) !== 1) {
      throw new Error("O usuário encontrado não é um Admin ativo; nenhuma alteração foi feita.");
    }

    console.log(`\nAdmin: ${target.username}\nEmpresa: ${target.company_name}\n`);
    const confirmation = await readline.question(`Para continuar, digite RESET ${target.username}: `);
    if (confirmation !== `RESET ${target.username}`) {
      console.log("Cancelado. Nenhuma alteração foi feita.");
      return;
    }

    const temporaryPassword = generateTemporaryPassword();
    const passwordHash = await hashPassword(temporaryPassword);
    const response = runD1([
      "--batch",
      JSON.stringify([
        {
          sql: "UPDATE users SET password_hash = ?1, must_change_password = 1, temporary_password_expires_at = datetime('now', '+7 days') WHERE id = ?2 AND username_key = ?3 AND role = 'admin' AND active = 1 RETURNING id",
          params: [passwordHash, target.id, usernameKey],
        },
        {
          sql: "DELETE FROM sessions WHERE user_id = ?1 AND EXISTS (SELECT 1 FROM users WHERE id = ?1 AND password_hash = ?2)",
          params: [target.id, passwordHash],
        },
        {
          sql: "DELETE FROM passkeys WHERE scope = 'user' AND owner_id = ?1 AND EXISTS (SELECT 1 FROM users WHERE id = ?1 AND password_hash = ?2)",
          params: [target.id, passwordHash],
        },
      ]),
    ]);

    const updated = queryRows(response)[0];
    if (updated?.id !== target.id) {
      throw new Error("O D1 não confirmou a redefinição. A senha não será exibida; confira o estado da conta antes de tentar de novo.");
    }

    console.log("Redefinição concluída. Copie a senha provisória agora; ela não foi salva em arquivo.");
    console.log(`Usuário: ${target.username}`);
    console.log(`Senha provisória: ${temporaryPassword}`);
    console.log("Ela expira em 7 dias e exigirá a criação de uma senha pessoal no primeiro login.");
    console.log("As sessões existentes foram encerradas.");
  } finally {
    readline.close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "Falha inesperada ao redefinir o acesso.");
  process.exitCode = 1;
});
