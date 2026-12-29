// Regras do script `migrate-d1.mjs`: quais bancos migrar, o marcador do Time Travel de cada um e como ler a lista de pendentes.
// Funções puras (o CLI entra por parâmetro): sem disco, sem rede, sem segredo.

const MODES = ["production", "staging"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertMode(mode) {
  if (!MODES.includes(mode)) throw new Error("Ambiente inválido: use production ou staging.");
}

/** Lê id e nome do banco de controle do ambiente em `cloudflare.config.ts` (constantes `productionDatabase` e `stagingDatabase`). */
export function readControlDatabase(configText, mode) {
  assertMode(mode);
  const constant = mode === "staging" ? "stagingDatabase" : "productionDatabase";
  const match = configText.match(
    new RegExp(`const\\s+${constant}\\s*=\\s*\\{\\s*id:\\s*["']([0-9a-f-]{36})["'],\\s*name:\\s*["']([^"']+)["']`, "i"),
  );
  if (!match) throw new Error("Banco de controle do ambiente não encontrado em cloudflare.config.ts.");
  return { id: match[1], name: match[2] };
}

/** Ordem de migração: banco de controle primeiro, depois as Empresas na ordem de `db/company-databases.json`. */
export function listDatabases(configText, companyDatabases, mode) {
  assertMode(mode);
  const companies = companyDatabases?.[mode];
  if (!Array.isArray(companies) || companies.length === 0) {
    throw new Error(`Nenhum banco de Empresas registrado para ${mode} em db/company-databases.json.`);
  }
  for (const { id } of companies) {
    if (!UUID.test(String(id))) throw new Error("Id de banco de Empresa inválido em db/company-databases.json: esperado UUID.");
  }
  return [readControlDatabase(configText, mode), ...companies.map(({ id, name }) => ({ id, name }))];
}

/**
 * Lê a saída de `cf d1 migrations list`: lista JSON dos arquivos ainda não aplicados.
 * Saída que não seja uma lista vira erro; "não sei" nunca pode ser lido como "nada pendente".
 */
export function parsePendingMigrations(stdout) {
  let parsed;
  try {
    parsed = JSON.parse(stdout.trim());
  } catch {
    throw new Error("O CLI D1 devolveu uma lista de migrations ilegível.");
  }
  if (!Array.isArray(parsed)) throw new Error("O CLI D1 devolveu uma resposta inesperada na lista de migrations.");
  return parsed.map((entry) => String(entry?.name ?? entry));
}

// Só hexadecimal e hífen: o marcador vai para o log e para um comando de restauração, então texto de erro não passa por marcador.
const BOOKMARK = /^[0-9a-f]+(-[0-9a-f]+)+$/i;

/** Lê a saída de `cf d1 time-travel get-bookmark`: `{ "bookmark": "..." }`. */
export function parseBookmark(stdout) {
  let parsed;
  try {
    parsed = JSON.parse(stdout.trim());
  } catch {
    throw new Error("O CLI D1 devolveu um marcador ilegível.");
  }
  if (typeof parsed?.bookmark !== "string" || !BOOKMARK.test(parsed.bookmark)) {
    throw new Error("O CLI D1 não devolveu um marcador de restauração.");
  }
  return parsed.bookmark;
}

/** Marcador atual de todos os bancos. Falhou um, falha tudo: sem ponto de volta não se migra nenhum. */
export function collectBookmarks(databases, runCli) {
  return databases.map((database) => {
    const answer = runCli(["d1", "time-travel", "get-bookmark", database.id]);
    if (answer.status !== 0) throw new Error(`Não consegui o marcador de ${database.name}.\n${answer.stderr.trim()}`);
    try {
      return { ...database, bookmark: parseBookmark(answer.stdout) };
    } catch (error) {
      throw new Error(`Não consegui o marcador de ${database.name}. ${error.message}`);
    }
  });
}

/** Tabela em Markdown, para o log e para o resumo da execução no GitHub Actions. */
export function formatBookmarkReport(mode, takenAt, entries) {
  return [
    `## Pontos de restauração (Time Travel): ${mode}`,
    "",
    `Anotados em ${takenAt}, antes das migrations. Como restaurar: docs/runbooks/backup-e-restauracao.md.`,
    "",
    "| Banco | Id | Marcador |",
    "| --- | --- | --- |",
    ...entries.map(({ name, id, bookmark }) => `| ${name} | ${id} | ${bookmark} |`),
    "",
  ].join("\n");
}
