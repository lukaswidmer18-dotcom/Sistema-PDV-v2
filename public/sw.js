// Service worker conservador do Primor.
// Objetivo: o app abrir sem rede (casca + bundles + ícones). Nunca guarda /api: dados vêm só da rede ou do pacote local do app.
// Troque SHELL_VERSION ao mudar a estratégia; os bundles em /assets/ têm hash no nome e entram sozinhos no cache.
const SHELL_VERSION = "primor-shell-v1";
const ASSET_CACHE = "primor-assets-v1";
const MAX_ASSET_ENTRIES = 60;
const SHELL_URLS = ["/", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png", "/icons/apple-touch-icon.png", "/icons/primor-tecla.svg", "/icons/primor-icone.svg"];
const KNOWN_CACHES = [SHELL_VERSION, ASSET_CACHE];

self.addEventListener("install", (event) => {
  event.waitUntil(precacheShell().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => !KNOWN_CACHES.includes(name)).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname === "/api" || url.pathname.startsWith("/api/")) return; // nunca interceptar nem guardar a API
  if (url.pathname === "/sw.js") return;

  if (request.mode === "navigate") {
    event.respondWith(navigationResponse(request));
    return;
  }
  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(cacheFirst(request));
    return;
  }
  if (url.pathname.startsWith("/icons/") || url.pathname === "/manifest.webmanifest") {
    event.respondWith(staleWhileRevalidate(request));
  }
});

async function precacheShell() {
  const cache = await caches.open(SHELL_VERSION);
  await Promise.all(SHELL_URLS.map((url) => cache.add(new Request(url, { cache: "reload" })).catch(() => undefined)));
  // Os bundles têm hash no nome: descobrimos quais pelo index.html atual para o app abrir offline já na primeira visita.
  const page = await cache.match("/");
  if (!page) return;
  const html = await page.clone().text();
  const assets = Array.from(new Set(Array.from(html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g), (match) => match[1])));
  const assetCache = await caches.open(ASSET_CACHE);
  await Promise.all(assets.map((url) => assetCache.add(new Request(url, { cache: "reload" })).catch(() => undefined)));
}

async function navigationResponse(request) {
  try {
    const fresh = await fetch(request);
    if (fresh.ok && fresh.headers.get("content-type")?.includes("text/html")) {
      const cache = await caches.open(SHELL_VERSION);
      await cache.put("/", fresh.clone());
    }
    return fresh;
  } catch {
    const cache = await caches.open(SHELL_VERSION);
    const cached = await cache.match("/");
    if (cached) return cached;
    return new Response("Sem conexão e o app ainda não foi guardado neste aparelho. Abra o Primor com internet uma vez.", {
      status: 503,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(ASSET_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  // O SPA devolve index.html para caminhos desconhecidos: só guardar o que realmente é um arquivo estático.
  if (response.ok && !response.headers.get("content-type")?.includes("text/html")) {
    await cache.put(request, response.clone());
    await trimAssetCache(cache);
  }
  return response;
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(SHELL_VERSION);
  const cached = await cache.match(request);
  const refresh = fetch(request)
    .then(async (response) => {
      if (response.ok) await cache.put(request, response.clone());
      return response;
    })
    .catch(() => undefined);
  if (cached) return cached;
  const response = await refresh;
  return response ?? new Response("", { status: 504 });
}

async function trimAssetCache(cache) {
  const keys = await cache.keys();
  const excess = keys.length - MAX_ASSET_ENTRIES;
  if (excess > 0) await Promise.all(keys.slice(0, excess).map((key) => cache.delete(key)));
}
