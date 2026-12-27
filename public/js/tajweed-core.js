// Moteur phonétique NoorHifz v36 : spectrogramme FFT, décodage CTC, détection stricte du tashkil et règles de tajwid.
// Modèle Hisnlabs/tajweed-v2 (Apache-2.0), exécuté 100 % sur l'appareil (sans DOM, testé par Node).
(function (g) {
  const N_FFT = 400, HOP = 160, BINS = 201, MELS = 80;

  const toMel = (f) => (f < 1000 ? (3 * f) / 200 : 15 + Math.log(f / 1000) / (Math.log(6.4) / 27));
  const toHz = (m) => (m < 15 ? (200 * m) / 3 : 1000 * Math.exp((Math.log(6.4) / 27) * (m - 15)));
  function melFilters() {
    const hz = Array.from({ length: MELS + 2 }, (_, i) => toHz((toMel(8000) * i) / (MELS + 1)));
    return Array.from({ length: MELS }, (_, m) => Float64Array.from({ length: BINS }, (_, k) => {
      const f = k * 40, up = (f - hz[m]) / (hz[m + 1] - hz[m]), down = (hz[m + 2] - f) / (hz[m + 2] - hz[m + 1]);
      return Math.max(0, Math.min(up, down)) * (2 / (hz[m + 2] - hz[m]));
    }));
  }

  // FFT à radix mixte (400 = 2^4 × 5^2) : même résultat que la DFT directe (vérifié par un test).
  const TW_C = Float64Array.from({ length: N_FFT }, (_, i) => Math.cos((2 * Math.PI * i) / N_FFT));
  const TW_S = Float64Array.from({ length: N_FFT }, (_, i) => Math.sin((2 * Math.PI * i) / N_FFT));
  const FACTORS = (() => { const f = []; let m = N_FFT; for (let p = 2; m > 1;) { if (m % p === 0) { f.push(p); m /= p; } else p++; } return f; })();
  const TR = new Float64Array(8), TI = new Float64Array(8);
  function fftRec(xr, xi, n, base, stride, or, oi, off, fi) {
    if (n === 1) { or[off] = xr[base]; oi[off] = xi[base]; return; }
    const p = FACTORS[fi], m = n / p, scale = N_FFT / n;
    for (let r = 0; r < p; r++) fftRec(xr, xi, m, base + r * stride, stride * p, or, oi, off + r * m, fi + 1);
    for (let k = 0; k < m; k++) {
      for (let r = 0; r < p; r++) { TR[r] = or[off + r * m + k]; TI[r] = oi[off + r * m + k]; }
      for (let q = 0; q < p; q++) {
        let sr = 0, si = 0;
        for (let r = 0; r < p; r++) {
          const idx = ((r * (k + q * m)) % n) * scale, c = TW_C[idx], s = TW_S[idx];
          sr += TR[r] * c + TI[r] * s; si += TI[r] * c - TR[r] * s;
        }
        or[off + q * m + k] = sr; oi[off + q * m + k] = si;
      }
    }
  }
  const FFT_IN_I = new Float64Array(N_FFT), FFT_OUT_R = new Float64Array(N_FFT), FFT_OUT_I = new Float64Array(N_FFT);
  function powerSpectrum(frame, power) {
    fftRec(frame, FFT_IN_I, N_FFT, 0, 1, FFT_OUT_R, FFT_OUT_I, 0, 0);
    for (let k = 0; k < BINS; k++) power[k] = FFT_OUT_R[k] * FFT_OUT_R[k] + FFT_OUT_I[k] * FFT_OUT_I[k];
  }

  // Log-mel « Whisper » à la longueur réelle (nombre de trames pair, 3000 au plus).
  function logMel(x) {
    let frames = Math.min(3000, Math.floor(x.length / HOP));
    frames -= frames % 2;
    const filters = melFilters();
    const hann = Float64Array.from({ length: N_FFT }, (_, n) => 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / N_FFT));
    const at = (i) => { if (i < 0) i = -i; if (i >= x.length) i = 2 * x.length - 2 - i; return x[i] || 0; };
    const data = new Float32Array(MELS * frames), frame = new Float64Array(N_FFT), power = new Float64Array(BINS);
    let max = -Infinity;
    for (let t = 0; t < frames; t++) {
      for (let n = 0; n < N_FFT; n++) frame[n] = at(t * HOP - N_FFT / 2 + n) * hann[n];
      powerSpectrum(frame, power);
      for (let m = 0; m < MELS; m++) {
        let s = 0;
        for (let k = 0; k < BINS; k++) s += filters[m][k] * power[k];
        const v = Math.log10(Math.max(s, 1e-10));
        data[m * frames + t] = v;
        if (v > max) max = v;
      }
    }
    for (let i = 0; i < data.length; i++) data[i] = (Math.max(data[i], max - 8) + 4) / 4;
    return { data, frames };
  }

  // Meilleur chemin CTC : 0 = blanc, répétitions fusionnées.
  // probs : probabilité du son à sa première trame (compatibilité). spans : { from, to, p } avec p = pic maximal du son.
  function decode(logprobs, size, symbols, probs = [], spans = []) {
    let out = '', prev = 0, open = null;
    for (let t = 0; t * size < logprobs.length; t++) {
      let best = 0;
      for (let i = 1; i < size; i++) if (logprobs[t * size + i] > logprobs[t * size + best]) best = i;
      const p = Math.exp(logprobs[t * size + best]);
      if (best !== prev) {
        open = null;
        if (best !== 0) {
          const symbol = symbols[best - 1];
          out += symbol;
          open = [];
          for (let c = 0; c < [...symbol].length; c++) {
            const span = { from: t, to: t + 1, p };
            probs.push(p);
            spans.push(span);
            open.push(span);
          }
        }
      } else if (open && best !== 0) {
        open.forEach((span) => { span.to = t + 1; if (p > span.p) span.p = p; });
      }
      prev = best;
    }
    return out;
  }

  const LETTER = /[\u0621-\u063A\u0641-\u064A\u0671]/;
  const TANWIN = /[\u064B-\u064D\u0656\u0657\u065E\u08F0-\u08F2]/;
  const VOWELS = /[\u064B-\u0650\u0656\u0657\u065E\u08F0-\u08F2]/;
  const SUKUN = /[\u0652\u06E1]/;
  const SHADDA = '\u0651';
  const SUN_LETTERS = 'تثدذرزسشصضطظلن';
  const IDGHAM_FULL = 'يرملون';
  const IDGHAM_GHUNNA = 'ينمو';
  const IKHFA = 'تثجدذزسشصضطظفقك';
  const QALQALA = 'قطبجد';
  const norm = (c) => ('أإؤئء'.includes(c) ? 'ء' : c === 'ں' ? 'ن' : c === '۾' ? 'م' : c === 'ة' ? 'ت' : c);
  const consonant = (c) => /[\u0621-\u063A\u0641-\u0648\u064A]/.test(c) && !'اوىيآ'.includes(c);

  function letters(words) {
    const out = [];
    words.forEach((word, w) => {
      for (const c of word) {
        if (LETTER.test(c)) out.push({ c, marks: '', w });
        else if (out.length && out[out.length - 1].w === w) out[out.length - 1].marks += c;
      }
    });
    return out;
  }

  // Lettres purement orthographiques (non prononcées en récitation Hafs) :
  // les retirer avant l'alignement évite de casser l'ancrage sur les mots à lettre solaire (الرحمن, الدين, الصراط…).
  function isSilentOrthographic(all, i) {
    const l = all[i], next = all[i + 1], prev = all[i - 1];
    const bare = !VOWELS.test(l.marks) && !SUKUN.test(l.marks) && !l.marks.includes(SHADDA);
    if (l.marks.includes('\u06DF')) return true; // cercle rond Uthmani = lettre muette
    if (l.c === 'ل' && bare && next && next.w === l.w && SUN_LETTERS.includes(next.c) && next.marks.includes(SHADDA)) return true;
    if (l.c === 'ن' && bare && next && IDGHAM_FULL.includes(next.c) && next.marks.includes(SHADDA)) return true;
    if (l.c === 'ٱ' && i > 0) return true;
    if (l.c === 'ا' && bare && prev && prev.c === 'و') return true;
    return false;
  }

  // Règles attendues (tajwid) : ikhfa, iqlab, ghunna, qalqala, idgham avec ghunna.
  function expected(all) {
    const rules = [];
    all.forEach((l, i) => {
      const last = i === all.length - 1;
      const bare = !VOWELS.test(l.marks) && !l.marks.includes(SHADDA);
      const tanwin = TANWIN.test(l.marks);
      if ((l.c === 'ن' && bare && !last) || tanwin) {
        let j = i + 1;
        if (tanwin && all[j] && all[j].w === l.w && 'اىٱ'.includes(all[j].c)) j++;
        const next = all[j];
        if (next && next.c === 'ب') rules.push({ rule: 'iqlab', at: i, next: j, w: l.w });
        else if (next && IKHFA.includes(next.c)) rules.push({ rule: 'ikhfa', at: i, next: j, w: l.w });
        else if (next && next.w !== l.w && IDGHAM_GHUNNA.includes(next.c)) rules.push({ rule: 'idgham', at: i, next: j, w: l.w });
      }
      if ('نم'.includes(l.c) && l.marks.includes(SHADDA)) rules.push({ rule: 'ghunna', at: i, w: l.w });
      if (QALQALA.includes(l.c) && (SUKUN.test(l.marks) || last)) rules.push({ rule: 'qalqala', at: i, w: l.w });
    });
    return rules;
  }

  function align(exp, heard) {
    const n = exp.length, m = heard.length;
    const d = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => (i ? (j ? 0 : i) : j)));
    const cost = (i, j) => (exp[i].c === heard[j].c ? 0 : 1.5);
    for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) d[i][j] = Math.min(d[i - 1][j - 1] + cost(i - 1, j - 1), d[i - 1][j] + 1, d[i][j - 1] + 1);
    for (let i = n, j = m; i && j;) {
      if (d[i][j] === d[i - 1][j - 1] + cost(i - 1, j - 1)) {
        if (exp[i - 1].c === heard[j - 1].c) exp[i - 1].heard = heard[j - 1];
        else exp[i - 1].other = heard[j - 1];
        i--; j--;
      } else if (d[i][j] === d[i - 1][j] + 1) i--;
      else j--;
    }
  }

  function analyze(text, script) {
    const words = String(text).split(/\s+/).filter((w) => [...w].some((c) => LETTER.test(c)));
    const all = letters(words), sounds = [...script];
    const exp = [];
    all.forEach((l, i) => {
      const c = norm(l.c);
      if (!consonant(c)) return;
      const prev = exp[exp.length - 1];
      if (prev && prev.c === c && prev.ids[prev.ids.length - 1] === i - 1 && l.marks.includes(SHADDA)) prev.ids.push(i);
      else exp.push({ c, ids: [i] });
    });
    const heard = [];
    sounds.forEach((s, i) => {
      const c = norm(s);
      if (!consonant(c)) return;
      const prev = heard[heard.length - 1];
      if (prev && prev.c === c && sounds.slice(prev.to + 1, i).every((x) => norm(x) === c)) prev.to = i;
      else heard.push({ c, from: i, to: i });
    });
    align(exp, heard);
    const where = new Map();
    exp.forEach((e) => e.heard && e.ids.forEach((id) => where.set(id, e.heard)));

    const results = [];
    for (const r of expected(all)) {
      let ok;
      if (r.rule === 'ikhfa' || r.rule === 'iqlab') {
        const a = TANWIN.test(all[r.at].marks) ? r.at : r.at - 1;
        const from = where.get(a), to = where.get(r.next);
        if (!from || !to) continue;
        ok = sounds.slice(from.to + 1, to.from).includes(r.rule === 'ikhfa' ? 'ں' : '۾');
      } else if (r.rule === 'idgham') {
        const to = where.get(r.next);
        if (!to) continue;
        const windowSounds = sounds.slice(Math.max(0, to.from - 2), to.to + 2);
        ok = windowSounds.some((s) => 'ں۾'.includes(s)) || (to.to - to.from >= 1);
      } else {
        const h = where.get(r.at);
        if (!h) continue;
        if (r.rule === 'ghunna') ok = sounds.slice(h.from, h.to + 1).filter((s) => norm(s) === h.c).length >= 2;
        else {
          let end = h.to + 1;
          while (end < sounds.length && !consonant(norm(sounds[end]))) end++;
          ok = sounds.slice(h.to + 1, end).includes('ڇ');
        }
      }
      results.push({ rule: r.rule, word: words[r.w], ok });
    }
    return results;
  }

  // Table phonétique étendue : voyelles brèves, longues et tanwin
  const SOUND = {
    '\u064E': 'a', '\u064B': 'a', '\u0670': 'a', 'ا': 'a', 'ٰ': 'a',
    '\u064F': 'u', '\u064C': 'u', '\u06E5': 'u', 'ۥ': 'u',
    '\u0650': 'i', '\u064D': 'i', '\u06E6': 'i', 'ۦ': 'i',
  };
  const NAMES = { a: 'fatha', u: 'damma', i: 'kasra', '': 'soukoun' };
  const MARKS_EXAMPLE = { a: '\u064E', u: '\u064F', i: '\u0650', '': '\u0652' };
  const SURE = 0.7, CERTAIN = 0.9;
  const THRESHOLDS = {
    soft:     { sure: 0.78, certain: 0.92 },
    standard: { sure: 0.62, certain: 0.85 },
    strict:   { sure: 0.48, certain: 0.74 },
  };

  const wanted = (marks) => (/[\u064E\u064B\u08F0\u065E\u0670]/.test(marks) ? 'a'
    : /[\u064F\u064C\u08F1\u0657]/.test(marks) ? 'u'
    : /[\u0650\u064D\u08F2\u0656]/.test(marks) ? 'i'
    : SUKUN.test(marks) ? '' : null);

  function extractHeardVowel(sounds, startIdx) {
    // Cherche la voyelle juste après la consonne (en sautant d'éventuels marqueurs qalqala, shadda, tatweel)
    for (let idx = startIdx; idx < Math.min(sounds.length, startIdx + 3); idx++) {
      const ch = sounds[idx];
      if (ch === 'ڇ' || ch === SHADDA || ch === '\u0640') continue;
      if (SOUND[ch]) return { vowel: SOUND[ch], idx };
      if (consonant(norm(ch))) break;
    }
    return { vowel: '', idx: Math.max(0, startIdx - 1) };
  }

  function vowelMessage(letter, expV, gotV) {
    const expName = NAMES[expV], gotName = NAMES[gotV];
    const expAccord = expV === '' ? 'attendu' : 'attendue';
    const gotAccord = gotV === '' ? 'entendu' : 'entendue';
    const expEx = `${letter}${MARKS_EXAMPLE[expV]}`;
    const gotEx = `${letter}${MARKS_EXAMPLE[gotV]}`;
    return `sur ${letter} : ${expName} (${expEx}) ${expAccord}, ${gotName} (${gotEx}) ${gotAccord}`;
  }

  // Rapport lettre par lettre : { records, issues, score, judgedCount, correctCount, sensitivity } ou null.
  // options.sensitivity : 'strict' | 'standard' | 'soft' (si omis : seuils par défaut SURE=0.7 / CERTAIN=0.9).
  function inspect(text, script, probs = [], spans = [], options = {}) {
    const mode = options && options.sensitivity && THRESHOLDS[options.sensitivity] ? options.sensitivity : null;
    const sureThreshold = mode ? THRESHOLDS[mode].sure : SURE;
    const certainThreshold = mode ? THRESHOLDS[mode].certain : CERTAIN;
    const levelOf = (c) => (c >= certainThreshold ? 'certain' : 'probable');

    const words = String(text).split(/\s+/).filter((w) => [...w].some((c) => LETTER.test(c)));
    const all = letters(words), sounds = [...script];
    const exp = [];
    all.forEach((l, i) => {
      if (isSilentOrthographic(all, i)) return;
      let c = l.c === 'آ' || l.marks.includes('\u0654') ? 'ء' : norm(l.c);
      const vowel = wanted(l.marks), shadda = l.marks.includes(SHADDA), tanwin = TANWIN.test(l.marks);
      const glide = 'وي'.includes(c) && (vowel !== null || shadda) && !l.marks.includes('\u06DF');
      if (!glide && !consonant(c)) return;
      const nextReal = all.slice(i + 1).find((x, off) => !isSilentOrthographic(all, i + 1 + off));
      exp.push({
        c, vowel, shadda, tanwin, letter: l.c, marbuta: l.c === 'ة', w: l.w,
        first: !all[i - 1] || all[i - 1].w !== l.w,
        end: !all[i + 1] || all[i + 1].w !== l.w,
        stop: !nextReal,
      });
    });

    const heard = [];
    sounds.forEach((s, i) => {
      const c = norm(s);
      if (!consonant(c)) return;
      const prev = heard[heard.length - 1];
      const between = prev ? sounds.slice(prev.to + 1, i) : [];
      const mergeable = prev && prev.c === c && (prev.to === i - 1 || between.every((x) => x === SHADDA || SUKUN.test(x)));
      if (mergeable) { prev.to = i; prev.doubled = true; }
      else heard.push({ c, from: i, to: i, doubled: sounds[i + 1] === SHADDA });
    });

    align(exp, heard);
    // Passage trop différent (autre verset, bruit) : aucun jugement.
    const minRatio = mode === 'strict' ? 0.5 : 0.55;
    if (!exp.length || exp.filter((e) => e.heard).length < exp.length * minRatio) return null;

    // Utilise le pic maximal de confiance du phonème (spans[i].p) dès qu'il est fourni par decode(),
    // au lieu de la seule 1re trame CTC souvent trop basse (cause majeure des erreurs manquées).
    const conf = (i) => {
      const sp = spans[i] && typeof spans[i].p === 'number' ? spans[i].p : undefined;
      const pr = probs[i];
      if (sp !== undefined && pr !== undefined) return Math.max(sp, pr);
      if (sp !== undefined) return sp;
      return pr === undefined ? 1 : pr;
    };

    // Ancrage amélioré : en mode strict/standard, un voisin aligné suffit pour une lettre reconnue ;
    // pour une substitution de lettre, on exige l'encadrement complet afin d'éviter les faux décalages.
    const anchored = (k) => {
      const leftOk = !exp[k - 1] || !!exp[k - 1].heard;
      const rightOk = !exp[k + 1] || !!exp[k + 1].heard;
      if (!exp[k].heard) return leftOk && rightOk;
      return (leftOk && rightOk) || (leftOk || rightOk);
    };

    const time = (a, b) => {
      b = Math.min(b, sounds.length - 1);
      return spans[a] && spans[b] && typeof spans[a].t0 === 'number' && typeof spans[b].t1 === 'number'
        ? { t0: spans[a].t0, t1: spans[b].t1 } : {};
    };

    // Détecte une vraie pause vocale (waqf >= 220 ms) après une fin de mot :
    // sans pause réelle en liaison (wasl), la voyelle de fin de mot (i'rab) DOIT être prononcée !
    const hasPauseAfter = (k, h) => {
      const nextE = exp[k + 1];
      const nextH = nextE && (nextE.heard || nextE.other);
      if (!nextH || !spans[h.to] || !spans[nextH.from]
          || typeof spans[h.to].t1 !== 'number' || typeof spans[nextH.from].t0 !== 'number') {
        return true; // sans timestamps audio réels, on garde le comportement prudent
      }
      return (spans[nextH.from].t0 - spans[h.to].t1) >= 0.22;
    };

    const records = [], issues = [];
    let judgedCount = 0, correctCount = 0;

    exp.forEach((e, k) => {
      const rec = {
        index: e.w, word: words[e.w], letter: e.letter,
        expected: { vowel: e.vowel === null ? null : NAMES[e.vowel], shadda: e.shadda, tanwin: e.tanwin },
        verdict: 'non_juge',
      };
      records.push(rec);
      const h = e.heard || e.other;
      if (!h || !anchored(k)) return;
      Object.assign(rec, time(h.from, h.to + 1));

      const problems = [];
      if (!e.heard) {
        if ((e.vowel !== null || e.shadda) && !(e.marbuta && h.c === 'ه')) {
          problems.push({ kind: 'lettre', c: conf(h.from), heard: { letter: h.c }, message: `lettre ${e.letter} : « ${h.c} » entendu` });
        }
        rec.heard = { letter: h.c };
      } else {
        const hv = extractHeardVowel(sounds, h.to + 1);
        const got = hv.vowel;
        const gotShadda = !!(h.doubled || h.to > h.from);
        rec.heard = { letter: h.c, vowel: NAMES[got], shadda: gotShadda };

        // 1) Shadda oubliée ou ajoutée à tort
        if (e.shadda && !gotShadda) {
          problems.push({ kind: 'shadda', c: conf(h.from), heard: rec.heard, message: `shadda non entendue sur ${e.letter}` });
        } else if (!e.shadda && gotShadda && !e.first && !e.end) {
          problems.push({ kind: 'shadda_extra', c: conf(h.to), heard: rec.heard, message: `shadda en trop sur ${e.letter}` });
        }

        // 2) Voyelle brève / soukoun (y compris voyelle de fin de mot en liaison sans pause)
        const judgedVowel = e.vowel !== null && !e.stop;
        const allowStopSukun = got === '' && e.end && hasPauseAfter(k, h);
        if (judgedVowel && !(got === e.vowel || allowStopSukun)) {
          const cScore = got ? conf(hv.idx) : conf(h.to);
          problems.push({
            kind: 'voyelle', c: cScore, heard: rec.heard,
            message: vowelMessage(e.letter, e.vowel, got),
          });
        }

        // 3) Tanwin sans nounation en liaison (quand il n'y a pas d'arrêt)
        if (e.tanwin && !e.stop && !hasPauseAfter(k, h)) {
          const sliceAfter = sounds.slice(h.to + 1, Math.min(sounds.length, h.to + 5));
          const hasNasal = sliceAfter.some((x) => 'نں۾م'.includes(x));
          if (!hasNasal && got === e.vowel) {
            problems.push({
              kind: 'tanwin', c: conf(h.to), heard: rec.heard,
              message: `tanwin non entendu sur ${e.letter}`,
            });
          }
        }

        if (e.shadda || judgedVowel) {
          judgedCount++;
          if (!problems.length) { rec.verdict = 'correct'; rec.conf = conf(h.from); correctCount++; }
        }
      }

      if (!problems.length) return;
      rec.conf = Math.min(...problems.map((x) => x.c));
      const sure = problems.filter((x) => x.c >= (mode === 'strict' ? 0.3 : sureThreshold));
      rec.verdict = sure.some((x) => x.c >= sureThreshold) ? levelOf(Math.max(...sure.map((x) => x.c))) : 'incertain';
      sure.forEach((x) => issues.push({
        index: e.w, word: words[e.w], letter: e.letter, message: x.message, kind: x.kind,
        level: levelOf(x.c), conf: x.c, expected: rec.expected, heard: x.heard, t0: rec.t0, t1: rec.t1,
      }));
    });

    const score = judgedCount ? Math.round((correctCount / judgedCount) * 100) : null;
    return { records, issues, score, judgedCount, correctCount, sensitivity: mode || 'default' };
  }

  function tashkil(text, script, probs = [], spans = [], options = {}) {
    const report = inspect(text, script, probs, spans, options);
    return report && report.issues;
  }

  g.TajweedCore = {
    logMel, decode, analyze, tashkil, inspect, SURE, CERTAIN, THRESHOLDS,
    _powerSpectrumForTest: (frame) => { const p = new Float64Array(BINS); powerSpectrum(Float64Array.from(frame), p); return p; },
  };
})(globalThis);
