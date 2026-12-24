

    // -----------------------------------------------------------------------
    // MODE « LIVRE » : réviser un kitab (Kutub) avec le même affichage, le même masquage
    // et le même bouton « Réciter » que pour le Coran. Choix dans Réglages → « Je révise ».
    // -----------------------------------------------------------------------
    const AR_LETTER = /[\u0621-\u064A]/;
    let bookCache = { items: null, list: [] };
    function currentBook() {
      if (!state.studySource || state.studySource === 'quran') return null;
      return state.kutub.find((k) => k && k.id === state.studySource) || null;
    }
    function isBookMode() { return !!currentBook(); }
    // Un passage peut être « arabe — français » (packs préinstallés) : on récite la partie arabe.
    function bookEntry(item, i) {
      const raw = String(item == null ? '' : item).trim();
      let ar = raw, fr = '';
      const cut = raw.indexOf(' — ');
      if (cut > 0 && AR_LETTER.test(raw.slice(0, cut))) { ar = raw.slice(0, cut).trim(); fr = raw.slice(cut + 3).trim(); }
      return { numberInSurah: i + 1, ar, fr, phon: '', tafsir: '', page: 0 };
    }
    function bookVerses() {
      const b = currentBook();
      if (!b) return [];
      if (bookCache.items !== b.items) bookCache = { items: b.items, list: (b.items || []).map(bookEntry) };
      return bookCache.list;
    }
    // « Sourate » de contexte pour la recherche : 0 = le livre (aucune sourate).
    function finderCtxSurah() { return isBookMode() ? 0 : state.currentSurah; }
    function bookCorpusKey(b) { return `book:${b.id}:${(b.items || []).length}`; }

    function studySourceOptionsHtml() {
      return `<option value="quran" ${state.studySource === 'quran' ? 'selected' : ''}>Le Coran</option>` +
        state.kutub.filter(Boolean).map((k) => `<option value="${escapeHtml(k.id)}" ${state.studySource === k.id ? 'selected' : ''}>${escapeHtml(k.title)}</option>`).join('');
    }
    function populateStudySourceSelect() {
      const sel = document.getElementById('studySourceSelect');
      if (sel) sel.innerHTML = studySourceOptionsHtml();
    }
    function setStudySource(id, opts = {}) {
      if (id !== 'quran' && !state.kutub.some((k) => k && k.id === id)) id = 'quran';
      if (id === state.studySource) { populateStudySourceSelect(); return; }
      if (state.isLiveVoiceActive || state.liveVoiceStarting) { state.liveVoiceStarting = false; stopAutoFollow(); }
      const audioEl = document.getElementById('quranAudio');
      if (audioEl && !audioEl.paused) audioEl.pause();
      state.studySource = id;
      state.currentVerseIndex = 0;
      state.mushafPage = null;
      if (opts.persist !== false) saveState();
      document.body.classList.toggle('book-mode', isBookMode());
      populateStudySourceSelect();
      updateSurahBanner();
      const box = document.getElementById('recitationFeedbackBox');
      if (box) box.innerHTML = '';
      if (isBookMode()) { renderBookItems(); showToast(`Je révise : ${currentBook().title}`, 'success'); }
      else { loadAndRenderSurah(state.currentSurah).then(() => prepareAudioForVerse(0, false, false)); if (opts.persist !== false) showToast('Je révise : le Coran', 'success'); }
    }
    function rerenderReader() {
      if (isBookMode()) { renderBookItems(); return; }
      const cacheKey = `${state.currentSurah}_${state.tafsirSource}`;
      if (state.versesCache[cacheKey]) renderSurahVerses(state.versesCache[cacheKey]);
    }
    function stepBookItem(delta) {
      const n = bookVerses().length;
      if (!n) return;
      syncActiveVerseUI(Math.max(0, Math.min(n - 1, state.currentVerseIndex + delta)), true);
    }
    function syncActiveBookItem(index, shouldScroll) {
      document.querySelectorAll('[id^="mushaf-verse-"]').forEach((el) => el.classList.remove('mushaf-verse-active'));
      const el = document.getElementById(`mushaf-verse-${index}`);
      if (!el) return;
      el.classList.add('mushaf-verse-active');
      if (shouldScroll && state.autoScroll) el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
    }
    function renderBookItems() {
      const container = document.getElementById('surahContentContainer');
      const book = currentBook();
      if (!container || !book) return;
      const list = bookVerses();
      container.classList.add('mushaf-clean');
      if (!list.length) { container.innerHTML = '<p class="text-center py-10 text-sm text-slate-500">Ce livre est vide.</p>'; return; }
      if (state.currentVerseIndex >= list.length) state.currentVerseIndex = 0;
      const body = list.map((v, idx) => `<div class="nh-book-item"><span id="mushaf-verse-${idx}" class="${idx === state.currentVerseIndex ? 'mushaf-verse-active' : ''} cursor-pointer" onclick="handleVerseClick(${idx}, this)">${state.showArabic ? formatArabicWithHifzMask(v.ar) : ''}</span><span class="ayah-end" aria-label="Passage ${v.numberInSurah}">${toArDigits(v.numberInSurah)}</span>${state.showFrench && v.fr ? `<p class="nh-book-fr">${escapeHtml(v.fr)}</p>` : ''}</div>`).join('');
      container.innerHTML = `<div id="nhBookTop"><button type="button" aria-label="Quitter le plein écran" onclick="document.body.classList.remove('nh-focus');window.scrollTo({top:0,behavior:'smooth'})">☰</button><div class="nh-title"><b>${escapeHtml(book.title)}</b><small>${list.length} passage${list.length > 1 ? 's' : ''}</small></div><button type="button" aria-label="Réglages" onclick="openSettings()">⚙</button></div><div class="max-w-3xl mx-auto px-1 sm:px-4 py-2"><div class="madani-sheet"><div class="mushaf-page nh-book-page text-slate-900 dark:text-slate-100">${body}</div></div></div>`;
    }

    function showToast(message, type = 'info') {
      const container = document.getElementById('toastContainer');
      const el = document.createElement('div');
      const colors = {
        info: 'bg-slate-900 text-white dark:bg-slate-800 border-slate-700',
        success: 'bg-noor-700 text-white border-noor-500',
        warn: 'bg-amber-600 text-white border-amber-400',
      };
      el.className = `pointer-events-auto px-4 py-2.5 rounded-2xl border shadow-lg text-xs sm:text-sm font-medium transition-all ${colors[type] || colors.info}`;
      el.textContent = message;
      container.appendChild(el);
      setTimeout(() => {
        el.style.opacity = '0';
        setTimeout(() => el.remove(), 250);
      }, 3000);
    }

    // -----------------------------------------------------------------------
    // 3. SYNCHRONIZED ACTIVE VERSE HIGHLIGHT & AUTO-SCROLL ENGINE
    // -----------------------------------------------------------------------
    function toggleAutoScroll() {
      state.autoScroll = !state.autoScroll;
      saveState();
      syncAutoScrollButtonUI();
      showToast(state.autoScroll ? 'Auto-scroll centré activé.' : 'Auto-scroll désactivé.', 'info');
    }

    // ---- Son d'erreur (façon Tarteel) : petit « buzz » grave généré par le navigateur, sans fichier audio ----
    let errorAudioCtx = null;
    function primeErrorSound() {
      // à appeler depuis un geste de l'utilisateur (clic sur « Réciter ») : les navigateurs l'exigent
      try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        if (!errorAudioCtx) errorAudioCtx = new Ctx();
        if (errorAudioCtx.state === 'suspended') errorAudioCtx.resume();
      } catch (_) { /* son facultatif */ }
    }
    // Historique des erreurs par verset (local, façon Tarteel) : fréquence -> couleur
    function recordVerseError(v) {
      if (!v || !v.s || !v.a) return;
      const key = `${v.s}:${v.a}`;
      state.verseErrors[key] = (Number(state.verseErrors[key]) || 0) + 1;
      saveState();
    }
    function errorLevel(n) { return n >= 5 ? ['Fréquente', 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-200'] : n >= 3 ? ['Modérée', 'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-200'] : n === 2 ? ['Occasionnelle', 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-200'] : ['Rare', 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200']; }
    function renderFragileVerses() {
      const box = document.getElementById('fragileVersesList');
      if (!box) return;
      const rows = Object.entries(state.verseErrors || {}).filter(([, n]) => Number(n) > 0).sort((a, b) => b[1] - a[1]).slice(0, 12);
      if (!rows.length) { box.innerHTML = '<p class="text-xs text-slate-500 dark:text-slate-400">Aucune erreur enregistrée pour le moment. Récitez avec le suivi pour alimenter cet historique.</p>'; return; }
      box.innerHTML = rows.map(([key, n]) => {
        const [s, a] = key.split(':').map(Number); const [label, cls] = errorLevel(n);
        const name = (SURAHS_META[s - 1] || [])[1] || `Sourate ${s}`;
        return `<button type="button" onclick="selectSurah(${s}); switchTab('quran')" class="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-semibold border border-stone-200 dark:border-slate-700 text-left"><span>${name} · verset ${a}</span><span class="px-2 py-0.5 rounded-full ${cls}">${label} · ${n}×</span></button>`;
      }).join('');
    }
    function clearVerseErrors() {
      if (!confirm('Effacer tout l’historique des erreurs ?')) return;
      state.verseErrors = {}; saveState(); renderFragileVerses();
    }
    function playErrorSound() {
      if (!state.errorSound) return;
      try { if (navigator.vibrate) navigator.vibrate(120); } catch (_) {}
      try {
        primeErrorSound();
        const ctx = errorAudioCtx;
        if (!ctx) return;
        const t0 = ctx.currentTime;
        // Petit « toc » sourd (bois), court et discret.
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(190, t0);
        osc.frequency.exponentialRampToValueAtTime(95, t0 + 0.1);
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.exponentialRampToValueAtTime(0.3, t0 + 0.006);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.16);
        osc.connect(gain); gain.connect(ctx.destination);
        osc.start(t0); osc.stop(t0 + 0.18);
      } catch (_) { /* son facultatif */ }
    }
    function toggleErrorSound() {
      state.errorSound = !state.errorSound;
      saveState();
      syncErrorSoundButtonUI();
      if (state.errorSound) playErrorSound();
    }
    function setEngine(value) {
      if (value === 'precise' && !preciseSupported()) {
        showToast('Le mode précis n’est pas pris en charge par ce navigateur.', 'info');
        value = 'fast';
        const sel = document.getElementById('engineSelect'); if (sel) sel.value = 'fast';
      }
      if (!['fast', 'precise'].includes(value)) value = 'fast';
      state.engine = value;
      PRECISE.disabled = false;
      saveState();
      showToast(value === 'precise' ? 'Mode précis : touchez « Télécharger le modèle » ou « Réciter » (une seule fois).' : 'Mode rapide (reconnaissance du navigateur).', 'info');
    }
    function setTolerance(value) {
      if (!['soft', 'normal', 'strict'].includes(value)) value = 'soft';
      state.tolerance = value;
      saveState();
      showToast(value === 'soft' ? 'Tolérance souple : récitez à votre rythme.' : value === 'normal' ? 'Tolérance normale.' : 'Tolérance stricte : la moindre différence est signalée.', 'info');
    }
    function syncErrorSoundButtonUI() {
      const btn = document.getElementById('errorSoundToggleBtn');
      if (!btn) return;
      btn.textContent = state.errorSound ? 'Son : ON' : 'Son : OFF';
      btn.className = state.errorSound
        ? 'px-3 py-1.5 rounded-xl text-xs font-bold border border-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 transition'
        : 'px-3 py-1.5 rounded-xl text-xs font-bold border border-stone-200 dark:border-slate-700 bg-stone-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 transition';
    }

    function syncAutoScrollButtonUI() {
      const btn = document.getElementById('autoScrollToggleBtn');
      if (!btn) return;
      if (state.autoScroll) {
        btn.textContent = 'Auto-scroll : ON';
        btn.className = 'px-3 py-1.5 rounded-xl text-xs font-bold border border-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 transition';
      } else {
        btn.textContent = 'Auto-scroll : OFF';
        btn.className = 'px-3 py-1.5 rounded-xl text-xs font-bold border border-stone-200 dark:border-slate-700 bg-stone-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 transition';
      }
    }

    /**
     * Moves the green active frame/highlight to `index` without re-rendering the entire DOM,
     * and smoothly scrolls the active verse into the center of the viewport if autoScroll is ON.
     */
    function syncActiveVerseUI(index, shouldScroll = true) {
      state.currentVerseIndex = index;
      if (isBookMode()) { syncActiveBookItem(index, shouldScroll); return; }
      if (state.viewMode === 'mushaf') {
        const vs = state.versesCache[`${state.currentSurah}_${state.tafsirSource}`];
        if (vs && vs[index] && vs[index].page > 0 && vs[index].page !== state.mushafPage) { state.mushafPage = vs[index].page; renderSurahVerses(vs); }
      }

      // Update Verse-by-Verse cards
      document.querySelectorAll('[id^="verse-card-"]').forEach((card) => {
        card.classList.remove('verse-card-active');
      });

      // Update Mushaf inline verse spans
      document.querySelectorAll('[id^="mushaf-verse-"]').forEach((span) => {
        span.classList.remove('mushaf-verse-active', 'text-noor-700', 'dark:text-noor-300', 'font-bold');
      });

      const targetEl =
        state.viewMode === 'verse'
          ? document.getElementById(`verse-card-${index}`)
          : document.getElementById(`mushaf-verse-${index}`);

      if (targetEl) {
        if (state.viewMode === 'verse') {
          targetEl.classList.add('verse-card-active');
        } else {
          targetEl.classList.add('mushaf-verse-active');
        }

        if (shouldScroll && state.autoScroll) {
          targetEl.scrollIntoView({
            behavior: 'smooth',
            block: 'center',
            inline: 'nearest'
          });
        }
      }
    }
