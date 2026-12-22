(() => {
  const box = document.getElementById('surahContentContainer');
  const bar = document.createElement('div');
  bar.id = 'nhActions';
  bar.className = 'nh-toolbar-grouped';
  bar.setAttribute('role', 'toolbar');
  bar.setAttribute('aria-label', 'Actions rapides de lecture');
  bar.innerHTML = `
    <div class="nh-btn-group" role="group" aria-label="Écoute audio">
      <button type="button" data-act="play" class="nh-grp-main" title="Écouter ou mettre en pause (Espace)">▶ Écouter</button>
      <button type="button" data-act="speed" class="nh-grp-sub" title="Changer la vitesse de lecture">1×</button>
      <button type="button" data-act="repeat" class="nh-grp-sub" aria-pressed="false" title="Répétition du verset (×1, ×3, ×5, ∞)">×1</button>
    </div>
    <div class="nh-btn-group" role="group" aria-label="Mémorisation et correction">
      <button type="button" data-act="mask" aria-pressed="false" title="Masquer ou afficher les mots (M)">Masquer</button>
      <button type="button" data-act="ai" title="Enregistrer et vérifier le tashkeel (IA)">Tashkeel IA</button>
    </div>
    <div class="nh-btn-group" role="group" aria-label="Affichage">
      <button type="button" data-act="focus" aria-pressed="false" title="Mode lecture plein écran (F)">Focus</button>
      <button type="button" data-act="settings" title="Ouvrir tous les réglages">Réglages</button>
    </div>`;

  const q = (a) => bar.querySelector(`[data-act="${a}"]`);
  const SPEEDS = [0.75, 1, 1.25, 1.5];
  const REPEATS = [1, 3, 5, 0];

  const syncMaskBtn = () => {
    const masked = state.hifzMaskMode !== 'none';
    const b = q('mask');
    if (!b) return;
    b.textContent = masked ? 'Afficher' : 'Masquer';
    b.setAttribute('aria-pressed', String(masked));
  };

  q('play').onclick = () => togglePlayCurrentVerse();
  q('speed').onclick = () => {
    const cur = typeof getPlaybackRate === 'function' ? getPlaybackRate() : 1;
    const next = SPEEDS[(SPEEDS.indexOf(cur) + 1) % SPEEDS.length];
    if (typeof setPlaybackRate === 'function') setPlaybackRate(next);
  };
  q('repeat').onclick = () => {
    const cur = typeof getRepeatCount === 'function' ? getRepeatCount() : 1;
    const idx = REPEATS.indexOf(cur);
    const next = REPEATS[(idx + 1) % REPEATS.length];
    if (typeof setRepeatCount === 'function') setRepeatCount(next);
  };
  q('mask').onclick = () => {
    const next = state.hifzMaskMode === 'none' ? 'verses' : 'none';
    setHifzMaskMode(next);
    const sel = document.getElementById('hifzMaskSelect');
    if (sel) sel.value = next;
    syncMaskBtn();
  };
  q('ai').onclick = () => openAiPanel();
  q('focus').onclick = () => {
    const on = document.body.classList.toggle('nh-focus');
    q('focus').textContent = on ? 'Quitter' : 'Focus';
    q('focus').setAttribute('aria-pressed', String(on));
  };
  q('settings').onclick = () => openSettings();

  document.getElementById('readToolbar').after(bar);
  syncMaskBtn();

  // Synchronise le bouton Masquer si changé depuis Réglages ou Mémoriser
  const origSetMask = setHifzMaskMode;
  setHifzMaskMode = function (mode) {
    origSetMask(mode);
    syncMaskBtn();
  };

  // Synchronise le libellé Play / Pause avec le lecteur audio
  const audioEl = document.getElementById('quranAudio');
  if (audioEl) {
    audioEl.addEventListener('play', () => { q('play').textContent = '⏸ Pause'; q('play').setAttribute('aria-pressed', 'true'); });
    audioEl.addEventListener('pause', () => { q('play').textContent = '▶ Écouter'; q('play').setAttribute('aria-pressed', 'false'); });
    audioEl.addEventListener('ended', () => { q('play').textContent = '▶ Écouter'; q('play').setAttribute('aria-pressed', 'false'); });
  }

  // Raccourcis clavier (ordinateur uniquement, hors champs de saisie et modales)
  document.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = (e.target && e.target.tagName) || '';
    if (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(tag)) return;
    const sheet = document.getElementById('settingsSheet');
    if (sheet && !sheet.classList.contains('hidden')) return;
    if (document.body.dataset.tab !== 'quran') return;
    if (e.code === 'Space') { e.preventDefault(); togglePlayCurrentVerse(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); playNextVerse(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); playPrevVerse(); }
    else if (e.key === 'm' || e.key === 'M') { q('mask').click(); }
    else if (e.key === 'f' || e.key === 'F') { q('focus').click(); }
    else if (e.key === 'i' || e.key === 'I') { if (state.hifzMaskMode !== 'none') revealNextHidden(); }
    else if (e.key === 'r' || e.key === 'R') { toggleLiveVoiceTracking(); }
  });

  // La basmala passe sur sa propre ligne ; les mots gardent leur index pour la correction.
  const plain = (w) => normalizeArabic(w.textContent).replace(/\u0640/g, '').trim();
  const split = () => box.querySelectorAll('[id^="mushaf-verse-"], [id^="verse-card-"] .quran-text').forEach((verse) => {
    if (verse.querySelector('.nh-basmala')) return;
    const words = [...verse.querySelectorAll(':scope > .voice-word')].slice(0, 4);
    if (words.length < 4 || words.map(plain).join(' ') !== 'بسم الله الرحمن الرحيم') return;
    const line = document.createElement('span');
    line.className = 'nh-basmala';
    words[0].before(line);
    while (line.nextSibling) { const n = line.nextSibling; line.append(n); if (n === words[3]) break; }
  });
  new MutationObserver(split).observe(box, { childList: true, subtree: true });
  split();
})();
