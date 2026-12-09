// PROTOTIPO DESCARTAVEL (ticket 17). Nao e produto, nao vai para main.
// Worker unico: estaticos (binding ASSETS) + API de teste atras de /api.
import { buildPushPayload } from '@block65/webcrypto-web-push';
import { scrypt } from 'node:crypto';

const json = (dados, status = 200) =>
  new Response(JSON.stringify(dados), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

const agora = () => new Date().toISOString();
const aparelho = (req) => req.headers.get('x-aparelho') || 'desconhecido';

// Mede um trecho no servidor. Em Workers o relogio so avanca com I/O, entao isto vale para D1/R2, nao para CPU.
async function medir(fn) {
  const t0 = Date.now();
  const resultado = await fn();
  return { ms: Date.now() - t0, resultado };
}

function infoCf(req) {
  const cf = req.cf || {};
  return { colo: cf.colo ?? null, pais: cf.country ?? null, regiao: cf.region ?? null, cidade: cf.city ?? null, rede: cf.asOrganization ?? null, http: cf.httpProtocol ?? null };
}

// ---------- rotas ----------
async function saude(req, env) {
  const d1 = await medir(() => env.DB.prepare('SELECT 1 AS ok').run());
  return json({ ok: true, em: agora(), cf: infoCf(req), d1_ms: d1.ms, d1_meta: d1.resultado.meta });
}

async function lerSessao(req, env) {
  const t = await medir(() => env.DB.prepare('SELECT usuario FROM sessoes WHERE id = ?').bind('sessao-de-teste').first());
  return json({ usuario: t.resultado?.usuario ?? null, d1_ms: t.ms });
}

async function gravarVisita(req, env) {
  const corpo = await req.json();
  const id = corpo.id || crypto.randomUUID();
  const t = await medir(() =>
    env.DB.prepare('INSERT INTO visitas (id, criado_em, aparelho, pdv, nota) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET nota = excluded.nota')
      .bind(id, agora(), aparelho(req), corpo.pdv ?? 'PDV-TESTE', corpo.nota ?? 90).run());
  return json({ id, d1_ms: t.ms, meta: t.resultado.meta });
}

async function receberFoto(req, env) {
  const origem = req.headers.get('x-origem') || 'manual';
  const idFoto = req.headers.get('x-foto-id') || crypto.randomUUID();
  const t = await medir(async () => {
    const buf = await req.arrayBuffer();
    const chave = `${aparelho(req)}/${idFoto}.jpg`;
    await env.FOTOS.put(chave, buf, { httpMetadata: { contentType: 'image/jpeg' } });
    await env.DB.prepare('INSERT OR REPLACE INTO fotos (chave, criado_em, aparelho, bytes, origem) VALUES (?, ?, ?, ?, ?)')
      .bind(chave, agora(), aparelho(req), buf.byteLength, origem).run();
    return { chave, bytes: buf.byteLength };
  });
  return json({ ...t.resultado, r2_e_d1_ms: t.ms });
}

async function salvarMedicao(req, env) {
  const corpo = await req.json();
  await env.DB.prepare('INSERT INTO medicoes (criado_em, aparelho, rede, cidade, json) VALUES (?, ?, ?, ?, ?)')
    .bind(agora(), aparelho(req), corpo.rede ?? null, corpo.cidade ?? null, JSON.stringify(corpo)).run();
  return json({ ok: true });
}

async function listarMedicoes(req, env) {
  const { results } = await env.DB.prepare('SELECT * FROM medicoes ORDER BY id DESC LIMIT 100').all();
  return json(results.map((l) => ({ ...l, json: JSON.parse(l.json) })));
}

async function listarFotos(req, env) {
  const { results } = await env.DB.prepare('SELECT origem, COUNT(*) AS n, SUM(bytes) AS bytes, MIN(criado_em) AS primeira, MAX(criado_em) AS ultima FROM fotos WHERE aparelho = ? GROUP BY origem').bind(aparelho(req)).all();
  return json(results);
}

// Auth (ticket 24): custo do scrypt N=2^15, r=8, p=3. O tempo de CPU real aparece no painel/`wrangler tail`.
function scryptP(senha, sal, n, r, p) {
  return new Promise((ok, erro) =>
    scrypt(senha, sal, 32, { N: n, r, p, maxmem: 256 * 1024 * 1024 }, (e, k) => (e ? erro(e) : ok(k))));
}
async function hash(req) {
  const url = new URL(req.url);
  const n = Number(url.searchParams.get('n') || 32768);
  const r = Number(url.searchParams.get('r') || 8);
  const p = Number(url.searchParams.get('p') || 3);
  const t0 = Date.now();
  try {
    await scryptP('senha-de-teste', 'sal-de-teste-0123456789', n, r, p);
    return json({ ok: true, n, r, p, relogio_ms: Date.now() - t0, nota: 'CPU real: ver observabilidade do Worker' });
  } catch (e) {
    return json({ ok: false, n, r, p, erro: String(e && e.message || e), relogio_ms: Date.now() - t0 }, 500);
  }
}

// ---------- teste 10: importacao em pedacos ----------
async function importar(req, env) {
  const { lote, linhas } = await req.json();
  if (!lote || !Array.isArray(linhas)) return json({ erro: 'lote e linhas sao obrigatorios' }, 400);
  const sql = 'INSERT INTO pdv_teste (codigo, nome, cidade, rede, lote) VALUES (?, ?, ?, ?, ?) ON CONFLICT(codigo) DO UPDATE SET nome = excluded.nome, cidade = excluded.cidade, rede = excluded.rede, lote = excluded.lote';
  const t = await medir(async () => {
    const stmts = linhas.map((l) => env.DB.prepare(sql).bind(l.codigo, l.nome, l.cidade, l.rede, lote));
    return env.DB.batch(stmts);
  }).catch((e) => ({ erro: String(e && e.message || e) }));
  if (t.erro) return json({ ok: false, instrucoes: linhas.length, erro: t.erro }, 500);
  const escritas = t.resultado.reduce((s, r) => s + (r.meta?.rows_written ?? 0), 0);
  return json({ ok: true, instrucoes: linhas.length, ms: t.ms, rows_written: escritas, rows_written_por_linha: +(escritas / Math.max(1, linhas.length)).toFixed(2) });
}

async function apagarLote(req, env) {
  const lote = new URL(req.url).searchParams.get('lote');
  const t = await medir(() => env.DB.prepare('DELETE FROM pdv_teste WHERE lote = ?').bind(lote).run());
  return json({ ok: true, ms: t.ms, rows_written: t.resultado.meta.rows_written, changes: t.resultado.meta.changes });
}

async function contarPdv(req, env) {
  const r = await env.DB.prepare('SELECT COUNT(*) AS n FROM pdv_teste').first();
  return json(r);
}

// Teste 10(b): maior numero de instrucoes aceitas por batch(). Chamar com n crescente.
async function tamanhoBatch(req, env) {
  const n = Number(new URL(req.url).searchParams.get('n') || 100);
  const t = await medir(async () => {
    const stmts = Array.from({ length: n }, (_, i) => env.DB.prepare('SELECT ? AS i').bind(i));
    return env.DB.batch(stmts);
  }).catch((e) => ({ erro: String(e && e.message || e) }));
  return json(t.erro ? { ok: false, n, erro: t.erro } : { ok: true, n, ms: t.ms }, t.erro ? 500 : 200);
}

// ---------- teste 8: Web Push ----------
function vapid(env) {
  return { subject: env.VAPID_SUBJECT, publicKey: env.VAPID_PUBLIC, privateKey: env.VAPID_PRIVATE };
}
async function inscrever(req, env) {
  const sub = await req.json();
  await env.DB.prepare('INSERT OR REPLACE INTO push_inscricoes (endpoint, json, criado_em, aparelho) VALUES (?, ?, ?, ?)')
    .bind(sub.endpoint, JSON.stringify(sub), agora(), aparelho(req)).run();
  return json({ ok: true });
}
async function removerInscricao(req, env) {
  const { endpoint } = await req.json();
  await env.DB.prepare('DELETE FROM push_inscricoes WHERE endpoint = ?').bind(endpoint).run();
  return json({ ok: true });
}
// Dispara um aviso para os aparelhos inscritos. Protegido por token (query ?token=...).
// ?urgencia=high|normal|low  ?aparelho=<nome>  ?quebrar=1 (corrompe a cifra de proposito, teste 8d)
async function enviarPush(req, env) {
  const url = new URL(req.url);
  if (!env.TOKEN_TESTE || url.searchParams.get('token') !== env.TOKEN_TESTE) return json({ erro: 'token' }, 401);
  const urgencia = url.searchParams.get('urgencia') || 'normal';
  const alvo = url.searchParams.get('aparelho');
  const quebrar = url.searchParams.get('quebrar') === '1';
  const { results } = alvo
    ? await env.DB.prepare('SELECT * FROM push_inscricoes WHERE aparelho = ?').bind(alvo).all()
    : await env.DB.prepare('SELECT * FROM push_inscricoes').all();
  const saidas = [];
  for (const linha of results) {
    const sub = JSON.parse(linha.json);
    const mensagem = { data: { titulo: 'Aviso de teste', corpo: `Urgencia ${urgencia}`, enviadoEm: Date.now(), urgencia }, options: { ttl: 3600, urgency: urgencia } };
    const payload = await buildPushPayload(mensagem, sub, vapid(env));
    if (quebrar && payload.body instanceof Uint8Array) payload.body[payload.body.length - 1] ^= 0xff;
    const t0 = Date.now();
    const r = await fetch(sub.endpoint, payload);
    saidas.push({ aparelho: linha.aparelho, status: r.status, ms: Date.now() - t0, endpoint: new URL(sub.endpoint).host });
    if (r.status === 404 || r.status === 410) await env.DB.prepare('DELETE FROM push_inscricoes WHERE endpoint = ?').bind(sub.endpoint).run();
  }
  return json({ enviados: saidas.length, saidas });
}

// ---------- roteador ----------
const ROTAS = {
  'GET /api/saude': saude,
  'GET /api/sessao': lerSessao,
  'POST /api/visita': gravarVisita,
  'POST /api/foto': receberFoto,
  'GET /api/fotos': listarFotos,
  'POST /api/medicoes': salvarMedicao,
  'GET /api/medicoes': listarMedicoes,
  'POST /api/hash': hash,
  'POST /api/importar': importar,
  'POST /api/importar/apagar': apagarLote,
  'GET /api/importar/contar': contarPdv,
  'GET /api/batch': tamanhoBatch,
  'POST /api/push/inscrever': inscrever,
  'POST /api/push/remover': removerInscricao,
  'GET /api/push/enviar': enviarPush,
};

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === '/api/vapid') return json({ publicKey: env.VAPID_PUBLIC ?? null });
    const rota = ROTAS[`${req.method} ${url.pathname}`];
    if (!rota) return url.pathname.startsWith('/api/') ? json({ erro: 'rota' }, 404) : env.ASSETS.fetch(req);
    try {
      return await rota(req, env);
    } catch (e) {
      return json({ erro: String(e && e.message || e) }, 500);
    }
  },
};
