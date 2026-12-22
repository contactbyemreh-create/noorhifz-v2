// Alignement d'une transcription avec le verset attendu (sans DOM, testé par Node).
(function (g) {
  const MARKS = /[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;
  const VOWEL = /[\u064B-\u0652\u06E1]/;
  const base = (w) => String(w).replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي');
  const skel = (w) => base(String(w).replace(MARKS, '')).replace(/[^\u0621-\u064A]/g, '');
  const forms = (w) => [skel(w), skel(String(w).replace(/\u0670/g, 'ا'))];
  const tokens = (t) => String(t || '').split(/\s+/).filter((w) => skel(w));

  function similarity(a, b) {
    let row = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const next = [i];
      for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      row = next;
    }
    return 1 - row[b.length] / Math.max(a.length, b.length, 1);
  }

  // Voyelles brèves, soukoun, tanwin et shadda, lettre par lettre ; aligné par consonne de base
  // pour tolérer tatweel / alif khanjariyya / hamzat al-wasl. La dernière lettre est ignorée (arrêt).
  function vowelDiff(expected, heard) {
    const clean = (w) => String(w || '').replace(/\u0640/g, '');
    const split = (w) => (clean(w).match(/[\u0621-\u064A\u0671][\u064B-\u065F\u0670\u06D6-\u06ED]*/g) || []);
    const normChar = (c) => base(c);
    const a = split(expected), b = split(heard);
    if (!a.length || !b.length) return '';
    // Si aucune voyelle/shadda dans la transcription entendue, on ne peut pas juger
    if (!b.some((seg) => VOWEL.test(seg) || seg.includes('\u0651'))) return '';
    const pick = (s, re) => (s.match(re) || [''])[0];
    const normV = (v) => (v === '\u06E1' ? '\u0652' : v);
    let bi = 0;
    for (let ai = 0; ai < a.length - 1 && bi < b.length; ai++) {
      const ca = normChar(a[ai][0]);
      // Avance sur une éventuelle lettre silencieuse / alif orthographique non appariée
      if (normChar(b[bi][0]) !== ca) {
        if (bi + 1 < b.length && normChar(b[bi + 1][0]) === ca) bi += 1;
        else continue;
      }
      const va = normV(pick(a[ai], /[\u064B-\u0650\u0652\u06E1]/));
      const vb = normV(pick(b[bi], /[\u064B-\u0650\u0652\u06E1]/));
      if (va && vb && va !== vb) return a[ai][0];
      if (VOWEL.test(b[bi]) && a[ai].includes('\u0651') !== b[bi].includes('\u0651')) return a[ai][0];
      bi += 1;
    }
    return '';
  }

  function compareWord(expected, heard) {
    const h = skel(heard), f = forms(expected);
    if (f.includes(h)) {
      const letter = vowelDiff(expected, heard);
      return letter ? { status: 'unsure', type: 'voyelle', letter } : { status: 'ok', type: 'correct' };
    }
    const score = Math.max(...f.map((x) => similarity(x, h)));
    return score >= 0.6 ? { status: 'unsure', type: 'prononciation', score } : { status: 'error', type: 'remplacé', score };
  }

  function align(expectedText, heardText) {
    const exp = tokens(expectedText);
    let got = tokens(heardText);
    // Basmala présente dans le texte du verset 1 mais non récitée : on ne la compte pas.
    const bsm = exp.length > 4 && skel(exp.slice(0, 4).join('')) === 'بسماللهالرحمنالرحيم';
    const skip = bsm && !(got[0] && skel(got[0]) === 'بسم') ? 4 : 0;
    const e = exp.slice(skip), n = e.length, m = got.length;
    const cost = (i, j) => { const c = compareWord(e[i], got[j]); return c.status === 'ok' ? 0 : c.type === 'voyelle' ? 0.2 : 1.6 - c.score; };
    const d = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => (i ? (j ? 0 : i * 0.9) : j * 0.9)));
    for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) d[i][j] = Math.min(d[i - 1][j - 1] + cost(i - 1, j - 1), d[i - 1][j] + 0.9, d[i][j - 1] + 0.9);
    const words = [], extras = [];
    let i = n, j = m;
    while (i || j) {
      if (i && j && d[i][j] === d[i - 1][j - 1] + cost(i - 1, j - 1)) { words.unshift({ expected: e[i - 1], heard: got[j - 1], ...compareWord(e[i - 1], got[j - 1]) }); i--; j--; }
      else if (i && d[i][j] === d[i - 1][j] + 0.9) { words.unshift({ expected: e[i - 1], heard: '', status: 'missing', type: 'non reconnu' }); i--; }
      else { extras.unshift({ heard: got[j - 1], at: i }); j--; }
    }
    // Mot sauté entre deux mots entendus = oubli ; mot retrouvé ailleurs = ordre ; mot déjà dit = répétition.
    words.forEach((w, k) => {
      if (w.status !== 'missing') return;
      const x = extras.findIndex((t) => Math.abs(t.at - k) <= 2 && forms(w.expected).includes(skel(t.heard)));
      if (x >= 0) Object.assign(w, { status: 'unsure', type: 'ordre', heard: extras.splice(x, 1)[0].heard });
      else if (words.slice(0, k).some((p) => p.heard) && words.slice(k + 1).some((p) => p.heard)) Object.assign(w, { status: 'error', type: 'oublié' });
    });
    extras.forEach((t) => { t.type = e.some((w) => forms(w).includes(skel(t.heard))) ? 'répétition' : 'ajouté'; });
    return { words, extras };
  }

  // Découpe un long audio (16 kHz) en morceaux de 28 s au plus, en coupant au passage le plus calme.
  function chunks(x, rate = 16000) {
    const out = [], max = 28 * rate, step = rate / 5;
    let from = 0;
    while (x.length - from > max) {
      let best = from + max, low = Infinity;
      for (let p = from + 18 * rate; p + step <= from + max; p += step) {
        let s = 0;
        for (let k = p; k < p + step; k++) s += x[k] * x[k];
        if (s < low) { low = s; best = p + step / 2; }
      }
      out.push(x.slice(from, best)); from = best;
    }
    out.push(x.slice(from));
    return out;
  }
  g.ReciteCore = { align, chunks, vowelDiff };
})(globalThis);
