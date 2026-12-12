import { readFile, writeFile } from "node:fs/promises";

const [environment, companyId, databaseName, databaseId] = process.argv.slice(2);
if (!(["production", "staging"].includes(environment)) || !/^[0-9a-f-]{36}$/i.test(companyId ?? "") || !/^[a-z0-9-]{3,63}$/.test(databaseName ?? "") || !/^[0-9a-f-]{36}$/i.test(databaseId ?? "")) {
  console.error("Uso: node scripts/register-company-d1.mjs <production|staging> <company-id> <d1-name> <d1-id>");
  process.exit(2);
}

const binding = `COMPANY_${companyId.replace(/[^a-z0-9]/gi, "_").toUpperCase()}`;
const path = new URL("../db/company-databases.json", import.meta.url);
const config = JSON.parse(await readFile(path, "utf8"));
const entries = config[environment];
if (!Array.isArray(entries)) throw new Error(`Ambiente inválido: ${environment}`);
if (entries.some((entry) => entry.binding === binding || entry.id === databaseId)) throw new Error("Binding ou banco já registrado neste ambiente");
entries.push({ binding, id: databaseId, name: databaseName });
entries.sort((a, b) => a.binding.localeCompare(b.binding));
await writeFile(path, `${JSON.stringify(config, null, 2)}\n`, "utf8");
console.log(`Binding ${binding} registrado para ${databaseName}. Faça commit desta configuração e publique o Worker antes de validar o banco na Central.`);
