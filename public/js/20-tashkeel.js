// Suivi en direct : signale les voyelles / shadda différentes (mode précis seulement).
(() => {
  const on = (k) => localStorage.getItem(k) !== '0';
  const spanOf = (surah, w) => {
    const v = FINDER.verses[FINDER.verseOf[w]];
    if (!v || v.s !== surah) return null;
    const map = finderDisplayMap(surah, v.a);
    if (!map) return null;
    return document.querySelector(`#verse-card-${v.a - 1} .voice-word[data-word-index="${map[w - v.start]}"], #mushaf-verse-${v.a - 1} .voice-word[data-word-index="${map[w - v.start]}"]`);
  };

  const paintOrig = finderPaintWords;
  finderPaintWords = function (surah) {
    paintOrig(surah);
    const S = FINDER.session;
    if (!S || surah !== finderCtxSurah()) return;
    if (!on('nh_errors')) document.querySelectorAll('.voice-word.text-rose-600').forEach((el) => el.classList.remove('text-rose-600', 'dark:text-rose-300'));
    document.querySelectorAll('.voice-word.nh-tk').forEach((el) => el.classList.remove('nh-tk'));
    if (on('nh_tashkeel')) (S.tashkeel || []).forEach((_, w) => { const el = spanOf(surah, w); if (el) el.classList.add('nh-tk'); });
  };

  const resultOrig = preciseHandleResult;
  preciseHandleResult = function (m) {
    resultOrig(m);
    const S = FINDER.session;
    if (!S || m.gen !== PRECISE.gen || !m.final || S.pos === null || !on('nh_tashkeel')) return;
    S.tashkeel = S.tashkeel || new Map();
    const surah = finderCtxSurah();
    let cursor = Math.min(S.pos, FINDER.skel.length) - 1;
    String(m.text).split(/\s+/).filter((t) => skeletonOf(t)).reverse().forEach((tok) => {
      for (let w = cursor; w >= 0 && w > cursor - 4; w -= 1) {
        if (FINDER.skel[w] !== skeletonOf(tok)) continue;
        cursor = w - 1;
        const el = spanOf(surah, w);
        if (!el) return;
        const letter = ReciteCore.vowelDiff(el.textContent, tok);
        if (!letter) S.tashkeel.delete(w);
        else {
          S.tashkeel.set(w, letter);
          showToast(`Tashkeel à vérifier : ${el.textContent} (lettre ${letter})`, 'info');
        }
        return;
      }
    });
    finderPaintWords(surah);
  };

  const box = document.getElementById('recitationFeedbackBox');
  if (!box) return;
  const bar = document.createElement('div');
  bar.className = 'nh-switches';
  [['nh_errors', 'Erreurs'], ['nh_tashkeel', 'Tashkeel (mode précis)'], ['nh_strict', 'Bloquer sur erreur']].forEach(([key, text]) => {
    const label = document.createElement('label'), input = document.createElement('input');
    input.type = 'checkbox'; input.checked = on(key);
    input.addEventListener('change', () => { localStorage.setItem(key, input.checked ? '1' : '0'); if (FINDER.session) finderPaintWords(finderCtxSurah()); });
    label.append(input, ` ${text}`); bar.appendChild(label);
  });
  box.before(bar);
})();
