// Suivi en direct : analyse phonétique réelle du tashkeel (tajweed-v2) en mode précis + réglages regroupés.
// Sensibilité par défaut : 'strict' (Hafiz strict) pour ne plus laisser passer les erreurs de harakat ou shadda.
function getTashkeelSensitivity() {
  const v = localStorage.getItem('nh_tashkeel_sens');
  return ['strict', 'standard', 'soft'].includes(v) ? v : 'strict';
}

function setTashkeelSensitivity(value, silent = false) {
  const v = ['strict', 'standard', 'soft'].includes(value) ? value : 'strict';
  try { localStorage.setItem('nh_tashkeel_sens', v); } catch (_) {}
  syncTashkeelSensitivityUI();
  if (!silent) {
    const names = { strict: 'Hafiz strict (recommandé)', standard: 'Standard', soft: 'Souple' };
    showToast(`Sensibilité Tashkeel : ${names[v]}`, 'info');
  }
  window.dispatchEvent(new CustomEvent('nh-tashkeel-sens-change', { detail: v }));
}

function syncTashkeelSensitivityUI() {
  const cur = getTashkeelSensitivity();
  const sel = document.getElementById('tashkeelSensitivitySelect');
  if (sel) sel.value = cur;
  const miniSel = document.getElementById('nhLiveSens');
  if (miniSel) miniSel.value = cur;
}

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
    document.querySelectorAll('.voice-word.nh-tk, .voice-word.nh-tk-err').forEach((el) => el.classList.remove('nh-tk', 'nh-tk-err'));
    if (on('nh_tashkeel') && S.tashkeel) {
      S.tashkeel.forEach((info, w) => {
        const el = spanOf(surah, w);
        if (!el) return;
        const level = typeof info === 'object' ? info.level : 'probable';
        el.classList.add(level === 'certain' ? 'nh-tk-err' : 'nh-tk');
        if (typeof info === 'object' && info.message) el.title = `Tashkeel : ${info.message}`;
      });
    }
  };

  // Analyse phonétique réelle (tajweed-v2) sur l'audio qui vient d'être récité en mode précis
  async function analyzeLivePhonetics(S, surah, gid, audioSamples) {
    if (!S || !audioSamples || typeof tajweedRun !== 'function' || typeof TajweedCore === 'undefined') return;
    const v = FINDER.verses[gid];
    if (!v || v.s !== surah || v.s === 0) return;
    const list = state.versesCache[Object.keys(state.versesCache).find((k) => k.startsWith(`${surah}_`))] || LOCAL_FALLBACK_SURAHS[surah];
    const verseObj = list && list[v.a - 1];
    if (!verseObj || !verseObj.ar) return;
    try {
      const prep = AudioCore.normalize(audioSamples, localStorage.getItem('nh_norm') !== '0');
      if (prep.silent) return;
      const heard = await tajweedRun(ReciteCore.chunks(prep.samples));
      if (FINDER.session !== S) return;
      const report = TajweedCore.inspect(verseObj.ar, heard.script, heard.probs, heard.spans, { sensitivity: getTashkeelSensitivity() });
      if (!report) return;
      const allWordsCount = String(verseObj.ar).split(/\s+/).filter((w) => /[\u0621-\u064A\u0671]/.test(w)).length;
      const bsmOffset = Math.max(0, allWordsCount - v.count);
      S.tashkeel = S.tashkeel || new Map();
      let newCertainError = false;
      report.issues.forEach((issue) => {
        const relWord = issue.index - bsmOffset;
        if (relWord < 0 || relWord >= v.count) return;
        const globalW = v.start + relWord;
        const prev = S.tashkeel.get(globalW);
        if (!prev || (issue.level === 'certain' && prev.level !== 'certain')) {
          S.tashkeel.set(globalW, { level: issue.level, message: issue.message, letter: issue.letter, word: issue.word });
          if (issue.level === 'certain') {
            newCertainError = true;
            if (on('nh_strict')) S.status.set(globalW, 'error');
            try { recordVerseError(v); } catch (_) {}
          }
          showToast(`Tashkeel (${issue.level === 'certain' ? 'erreur' : 'à vérifier'}) · ${issue.word} : ${issue.message}`, issue.level === 'certain' ? 'warn' : 'info');
        }
      });
      if (newCertainError) playErrorSound();
      finderPaintWords(surah);
    } catch (err) {
      console.warn('Tashkeel en direct :', err);
    }
  }

  const resultOrig = preciseHandleResult;
  preciseHandleResult = function (m) {
    const audioCopy = (m && m.final && PRECISE.lastFinalId === m.id) ? PRECISE.lastFinalAudio : null;
    if (audioCopy) { PRECISE.lastFinalAudio = null; }
    resultOrig(m);
    const S = FINDER.session;
    if (!S || m.gen !== PRECISE.gen || !m.final || S.pos === null || !on('nh_tashkeel')) return;
    S.tashkeel = S.tashkeel || new Map();
    const surah = finderCtxSurah();
    const lastWordIdx = Math.max(0, Math.min(S.pos - 1, FINDER.verseOf.length - 1));
    const gid = FINDER.verseOf[lastWordIdx];

    // 1) Indicateur immédiat léger (diacritiques Whisper si présents)
    let cursor = Math.min(S.pos, FINDER.skel.length) - 1;
    String(m.text).split(/\s+/).filter((t) => skeletonOf(t)).reverse().forEach((tok) => {
      for (let w = cursor; w >= 0 && w > cursor - 4; w -= 1) {
        if (FINDER.skel[w] !== skeletonOf(tok)) continue;
        cursor = w - 1;
        const el = spanOf(surah, w);
        if (!el) return;
        const letter = ReciteCore.vowelDiff(el.textContent, tok);
        if (letter && !S.tashkeel.has(w)) {
          S.tashkeel.set(w, { level: 'probable', letter, message: `voyelle ou shadda à vérifier sur ${letter}` });
        }
        return;
      }
    });
    finderPaintWords(surah);

    // 2) Vérification phonétique réelle par tajweed-v2 sur l'audio capturé
    if (audioCopy && typeof gid === 'number') {
      analyzeLivePhonetics(S, surah, gid, audioCopy);
    }
  };

  // Barre de contrôles vocaux regroupés en pilules lisibles au-dessus du panneau de retour
  const box = document.getElementById('recitationFeedbackBox');
  if (!box) return;
  const bar = document.createElement('div');
  bar.className = 'nh-switches nh-pill-bar';
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', 'Options de correction vocale');
  [['nh_errors', 'Erreurs'], ['nh_tashkeel', 'Tashkeel IA'], ['nh_strict', 'Bloquer sur erreur']].forEach(([key, text]) => {
    const label = document.createElement('label');
    label.className = 'nh-pill-toggle';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = on(key);
    label.dataset.checked = String(input.checked);
    input.addEventListener('change', () => {
      localStorage.setItem(key, input.checked ? '1' : '0');
      label.dataset.checked = String(input.checked);
      if (FINDER.session) finderPaintWords(finderCtxSurah());
    });
    const span = document.createElement('span');
    span.textContent = text;
    label.append(input, span);
    bar.appendChild(label);
  });

  // Sélecteur rapide de sensibilité Tashkeel directement dans la barre
  const sensWrap = document.createElement('label');
  sensWrap.className = 'nh-pill-select';
  sensWrap.innerHTML = `<span class="sr-only">Sensibilité Tashkeel</span><select id="nhLiveSens" aria-label="Sensibilité Tashkeel"><option value="strict">Tashkeel : Strict</option><option value="standard">Tashkeel : Standard</option><option value="soft">Tashkeel : Souple</option></select>`;
  const miniSel = sensWrap.querySelector('select');
  miniSel.value = getTashkeelSensitivity();
  miniSel.addEventListener('change', () => setTashkeelSensitivity(miniSel.value));
  bar.appendChild(sensWrap);

  box.before(bar);
})();
