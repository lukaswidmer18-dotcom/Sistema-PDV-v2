// Roda a trava de migration destrutiva em db/migrations (usado no CI: `npm run check:migrations`).
import { readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkMigrations } from "./migration-guard-lib.mjs";

const dir = resolve(dirname(fileURLToPath(import.meta.url)), "..", "db", "migrations");
const files = readdirSync(dir)
  .filter((name) => name.endsWith(".sql"))
  .sort()
  .map((name) => ({ name, sql: readFileSync(resolve(dir, name), "utf8") }));

const problems = checkMigrations(files);
if (problems.length > 0) {
  for (const problem of problems) console.error(problem);
  process.exit(1);
}
console.log(`Migrations ok: ${files.length} arquivo(s) conferidos, nenhum comando destrutivo sem aprovação.`);
