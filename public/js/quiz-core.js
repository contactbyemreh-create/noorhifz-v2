// Fabrication des questions de quiz (fonctions pures, testées dans tests/quiz.test.mjs).
(function (root) {
  const TYPES = [
    ['next', 'Verset suivant'],
    ['complete', 'Compléter le verset'],
    ['surah', 'Identifier la sourate'],
    ['position', 'Reconnaître le passage (numéro du verset)'],
  ];
  const bare = (word) => String(word).replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '').replace(/ٱ/g, 'ا');
  // La basmala placée en tête du verset 1 (sauf Al-Fatiha) ne fait pas partie de la question.
  function stripBasmala(text, surah, ayah) {
    const words = String(text || '').trim().split(/\s+/);
    if (ayah === 1 && surah !== 1 && surah !== 9 && words.length > 4 && bare(words[0]) === 'بسم') return words.slice(4).join(' ');
    return words.join(' ');
  }
  function shuffle(list, rng) {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i -= 1) { const j = Math.floor(rng() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
    return out;
  }
  // Bonne réponse + jusqu'à 3 autres, toutes différentes. Null s'il n'y a pas de vrai choix.
  function choices(correct, others, rng) {
    const wrong = shuffle([...new Set(others.filter((o) => o && o !== correct))], rng).slice(0, 3);
    return wrong.length ? shuffle([correct, ...wrong], rng) : null;
  }
  /**
   * verses : [{ s, a, ar, fr }] ; surahNames : { numéro: nom } ; targets : clés « s:a » à privilégier.
   */
  function build({ type, verses, surahNames, count, targets = null, rng = Math.random }) {
    const byKey = new Map(verses.map((v) => [`${v.s}:${v.a}`, v]));
    const wanted = targets ? new Set(targets) : null;
    const questions = [];
    for (const v of shuffle(verses, rng)) {
      if (questions.length >= count) break;
      const key = `${v.s}:${v.a}`;
      if (wanted && !wanted.has(key)) continue;
      let q = null;
      if (type === 'next') {
        const next = byKey.get(`${v.s}:${v.a + 1}`);
        if (next) q = { title: `${surahNames[v.s]} — quel est le verset suivant ?`, prompt: v.ar, hint: v.fr, correct: next.ar, options: choices(next.ar, verses.map((x) => x.ar).filter((t) => t !== v.ar), rng), arabic: true };
      } else if (type === 'complete') {
        const words = v.ar.split(/\s+/);
        if (words.length >= 4) {
          const n = Math.min(3, Math.max(1, Math.floor(words.length / 3)));
          const correct = words.slice(-n).join(' ');
          const others = verses.map((x) => x.ar.split(/\s+/)).filter((w) => w.length >= n).map((w) => w.slice(-n).join(' '));
          q = { title: `${surahNames[v.s]}, verset ${v.a} — complétez`, prompt: `${words.slice(0, -n).join(' ')} …`, hint: v.fr, correct, options: choices(correct, others, rng), arabic: true };
        }
      } else if (type === 'surah') {
        const correct = surahNames[v.s];
        // Un verset répété dans plusieurs sourates rendrait la question injuste.
        const ambiguous = verses.some((x) => x.s !== v.s && x.ar === v.ar);
        if (!ambiguous) q = { title: 'De quelle sourate vient ce verset ?', prompt: v.ar, hint: '', correct, options: choices(correct, Object.values(surahNames), rng), arabic: false };
      } else if (type === 'position') {
        const same = verses.filter((x) => x.s === v.s);
        if (!same.some((x) => x.a !== v.a && x.ar === v.ar)) {
          const correct = `Verset ${v.a}`;
          q = { title: `${surahNames[v.s]} — quel est le numéro de ce verset ?`, prompt: v.ar, hint: '', correct, options: choices(correct, same.map((x) => `Verset ${x.a}`), rng), arabic: false };
        }
      }
      if (q && q.options) questions.push({ ...q, key, surah: v.s, ayah: v.a, answered: false });
    }
    return questions;
  }
  const api = { TYPES, stripBasmala, build };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.NHQuiz = api;
})(typeof window !== 'undefined' ? window : globalThis);
