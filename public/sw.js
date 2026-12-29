// Service worker NoorHifz : installation + lecture hors ligne du texte déjà consulté.
// Ne met JAMAIS en cache : l'API du site (/api/) ni les appels à Google Gemini.
// L'audio n'est gardé que si l'utilisateur le télécharge lui-même.
const VERSION = 'noorhifz-v67';
// Ces deux caches survivent aux mises à jour (mêmes noms dans js/25-hors-ligne.js).
const DATA_CACHE = 'noorhifz-data-v1';
const AUDIO_CACHE = 'noorhifz-audio-v1';
const DATA_HOSTS = ['api.alquran.cloud', 'cdn.mushafjs.com'];
const AUDIO_HOSTS = ['everyayah.com', 'cdn.mp3quran.net'];
const SHELL_CACHE = `${VERSION}-shell`;
const RUNTIME_CACHE = `${VERSION}-runtime`;
const SHELL_FILES = ['/', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png',
  '/modules.js', '/asr-worker.js', '/mic-worklet.js', '/css/fonts.css', '/css/theme.css', '/css/finitions.css', '/css/refonte.css', '/fonts/amiri-arabic-400-normal.woff2', '/fonts/amiri-arabic-700-normal.woff2', '/fonts/amiri-latin-400-normal.woff2', '/fonts/amiri-latin-700-normal.woff2', '/fonts/amiri-quran-arabic-400-normal.woff2', '/fonts/inter-latin-400-normal.woff2', '/fonts/inter-latin-500-normal.woff2', '/fonts/inter-latin-600-normal.woff2', '/fonts/inter-latin-700-normal.woff2', '/fonts/inter-latin-800-normal.woff2', '/css/base.css', '/css/lecture.css', '/css/tailwind.css', '/js/01-donnees.js', '/js/02-etat.js', '/js/03-livres-hifz.js', '/js/04-compte-sync-admin.js', '/js/05-lecteur.js', '/js/06-audio.js', '/js/07-suivi-vocal.js', '/js/08-mode-precis.js', '/js/09-correction-gemini.js', '/js/10-quiz-kutub.js', '/js/11-interface.js', '/js/12-pwa-demarrage.js', '/js/13-affichage.js', '/js/14-mushaf.js', '/js/23-langue.js', '/js/sync-core.js', '/js/15-synchro.js', '/js/16-espaces.js', '/js/17-mode-strict.js', '/js/18-frequentation.js', '/js/recite-core.js', '/js/audio-core.js', '/js/19-correction-mots.js', '/js/20-tashkeel.js', '/js/tajweed-core.js', '/js/21-tajweed.js', '/js/hifz-core.js', '/js/22-revision.js', '/tajweed-worker.js', '/js/library.js', '/js/quiz-core.js', '/js/23-quiz.js', '/js/24-defis.js', '/js/25-hors-ligne.js', '/confidentialite', '/mentions-legales', '/icons/maskable-192.png'];
// Ressources externes utilisées par la page et sans risque à garder : texte du Coran, traductions, tafsir, polices.
const RUNTIME_HOSTS = ['cdn.jsdelivr.net'];
const MAX_RUNTIME_ENTRIES = 700;

