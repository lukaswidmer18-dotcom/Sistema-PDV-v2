/**
 * Dados fictícios no banco LOCAL para conversar com o Planejador de Rotas na própria máquina (docs/runbooks/agente-planejador.md).
 * Toda chamada leva `--local`: não há como escrever em produção nem na homologação por aqui. Pode rodar de novo: não duplica,
 * acrescenta Rotas e Visitas dos dias que faltam, gera outra senha e zera o autenticador do Admin fictício.
 * Os nomes João, Maria, Campinas e Mercado Alfa são os do conjunto de avaliação; há também cadastro incompleto de propósito.
 * Uso: node scripts/seed-agente-local.mjs [--manter-acesso]
 * Com --manter-acesso só completa os dados: senha, autenticador e sessão do Admin ficam como estão (pode rodar com o app aberto).
 */
import { spawnSync } from "node:child_process";
import { randomBytes, randomInt, webcrypto } from "node:crypto";
import { appendFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { listDatabases } from "./migrate-d1-lib.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const cliPath = resolve(root, "node_modules/cf/bin/cf");
/** Um dos bancos que o `npm run dev` já declara; localmente é uma cópia vazia, sem relação com a Empresa publicada. */
const BINDING = "COMPANY_F3C09926_9EE2_4AE1_9D1E_69BAA9880230";
const COMPANY_ID = "f3c09926-9ee2-4ae1-9d1e-69baa9880230";
const CUSTOMER_ID = "cliente-ficticio";
const COMPANY_NAME = "Empresa Fictícia (teste local)";
const ADMIN = { id: "ficticio-admin", username: "Teste Admin", role: "admin" };
const REGIONS = [["ficticio-r1", "Campinas"], ["ficticio-r2", "Sorocaba"]];
const PROMOTERS = [
  { id: "ficticio-p1", username: "Carla Teste", role: "promotor", region: "ficticio-r1", transport: ["carro", "gasolina", 115, 629, null] },
  { id: "ficticio-p2", username: "Davi Exemplo", role: "promotor", region: "ficticio-r1", transport: ["transporte_publico", null, null, null, 550] },
  { id: "ficticio-p3", username: "João Modelo", role: "promotor", region: "ficticio-r1", transport: ["carro", "etanol", 82, 419, null] },
  { id: "ficticio-p4", username: "Maria Amostra", role: "promotor", region: "ficticio-r1", transport: ["moto", "gasolina", 380, 629, null] },
  // Sem meio de transporte: o agente precisa dizer o que falta cadastrar.
  { id: "ficticio-p5", username: "Elisa Provisória", role: "promotor", region: "ficticio-r2", transport: null },
];
/** A ordem fixa o id e o código de cada loja: acrescente só no fim. */
const PDVS = [
  ["Mercado Modelo Centro", "A", -22.9056, -47.0608, "ficticio-r1"],
  ["Mercado Modelo Norte", "B", -22.8736, -47.0524, "ficticio-r1"],
  ["Atacado Exemplo", "A", -22.9311, -47.0736, "ficticio-r1"],
  ["Empório Fictício", "C", -22.8958, -47.0303, "ficticio-r1"],
  ["Super Amostra", "B", -22.9198, -47.0412, "ficticio-r1"],
  ["Mercearia Ensaio", "C", -22.8847, -47.0871, "ficticio-r1"],
  ["Mercado Alfa", "A", -22.9002, -47.0551, "ficticio-r1"],
  ["Padaria Rascunho", "B", -22.9123, -47.0655, "ficticio-r1"],
  ["Hiper Simulado", "A", -22.8519, -47.0459, "ficticio-r1"],
  ["Quitanda Prova", "C", -22.9467, -47.0902, "ficticio-r1"],
  ["Quiosque Sem Mapa", "C", null, null, "ficticio-r1"],
  ["Mercado Sorocaba Teste", "A", -23.5015, -47.4526, "ficticio-r2"],
  ["Armazém Exemplo Sul", "B", -23.5204, -47.4641, "ficticio-r2"],
  ["Feirinha Ensaio", "C", -23.4893, -47.4418, "ficticio-r2"],
  ["Conveniência Modelo", "C", -23.4752, -47.4703, "ficticio-r2"],
];
const ROUTE_DAYS = Array.from({ length: 36 }, (_, index) => index - 30);
const STOPS_PER_ROUTE = 4;
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
const ITERATIONS = 100_000;
const KEEP_ACCESS = process.argv.includes("--manter-acesso");

async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await webcrypto.subtle.importKey("raw", Buffer.from(password, "utf8"), "PBKDF2", false, ["deriveBits"]);
  const derived = await webcrypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: ITERATIONS, hash: "SHA-256" }, key, 256);
  return `pbkdf2$${ITERATIONS}$${salt.toString("base64")}$${Buffer.from(derived).toString("base64")}`;
}

