// Service Worker do Verbo
// O vite-plugin-pwa injeta os arquivos do build em self.__WB_MANIFEST.
// O IndexedDB guarda sermões e fila offline: nunca apagar esses dados aqui.
// Respostas autenticadas do Supabase não são armazenadas pelo Service Worker.

const CACHE_NAME = 'verbo-app-shell-v4';
const CACHE_PREFIX = 'verbo-app-shell-';
const PRECACHE_ENTRIES = self.__WB_MANIFEST || [];
const PRECACHE_URLS = [...new Set(PRECACHE_ENTRIES
  .map((entry) => typeof entry === 'string' ? entry : entry.url)
  .filter(Boolean)
  .map((url) => new URL(url, self.location.origin).href))];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // Instala a versão nova somente se TODO o app shell estiver disponível.
    // Se algum asset falhar, a instalação é abortada e a versão anterior continua ativa.
    try {
      await cache.addAll(PRECACHE_URLS);
    } catch (error) {
      await caches.delete(CACHE_NAME);
      console.error('[PWA] Pré-cache incompleto; mantendo a versão anterior:', error);
      throw error;
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const cacheNames = await caches.keys();
    await Promise.all(cacheNames
      .filter((cacheName) => cacheName.startsWith(CACHE_PREFIX) && cacheName !== CACHE_NAME)
      .map((cacheName) => caches.delete(cacheName)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // Não intercepta APIs externas (incluindo Supabase).
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(async () => {
        const cache = await caches.open(CACHE_NAME);
        return (await cache.match('/index.html')) || Response.error();
      })
    );
    return;
  }

  const isStaticAsset = /\.(?:js|css|ico|svg|png|jpe?g|webp|woff2|webmanifest)$/i.test(url.pathname);
  if (!isStaticAsset) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request);
    if (cached) return cached;

    const response = await fetch(request);
    if (response.ok) await cache.put(request, response.clone());
    return response;
  })());
});

// Push Notifications
self.addEventListener('push', (event) => {
  let data = {};

  if (event.data) {
    try {
      data = event.data.json();
    } catch {
      data = { title: 'Verbo', body: event.data.text() };
    }
  }

  const options = {
    body: data.body || 'Novo conteúdo disponível no seu devocional!',
    icon: '/logo.webp',
    badge: '/logo.webp',
    data: { url: data.url || '/' },
  };

  event.waitUntil(
    self.registration.showNotification(data.title || 'Verbo', options)
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    clients.openWindow(event.notification.data?.url || '/')
  );
});