self.addEventListener('install', (event) => {
  // « reload » : ne jamais installer une version avec des fichiers restés dans le cache HTTP.
  event.waitUntil(caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_FILES.map((url) => new Request(url, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then(async (keys) => {
        // Le texte déjà consulté par l'ancienne version est repris avant d'effacer son cache.
        const data = await caches.open(DATA_CACHE);
        for (const key of keys.filter((k) => /^noorhifz-v\d+-runtime$/.test(k) && !k.startsWith(VERSION))) {
          const old = await caches.open(key);
          for (const request of await old.keys()) {
            if (isData(new URL(request.url))) await data.put(request, await old.match(request)).catch(() => {});
          }
        }
        await Promise.all(keys.filter((k) => k.startsWith('noorhifz-') && !k.startsWith(VERSION) && k !== DATA_CACHE && k !== AUDIO_CACHE).map((k) => caches.delete(k)));
      })
      .then(() => self.clients.claim())
  );
});

// Texte, traductions, tafsir figé et pages du Mushaf.
function isData(url) {
  return DATA_HOSTS.includes(url.hostname) || url.pathname.includes('/spa5k/tafsir_api');
}

// Le texte du Coran et le tafsir (révision figée) ne changent pas : la copie locale suffit.
async function dataFirst(request) {
  const cache = await caches.open(DATA_CACHE);
  const url = new URL(request.url);
  if (url.hostname === 'cdn.mushafjs.com') return staleWhileRevalidate(request, DATA_CACHE, false);
  const cached = await cache.match(request);
  if (cached) return cached;
  // « /surah/N/quran-uthmani » se déduit de la réponse complète déjà téléchargée.
  const single = url.pathname.match(/^\/v1\/surah\/(\d+)\/quran-uthmani$/);
  if (single) {
    const full = await cache.match(`https://api.alquran.cloud/v1/surah/${single[1]}/editions/quran-uthmani,en.transliteration,fr.hamidullah`);
    if (full) {
      const body = await full.json();
      return new Response(JSON.stringify({ ...body, data: body.data[0] }), { headers: { 'content-type': 'application/json' } });
    }
  }
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(request, response.clone()).catch(() => {});
    return response;
  } catch (_) { return Response.error(); }
}

// Audio téléchargé : servi depuis l'appareil, y compris les lectures partielles (Range).
async function audioFromCache(request) {
  const cached = await (await caches.open(AUDIO_CACHE)).match(request.url);
  if (!cached) return fetch(request);
  const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get('range') || '');
  if (!range) return cached;
  const blob = await cached.blob();
  const start = Number(range[1]);
  const end = range[2] ? Math.min(Number(range[2]), blob.size - 1) : blob.size - 1;
  if (start >= blob.size || end < start) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${blob.size}` } });
  return new Response(blob.slice(start, end + 1), {
    status: 206,
    headers: { 'content-type': cached.headers.get('content-type') || 'audio/mpeg', 'content-range': `bytes ${start}-${end}/${blob.size}`, 'content-length': String(end - start + 1), 'accept-ranges': 'bytes' },
  });
}

async function trim(cache) {
  const keys = await cache.keys();
  if (keys.length > MAX_RUNTIME_ENTRIES) await Promise.all(keys.slice(0, keys.length - MAX_RUNTIME_ENTRIES).map((k) => cache.delete(k)));
}

async function staleWhileRevalidate(request, cacheName, limited = cacheName === RUNTIME_CACHE) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then((response) => {
      if (response && (response.ok || response.type === 'opaque')) { cache.put(request, response.clone()).then(() => (limited ? trim(cache) : null)).catch(() => {}); }
      return response;
    })
    .catch(() => null);
  return cached || (await network) || Response.error();
}

// Scripts et styles : réseau d'abord, pour ne jamais mélanger deux versions de l'application.
async function networkFirst(request) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(request, response.clone()).catch(() => {});
    return response;
  } catch (_) { return (await cache.match(request)) || Response.error(); }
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
      else if (/^\/(confidentialite|mentions-legales)$/.test(url.pathname)) {
        event.respondWith(fetch(request).catch(async () => (await caches.match(url.pathname)) || Response.error()));
      }
      return;
    }
    event.respondWith(/\.(js|css)$/.test(url.pathname) ? networkFirst(request) : staleWhileRevalidate(request, SHELL_CACHE));
    return;
  }
  if (AUDIO_HOSTS.includes(url.hostname)) { event.respondWith(audioFromCache(request)); return; }
  if (isData(url)) { event.respondWith(dataFirst(request)); return; }
  // Laisse passer directement les bibliothèques IA (Transformers.js / ONNX Runtime) pour éviter tout blocage CORS/redirection dans les Workers.
  if (RUNTIME_HOSTS.includes(url.hostname)) {
    if (/\/(?:@huggingface\/transformers|onnxruntime-web)/.test(url.pathname)) return;
    event.respondWith(staleWhileRevalidate(request, RUNTIME_CACHE));
  }
});
