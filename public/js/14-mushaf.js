(() => {
  if (!window.Mushaf) return;
  ['Arabic', 'Phonetics', 'French', 'Tafsir'].forEach((name) => { document.getElementById('toggle' + name).checked = state['show' + name]; });
  const box = document.getElementById('surahContentContainer');
  const voice = document.getElementById('voicePanel');
  const page = document.createElement('div');
  page.id = 'nhPage';
  page.hidden = true;
  page.innerHTML = '<div id="nhTop"><button type="button" aria-label="Accueil et choix de la sourate"><img src="data:image/png;base64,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" width="30" height="30" alt="" style="border-radius:8px;display:block;margin:auto"></button><div class="nh-title"><b></b><small></small></div><button type="button" aria-label="Basculer Livre ou Texte">Aa</button><button type="button" aria-label="Plus petit">A−</button><button type="button" aria-label="Plus grand">A+</button><button type="button" aria-label="Réglages">⚙</button></div><div id="nhZoom"><button type="button">A− Plus petit</button><button type="button">A+ Plus grand</button></div><div id="nhScroll"><div id="nhMushaf"></div></div><div id="nhPageNav"><button type="button">Suivante</button><button type="button">Précédente</button></div>';
  box.before(page);
  let ready, last = '', failed = false;
  // Recopie sur la page imprimée les couleurs et le masquage calculés par le suivi.
  const letters = (el) => normalizeArabic(el.textContent).replace(/\u0640/g, '').trim();
  const spansOf = (ayah) => {
    const spans = [...box.querySelectorAll(`#mushaf-verse-${ayah - 1} .voice-word`)];
    let map = null;
    try { map = finderDisplayMap(state.currentSurah, ayah); } catch (_) {}
    if (map) return map.map((i) => spans.find((el) => Number(el.dataset.wordIndex) === i));
    const words = spans.filter(letters);
    if (ayah === 1 && ![1, 9].includes(state.currentSurah) && words.slice(0, 4).map(letters).join(' ') === 'بسم الله الرحمن الرحيم') words.splice(0, 4);
    return words;
  };
  const paint = () => mushaf.batchHighlights(() => {
    mushaf.clearHighlightsWithPrefix('w:');
    box.querySelectorAll('[id^="mushaf-verse-"]').forEach((verse) => {
      const ayah = Number(verse.id.split('-')[2]) + 1;
      spansOf(ayah).forEach((el, k) => {
        if (!el) return;
        const c = el.classList;
        const cls = c.contains('nh-tk-err') ? 'nh-tk-err' : c.contains('nh-tk') ? 'nh-warn' : c.contains('text-rose-600') ? 'nh-bad' : c.contains('text-emerald-600') ? 'nh-ok'
          : c.contains('hifz-hidden-word') && !c.contains('hifz-revealed-word') ? 'nh-hide'
          : c.contains('decoration-amber-500') ? 'nh-next' : '';
        if (cls) mushaf.highlightWord(state.currentSurah, ayah, k + 1, { style: 'custom', customClass: cls, key: `w:${ayah}:${k}` });
      });
    });
  });
  let queued = false;
  new MutationObserver(() => {
    if (queued || page.hidden) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; paint(); });
  }).observe(box, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
  const mark = () => {
    paint();
    mushaf.clearHighlight('nh');
    mushaf.highlightAyah(state.currentSurah, state.currentVerseIndex + 1, { style: 'background', color: 'rgba(74,222,128,.2)', key: 'nh' });
  };
  const mushaf = new Mushaf.Mushaf({
    container: '#nhMushaf',
    onPageChange: (p) => { if (!running) last = ''; setTimeout(() => { mark(); header(p); fit(); }); },
    onWordClick: async (word) => {
      if (word.surah !== state.currentSurah) await selectSurah(word.surah);
      const hidden = spansOf(word.ayah)[word.word - 1];
      if (hidden && hidden.classList.contains('hifz-hidden-word')) hidden.classList.toggle('hifz-revealed-word');
      prepareAudioForVerse(word.ayah - 1, false, false);
    }
  });
  const [next, prev] = page.querySelectorAll('#nhPageNav button');
  const [smaller, bigger] = page.querySelectorAll('#nhZoom button');
  let zoom = 100;
  const [menuBtn, modeBtn, topSmaller, topBigger, topSettings] = page.querySelectorAll('#nhTop button');
  const titleEl = page.querySelector('.nh-title b'), subEl = page.querySelector('.nh-title small');
  const JUZ = [1,22,42,62,82,102,121,142,162,182,201,222,242,262,282,302,322,342,362,382,402,422,442,462,482,502,522,542,562,582];
  const pageOf = (p) => (typeof p === 'number' ? p : p && (p.page ?? p.pageNumber ?? p.number)) ?? (typeof mushaf.getCurrentPage === 'function' ? mushaf.getCurrentPage() : mushaf.currentPage);
  const header = (p) => {
    const meta = SURAHS_META[state.currentSurah - 1];
    titleEl.textContent = meta ? meta[1] : '';
    const n = Number(pageOf(p));
    subEl.textContent = n ? `Page ${n} | Juz ${JUZ.filter((j) => j <= n).length}` : '';
  };
  // La page doit tenir en entier à l'écran (comme Tarteel) quand le zoom est à 100 %.
  const fit = () => {
    const el = page.querySelector('#nhMushaf');
    if (page.hidden || zoom !== 100 || !document.body.classList.contains('nh-focus')) { el.style.maxWidth = ''; return; }
    const ratio = el.offsetHeight / el.offsetWidth;
    if (!ratio || !isFinite(ratio)) return;
    const used = page.querySelector('#nhTop').offsetHeight + page.querySelector('#nhPageNav').offsetHeight;
    el.style.maxWidth = Math.floor(Math.min(window.innerWidth, (window.innerHeight - used - 8) / ratio)) + 'px';
  };
  window.addEventListener('resize', () => requestAnimationFrame(fit));
  modeBtn.onclick = () => setZoom(zoom === 100 ? 160 : 100);
  menuBtn.onclick = () => { document.body.classList.remove('nh-focus'); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  topSettings.onclick = () => openSettings();
  if (window.innerWidth <= 640) document.body.classList.add('nh-focus');
  // Toujours démarrer sur le Mushaf de Médine (« Livre ») ; le mode Texte est un choix de la séance.
  const setZoom = (value) => {
    zoom = Math.min(220, Math.max(100, value));
    page.querySelector('#nhMushaf').style.width = zoom + '%';
    modeBtn.textContent = zoom === 100 ? 'Texte' : 'Livre';
    smaller.disabled = topSmaller.disabled = zoom === 100;
    bigger.disabled = topBigger.disabled = zoom === 220;
    try { localStorage.setItem('nh-zoom', zoom); } catch (_) {}
    window.dispatchEvent(new Event('resize'));
    setTimeout(() => update(), 0);
  };
  smaller.onclick = topSmaller.onclick = () => setZoom(zoom - 30);
  bigger.onclick = topBigger.onclick = () => setZoom(zoom + 30);
  // Page agrandie : le glissement sert à se déplacer, pas à changer de page.
  ['touchstart', 'touchmove', 'touchend', 'pointerdown', 'pointerup'].forEach((type) =>
    page.querySelector('#nhScroll').addEventListener(type, (e) => { if (zoom > 100) e.stopPropagation(); }, true));
  setZoom(zoom);
  const top = () => window.scrollTo({ top: Math.max(0, page.offsetTop - 70), behavior: 'smooth' });
  next.onclick = () => { mushaf.nextPage(); top(); };
  prev.onclick = () => { mushaf.previousPage(); top(); };
  // Page imprimée en lecture ; texte classique pour la récitation, le masquage et les traductions.
  const wanted = () => !failed && !isBookMode() && state.viewMode === 'mushaf' && state.showArabic
    && !state.showFrench && !state.showPhonetics && !state.showTafsir;
  // Un seul changement de page à la fois : le dernier verset trouvé gagne toujours.
  let running = false, again = false;
  const update = async () => {
    if (running) { again = true; return; }
    running = true;
    try { do { again = false; await show(); } while (again); } finally { running = false; }
  };
  const show = async () => {
    const on = wanted();
    if (!on) { page.hidden = true; page.classList.remove('nh-large'); box.style.display = ''; return; }
    // Texte agrandi : même thème, mais les mots passent à la ligne (pas de page figée ni de défilement latéral).
    if (zoom > 100) {
      page.hidden = false;
      page.classList.add('nh-large');
      box.style.display = '';
      document.documentElement.style.setProperty('--nh-scale', (zoom / 100).toFixed(2));
      return;
    }
    page.classList.remove('nh-large');
    document.documentElement.style.setProperty('--nh-scale', '1');
    // On garde le texte classique à l'écran tant que la page imprimée n'est pas dessinée.
    page.hidden = false;
    if (!page.dataset.ok) page.classList.add('nh-wait');
    const key = state.currentSurah + ':' + (state.currentVerseIndex + 1);
    try {
      await (ready ||= mushaf.init());
      if (key !== last) { last = key; await mushaf.goToAyah(state.currentSurah, state.currentVerseIndex + 1); }
      mark();
      const drawn = document.getElementById('nhMushaf');
      for (let i = 0; i < 20 && !(drawn.offsetHeight > 150 && drawn.textContent.trim()); i += 1) await new Promise((r) => setTimeout(r, 250));
      if (!(drawn.offsetHeight > 150 && drawn.textContent.trim())) throw new Error('page vide');
      if (!wanted()) return;
      page.dataset.ok = '1';
      header(); fit();
      page.classList.remove('nh-wait');
      box.style.display = 'none';
    } catch (error) {
      console.warn('mushaf.js indisponible', error);
      failed = true; page.hidden = true; box.style.display = '';
      showToast('Page imprimée indisponible (' + error.message + ') : affichage texte.', 'warn');
    }
  };
  const sync = syncActiveVerseUI;
  syncActiveVerseUI = (...args) => { sync(...args); update(); };
  new MutationObserver(update).observe(box, { childList: true });
  new MutationObserver(update).observe(voice, { attributes: true, attributeFilter: ['class'] });
  update();
})();

