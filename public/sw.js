// Service worker NoorHifz : installation + lecture hors ligne du texte déjà consulté.
// Ne met JAMAIS en cache : l'API du site (/api/), l'audio des récitateurs, ni les appels à Google Gemini.
const VERSION = 'noorhifz-v13';
const SHELL_CACHE = `${VERSION}-shell`;
const RUNTIME_CACHE = `${VERSION}-runtime`;
const SHELL_FILES = ['/', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png'];
// Ressources externes utilisées par la page et sans risque à garder : texte du Coran, traductions, tafsir, polices, Tailwind.
const RUNTIME_HOSTS = ['cdn.mushafjs.com', 'fonts.googleapis.com', 'fonts.gstatic.com', 'cdn.tailwindcss.com', 'cdn.jsdelivr.net', 'api.alquran.cloud'];
const MAX_RUNTIME_ENTRIES = 700;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function trim(cache) {
  const keys = await cache.keys();
  if (keys.length > MAX_RUNTIME_ENTRIES) await Promise.all(keys.slice(0, keys.length - MAX_RUNTIME_ENTRIES).map((k) => cache.delete(k)));
}

async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then((response) => {
      if (response && (response.ok || response.type === 'opaque')) { cache.put(request, response.clone()).then(() => trim(cache)).catch(() => {}); }
      return response;
    })
    .catch(() => null);
  return cached || (await network) || Response.error();
}

async function networkFirstNavigation(request) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const response = await Promise.race([fetch(request), new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 5000))]);
    if (response && response.ok && response.type === 'basic') cache.put('/', response.clone()).catch(() => {});
    return response;
  } catch (_) {
    return (await cache.match('/')) || Response.error();
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (url.origin === self.location.origin) {
    if (url.pathname.startsWith('/api/') || url.pathname === '/sw.js') return;
    if (request.mode === 'navigate') {
      // Les pages légales sont servies par le réseau ; seule la page principale est gardée pour le hors ligne.
      if (url.pathname === '/' || url.pathname === '/index.html') { event.respondWith(networkFirstNavigation(request)); }
      return;
    }
    event.respondWith(staleWhileRevalidate(request, SHELL_CACHE));
    return;
  }
  if (RUNTIME_HOSTS.includes(url.hostname)) event.respondWith(staleWhileRevalidate(request, RUNTIME_CACHE));
});
