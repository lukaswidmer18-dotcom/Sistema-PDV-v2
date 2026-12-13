// PROTOTIPO DESCARTAVEL (ticket 17). Service Worker: shell em cache, Background Sync (teste 4), Web Push (teste 8).
importScripts('/js/versao.js', '/js/comum.js');

const CACHE = `shell-${self.VERSAO}`;
const SHELL = [
  '/', '/index.html', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png', '/apple-touch-icon.png', '/primor-tecla.svg',
  '/js/versao.js', '/js/comum.js', '/js/foto.js', '/js/t1-posicao.js', '/js/t2-camera.js', '/js/t3-fila.js',
  '/js/t6-chave.js', '/js/t7-latencia.js', '/js/t8-push.js', '/js/t10-importar.js', '/js/app.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => P.logar('sw', 'install', { versao: self.VERSAO })));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
      await self.clients.claim();
      await P.logar('sw', 'activate', { versao: self.VERSAO });
    })(),
  );
});

self.addEventListener('message', (e) => {
  if (e.data === 'SKIP_WAITING') self.skipWaiting();
  if (e.data === 'VERSAO') e.source.postMessage({ versao: self.VERSAO });
});

// Cache primeiro para o shell: a versao da pagina fica presa a versao do SW (como no app real).
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((c) => c || fetch(e.request)));
});

// ---- teste 4: Background Sync ----
async function enviarFila(ultimaChance) {
  const inicio = Date.now();
  const itens = await P.todos('fila');
  await P.logar('sync', 'inicio', { itens: itens.length, ultimaChance });
  const nome = await P.nomeAparelho();
  let enviados = 0;
  for (const it of itens) {
    const r = await fetch('/api/foto', {
      method: 'POST',
      headers: { 'x-aparelho': nome, 'x-origem': 'sw-sync', 'x-foto-id': it.id, 'content-type': 'image/jpeg' },
      body: it.blob,
    });
    if (!r.ok) {
      await P.logar('sync', 'falha', { id: it.id, status: r.status, enviados });
      throw new Error(`falha ${r.status}`); // o navegador agenda nova tentativa
    }
    await P.apagar('fila', it.id);
    enviados++;
  }
  await P.logar('sync', 'fim', { enviados, ms: Date.now() - inicio });
}
self.addEventListener('sync', (e) => {
  if (e.tag === 'enviar-fila') e.waitUntil(enviarFila(e.lastChance));
});

// ---- teste 8: Web Push ----
self.addEventListener('push', (e) => {
  const recebidoEm = Date.now();
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { titulo: 'Aviso sem corpo legivel', corpo: '' }; }
  e.waitUntil(
    (async () => {
      const abertas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      await P.logar('push', 'recebido', { enviadoEm: d.enviadoEm ?? null, recebidoEm, atrasoMs: d.enviadoEm ? recebidoEm - d.enviadoEm : null, urgencia: d.urgencia ?? null, janelasAbertas: abertas.length });
      await self.registration.showNotification(d.titulo || 'Aviso de teste', { body: d.corpo || '', tag: `teste-${d.enviadoEm || recebidoEm}`, data: d });
    })(),
  );
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.openWindow('/'));
});
