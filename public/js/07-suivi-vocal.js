
    // -----------------------------------------------------------------------
    // SUIVI AUTOMATIQUE À LA TARTEEL : l'appli retrouve toute seule la sourate et le verset récités
    // (dans tout le Coran), change de page, puis suit la récitation mot à mot.
    // Principe : reconnaissance vocale du navigateur (Web Speech, ar-SA) → texte sans voyelles →
    // comparaison approximative avec un index de tout le texte coranique.
    // -----------------------------------------------------------------------
    const FINDER_DB = 'noorhifz-finder';
    const FINDER_STORE_KEY = 'quran-skeleton-v1';
    const FINDER_TOTAL_VERSES = 6236;
    const FINDER = {
      ready: false, partial: false, loading: null,
      skel: [],        // mots de tout le Coran, sous forme « squelette » (voyelles et alifs retirés)
      verseOf: [],     // pour chaque mot : numéro de verset global
      wordOf: [],      // pour chaque mot : rang dans le verset
      verses: [],      // [{ s, a, start, count }]
      postings: new Map(), // squelette → positions
      session: null,
    };

    // Squelette d'un mot : même résultat pour le texte coranique (avec voyelles) et pour ce que
    // renvoie la reconnaissance vocale (sans voyelles, orthographe courante).
    function skeletonOf(token) {
      return String(token || '')
        .replace(/\u0670/g, 'ا')
        .replace(/[\u064B-\u065F\u06D6-\u06ED\u0640]/g, '')
        .replace(/[إأآٱ]/g, 'ا')
        .replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
        .replace(/ى/g, 'ي').replace(/ة/g, 'ه')
        .replace(/[^\u0621-\u064A]/g, '')
        .replace(/[اء]/g, '');
    }
    const BASMALA_SKEL = 'بسم الله الرحمن الرحيم'.split(' ').map(skeletonOf);

    function startsWithBasmala(tokens) {
      if (tokens.length < 4) return false;
      for (let i = 0; i < 4; i++) if (tokenSim(tokens[i], BASMALA_SKEL[i]) < 0.7) return false;
      return true;
    }

    // Mots « récitables » d'un verset : indices d'affichage (dans le texte découpé par espaces)
    // des mots qui comptent, hors signes de pause et hors basmala de tête (sourates ≠ 1 et 9).
    function matchableWords(text, surah, ayah) {
      const raw = String(text || '').split(/\s+/).filter(Boolean);
      const list = [];
      raw.forEach((tok, displayIdx) => {
        const sk = skeletonOf(tok);
        if (sk) list.push({ sk, displayIdx });
      });
      if (surah > 0 && ayah === 1 && surah !== 1 && surah !== 9 && startsWithBasmala(list.map(w => w.sk))) list.splice(0, 4);
      return list;
    }

    function levenshtein(a, b) {
      const m = a.length, n = b.length;
      if (!m) return n; if (!n) return m;
      let prev = new Array(n + 1), cur = new Array(n + 1);
      for (let j = 0; j <= n; j++) prev[j] = j;
      for (let i = 1; i <= m; i++) {
        cur[0] = i;
        for (let j = 1; j <= n; j++) {
          cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1));
        }
        [prev, cur] = [cur, prev];
      }
      return prev[n];
    }
    // Sons proches que la reconnaissance vocale confond souvent (ث/س/ص, ذ/ز/ظ, ط/ت, ح/ه) : comparés comme une seule lettre.
    const PHON_CACHE = new Map();
    function phon(s) {
      let r = PHON_CACHE.get(s);
      if (r === undefined) {
        r = s.replace(/[ثص]/g, 'س').replace(/[ذظ]/g, 'ز').replace(/ط/g, 'ت').replace(/ح/g, 'ه').replace(/(.)\1+/g, '$1');
        PHON_CACHE.set(s, r);
      }
      return r;
    }
    function tokenSim(a, b) {
      if (a === b) return 1;
      a = phon(a); b = phon(b);
      if (a === b) return 0.95;
      const la = a.length, lb = b.length;
      if (la < 3 || lb < 3 || Math.abs(la - lb) > 2) return 0;
      const s = 1 - levenshtein(a, b) / Math.max(la, lb);
      return s >= 0.6 ? s : 0;
    }
    // Ressemblance « large » (0 à 1) : sert à accepter un mot probablement mal transcrit par le navigateur.
    function looseSim(a, b) {
      a = phon(a); b = phon(b);
      if (a === b) return 1;
      const mx = Math.max(a.length, b.length);
      return mx ? 1 - levenshtein(a, b) / mx : 0;
    }

    function finderReset() {
      Object.assign(FINDER, { ready: false, partial: false, corpus: null, skel: [], verseOf: [], wordOf: [], verses: [], postings: new Map() });
    }

    // Construit l'index à partir de [{ s, a, text }] (texte coranique avec voyelles).
    function finderBuild(verseList, corpus = 'quran') {
      finderReset();
      FINDER.corpus = corpus;
      for (const v of verseList) {
        const words = matchableWords(v.text, v.s, v.a);
        const gid = FINDER.verses.length;
        const start = FINDER.skel.length;
        words.forEach((w, i) => {
          const idx = FINDER.skel.length;
          FINDER.skel.push(w.sk); FINDER.verseOf.push(gid); FINDER.wordOf.push(i);
          const pk = phon(w.sk);
          const list = FINDER.postings.get(pk);
          if (list) list.push(idx); else FINDER.postings.set(pk, [idx]);
        });
        FINDER.verses.push({ s: v.s, a: v.a, start, count: words.length });
      }
      FINDER.ready = FINDER.skel.length > 0;
    }

    function finderOpenDb() {
      return new Promise((resolve, reject) => {
        const req = indexedDB.open(FINDER_DB, 1);
        req.onupgradeneeded = () => req.result.createObjectStore('kv');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }
    async function finderCacheGet() {
      try {
        const db = await finderOpenDb();
        return await new Promise((resolve) => {
          const r = db.transaction('kv').objectStore('kv').get(FINDER_STORE_KEY);
          r.onsuccess = () => resolve(r.result || null);
          r.onerror = () => resolve(null);
        });
      } catch (_) { return null; }
    }
    async function finderCachePut(value) {
      try {
        const db = await finderOpenDb();
        await new Promise((resolve) => {
          const tx = db.transaction('kv', 'readwrite');
          tx.objectStore('kv').put(value, FINDER_STORE_KEY);
          tx.oncomplete = resolve; tx.onerror = resolve; tx.onabort = resolve;
        });
      } catch (_) { /* cache facultatif */ }
    }

    // Contrôle d'intégrité : on refuse un texte incomplet plutôt que de reconnaître au hasard.
    function finderIsComplete(verseList) {
      if (verseList.length !== FINDER_TOTAL_VERSES) return false;
      const counts = {};
      verseList.forEach(v => { counts[v.s] = (counts[v.s] || 0) + 1; });
      return SURAHS_META.every(m => counts[m[0]] === m[4]);
    }

    async function finderFetchAll(onProgress) {
      // 1) tout le Coran en une requête
      try {
        const res = await fetch('https://api.alquran.cloud/v1/quran/quran-uthmani');
        if (res.ok) {
          const json = await res.json();
          const surahs = json && json.data && json.data.surahs;
          if (Array.isArray(surahs)) {
            const list = [];
            surahs.forEach((su) => (su.ayahs || []).forEach((ay, i) => list.push({ s: su.number, a: ay.numberInSurah || i + 1, text: ay.text })));
            if (finderIsComplete(list)) return list;
          }
        }
      } catch (_) { /* repli ci-dessous */ }
      // 2) repli : sourate par sourate
      const list = [];
      let done = 0;
      const queue = SURAHS_META.map(m => m[0]);
      const results = {};
      let failures = 0, successes = 0;
      async function worker() {
        // si rien ne répond (hors ligne), on abandonne vite au lieu d'attendre pendant une minute
        while (queue.length && !(failures >= 6 && successes === 0)) {
          const n = queue.shift();
          for (let attempt = 0; attempt < 2 && !results[n]; attempt++) {
            try {
              const res = await fetch(`https://api.alquran.cloud/v1/surah/${n}/quran-uthmani`);
              if (!res.ok) throw new Error('HTTP ' + res.status);
              const json = await res.json();
              results[n] = (json.data.ayahs || []).map((ay, i) => ({ s: n, a: ay.numberInSurah || i + 1, text: ay.text }));
              successes++;
            } catch (_) { failures++; await new Promise(r => setTimeout(r, 400 * (attempt + 1))); }
          }
          done++; if (onProgress) onProgress(done, SURAHS_META.length);
        }
      }
      await Promise.all(Array.from({ length: 6 }, worker));
      SURAHS_META.forEach(m => { (results[m[0]] || []).forEach(v => list.push(v)); });
      if (!finderIsComplete(list)) throw new Error('Texte du Coran incomplet');
      return list;
    }

    // Repli hors ligne : uniquement les sourates déjà ouvertes dans l'appli.
    function finderCollectLoadedVerses() {
      const out = [];
      for (const m of SURAHS_META) {
        const n = m[0];
        const key = Object.keys(state.versesCache).find(k => k.startsWith(`${n}_`));
        const list = key ? state.versesCache[key] : LOCAL_FALLBACK_SURAHS[n];
        if (Array.isArray(list) && list.length === m[4] && list.every(v => v && typeof v.ar === 'string' && !/^﴿/.test(v.ar))) {
          list.forEach((v, i) => out.push({ s: n, a: v.numberInSurah || i + 1, text: v.ar }));
        }
      }
      return out;
    }

    async function ensureFinderIndex(onStatus) {
      const book = currentBook();
      const wantedCorpus = book ? bookCorpusKey(book) : 'quran';
      if (FINDER.corpus && FINDER.corpus !== wantedCorpus) finderReset();
      if (book) {
        if (FINDER.ready && FINDER.corpus === wantedCorpus) return;
        finderBuild(bookVerses().map((v, i) => ({ s: 0, a: i + 1, text: v.ar })), wantedCorpus);
        if (!FINDER.ready) throw new Error('ce livre ne contient aucun texte arabe à réciter');
        return;
      }
      if (FINDER.ready && !FINDER.partial) return;
      if (FINDER.loading) return FINDER.loading;
      FINDER.loading = (async () => {
        try {
          const cached = await finderCacheGet();
          if (cached && cached.version === 1 && Array.isArray(cached.verses) && cached.verses.length === FINDER_TOTAL_VERSES) {
            finderBuild(cached.verses);
            if (FINDER.ready) return;
          }
          if (onStatus) onStatus('Préparation de la reconnaissance automatique (première utilisation uniquement)…');
          const list = await finderFetchAll((d, t) => { if (onStatus) onStatus(`Préparation de la reconnaissance automatique… ${d}/${t} sourates`); });
          finderBuild(list);
          await finderCachePut({ version: 1, verses: list });
        } catch (error) {
          const partialList = finderCollectLoadedVerses();
          if (partialList.length) {
            finderBuild(partialList);
            FINDER.partial = true;
          } else {
            throw error;
          }
        }
      })();
      try { await FINDER.loading; } finally { FINDER.loading = null; }
    }

    // ---- Recherche : alignement approximatif d'une suite de mots reconnus sur le texte coranique ----
    const GAP_COST = 0.35;
    let CUR_ALTS = null;   // variantes de reconnaissance du bout de phrase en cours d'analyse (une liste par mot)
    function tailSim(tail, i, word) {
      let best = tokenSim(tail[i], word);
      const alts = CUR_ALTS && CUR_ALTS[i];
      if (alts) for (let k = 0; k < alts.length; k++) { const s = tokenSim(alts[k], word); if (s > best) best = s; }
      return best;
    }
    function alignTail(tail, qStart, qEnd) {
      // alignement semi-global : toute la suite reconnue est alignée, le texte coranique est libre aux deux bouts
      const n = tail.length, m = qEnd - qStart;
      if (m <= 0) return null;
      const dp = Array.from({ length: n + 1 }, () => new Float32Array(m + 1));
      const bt = Array.from({ length: n + 1 }, () => new Uint8Array(m + 1));
      for (let i = 1; i <= n; i++) {
        dp[i][0] = dp[i - 1][0] - GAP_COST; bt[i][0] = 1;
        for (let j = 1; j <= m; j++) {
          const sim = tailSim(tail, i - 1, FINDER.skel[qStart + j - 1]);
          let best = dp[i - 1][j - 1] + (sim > 0 ? sim : -0.5); let how = 0;
          const up = dp[i - 1][j] - GAP_COST; if (up > best) { best = up; how = 1; }
          const left = dp[i][j - 1] - GAP_COST; if (left > best) { best = left; how = 2; }
          dp[i][j] = best; bt[i][j] = how;
        }
      }
      let bj = 0, bv = -Infinity;
      for (let j = 0; j <= m; j++) if (dp[n][j] > bv) { bv = dp[n][j]; bj = j; }
      // retour arrière : quels mots du Coran ont été alignés sur quels mots reconnus
      const aligned = new Map(); // indice global → similarité
      let i = n, j = bj;
      while (i > 0 && j > 0) {
        const how = bt[i][j];
        if (how === 0) { const sim = tailSim(tail, i - 1, FINDER.skel[qStart + j - 1]); if (sim > 0) aligned.set(qStart + j - 1, sim); i--; j--; }
        else if (how === 1) i--; else j--;
      }
      if (!aligned.size) return null;
      const idxs = [...aligned.keys()];
      return { score: bv / n, start: Math.min(...idxs), end: Math.max(...idxs) + 1, aligned };
    }

    function finderCandidates(tail, lo, hi) {
      // positions plausibles : un mot exact de la suite reconnue suffit à proposer un point de départ
      const votes = new Map();
      const n = tail.length;
      for (let i = 0; i < n; i++) {
        const keys = [phon(tail[i])];
        const alts = CUR_ALTS && CUR_ALTS[i];
        if (alts) for (const a of alts) { const k = phon(a); if (!keys.includes(k)) keys.push(k); }
        const seenPos = new Set();
        for (const key of keys) {
          const list = FINDER.postings.get(key);
          if (!list || list.length > 900) continue;
          for (const p of list) {
            if (p < lo || p >= hi || seenPos.has(p)) continue;
            seenPos.add(p);
            votes.set(p - i, (votes.get(p - i) || 0) + 1);
          }
        }
      }
      // un point de départ est d'autant plus crédible que plusieurs mots exacts y convergent (± 1 mot)
      const strong = [], all = [];
      for (const [k, v] of votes) {
        all.push(k);
        if (v + (votes.get(k - 1) || 0) + (votes.get(k + 1) || 0) >= 2) strong.push(k);
      }
      const chosen = n >= 4 && strong.length ? strong : all;
      return new Set(chosen.map(k => Math.max(0, k - 1)));
    }

    function finderSearch(tail, lo, hi) {
      const results = [];
      const n = tail.length;
      for (const st of finderCandidates(tail, lo, hi)) {
        const r = alignTail(tail, st, Math.min(FINDER.skel.length, st + n + 4));
        if (r) results.push(r);
      }
      // regrouper les candidats qui tombent sur la même zone
      results.sort((a, b) => b.score - a.score);
      const kept = [];
      for (const r of results) if (!kept.some(k => Math.abs(k.end - r.end) <= 2)) kept.push(r);
      return kept;
    }

    // Choisit parmi les candidats globaux, avec l'aide du contexte (sourate affichée).
    function finderPickGlobal(cands, tailLen) {
      if (!cands.length) return null;
      const bonus = (r) => (FINDER.verses[FINDER.verseOf[r.start]].s === finderCtxSurah() ? 0.06 : 0);
      const ranked = cands.map(r => ({ r, adj: r.score + bonus(r) })).sort((a, b) => b.adj - a.adj);
      const best = ranked[0];
      // deux mots seulement : on exige une correspondance quasi exacte et un passage unique
      if (tailLen < 2 || best.r.score < (tailLen >= 3 ? 0.72 : 0.95)) return null;
      const second = ranked[1];
      if (second && best.adj - second.adj < 0.05 && !(tailLen >= 6 && best.r.score >= 0.85)) return { ambiguous: true, r: best.r };
      return { r: best.r };
    }

    // ---- Session de suivi ----
    // Tolérance : la reconnaissance vocale du navigateur est générique (pas entraînée sur le Coran) et se trompe souvent.
    //  hold  : durée pendant laquelle un mot douteux reste « en attente » avant d'être déclaré faux (on laisse le temps de se corriger)
    //  loose : un mot mal transcrit mais proche du bon (sandwiché entre deux mots justes) est accepté à partir de cette ressemblance
    //  skipShort : les petits mots (في، من، لا…), souvent avalés par la reconnaissance, ne sont jamais comptés « sautés »
    const TOLERANCE = {
      soft:   { hold: 1600, loose: 0.34, skipShort: true },
      normal: { hold: 1000, loose: 0.5,  skipShort: true },
      strict: { hold: 500,  loose: 2,    skipShort: false },
    };
    function tol() { return TOLERANCE[state.tolerance] || TOLERANCE.soft; }

    function finderNewSession() {
      return {
        pos: null, status: new Map(), lost: 0, lastTokensKey: '', navBusy: false, pendingNav: null, lastVerseGid: -1, matchedWords: 0,
        tracking: false,      // true quand la position est connue : alignement continu mot à mot
        committed: 0,         // index (dans tout le Coran) du premier mot pas encore « validé »
        tokOff: 0,            // mots reconnus déjà validés dans l'écoute en cours
        sessionCommitted: 0,  // mots validés depuis le dernier (re)démarrage du micro
        pendKey: '', pendSince: 0, timer: null, lastFlat: [], lastFinal: false, errors: 0,
        stableFinal: false,   // mode précis : une transcription « finale » (après pause) est fiable jusqu'au dernier mot
        minHold: 0,           // mode précis : délai minimal avant de déclarer un dernier mot faux
      };
    }

    function tokenizeTranscript(text) { return String(text || '').split(/\s+/).map(skeletonOf).filter(Boolean); }

    // Chaque mot reconnu garde ses variantes (le navigateur propose plusieurs transcriptions) :
    // un mot est accepté si l'une des variantes ressemble au mot attendu.
    function finderTokensFromEvent(event) {
      const segments = [];
      const android = /Android/i.test(navigator.userAgent);
      let isFinal = false;
      for (let r = 0; r < event.results.length; r++) {
        const res = event.results[r];
        const main = tokenizeTranscript(res[0].transcript);
        const variants = [];
        for (let a = 1; a < res.length; a++) {
          const alt = tokenizeTranscript(res[a].transcript);
          if (alt.length === main.length) variants.push(alt);   // seulement si les mots se correspondent un à un
        }
        const seg = main.map((m, i) => ({ m, alts: variants.map(v => v[i]).filter(x => x && x !== m) }));
        const prev = segments[segments.length - 1];
        if (android && prev && prev.length && prev.length <= seg.length && prev.every((w, i) => w.m === seg[i].m)) segments.pop();
        segments.push(seg);
        isFinal = !!res.isFinal;
      }
      return { flat: segments.flat(), isFinal };
    }

    // ---- Alignement mot à mot entre ce qui est entendu et le texte attendu ----
    // Recalculé à chaque mise à jour : si le navigateur corrige un mot déjà reconnu, le résultat s'ajuste tout seul.
    // Opérations : M = bon mot, S = autre mot à la place, I = mot en trop (ignoré), D = mot du texte non entendu.
    // Un mot dit peut aussi correspondre à deux mots du texte (« ولا » = « و » + « لا ») ou l'inverse.
    const DP_INS = 0.7, DP_DEL = 0.7, DP_SUB = 0.6;
    function finderAlignDP(toks, c) {
      const n = toks.length;
      const W = FINDER.skel;
      const m = Math.min(W.length - c, Math.max(8, n * 2 + 6));
      if (!n || m <= 0) return [];
      const simTok = (ti, word) => {
        let b = tokenSim(toks[ti].m, word);
        for (const a of toks[ti].alts) { const s = tokenSim(a, word); if (s > b) b = s; }
        return b;
      };
      const sm = Array.from({ length: n }, (_, i) => Float32Array.from({ length: m }, (_, j) => simTok(i, W[c + j])));
      const dp = Array.from({ length: n + 1 }, () => new Float32Array(m + 1));
      const bt = Array.from({ length: n + 1 }, () => new Uint8Array(m + 1));   // 0 bon · 1 en trop · 2 sauté · 3 différent · 4 un mot dit = deux du texte · 5 deux mots dits = un du texte
      for (let j = 1; j <= m; j++) { dp[0][j] = -DP_DEL * j; bt[0][j] = 2; }
      for (let i = 1; i <= n; i++) {
        dp[i][0] = -DP_INS * i; bt[i][0] = 1;
        for (let j = 1; j <= m; j++) {
          const s = sm[i - 1][j - 1];
          let best = dp[i - 1][j - 1] + (s > 0 ? s : -DP_SUB), how = s > 0 ? 0 : 3;
          const ins = dp[i - 1][j] - DP_INS; if (ins > best) { best = ins; how = 1; }
          const del = dp[i][j - 1] - DP_DEL; if (del > best) { best = del; how = 2; }
          if (j >= 2) {
            const two = W[c + j - 2] + W[c + j - 1];
            let ms = tokenSim(toks[i - 1].m, two);
            for (const a of toks[i - 1].alts) { const x = tokenSim(a, two); if (x > ms) ms = x; }
            if (ms >= 0.8) { const v = dp[i - 1][j - 2] + ms + 0.2; if (v > best) { best = v; how = 4; } }
          }
          if (i >= 2) {
            const ms = tokenSim(toks[i - 2].m + toks[i - 1].m, W[c + j - 1]);
            if (ms >= 0.8) { const v = dp[i - 2][j - 1] + ms + 0.2; if (v > best) { best = v; how = 5; } }
          }
          dp[i][j] = best; bt[i][j] = how;
        }
      }
      let bj = 0, bv = -Infinity;
      for (let j = 0; j <= m; j++) if (dp[n][j] > bv) { bv = dp[n][j]; bj = j; }   // fin du texte libre : on n'a pas forcément fini
      const ops = [];
      let i = n, j = bj;
      while (i > 0 || j > 0) {
        const how = bt[i][j];
        if (how === 0) { ops.push({ t: 'M', ti: [i - 1], wi: [c + j - 1] }); i--; j--; }
        else if (how === 3) { ops.push({ t: 'S', ti: [i - 1], wi: [c + j - 1] }); i--; j--; }
        else if (how === 1) { ops.push({ t: 'I', ti: [i - 1], wi: [] }); i--; }
        else if (how === 2) { ops.push({ t: 'D', ti: [], wi: [c + j - 1] }); j--; }
        else if (how === 4) { ops.push({ t: 'M', ti: [i - 1], wi: [c + j - 2, c + j - 1] }); i--; j -= 2; }
        else { ops.push({ t: 'M', ti: [i - 2, i - 1], wi: [c + j - 1] }); i -= 2; j--; }
      }
      return ops.reverse();
    }

    function looseBest(tok, word) {
      let b = looseSim(tok.m, word);
      for (const a of tok.alts) { const s = looseSim(a, word); if (s > b) b = s; }
      return b;
    }

    // ---- Suivi à votre rythme (façon Tarteel, mais tolérant) ----
    //  - Aucun délai imposé : vous pouvez réciter lentement, vous arrêter, reprendre. Le silence n'est jamais une erreur.
    //  - Un bon mot passe en vert tout de suite.
    //  - Un mot faux « en attente » n'est déclaré faux (rouge + son) qu'après un court délai, pour vous laisser vous corriger.
    //  - Un mot ignoré mais suivi des bons mots suivants est une vraie omission : rouge + son.
    //  - Un mot mal transcrit mais proche (entouré de bons mots) est accepté ; les petits mots avalés ne comptent pas.
    //  - Les mots dits pendant que le micro redémarre ne sont pas comptés comme oubliés.
    function finderTrack(flat, isFinal) {
      const S = FINDER.session, T = tol(), now = Date.now();
      const out = { changed: false, newError: false, lost: false, pendingIn: 0, show: -1 };
      let toks = flat.slice(S.tokOff);
      if (!toks.length) return out;
      const total = FINDER.skel.length;
      let c = S.committed;
      if (c >= total) return out;

      // basmala entre deux sourates : on l'ignore
      const vi = FINDER.verses[FINDER.verseOf[c]];
      if (vi && vi.s > 0 && vi.a === 1 && vi.s !== 1 && vi.s !== 9 && FINDER.wordOf[c] === 0 && startsWithBasmala(toks.map(x => x.m))) {
        S.tokOff += 4; S.sessionCommitted += 4;
        toks = flat.slice(S.tokOff);
        if (!toks.length) return out;
      }

      const ops = finderAlignDP(toks, c);
      const hits = ops.filter(o => o.t === 'M');
      const matchedTokens = hits.reduce((acc, o) => acc + o.ti.length, 0);
      // perdu : presque rien ne correspond à ce qui est attendu → on cherche ailleurs dans le Coran
      if (toks.length >= 5 && matchedTokens / toks.length < 0.35) { out.lost = true; return out; }
      if (toks.length >= 6 && !hits.some(o => Math.max(...o.ti) >= toks.length - 4)) { out.lost = true; return out; }

      const markError = (wi) => {
        const st = S.status.get(wi);
        if (st === 'correct' || st === 'error') return;     // jamais de « correct » rétrogradé
        S.status.set(wi, 'error'); S.errors++; out.newError = true; out.changed = true;
        try { recordVerseError(FINDER.verses[FINDER.verseOf[wi]]); } catch (_) {}
      };
      const markOk = (wi) => { if (!S.status.has(wi)) { S.status.set(wi, 'correct'); out.changed = true; } };

      let lastM = -1;
      ops.forEach((o, k) => { if (o.t === 'M') { lastM = k; o.wi.forEach(markOk); } });

      const firstTokenOp = ops.findIndex(o => o.t === 'M' || o.t === 'S');
      let leadingD = 0;
      ops.forEach((o, k) => {
        if (o.t === 'D') {
          if (k > lastM) return;
          if (firstTokenOp < 0 || k < firstTokenOp) {                        // mots du début : peut-être dits pendant le redémarrage du micro
            leadingD++;
            if (S.sessionCommitted === 0 && leadingD <= 4) return;
          }
          const word = FINDER.skel[o.wi[0]];
          if (T.skipShort && word.length <= 2) return;                       // petits mots souvent avalés par la reconnaissance
          markError(o.wi[0]);
        } else if (o.t === 'S') {
          const word = FINDER.skel[o.wi[0]];
          if (looseBest(toks[o.ti[0]], word) >= T.loose) { markOk(o.wi[0]); return; }   // probablement mal transcrit
          if (k < lastM) markError(o.wi[0]);                                 // la suite est juste : ce mot était bien faux
        }
      });

      // mot faux à la pointe de la récitation : on attend un peu avant de le déclarer
      let fr = null;
      for (let k = ops.length - 1; k >= 0; k--) {
        if (ops[k].t === 'I') continue;
        if (ops[k].t === 'S' && k > lastM) fr = ops[k];
        break;
      }
      if (fr && !S.status.has(fr.wi[0])) {
        const key = fr.wi[0] + ':' + toks[fr.ti[0]].m;
        if (S.pendKey !== key) { S.pendKey = key; S.pendSince = now; }
        const waited = now - S.pendSince;
        const hold = Math.max(T.hold, S.minHold || 0);
        if (waited >= hold || (isFinal && (state.tolerance !== 'soft' || S.stableFinal))) { markError(fr.wi[0]); out.show = fr.wi[0]; }
        else out.pendingIn = hold - waited + 40;
      } else { S.pendKey = ''; }

      // prochain mot attendu = juste après le dernier mot réussi
      let end = c - 1;
      ops.forEach(o => { if (o.t === 'M' || (o.t === 'S' && S.status.get(o.wi[0]) === 'correct')) end = Math.max(end, ...o.wi); });
      if (S.pos !== end + 1) out.changed = true;
      S.pos = end + 1;
      if (out.show < 0) out.show = Math.max(c, end);

      // on « valide » les mots anciens (stables) pour garder un calcul léger
      if (toks.length > 6) {
        const limit = toks.length - 4;
        let consumed = 0, commitTo = c;
        for (const o of ops) {
          const maxTi = o.ti.length ? Math.max(...o.ti) : -1;
          if (maxTi >= limit) break;
          if (o.ti.length) consumed = maxTi + 1;
          if (o.wi.length) commitTo = Math.max(commitTo, Math.max(...o.wi) + 1);
        }
        if (consumed > 0) { S.committed = commitTo; S.tokOff += consumed; S.sessionCommitted += consumed; S.pendKey = ''; }
      }
      return out;
    }

    // ---- Où commence la récitation ? ----
    function finderSurahRange(s) {
      let lo = -1, hi = -1;
      for (const v of FINDER.verses) if (v.s === s) { if (lo < 0) lo = v.start; hi = v.start + v.count; }
      return lo < 0 ? null : { lo, hi };
    }
    function finderVerseStart(s, a) {
      const v = FINDER.verses.find(x => x.s === s && x.a === a);
      return v ? v.start : 0;
    }

    function finderLocate(S, tail) {
      let match = null;
      if (S.pos !== null) {
        const local = finderSearch(tail, Math.max(0, S.pos - 25), Math.min(FINDER.skel.length, S.pos + 90));
        if (local.length && local[0].score >= 0.55 && local[0].end >= S.pos - 6) match = local[0];
      } else {
        // première recherche : d'abord dans la sourate affichée (on récite presque toujours ce qu'on a sous les yeux)
        const rng = finderSurahRange(finderCtxSurah());
        if (rng && tail.length >= 2) {
          const cur = finderVerseStart(finderCtxSurah(), state.currentVerseIndex + 1);
          const found = finderSearch(tail, rng.lo, rng.hi)
            .map(r => ({ r, adj: r.score - Math.min(0.08, Math.abs(r.start - cur) / 3000) }))
            .sort((a, b) => b.adj - a.adj);
          if (found.length && found[0].r.score >= 0.5 && (found.length < 2 || found[0].adj - found[1].adj >= 0.02 || found[0].r.score >= 0.8)) match = found[0].r;
        }
      }
      if (match && S.pos === null && match.score < 0.8 && tail.length >= 3) {
        const best = finderSearch(tail, 0, FINDER.skel.length)[0];
        if (best && best.score - match.score >= 0.1) match = null;   // un autre passage colle nettement mieux
      }
      if (match) { S.lost = 0; return { match }; }
      if (S.pos !== null) S.lost++;
      if (S.pos === null || S.lost >= 3) {
        const pick = finderPickGlobal(finderSearch(tail, 0, FINDER.skel.length), tail.length);
        if (pick && pick.ambiguous) return { status: 'Plusieurs passages se ressemblent : continuez à réciter…' };
        if (pick && (S.pos === null || pick.r.score >= 0.8)) { S.lost = 0; return { match: pick.r }; }
      }
      return {};
    }

    function finderJumped(S, flat) {
      const tail = flat.slice(-6).map(x => x.m);
      if (tail.length < 4) return false;
      const here = S.tracking ? S.committed : S.pos;
      const [best, second] = finderSearch(tail, 0, FINDER.skel.length);
      if (!best || best.score < 0.85 || (second && best.score - second.score < 0.05)) return false;
      if (best.start >= here - 30 && best.start <= here + 60) return false;
      const near = finderSearch(tail, Math.max(0, here - 30), Math.min(FINDER.skel.length, here + 90))[0];
      return !near || near.score < 0.6;
    }

    function finderProcess(flat, isFinal) {
      const S = FINDER.session;
      if (!S) return;
      S.lastFlat = flat; S.lastFinal = isFinal;
      if (S.timer) { clearTimeout(S.timer); S.timer = null; }

      if (S.pos !== null && finderJumped(S, flat)) {
        Object.assign(S, { pos: null, tracking: false, block: null, gateFloor: 0, lost: 0, lastTokensKey: '', pendKey: '' });
        S.status.clear();
      }

      // Position connue : suivi continu à votre rythme.
      if (S.tracking) {
        const r = finderTrack(flat, isFinal);
        if (r.newError) playErrorSound();
        if (r.changed) {
          S.matchedWords = [...S.status.values()].filter(v => v === 'correct').length;
          finderGoto(Math.max(0, Math.min(FINDER.skel.length - 1, r.show)));
        }
        if (r.pendingIn > 0) {
          S.timer = setTimeout(() => {
            S.timer = null;
            try { if (FINDER.session === S) finderProcess(S.lastFlat, S.lastFinal); } catch (error) { console.warn('Suivi auto :', error); }
          }, r.pendingIn);
        }
        if (!r.lost) return;
        S.tracking = false; S.lost = 3; S.lastTokensKey = '';   // perdu : on retombe sur la recherche (reprise ailleurs, saut de passage…)
      }

      let list = flat;
      if (S.pos === null && !isBookMode() && startsWithBasmala(list.map(x => x.m))) list = list.slice(4);   // on ignore la basmala d'ouverture
      if (list.length < 2) return;
      const t = list.map(x => x.m);
      const key = t.slice(-8).join(' ');
      if (key === S.lastTokensKey) return;
      S.lastTokensKey = key;
      const tail = t.slice(-Math.min(7, t.length));

      let found;
      CUR_ALTS = list.slice(-tail.length).map(x => x.alts);
      try { found = finderLocate(S, tail); } finally { CUR_ALTS = null; }
      if (found.status) { finderShowStatus(found.status); return; }
      const match = found.match;
      if (!match) return;

      for (let p = match.start; p < match.end; p++) if (match.aligned.has(p) && !S.status.has(p)) S.status.set(p, 'correct');
      S.pos = match.end;
      // La position est (re)trouvée : à partir de là, chaque nouveau mot est suivi et jugé à votre rythme.
      // On repart du début du passage trouvé et on ré-analyse les derniers mots entendus : un mot encore coupé au moment du verrouillage
      // (ex. « بي » pour « بيده ») sera donc jugé au bon moment, une fois complet, au lieu d'être compté comme déjà traité.
      S.tracking = true; S.committed = match.start; S.tokOff = Math.max(0, flat.length - tail.length); S.sessionCommitted = 1; S.pendKey = '';
      S.matchedWords = [...S.status.values()].filter(v => v === 'correct').length;
      finderGoto(Math.max(match.start, Math.min(match.end - 1, FINDER.skel.length - 1)));
    }

    function finderShowStatus(html) {
      const box = document.getElementById('recitationFeedbackBox');
      if (box) box.innerHTML = `<p class="text-slate-600 dark:text-slate-300">${html}</p>`;
    }

    // Affichage : va à la sourate / au verset du mot repéré, puis colore les mots.
    async function finderGoto(flatIdx) {
      const S = FINDER.session;
      if (!S) return;
      const gid = FINDER.verseOf[flatIdx];
      const v = FINDER.verses[gid];
      if (S.navBusy) { S.pendingNav = flatIdx; return; }
      S.navBusy = true;
      try {
        const audioEl = document.getElementById('quranAudio');
        if (v.s > 0 && v.s !== state.currentSurah) {
          await selectSurah(v.s, false);
          clearAudioForFollow(audioEl);
        }
        if (state.currentVerseIndex !== v.a - 1) {
          syncActiveVerseUI(v.a - 1, true);
          clearAudioForFollow(audioEl);
        }
        S.lastVerseGid = gid;
        finderPaintWords(v.s);
        finderRenderBox(v, flatIdx);
      } finally {
        S.navBusy = false;
        if (S.pendingNav !== null) { const next = S.pendingNav; S.pendingNav = null; finderGoto(next); }
      }
    }

    function finderDisplayMap(surah, ayah) {
      if (surah === 0) { const bv = bookVerses()[ayah - 1]; return bv ? matchableWords(bv.ar, 0, ayah).map(w => w.displayIdx) : null; }
      const list = state.versesCache[Object.keys(state.versesCache).find(k => k.startsWith(`${surah}_`))] || LOCAL_FALLBACK_SURAHS[surah];
      const verse = list && list[ayah - 1];
      return verse ? matchableWords(verse.ar, surah, ayah).map(w => w.displayIdx) : null;
    }

    function finderPaintWords(surah) {
      const S = FINDER.session;
      if (!S || surah !== finderCtxSurah()) return;
      const CLS_OK = ['text-emerald-600', 'dark:text-emerald-300'];
      const CLS_ERR = ['text-rose-600', 'dark:text-rose-300'];
      const NEXT = ['underline', 'decoration-2', 'underline-offset-8', 'decoration-amber-500'];
      FINDER.verses.forEach((v, gid) => {
        if (v.s !== surah || !v.count) return;
        let any = false;
        for (let k = 0; k < v.count; k++) if (S.status.has(v.start + k)) { any = true; break; }
        const isNextVerse = S.pos !== null && FINDER.verseOf[Math.min(S.pos, FINDER.skel.length - 1)] === gid;
        if (!any && !isNextVerse) return;
        const map = finderDisplayMap(surah, v.a);
        if (!map) return;
        const spans = document.querySelectorAll(`#verse-card-${v.a - 1} .voice-word, #mushaf-verse-${v.a - 1} .voice-word`);
        spans.forEach((el) => {
          el.classList.remove(...CLS_OK, ...CLS_ERR, ...NEXT);
          const k = map.indexOf(Number(el.dataset.wordIndex));
          if (k < 0) return;
          const st = S.status.get(v.start + k);
          if (st === 'correct') el.classList.add(...CLS_OK);
          else if (st === 'error') el.classList.add(...CLS_ERR);
          else if (S.pos !== null && v.start + k === S.pos) el.classList.add(...NEXT);
          // Mode masqué : un mot récité (juste ou faux) se dévoile, comme dans Tarteel
          if ((st === 'correct' || st === 'error') && el.classList.contains('hifz-hidden-word')) el.classList.add('hifz-revealed-word');
        });
      });
    }

    function finderRenderBox(v, flatIdx) {
      const box = document.getElementById('recitationFeedbackBox');
      const S = FINDER.session;
      if (!box || !S) return;
      const meta = SURAHS_META[v.s - 1] || SURAHS_META[0];
      box.innerHTML = `
        <div class="font-bold text-emerald-700 dark:text-emerald-300">● ${v.s === 0 ? `${escapeHtml((currentBook() || {}).title || 'Livre')} — passage ${v.a}` : `${escapeHtml(meta[1])} (${v.s}) — verset ${v.a}`}</div>
        <p class="text-[11px] text-slate-500 dark:text-slate-400">${S.matchedWords} mot${S.matchedWords > 1 ? 's' : ''} reconnu${S.matchedWords > 1 ? 's' : ''} : vert = juste, rouge = erreur (un son retentit), souligné = prochain mot.${S.errors ? ` <strong>${S.errors} erreur${S.errors > 1 ? 's' : ''}</strong> sur cette session.` : ''} Indicatif, ce n’est pas une validation du Tajwid.${FINDER.partial ? ' <strong>Mode limité :</strong> seules les sourates déjà ouvertes sont reconnues.' : ''}</p>`;
    }