/** Sem esta chave o login de Admin fecha. Só acrescenta a `.dev.vars` se faltar: trocar a chave invalida o autenticador cadastrado. */
function ensureLoginKey() {
  const path = resolve(root, ".dev.vars");
  const current = existsSync(path) ? readFileSync(path, "utf8") : "";
  // Linha vazia (copiada do .env.example) não vale; o BOM de alguns editores esconderia a primeira linha.
  if (/^USER_MFA_ENCRYPTION_KEY=[ \t]*\S/m.test(current.replace(/^\uFEFF/, ""))) return;
  const separator = current && !current.endsWith("\n") ? "\n" : "";
  appendFileSync(path, `${separator}USER_MFA_ENCRYPTION_KEY=${randomBytes(32).toString("base64")}\n`);
}

function cf(args) {
  const result = spawnSync(process.execPath, [cliPath, ...args, "--local"], { cwd: root, encoding: "utf8", windowsHide: true });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr.trim() || result.stdout.trim());
  return result.stdout;
}

const literal = (value) => (value === null ? "NULL" : typeof value === "number" ? String(value) : `'${String(value).replaceAll("'", "''")}'`);
const bind = ([sql, ...params]) => `${sql.replace(/\?(\d+)/g, (_, position) => literal(params[position - 1]))};`;

/** O CLI não consulta o banco local; aplica arquivos .sql. Os dados entram como um arquivo, anotado numa tabela própria. */
function run(database, statements) {
  const folder = mkdtempSync(join(tmpdir(), "seed-agente-"));
  try {
    writeFileSync(join(folder, `${Date.now()}.sql`), statements.map(bind).join("\n"));
    cf(["d1", "migrations", "apply", database, "--dir", folder, "--table", "seed_local"]);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}
const key = (name) => name.toLocaleLowerCase("pt-BR");
const day = (offset) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(Date.now() + offset * 86_400_000));

function userStatement(table, user, hash) {
  return [`INSERT INTO ${table} (id,company_id,username,username_key,role,active,password_hash,must_change_password) VALUES (?1,?2,?3,?4,?5,1,?6,0)
    ON CONFLICT(id) DO ${KEEP_ACCESS ? "NOTHING" : "UPDATE SET password_hash=excluded.password_hash"}`, user.id, COMPANY_ID, user.username, key(user.username), user.role, hash];
}

function companyStatements(hash) {
  const users = [ADMIN, ...PROMOTERS];
  return [
    ["INSERT INTO customers (id,name) VALUES (?1,?2) ON CONFLICT DO NOTHING", `legacy-${CUSTOMER_ID}`, COMPANY_NAME],
    ["INSERT INTO companies (id,name,customer_id) VALUES (?1,?2,?3) ON CONFLICT DO NOTHING", COMPANY_ID, COMPANY_NAME, `legacy-${CUSTOMER_ID}`],
    ...REGIONS.map(([id, name]) => ["INSERT INTO regions (id,company_id,name,time_zone) VALUES (?1,?2,?3,'America/Sao_Paulo') ON CONFLICT(id) DO UPDATE SET name=excluded.name", id, COMPANY_ID, name]),
    ...users.map((user) => userStatement("users", user, user === ADMIN ? hash : null)),
    ...PROMOTERS.map(({ id, region }) => ["UPDATE users SET region_id=?1 WHERE id=?2", region, id]),
    ...PROMOTERS.filter(({ transport }) => transport).map(({ id, transport }) => [`INSERT INTO promoter_transport (company_id,user_id,mode,fuel_type,km_per_liter_tenths,fuel_price_cents,fare_cents)
      VALUES (?1,?2,?3,?4,?5,?6,?7) ON CONFLICT DO NOTHING`, COMPANY_ID, id, ...transport]),
    ...PDVS.map(([name, pdvClass, latitude, longitude, region], index) => [`INSERT INTO pdvs (id,company_id,name,clifor,region_id,pdv_class,latitude,longitude,address,city,state)
      VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,'SP') ON CONFLICT(id) DO UPDATE SET address=excluded.address,city=excluded.city,state=excluded.state`, `ficticio-pdv${index + 1}`, COMPANY_ID, name, `T${index + 1}`, region, pdvClass, latitude, longitude,
      `Rua Fictícia, ${(index + 1) * 100}`, REGIONS.find(([id]) => id === region)[1]]),
    ["INSERT INTO company_agents (company_id,agent_key,enabled,daily_neuron_limit,updated_by) VALUES (?1,'route_planner',1,3000,'seed local') ON CONFLICT(company_id,agent_key) DO UPDATE SET enabled=1", COMPANY_ID],
  ];
}

