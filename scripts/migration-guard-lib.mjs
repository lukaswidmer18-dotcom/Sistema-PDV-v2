// Trava de migration destrutiva (ticket 26, item 9: expandir e contrair). Funções puras: sem disco, sem rede.
// Com a publicação automática, uma migration que apaga ou renomeia chega a todos os bancos de produção junto com o código.
// A trava obriga quem escreve uma a dizer por quê, no próprio arquivo: `-- destructive-ok: <motivo>`.
// Vale da 0049 em diante; as anteriores já estão aplicadas e não se reescrevem.

export const FIRST_GUARDED_MIGRATION = 49;

const DESTRUCTIVE = /\b(DROP\s+(TABLE|COLUMN)|DELETE\s+FROM|RENAME\s+(TO|COLUMN)|TRUNCATE)\b/i;
const APPROVAL = /--\s*destructive-ok:[ \t]*\S/i;

export function migrationNumber(fileName) {
  const match = fileName.match(/^(\d+)_/);
  if (!match) throw new Error(`Nome de migration sem número no começo: ${fileName}`);
  return Number(match[1]);
}

function stripSqlComments(sql) {
  return sql.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ");
}

/** `files`: lista de `{ name, sql }`. Devolve uma mensagem por arquivo guardado que tem comando destrutivo sem marcador. */
export function checkMigrations(files) {
  const problems = [];
  for (const { name, sql } of files) {
    if (migrationNumber(name) < FIRST_GUARDED_MIGRATION) continue;
    const found = stripSqlComments(sql).match(DESTRUCTIVE);
    if (found && !APPROVAL.test(sql)) {
      problems.push(
        `${name}: comando destrutivo (${found[0].replace(/\s+/g, " ").toUpperCase()}) sem a linha "-- destructive-ok: <motivo>". ` +
          "Prefira expandir agora e contrair 30 dias depois, em PR à parte (docs/runbooks/publicacao-automatica.md).",
      );
    }
  }
  return problems;
}