// Petite bulle « Affichage » : changer de mode sans passer par les réglages.
(() => {
  const menu = document.createElement('details');
  menu.className = 'nh-view';
  menu.innerHTML = '<summary aria-label="Changer l’affichage">Aa</summary><div><button type="button" data-v="mushaf">Page du Mushaf</button><button type="button" data-v="verse">Verset par verset</button><button type="button" data-v="settings">Réglages d’affichage</button></div>';
  document.body.appendChild(menu);
  menu.addEventListener('click', (e) => {
    const v = e.target.dataset && e.target.dataset.v;
    if (!v) return;
    menu.open = false;
    if (v === 'settings') return openSettings();
    setViewMode(v);
    if (v === 'mushaf') {
      // Sortir aussi du texte agrandi et revenir au plein écran sur téléphone.
      const livre = [...document.querySelectorAll('#nhTop button')].find((b) => b.textContent === 'Livre');
      if (livre) livre.click();
      if (window.innerWidth <= 640) document.body.classList.add('nh-focus');
    }
    window.dispatchEvent(new Event('resize'));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  document.addEventListener('click', (e) => { if (!menu.contains(e.target)) menu.open = false; });
})();

// Langue de la traduction du Coran (éditions fournies par alquran.cloud).
(() => {
  const menu = document.querySelector('.nh-view > div');
  if (!menu) return;
  const langs = [['fr.hamidullah', 'Français'], ['en.sahih', 'English'], ['es.cortes', 'Español'], ['tr.diyanet', 'Türkçe'],
    ['de.bubenheim', 'Deutsch'], ['id.indonesian', 'Bahasa Indonesia'], ['ur.jalandhry', 'اردو'], ['bn.bengali', 'বাংলা'], ['ru.kuliev', 'Русский']];
  const select = document.createElement('select');
  select.setAttribute('aria-label', 'Langue de la traduction');
  langs.forEach(([id, name]) => select.add(new Option(name, id)));
  select.value = localStorage.getItem('nh_lang') || 'fr.hamidullah';
  select.addEventListener('change', () => {
    localStorage.setItem('nh_lang', select.value);
    state.versesCache = {};
    setViewMode('verse');
    loadAndRenderSurah(state.currentSurah);
    menu.parentElement.open = false;
  });
  menu.appendChild(select);
})();
