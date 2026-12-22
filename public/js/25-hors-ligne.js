// Téléchargement facultatif du texte du Coran et de l'audio pour l'usage hors ligne.
// Les noms de caches doivent rester identiques à ceux de sw.js.
(() => {
  const $ = (id) => document.getElementById(id);
  const DATA = 'noorhifz-data-v1', AUDIO = 'noorhifz-audio-v1';
  const textUrl = (n) => `https://api.alquran.cloud/v1/surah/${n}/editions/quran-uthmani,en.transliteration,fr.hamidullah`;
  const TAFSIR = 'https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@311a038bf532fa84566ca1bb2cdbeb210da3d5ed/tafsir/';
  let busy = false, stop = false;

  const say = (text) => { const el = $('offlineStatus'); if (el) el.textContent = text; };

  async function fetchInto(cache, url) {
    if (await cache.match(url)) return;
    for (let attempt = 0; ; attempt += 1) {
      const res = await fetch(url, { mode: 'cors' }).catch(() => null);
      if (res && res.ok) { await cache.put(url, res); return; }
      if (attempt >= 2) throw new Error(res ? `réponse ${res.status}` : 'serveur inaccessible');
      await new Promise((resolve) => setTimeout(resolve, 1500 * (attempt + 1)));
    }
  }
  async function download(cacheName, urls, label) {
    if (busy) return;
    if (!('caches' in window)) { say('Ce navigateur ne permet pas le stockage hors ligne.'); return; }
    busy = true; stop = false;
    $('offlineStop').hidden = false;
    let done = 0;
    try {
      navigator.storage?.persist?.().catch(() => {});
      const cache = await caches.open(cacheName);
      for (const url of urls) {
        if (stop) break;
        await fetchInto(cache, url);
        done += 1;
        say(`${label} : ${done} / ${urls.length}`);
      }
      say(stop ? `Arrêté à ${done} / ${urls.length}. Relancez pour reprendre.` : `${label} : disponible hors ligne.`);
    } catch (error) {
      say(error.name === 'QuotaExceededError'
        ? `Espace insuffisant sur l’appareil (${done} / ${urls.length}).`
        : `Interrompu à ${done} / ${urls.length} (${error.message}). Relancez pour reprendre.`);
    } finally { busy = false; $('offlineStop').hidden = true; }
  }

  window.NHOffline = {
    text() {
      const urls = SURAHS_META.map((m) => textUrl(m[0]));
      const tafsir = state.tafsirSource === 'ar-tafsir-al-tabari' ? 'ar-tafsir-al-tabari' : 'ar-tafsir-ibn-kathir';
      urls.push(...SURAHS_META.map((m) => `${TAFSIR}${tafsir}/${m[0]}.json`));
      download(DATA, urls, 'Texte, traduction et tafsir');
    },
    audio() {
      const s = state.currentSurah, meta = SURAHS_META[s - 1];
      const urls = isFullSurahReciter()
        ? [buildVerseAudioUrl(s, 1, state.reciter)]
        : Array.from({ length: Number(meta[4]) }, (_, i) => buildVerseAudioUrl(s, i + 1, state.reciter));
      download(AUDIO, urls, `Audio ${meta[1]}`);
    },
    stop() { stop = true; },
    async clearAudio() {
      if (busy || !('caches' in window)) return;
      await caches.delete(AUDIO);
      say('Audio téléchargé effacé.');
    },
  };
})();
