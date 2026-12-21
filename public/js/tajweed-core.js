// Tajwid expérimental : spectrogramme, décodage CTC et quelques règles (sans DOM, testé par Node).
// Modèle Hisnlabs/tajweed-v2 (Apache-2.0). Son moteur complet (imam.py, Python) n'est pas repris ici.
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

  // FFT à radix mixte (400 = 2^4 × 5^2) : même résultat que la DFT directe (vérifié par un test), environ dix fois plus rapide.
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
  // probs : probabilité du son à sa première trame (comme avant). spans : { from, to, p } par son, en trames du modèle
  // (to exclu, p = probabilité maximale du son) ; un symbole de plusieurs caractères donne une entrée par caractère.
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
          for (let c = 0; c < [...symbol].length; c++) { const span = { from: t, to: t + 1, p }; probs.push(p); spans.push(span); open.push(span); }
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

  // Règles attendues : lettre avant (a) et lettre après (b) qui encadrent le son à chercher.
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
      }
      if ('نم'.includes(l.c) && l.marks.includes(SHADDA)) rules.push({ rule: 'ghunna', at: i, w: l.w });
      // Qalqala : soukoun écrit, ou dernière lettre du verset (arrêt).
      if (QALQALA.includes(l.c) && (SUKUN.test(l.marks) || last)) rules.push({ rule: 'qalqala', at: i, w: l.w });
    });
    return rules;
  }

  // Aligne les consonnes attendues avec les consonnes entendues (doublons fusionnés).
  function align(exp, heard) {
    const n = exp.length, m = heard.length;
    const d = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => (i ? (j ? 0 : i) : j)));
    const cost = (i, j) => (exp[i].c === heard[j].c ? 0 : 1.5);
    for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) d[i][j] = Math.min(d[i - 1][j - 1] + cost(i - 1, j - 1), d[i - 1][j] + 1, d[i][j - 1] + 1);
    for (let i = n, j = m; i && j;) {
      if (d[i][j] === d[i - 1][j - 1] + cost(i - 1, j - 1)) { if (exp[i - 1].c === heard[j - 1].c) exp[i - 1].heard = heard[j - 1]; else exp[i - 1].other = heard[j - 1]; i--; j--; }
      else if (d[i][j] === d[i - 1][j] + 1) i--;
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
        if (!from || !to) continue;   // passage non reconnu : on ne juge pas
        ok = sounds.slice(from.to + 1, to.from).includes(r.rule === 'ikhfa' ? 'ں' : '۾');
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

  // Verdicts par lettre. Une erreur n'est annoncée que si le modèle est assez sûr de ce qu'il a entendu :
  //   certain (confiance ≥ CERTAIN) · probable (≥ SURE) · incertain (< SURE : jamais présenté comme une erreur)
  //   correct · non_juge (lettre non entendue clairement, voyelle finale d'arrêt, etc.).
  // SURE et CERTAIN sont des seuils de départ : ils ne sont PAS calibrés sur des récitations annotées (voir bench/).
  const SOUND = { '\u064E': 'a', '\u064F': 'u', '\u0650': 'i' };
  const NAMES = { a: 'fatha', u: 'damma', i: 'kasra', '': 'soukoun' };
  const SURE = 0.7, CERTAIN = 0.9;
  const wanted = (marks) => (/[\u064E\u064B\u08F0\u065E]/.test(marks) ? 'a' : /[\u064F\u064C\u08F1\u0657]/.test(marks) ? 'u'
    : /[\u0650\u064D\u08F2\u0656]/.test(marks) ? 'i' : SUKUN.test(marks) ? '' : null);
  const levelOf = (c) => (c >= CERTAIN ? 'certain' : 'probable');

  // Rapport lettre par lettre : { records, issues } ou null si le passage entendu est trop différent du verset.
  // records : une entrée par lettre attendue (lettre, haraka/shadda attendues, son entendu, instants, confiance, verdict).
  // issues : seulement les erreurs certaines ou probables. spans (facultatif) : { t0, t1 } en secondes par son entendu.
  function inspect(text, script, probs = [], spans = []) {
    const words = String(text).split(/\s+/).filter((w) => [...w].some((c) => LETTER.test(c)));
    const all = letters(words), sounds = [...script];
    const exp = [];
    all.forEach((l, i) => {
      let c = l.c === 'آ' || l.marks.includes('\u0654') ? 'ء' : norm(l.c);
      const vowel = wanted(l.marks), shadda = l.marks.includes(SHADDA);
      const glide = 'وي'.includes(c) && (vowel !== null || shadda) && !l.marks.includes('\u06DF');
      if (!glide && !consonant(c)) return;
      exp.push({ c, vowel, shadda, letter: l.c, marbuta: l.c === 'ة', w: l.w, first: !all[i - 1] || all[i - 1].w !== l.w,
        end: !all[i + 1] || all[i + 1].w !== l.w, stop: i === all.length - 1 });
    });
    const heard = [];
    sounds.forEach((s, i) => {
      const c = norm(s);
      if (!consonant(c)) return;
      const prev = heard[heard.length - 1];
      if (prev && prev.c === c && prev.to === i - 1) prev.to = i;
      else heard.push({ c, from: i, to: i });
    });
    align(exp, heard);
    // Passage trop différent (autre verset, bruit) : aucun jugement.
    if (exp.filter((e) => e.heard).length < exp.length * 0.6) return null;

    const conf = (i) => (probs[i] === undefined ? 1 : probs[i]);
    const anchored = (k) => (!exp[k - 1] || exp[k - 1].heard) && (!exp[k + 1] || exp[k + 1].heard);
    const time = (a, b) => {
      b = Math.min(b, sounds.length - 1);
      return spans[a] && spans[b] ? { t0: spans[a].t0, t1: spans[b].t1 } : {};
    };
    const records = [], issues = [];
    exp.forEach((e, k) => {
      const rec = { index: e.w, word: words[e.w], letter: e.letter,
        expected: { vowel: e.vowel === null ? null : NAMES[e.vowel], shadda: e.shadda }, verdict: 'non_juge' };
      records.push(rec);
      const h = e.heard || e.other;
      if (!h || !anchored(k)) return;
      Object.assign(rec, time(h.from, h.to + 1));
      const problems = [];
      if (!e.heard) {
        // Lettre sans signe : assimilation possible ; ة se lit ت ou ه.
        if ((e.vowel !== null || e.shadda) && !(e.marbuta && h.c === 'ه')) {
          problems.push({ kind: 'lettre', c: conf(h.from), heard: { letter: h.c }, message: `lettre ${e.letter} : « ${h.c} » entendu` });
        }
        rec.heard = { letter: h.c };
      } else {
        const next = sounds[h.to + 1], got = SOUND[next] || '';
        rec.heard = { letter: h.c, vowel: NAMES[got], shadda: h.to > h.from };
        if (e.shadda && h.to === h.from) problems.push({ kind: 'shadda', c: conf(h.from), heard: rec.heard, message: `shadda non entendue sur ${e.letter}` });
        const judgedVowel = e.vowel !== null && !e.stop;
        if (judgedVowel && !(got === e.vowel || (got === '' && e.end))) {
          problems.push({ kind: 'voyelle', c: got ? conf(h.to + 1) : conf(h.to), heard: rec.heard,
            message: `sur ${e.letter} : ${NAMES[e.vowel]} attendue, ${NAMES[got]} entendue` });
        }
        if (e.shadda || judgedVowel) { rec.verdict = 'correct'; rec.conf = conf(h.from); }
      }
      if (!problems.length) return;
      rec.conf = Math.min(...problems.map((x) => x.c));
      const sure = problems.filter((x) => x.c >= SURE);
      rec.verdict = sure.length ? levelOf(Math.max(...sure.map((x) => x.c))) : 'incertain';
      sure.forEach((x) => issues.push({ index: e.w, word: words[e.w], letter: e.letter, message: x.message, kind: x.kind,
        level: levelOf(x.c), conf: x.c, expected: rec.expected, heard: x.heard, t0: rec.t0, t1: rec.t1 }));
    });
    return { records, issues };
  }

  // Erreurs franches seulement (certaines ou probables) ; en cas de doute, on ne signale rien.
  function tashkil(text, script, probs = [], spans = []) {
    const report = inspect(text, script, probs, spans);
    return report && report.issues;
  }

  g.TajweedCore = { logMel, decode, analyze, tashkil, inspect, SURE, CERTAIN,
    _powerSpectrumForTest: (frame) => { const p = new Float64Array(BINS); powerSpectrum(Float64Array.from(frame), p); return p; } };
})(globalThis);
