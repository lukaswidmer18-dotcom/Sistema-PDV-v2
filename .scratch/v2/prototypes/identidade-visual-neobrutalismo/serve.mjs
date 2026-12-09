// PROTÓTIPO DESCARTÁVEL. Servidor estático local, sem dependências.
// Serve só `design/` (tokens, componentes, fontes, marca) e esta pasta.
// Uso: node .scratch/v2/prototypes/identidade-visual-neobrutalismo/serve.mjs [porta]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = fileURLToPath(new URL('../../../../', import.meta.url)); // raiz do repositório
const PASTA = '.scratch/v2/prototypes/identidade-visual-neobrutalismo/';
const PORTA = Number(process.argv[2] || 4175);
const PERMITIDOS = ['design', '.scratch/v2/prototypes/identidade-visual-neobrutalismo'].map((p) => normalize(join(RAIZ, p)));

const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
};

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/') {
    // mantém a query (?v=neo&tema=escuro&fonte=geist&solo=rota), senão o link direto perde os parâmetros
    res.writeHead(302, { location: `/${PASTA}index.html${url.search}` }).end();
    return;
  }
  const full = normalize(join(RAIZ, decodeURIComponent(url.pathname.slice(1))));
  if (!PERMITIDOS.some((p) => full.startsWith(p + '\\') || full.startsWith(p + '/'))) {
    res.writeHead(403).end('fora da lista permitida');
    return;
  }
  try {
    const corpo = await readFile(full);
    res.writeHead(200, { 'content-type': TIPOS[extname(full)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(corpo);
  } catch {
    res.writeHead(404).end('não encontrado');
  }
}).listen(PORTA, '127.0.0.1', () => {
  console.log(`Teste neobrutalismo em http://localhost:${PORTA}`);
});
