
    // -----------------------------------------------------------------------
    // 6. QURAN API FETCHING (ALL 114 SURAHS, FRENCH TRANSLATION, TAFSIR)
    // -----------------------------------------------------------------------
    function populateSurahSelect() {
      const sel = document.getElementById('surahSelect');
      sel.innerHTML = SURAHS_META.map(([num, enName, arName, frName, count]) =>
        `<option value="${num}">${num}. ${enName} · ${frName}</option>`
      ).join('');
      sel.value = String(state.currentSurah);
      renderMemorizedVerseSelector();
    }

    function renderMemorizedVerseSelector() {
      const container = document.getElementById('memorizedVerseCheckboxes');
      const countLabel = document.getElementById('memorizedVerseCount');
      if (!container || !countLabel) return;
      const meta = SURAHS_META[state.currentSurah - 1] || SURAHS_META[0];
      const total = Number(meta[4]) || 0;
      const known = Array.from({ length: total }, (_, i) => i + 1)
        .filter((ayah) => state.memorizedVerses.includes(`${state.currentSurah}:${ayah}`)).length;
      countLabel.textContent = `${known}/${total} versets connus`;
      container.innerHTML = Array.from({ length: total }, (_, i) => {
        const ayah = i + 1;
        const checked = state.memorizedVerses.includes(`${state.currentSurah}:${ayah}`);
        return `<label class="flex items-center justify-center gap-1 rounded-lg border px-1.5 py-2 text-xs font-semibold cursor-pointer transition ${checked ? 'bg-emerald-100 dark:bg-emerald-900/40 border-emerald-400 text-emerald-800 dark:text-emerald-200' : 'bg-white dark:bg-slate-900 border-stone-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'}">
          <input type="checkbox" class="rounded text-emerald-600 focus:ring-emerald-500" ${checked ? 'checked' : ''} onchange="toggleMemorizedVerse(${state.currentSurah}, ${ayah})" />
          <span>${ayah}</span>
        </label>`;
      }).join('');
    }

    function stepSurah(delta) {
      let next = state.currentSurah + delta;
      if (next < 1) next = 114;
      if (next > 114) next = 1;
      selectSurah(next, false);
    }

    async function selectSurah(surahNum, autoPlayFirst = false) {
      state.currentSurah = surahNum;
      state.currentVerseIndex = 0;
      state.mushafPage = null;
      document.getElementById('surahSelect').value = String(surahNum);
      renderMemorizedVerseSelector();
      saveState();
      updateSurahBanner();
      await loadAndRenderSurah(surahNum);
      prepareAudioForVerse(0, autoPlayFirst, true);
    }

    function updateSurahBanner() {
      const book = currentBook();
      const bt = document.getElementById('bookToolbarTitle');
      if (bt) bt.textContent = book ? book.title : '';
      if (book) {
        const n = (book.items || []).length;
        document.getElementById('surahNumberBadge').textContent = book.category || 'Livre';
        document.getElementById('surahRevelationBadge').textContent = 'Livre';
        document.getElementById('surahAyahCountBadge').textContent = `${n} passage${n > 1 ? 's' : ''}`;
        document.getElementById('surahTitleDisplay').textContent = book.title;
        document.getElementById('surahArabicNameDisplay').textContent = '';
        return;
      }
      const meta = SURAHS_META[state.currentSurah - 1] || SURAHS_META[0];
      const [num, enName, arName, frName, count, revType, juz] = meta;
      document.getElementById('surahNumberBadge').textContent = `Sourate ${num} • Juz ${juz}`;
      document.getElementById('surahRevelationBadge').textContent = revType;
      document.getElementById('surahAyahCountBadge').textContent = `${count} Versets`;
      document.getElementById('surahTitleDisplay').textContent = `${enName} — ${frName}`;
      document.getElementById('surahArabicNameDisplay').textContent = `سُورَةُ ${arName}`;
    }

    function generatePhoneticFallback(arabicText) {
      if (!arabicText) return '';
      const map = {
        'ا': 'a', 'أ': 'a', 'إ': 'i', 'آ': 'aa', 'ب': 'b', 'ت': 't', 'ث': 'th',
        'ج': 'j', 'ح': 'h', 'خ': 'kh', 'د': 'd', 'ذ': 'dh', 'ر': 'r', 'ز': 'z',
        'س': 's', 'ش': 'sh', 'ص': 's', 'ض': 'd', 'ط': 't', 'ظ': 'z', 'ع': "'",
        'غ': 'gh', 'ف': 'f', 'ق': 'q', 'ك': 'k', 'ل': 'l', 'م': 'm', 'ن': 'n',
        'ه': 'h', 'و': 'w', 'ي': 'y', 'ى': 'a', 'ة': 'h', 'ء': "'"
      };
      const cleaned = arabicText.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '');
      return cleaned.split(/\s+/).map(word =>
        word.split('').map(ch => map[ch] || '').join('')
      ).filter(Boolean).join(' ');
    }

    // Les fichiers de tafsir sont une liste de versets ({ surah, ayah, text }).
    function tafsirMapFrom(data) {
      const list = Array.isArray(data) ? data : (data && Array.isArray(data.ayahs) ? data.ayahs : []);
      const map = {};
      list.forEach((a) => {
        const n = a && (a.ayah || a.verse || a.numberInSurah);
        if (n && typeof a.text === 'string' && a.text.trim()) map[n] = a.text;
      });
      return map;
    }
    // Choix : une édition du catalogue (identifiant) ou une ressource importée (« res:ID »).
    async function fetchTafsirForSurah(surahNum, choice) {
      const base = '311a038bf532fa84566ca1bb2cdbeb210da3d5ed/tafsir';
      const urls = String(choice).startsWith('res:')
        ? [`/api/resources/${encodeURIComponent(String(choice).slice(4))}/${surahNum}`]
        : [`https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@${base}/${choice}/${surahNum}.json`, `https://raw.githubusercontent.com/spa5k/tafsir_api/${base}/${choice}/${surahNum}.json`];
      for (const url of urls) {
        try {
          const res = await fetch(url);
          if (!res.ok) continue;
          const map = tafsirMapFrom(await res.json());
          if (Object.keys(map).length) return map;
        } catch (_) {}
      }
      return {};
    }
    function tafsirName() {
      const select = document.getElementById('tafsirSourceSelect');
      const option = select && select.options && [...select.options].find((o) => o.value === state.tafsirSource);
      return (option && option.textContent) || 'Tafsir';
    }
    // Un texte en français ou en anglais se lit de gauche à droite, avec la police de l'interface.
    function tafsirStyle(text) {
      const first = /[A-Za-zÀ-ɏЀ-ӿ\u0590-\u08FF]/.exec(String(text || ''));
      return first && /[\u0590-\u08FF]/.test(first[0])
        ? 'direction:rtl;text-align:right;white-space:pre-line'
        : 'direction:ltr;text-align:left;white-space:pre-line;font-family:Inter,system-ui,sans-serif;font-size:.95rem;line-height:1.7';
    }

    async function loadAndRenderSurah(surahNum) {
      if (isBookMode()) { renderBookItems(); return; }
      const cacheKey = `${surahNum}_${state.tafsirSource}`;
      const container = document.getElementById('surahContentContainer');

      if (state.versesCache[cacheKey]) {
        renderSurahVerses(state.versesCache[cacheKey]);
        return;
      }

      container.innerHTML = `<div class="nh-skeleton" role="status" aria-label="Chargement de la sourate ${surahNum}"><i></i><i></i><i></i><i></i><i></i></div>`;

      try {
        const endpoint = `https://api.alquran.cloud/v1/surah/${surahNum}/editions/quran-uthmani,en.transliteration,${localStorage.getItem('nh_lang') || 'fr.hamidullah'}`;
        const res = await fetch(endpoint);
        if (!res.ok) throw new Error('API response not OK');
        const data = await res.json();
        if (!data.data || !Array.isArray(data.data) || data.data.length < 3) {
          throw new Error('Incomplete editions payload');
        }

        const arEdition = data.data[0].ayahs || [];
        const trEdition = data.data[1].ayahs || [];
        const frEdition = data.data[2].ayahs || [];
        const tafsirMap = await fetchTafsirForSurah(surahNum, state.tafsirSource);

        const merged = arEdition.map((ayah, idx) => {
          const vNum = ayah.numberInSurah || idx + 1;
          return {
            numberInSurah: vNum,
            page: Number(ayah.page) || 0,
            ar: ayah.text,
            phon: (trEdition[idx] && trEdition[idx].text) || generatePhoneticFallback(ayah.text),
            fr: (frEdition[idx] && frEdition[idx].text) || '',
            tafsir: tafsirMap[vNum] || 'Tafsir momentanément indisponible. Vérifiez votre connexion : il sera rechargé à la prochaine ouverture de la sourate.'
          };
        });

        // Un tafsir vide n'est pas gardé en mémoire : il sera redemandé au prochain affichage.
        if (Object.keys(tafsirMap).length) state.versesCache[cacheKey] = merged;
        renderSurahVerses(merged);
      } catch (err) {
        const fallback = LOCAL_FALLBACK_SURAHS[surahNum];
        if (fallback) {
          state.versesCache[cacheKey] = fallback;
          renderSurahVerses(fallback);
          showToast('Mode hors-ligne / secours local activé pour cette sourate.', 'warn');
        } else {
          container.innerHTML = `<div class="nh-state" role="alert"><b>La sourate n’a pas pu être chargée</b><p>Vérifiez votre connexion, puis réessayez.</p><button type="button" class="nh-btn" onclick="selectSurah(${Number(surahNum)})">Réessayer</button></div>`;
        }
      }
    }

    // -----------------------------------------------------------------------
    // 7. DISPLAY OPTIONS: MUSHAF VS VERSE-BY-VERSE, LAYERS, HIFZ MASKING
    // -----------------------------------------------------------------------
    function setViewMode(mode) {
      state.viewMode = mode;
      saveState();
      syncViewModeButtons();
      const cacheKey = `${state.currentSurah}_${state.tafsirSource}`;
      if (state.versesCache[cacheKey]) {
        renderSurahVerses(state.versesCache[cacheKey]);
        syncActiveVerseUI(state.currentVerseIndex, true);
      }
    }

    function syncViewModeButtons() {
      const vBtn = document.getElementById('viewModeVerseBtn');
      const mBtn = document.getElementById('viewModeMushafBtn');
      if (state.viewMode === 'verse') {
        vBtn.className = 'py-1.5 px-2 rounded-lg text-xs font-bold bg-noor-600 text-white shadow-xs transition';
        mBtn.className = 'py-1.5 px-2 rounded-lg text-xs font-bold text-slate-600 dark:text-slate-300 transition';
      } else {
        mBtn.className = 'py-1.5 px-2 rounded-lg text-xs font-bold bg-noor-600 text-white shadow-xs transition';
        vBtn.className = 'py-1.5 px-2 rounded-lg text-xs font-bold text-slate-600 dark:text-slate-300 transition';
      }
    }

    function updateDisplayOptions() {
      state.showArabic = document.getElementById('toggleArabic').checked;
      state.showPhonetics = document.getElementById('togglePhonetics').checked;
      state.showFrench = document.getElementById('toggleFrench').checked;
      state.showTafsir = document.getElementById('toggleTafsir').checked;
      try {
        const { showArabic, showPhonetics, showFrench, showTafsir } = state;
        localStorage.setItem('noorhifz_display_v2', JSON.stringify({ showArabic, showPhonetics, showFrench, showTafsir }));
      } catch (_) {}
      rerenderReader();
    }

    async function changeTafsirSource(slug) {
      state.tafsirSource = slug;
      saveState();
      state.showTafsir = true;
      document.getElementById('toggleTafsir').checked = true;
      await loadAndRenderSurah(state.currentSurah);
    }

    function setHifzMaskMode(mode) {
      state.hifzMaskMode = mode;
      saveState();
      rerenderReader();
    }

    // Indice : révèle le prochain mot caché du verset en cours (révélation progressive).
    function revealNextHidden() {
      const scope = document.getElementById(`mushaf-verse-${state.currentVerseIndex}`) || document.getElementById(`verse-card-${state.currentVerseIndex}`);
      const next = scope && scope.querySelector('.hifz-hidden-word:not(.hifz-revealed-word)');
      if (next) next.classList.add('hifz-revealed-word');
      else showToast('Rien de plus à révéler dans ce verset.', 'info');
    }

    function revealAllMasked() {
      document.querySelectorAll('.hifz-masked-block').forEach(el => el.classList.add('revealed'));
      document.querySelectorAll('.hifz-hidden-word').forEach(el => el.classList.add('hifz-revealed-word'));
      showToast('Tous les passages masqués sont révélés.', 'info');
    }

    function formatArabicWithHifzMask(arabicText) {
      if (!arabicText) return '';
      const words = arabicText.trim().split(/\s+/);
      // Plan de masquage calculé par hifz-core.js (le « hasard » est fixé par le texte du verset : stable d'un affichage à l'autre).
      const plan = NHHifz.maskPlan(state.hifzMaskMode, words.length, arabicText);
      const pick = state.hifzMaskMode === 'pick';
      return words.map((word, idx) => {
        const shouldHide = plan[idx];
        const classes = shouldHide ? 'voice-word hifz-hidden-word px-1' : 'voice-word';
        // Mode « Je choisis » : un toucher masque ou réaffiche le mot. Autres modes : un toucher révèle le mot caché.
        const click = shouldHide ? `onclick="event.stopPropagation(); this.classList.toggle('hifz-revealed-word')" title="Cliquer pour révéler"`
          : pick ? `onclick="event.stopPropagation(); this.classList.remove('hifz-revealed-word'); this.classList.toggle('hifz-hidden-word'); this.classList.toggle('px-1')" title="Toucher pour masquer ou réafficher ce mot"` : '';
        return `<span class="${classes}" data-word-index="${idx}" ${click}>${escapeHtml(word)}</span>`;
      }).join(' ');
    }

    function updateVoiceWordHighlights(statuses, currentIndex) {
      const selector = `#verse-card-${state.currentVerseIndex} .voice-word, #mushaf-verse-${state.currentVerseIndex} .voice-word`;
      document.querySelectorAll(selector).forEach((el) => {
        const index = Number(el.dataset.wordIndex);
        el.classList.remove('text-emerald-600', 'dark:text-emerald-300', 'text-rose-600', 'dark:text-rose-300', 'underline', 'decoration-2', 'underline-offset-8', 'decoration-amber-500');
        if (statuses[index] === 'correct') el.classList.add('text-emerald-600', 'dark:text-emerald-300');
        else if (statuses[index] === 'error') el.classList.add('text-rose-600', 'dark:text-rose-300');
        else if (index === currentIndex) el.classList.add('underline', 'decoration-2', 'underline-offset-8', 'decoration-amber-500');
      });
    }

    function goMushafPage(delta) {
      const verses = state.versesCache[`${state.currentSurah}_${state.tafsirSource}`] || [];
      const pages = [...new Set(verses.map((v) => v.page))].filter(Boolean);
      const at = pages.indexOf(state.mushafPage), to = at + delta;
      if (at < 0 || to < 0 || to >= pages.length) {
        const next = state.currentSurah + delta; if (next < 1 || next > 114) return;
        state.mushafWantLast = delta < 0; selectSurah(next); window.scrollTo({ top: 0, behavior: 'smooth' }); return;
      }
      state.mushafPage = pages[to]; state.currentVerseIndex = verses.findIndex((v) => v.page === pages[to]);
      renderSurahVerses(verses); window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    const toArDigits = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
    function renderSurahVerses(verses) {
      if (isBookMode()) { renderBookItems(); return; }
      const container = document.getElementById('surahContentContainer');
      if (!verses || verses.length === 0) {
        container.innerHTML = `<p class="text-center py-10 text-sm text-slate-500">Aucun verset disponible.</p>`;
        return;
      }

      const tafsirLabel = escapeHtml(tafsirName());

      container.classList.toggle('mushaf-clean', state.viewMode === 'mushaf');
      // MUSHAF VIEW
      if (state.viewMode === 'mushaf') {
        const hasPages = verses.every((v) => v.page > 0);
        const pageList = hasPages ? [...new Set(verses.map((v) => v.page))] : [];
        let pageNo = 0;
        if (hasPages) {
          pageNo = state.mushafWantLast ? pageList[pageList.length - 1] : (pageList.includes(state.mushafPage) ? state.mushafPage : (verses[state.currentVerseIndex] || verses[0]).page);
          state.mushafWantLast = false; state.mushafPage = pageNo;
        }
        const pageIdx = verses.map((_, i) => i).filter((i) => !hasPages || verses[i].page === pageNo);
        const mushafBody = pageIdx.map((idx) => {
          const v = verses[idx];
          const isCurrent = idx === state.currentVerseIndex;
          const maskedVerseClass = '';
          const activeMushafClass = isCurrent ? 'mushaf-verse-active' : '';
          return state.showArabic
            ? `<span id="mushaf-verse-${idx}" class="${maskedVerseClass} ${activeMushafClass} cursor-pointer" onclick="handleVerseClick(${idx}, this)">${formatArabicWithHifzMask(v.ar)}</span><span class="ayah-end" aria-label="Verset ${v.numberInSurah}">${toArDigits(v.numberInSurah)}</span>`
            : `<span class="ayah-end">${toArDigits(v.numberInSurah)}</span>`;
        }).join(' ');

        const secondaryNotes = (state.showPhonetics || state.showFrench || state.showTafsir)
          ? `<div class="mt-6 pt-5 border-t border-stone-200/80 dark:border-slate-800 space-y-3 text-left">
              ${pageIdx.map(i => verses[i]).map(v => `
                <div class="p-3 rounded-2xl bg-stone-50/90 dark:bg-slate-800/60 border border-stone-200/60 dark:border-slate-700/60 space-y-1">
                  <div class="text-xs font-bold text-noor-700 dark:text-noor-400">Verset ${v.numberInSurah}</div>
                  ${state.showPhonetics ? `<p class="text-xs text-slate-500 dark:text-slate-400 italic">${escapeHtml(v.phon)}</p>` : ''}
                  ${state.showFrench ? `<p class="text-xs sm:text-sm text-slate-800 dark:text-slate-200">${escapeHtml(v.fr)}</p>` : ''}
                  ${state.showTafsir ? `<p class="quran-text text-base text-slate-700 dark:text-slate-300 bg-white/70 dark:bg-slate-900/60 p-2.5 rounded-xl mt-1" style="${tafsirStyle(v.tafsir)}"><span class="text-xs font-sans font-bold text-gold-600 block text-left mb-1">${tafsirLabel} :</span>${escapeHtml(v.tafsir)}</p>` : ''}
                </div>
              `).join('')}
            </div>`
          : '';

        container.innerHTML = `
          <div class="max-w-3xl mx-auto px-1 sm:px-4 py-2">
            ${state.showArabic ? `<div class="madani-sheet"><div class="mushaf-page text-slate-900 dark:text-slate-100">${mushafBody}</div>${hasPages ? `<div class="madani-foot"><button type="button" onclick="goMushafPage(-1)" aria-label="Page précédente">‹ Précédente</button><span>${toArDigits(pageNo)}</span><button type="button" onclick="goMushafPage(1)" aria-label="Page suivante">Suivante ›</button></div>` : ''}</div>` : '<p class="text-center text-sm text-slate-500">Activez la couche Arabe pour voir la page Mushaf.</p>'}
            ${secondaryNotes}
          </div>
        `;
        return;
      }

      // VERSE-BY-VERSE VIEW
      container.innerHTML = `<div class="space-y-3.5">${verses.map((v, idx) => {
        const isCurrent = idx === state.currentVerseIndex;
        const maskedClass = '';
        return `
          <article id="verse-card-${idx}" onclick="handleCardSelect(${idx})" class="rounded-2xl p-4 sm:p-5 border transition-all duration-200 cursor-pointer ${
            isCurrent
              ? 'verse-card-active'
              : 'bg-white/95 dark:bg-slate-900/80 border-stone-200/80 dark:border-slate-800 hover:border-noor-300'
          }">
            <div class="flex items-center justify-between gap-2 mb-2">
              <span class="px-2.5 py-1 rounded-full text-xs font-extrabold bg-noor-100 dark:bg-noor-900/70 text-noor-800 dark:text-noor-200">
                ${state.currentSurah}:${v.numberInSurah}
              </span>
              <div class="flex items-center gap-1">
                <button type="button" onclick="event.stopPropagation(); selectAndPlayVerse(${idx})" class="w-8 h-8 rounded-full flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-noor-100 dark:hover:bg-noor-900 hover:text-noor-700 transition" aria-label="Écouter le verset ${v.numberInSurah}" title="Écouter">
                  <svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>
                </button>
                <button type="button" onclick="event.stopPropagation(); toggleVerseReviewed(${state.currentSurah}, ${v.numberInSurah})" class="w-8 h-8 rounded-full flex items-center justify-center transition ${
                  isVerseReviewed(state.currentSurah, v.numberInSurah)
                    ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300'
                    : 'text-slate-400 hover:bg-stone-100 dark:hover:bg-slate-800 hover:text-noor-700'
                }" aria-pressed="${isVerseReviewed(state.currentSurah, v.numberInSurah)}" aria-label="${isVerseReviewed(state.currentSurah, v.numberInSurah) ? 'Verset révisé (annuler)' : 'Marquer le verset comme révisé'}" title="${isVerseReviewed(state.currentSurah, v.numberInSurah) ? 'Révisé' : 'Marquer comme révisé'}">
                  <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>
                </button>
              </div>
            </div>

            ${state.showArabic ? `
              <div onclick="event.stopPropagation(); handleVerseClick(${idx}, this)" class="quran-text text-2xl sm:text-3xl text-slate-900 dark:text-white mb-2.5 ${maskedClass}">
                ${formatArabicWithHifzMask(v.ar)}
              </div>
            ` : ''}

            ${state.showPhonetics ? `
              <p class="text-xs sm:text-sm text-noor-700 dark:text-noor-400 italic mb-1.5">${escapeHtml(v.phon)}</p>
            ` : ''}

            ${state.showFrench ? `
              <p class="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed" dir="auto">${escapeHtml(v.fr)}</p>
            ` : ''}

            ${state.showTafsir ? `
              <div class="mt-3 pt-3 border-t border-stone-100 dark:border-slate-800 rounded-xl bg-amber-50/50 dark:bg-slate-800/60 p-3">
                <p class="text-[11px] font-bold uppercase tracking-wider text-gold-600 dark:text-gold-400 mb-1">${tafsirLabel}</p>
                <p class="quran-text text-lg text-slate-800 dark:text-slate-200" style="${tafsirStyle(v.tafsir)}">${escapeHtml(v.tafsir)}</p>
              </div>
            ` : ''}
          </article>
        `;
      }).join('')}</div>`;
    }

    function handleCardSelect(idx) {
      prepareAudioForVerse(idx, false, false);
    }

    function handleVerseClick(idx, el) {
      if (state.hifzMaskMode === 'verses' && el && el.classList.contains('hifz-masked-block')) {
        el.classList.toggle('revealed');
      }
      prepareAudioForVerse(idx, false, false);
    }

    function isVerseReviewed(surah, ayah) {
      return state.reviewedVerses.includes(`${surah}:${ayah}`);
    }

    function toggleMemorizedVerse(surah, ayah) {
      const key = `${surah}:${ayah}`;
      const idx = state.memorizedVerses.indexOf(key);
      if (idx >= 0) state.memorizedVerses.splice(idx, 1);
      else state.memorizedVerses.push(key);
      const meta = SURAHS_META[surah - 1] || SURAHS_META[0];
      const allKnown = Array.from({ length: Number(meta[4]) || 0 }, (_, i) => `${surah}:${i + 1}`)
        .every((verseKey) => state.memorizedVerses.includes(verseKey));
      if (allKnown && !state.memorizedSurahs.includes(surah)) state.memorizedSurahs.push(surah);
      if (!allKnown) state.memorizedSurahs = state.memorizedSurahs.filter((num) => num !== surah);
      saveState();
      renderMemorizedVerseSelector();
      renderDashboard();
    }

    function toggleVerseReviewed(surah, ayah) {
      const key = `${surah}:${ayah}`;
      const idx = state.reviewedVerses.indexOf(key);
      if (idx >= 0) state.reviewedVerses.splice(idx, 1);
      else { state.reviewedVerses.push(key); if (window.nhRev) nhRev.record([[key, 'good']]); }   // « révisé » compte comme une révision réussie
      saveState();
      const cacheKey = `${state.currentSurah}_${state.tafsirSource}`;
      if (state.versesCache[cacheKey]) renderSurahVerses(state.versesCache[cacheKey]);
    }