function routeStatements() {
  return PROMOTERS.flatMap((promoter, person) => ROUTE_DAYS.flatMap((offset) => {
    const date = day(offset);
    const routeId = `${promoter.id}-${date}`;
    const pool = PDVS.map((pdv, index) => ({ id: `ficticio-pdv${index + 1}`, region: pdv[4] })).filter((pdv) => pdv.region === promoter.region);
    const first = (Math.abs(offset) + person * 2) % pool.length;
    const stops = Array.from({ length: STOPS_PER_ROUTE }, (_, order) => pool[(first + order) % pool.length].id);
    return [
      ["INSERT INTO routes (id,company_id,promoter_id,route_date,created_by) VALUES (?1,?2,?3,?4,?5) ON CONFLICT DO NOTHING", routeId, COMPANY_ID, promoter.id, date, ADMIN.id],
      ...stops.map((pdvId, index) => ["INSERT INTO route_stops (id,route_id,pdv_id,order_index) VALUES (?1,?2,?3,?4) ON CONFLICT DO NOTHING", `${routeId}-${index + 1}`, routeId, pdvId, index + 1]),
      [`INSERT INTO route_revisions (id,company_id,route_id,revision_number,source,stops_json,created_by)
        SELECT ?1,?2,?3,1,'created',?4,?5 WHERE NOT EXISTS (SELECT 1 FROM route_revisions WHERE route_id=?3)`, `${routeId}-rev`, COMPANY_ID, routeId, JSON.stringify(stops), ADMIN.id],
    ];
  }));
}

/** Visitas dos dias anteriores a hoje, a partir das paradas gravadas; uma em cada nove fica sem atendimento. */
function visitStatement() {
  const missed = "(CAST(substr(r.route_date,9,2) AS INTEGER)+s.order_index) % 9 = 0";
  const clock = (minutes) => `r.route_date||'T'||printf('%02d',11+s.order_index)||':${minutes}:00.000Z'`;
  return [`INSERT INTO visits (id,company_id,promoter_id,pdv_id,route_stop_id,status,started_at,completed_at,local_date,time_zone)
    SELECT 'ficticio-v-'||s.id,r.company_id,r.promoter_id,s.pdv_id,s.id,CASE WHEN ${missed} THEN 'NOT_ATTENDED' ELSE 'COMPLETED' END,
      ${clock("00")},CASE WHEN ${missed} THEN NULL ELSE ${clock("40")} END,r.route_date,'America/Sao_Paulo'
    FROM route_stops s JOIN routes r ON r.id=s.route_id WHERE r.company_id=?1 AND r.id LIKE 'ficticio-%' AND r.route_date<?2
    ON CONFLICT DO NOTHING`, COMPANY_ID, day(0)];
}

try {
  const config = readFileSync(resolve(root, "cloudflare.config.ts"), "utf8");
  const companies = JSON.parse(readFileSync(resolve(root, "db/company-databases.json"), "utf8"));
  const databases = listDatabases(config, companies, "production");
  const control = databases[0].id;
  const company = companies.production.find((item) => item.binding === BINDING).id;
  const password = Array.from({ length: 12 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  const hash = await hashPassword(password);

  ensureLoginKey();
  console.log("Criando o esquema nos bancos locais...");
  for (const database of [control, company]) cf(["d1", "migrations", "apply", database, "--dir", "db/migrations"]);
  console.log("Gravando dados fictícios...");
  run(company, companyStatements(hash));
  run(company, routeStatements());
  run(company, [visitStatement()]);
  run(control, [
    ["INSERT INTO customers (id,name) VALUES (?1,?2) ON CONFLICT DO NOTHING", CUSTOMER_ID, COMPANY_NAME],
    ["INSERT INTO companies (id,name,customer_id) VALUES (?1,?2,?3) ON CONFLICT DO NOTHING", COMPANY_ID, COMPANY_NAME, CUSTOMER_ID],
    ["UPDATE companies SET d1_binding_name=?1,d1_provisioned=1 WHERE id=?2", BINDING, COMPANY_ID],
    userStatement("auth_users", ADMIN, hash),
    // Quem perdeu o autenticador roda o script de novo e cadastra outro.
    ...(KEEP_ACCESS ? [] : ["user_second_factor", "user_recovery_codes", "login_challenges", "sessions"].map((table) => [`DELETE FROM ${table} WHERE user_id=?1`, ADMIN.id])),
  ]);
  if (KEEP_ACCESS) console.log("\nPronto. Dados completados; o acesso do Admin não mudou.");
  else {
    console.log(`\nPronto. Rode "npm run dev" e entre com:\n  nome:  ${ADMIN.username}\n  senha: ${password}\n`);
    console.log("No primeiro acesso o app pede para cadastrar um autenticador (verificação em duas etapas).");
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  console.error("\nSe foi migration em banco local antigo: renomeie a pasta .cloudflare/state (dá para voltar depois) e rode de novo.");
  process.exit(1);
}
