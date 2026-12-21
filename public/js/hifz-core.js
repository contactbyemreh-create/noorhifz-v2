// Cœur du Hifz : masquage des mots, répétition espacée, progression par sourate et par Juz.
// Fonctions pures (ni DOM ni stockage) : testées dans tests/hifz.test.mjs.
(() => {
  // Premier verset de chaque Juz (Mushaf de Médine). Vérifié par test : somme = 6 236 versets
  // et Juz de départ de chaque sourate identique à la colonne « juz » de SURAHS_META.
  const JUZ_START = [[1, 1], [2, 142], [2, 253], [3, 93], [4, 24], [4, 148], [5, 82], [6, 111], [7, 88], [8, 41],
    [9, 93], [11, 6], [12, 53], [15, 1], [17, 1], [18, 75], [21, 1], [23, 1], [25, 21], [27, 56],
    [29, 46], [33, 31], [36, 28], [39, 32], [41, 47], [46, 1], [51, 31], [58, 1], [67, 1], [78, 1]];

  const MASK_MODES = [
    ['none', 'Aucun (lecture)'],
    ['verses', 'Tout masqué (comme Tarteel)'],
    ['first-word', 'Seulement le 1er mot'],
    ['words-even', '1 mot sur 2'],
    ['third', 'Un tiers des mots (au hasard)'],
    ['one-word', 'Un seul mot (au hasard)'],
    ['last-word', 'Dernier mot caché'],
    ['half', 'Seconde moitié cachée'],
    ['pick', 'Je choisis les mots (toucher)'],
  ];

  // ---------- Masquage ----------
  function hash(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i += 1) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return h >>> 0;
  }
  function rng(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  // Tableau de n booléens : true = mot caché. `seed` (texte du verset) rend le « hasard » stable d'un affichage à l'autre.
  function maskPlan(mode, n, seed = '') {
    const out = new Array(Math.max(0, n)).fill(false);
    if (!n) return out;
    switch (mode) {
      case 'verses': return out.fill(true);
      case 'first-word': for (let i = 1; i < n; i += 1) out[i] = true; return out;
      case 'words-even': for (let i = 1; i < n; i += 2) out[i] = true; return out;
      case 'last-word': out[n - 1] = true; return out;
      case 'half': for (let i = Math.floor(n / 2); i < n; i += 1) out[i] = true; return out;
      case 'one-word': out[hash(seed) % n] = true; return out;
      case 'third': {
        const idx = [...out.keys()], rand = rng(hash(seed));
        for (let i = idx.length - 1; i > 0; i -= 1) { const j = Math.floor(rand() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
        idx.slice(0, Math.max(1, Math.round(n / 3))).forEach((i) => { out[i] = true; });
        return out;
      }
      default: return out; // « none », « pick » (les mots se masquent au toucher) et tout mode inconnu
    }
  }

  // ---------- Dates (jours locaux, « AAAA-MM-JJ ») ----------
  const pad = (n) => String(n).padStart(2, '0');
  const isoDay = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const utc = (day) => { const [y, m, d] = day.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  function addDays(day, n) { const t = new Date(utc(day) + n * 864e5); return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`; }
  const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);

  // ---------- Juz ----------
  const cmp = (s1, a1, s2, a2) => s1 - s2 || a1 - a2;
  function juzOf(s, a) {
    let j = 0;
    for (let i = 0; i < JUZ_START.length; i += 1) if (cmp(JUZ_START[i][0], JUZ_START[i][1], s, a) <= 0) j = i + 1;
    return j;
  }
  let juzCache = null;
  function juzTotals(counts) {
    if (juzCache && juzCache.counts === counts) return juzCache.totals;
    const totals = new Array(30).fill(0);
    counts.forEach((n, i) => { for (let a = 1; a <= n; a += 1) totals[juzOf(i + 1, a) - 1] += 1; });
    juzCache = { counts, totals };
    return totals;
  }

  // ---------- Répétition espacée ----------
  // Boîtes 0 à 7. Jours avant la prochaine révision quand la boîte est atteinte :
  const GAPS = [0, 1, 3, 7, 14, 30, 60, 120];
  const MAX_BOX = GAPS.length - 1;
  // « Maîtrisé » = au moins 5 révisions réussies à des jours différents (écart d'au moins 30 jours atteint).
  // Une seule récitation, ou plusieurs le même jour, ne suffisent jamais.
  const MASTER_BOX = 5;
  const keyParts = (k) => k.split(':').map(Number);
  const cmpKey = (x, y) => { const [s1, a1] = keyParts(x), [s2, a2] = keyParts(y); return cmp(s1, a1, s2, a2); };

  // Carte d'un verset : b boîte, d prochaine révision, n révisions réussies (jours distincts), l oublis, t dernier passage (ms), e dernier résultat (0 oublié, 1 hésité, 2 su).
  const newCard = (today, delay = 1) => ({ b: 0, d: addDays(today, delay), n: 0, l: 0, t: 0, e: 1 });

  function review(card, grade, today, now = Date.now()) {
    const c = { ...(card || newCard(today)), t: now };
    if (grade === 'fail') {
      c.b = Math.max(0, c.b - 2); c.l += 1; c.e = 0; c.d = addDays(today, 1);
    } else if (grade === 'hard') {
      c.e = 1;
      if (c.d <= today) c.d = addDays(today, Math.max(1, Math.floor(GAPS[c.b] / 2)));
    } else {
      c.e = 2;
      // On n'avance que si la révision était due : réviser « pour s'entraîner » avant l'échéance ne fait pas monter la boîte.
      if (c.d <= today) { c.b = Math.min(MAX_BOX, c.b + 1); c.n += 1; c.d = addDays(today, GAPS[c.b]); }
    }
    return c;
  }

  // recent (jeune ou peu révisé), steady (en consolidation), difficult, mastered
  function status(card, errors = 0) {
    if (!card) return 'recent';
    if (card.t > 0 && card.e === 0) return 'difficult';
    if ((card.l >= 2 && card.b < 4) || (errors >= 5 && card.b < 4)) return 'difficult';
    if (card.b >= MASTER_BOX && card.n >= MASTER_BOX) return 'mastered';
    return card.b <= 2 ? 'recent' : 'steady';
  }
  const isDue = (card, today) => !!card && card.d <= today;

  // Garde une carte par verset mémorisé : crée les manquantes, retire celles des versets décochés.
  // Une grosse sourate cochée d'un coup est étalée (perDay versets par jour) pour ne pas créer une montagne de révisions.
  function reconcile(srs, memorized, today, perDay = 10) {
    const mem = new Set(memorized), next = {};
    let removed = 0, added = 0;
    for (const k of Object.keys(srs || {})) { if (mem.has(k)) next[k] = srs[k]; else removed += 1; }
    [...mem].filter((k) => !next[k]).sort(cmpKey).forEach((k, i) => { next[k] = newCard(today, 1 + Math.floor(i / perDay)); added += 1; });
    return { srs: next, added, removed, changed: added + removed > 0 };
  }

  // Versets à réviser aujourd'hui : difficiles d'abord, puis les plus en retard.
  function dueQueue(srs, errors, today, limit = 10) {
    const rows = [];
    for (const [k, c] of Object.entries(srs || {})) {
      if (c.d <= today) rows.push({ k, st: status(c, (errors || {})[k] || 0), late: daysBetween(c.d, today) });
    }
    rows.sort((x, y) => (x.st === 'difficult' ? 0 : 1) - (y.st === 'difficult' ? 0 : 1) || y.late - x.late || cmpKey(x.k, y.k));
    return { total: rows.length, keys: rows.slice(0, limit).map((r) => r.k) };
  }

  function summary(srs, errors, today) {
    const out = { total: 0, due: 0, recent: 0, steady: 0, mastered: 0, difficult: 0 };
    for (const [k, c] of Object.entries(srs || {})) {
      out.total += 1; out[status(c, (errors || {})[k] || 0)] += 1;
      if (isDue(c, today)) out.due += 1;
    }
    return out;
  }

  // Progression par sourate et par Juz. counts = nombre de versets de chaque sourate.
  function progress(memorized, srs, errors, counts) {
    const surahs = counts.map((total, i) => ({ s: i + 1, total, known: 0, mastered: 0 }));
    const juz = juzTotals(counts).map((total, i) => ({ j: i + 1, total, known: 0, mastered: 0 }));
    for (const k of memorized) {
      const [s, a] = keyParts(k);
      if (!surahs[s - 1] || a < 1 || a > counts[s - 1]) continue;
      const m = status((srs || {})[k], (errors || {})[k] || 0) === 'mastered' ? 1 : 0;
      surahs[s - 1].known += 1; surahs[s - 1].mastered += m;
      const j = juz[juzOf(s, a) - 1]; j.known += 1; j.mastered += m;
    }
    return { surahs, juz };
  }

  // Résultat d'une récitation suivie par le micro, pour un verset entièrement couvert (sinon null).
  function gradeFromWords(correct, errors, total, retried = false) {
    if (!total || correct + errors < total) return null;
    if (errors === 0) return retried ? 'hard' : 'good';
    return errors <= Math.max(1, Math.floor(total * 0.15)) ? 'hard' : 'fail';
  }

  const LOG_CODE = { good: 'g', hard: 'h', fail: 'f' };
  function pushLog(log, key, grade, now = Date.now(), cap = 300) {
    return [...(log || []), { t: now, k: key, g: LOG_CODE[grade] || 'g' }].slice(-cap);
  }

  globalThis.NHHifz = { JUZ_START, MASK_MODES, GAPS, MASTER_BOX, maskPlan, isoDay, addDays, daysBetween, juzOf, juzTotals,
    newCard, review, status, isDue, reconcile, dueQueue, summary, progress, gradeFromWords, pushLog, cmpKey };
})();
