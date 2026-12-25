
    // -----------------------------------------------------------------------
    // 8. AUDIO PLAYBACK WITH REAL-TIME GREEN BORDER SYNC, SPEED & HIFZ REPEAT
    // -----------------------------------------------------------------------
    const AUDIO_SPEEDS = [0.75, 1, 1.25, 1.5];
    let audioRepeatDone = 0;

    function getPlaybackRate() {
      const saved = Number(localStorage.getItem('nh_speed'));
      return AUDIO_SPEEDS.includes(saved) ? saved : 1;
    }

    function setPlaybackRate(rate, silent = false) {
      const val = AUDIO_SPEEDS.includes(Number(rate)) ? Number(rate) : 1;
      try { localStorage.setItem('nh_speed', String(val)); } catch (_) {}
      const audioEl = document.getElementById('quranAudio');
      if (audioEl) audioEl.playbackRate = val;
      const sel = document.getElementById('audioSpeedSelect');
      if (sel) sel.value = String(val);
      const speedBtn = document.querySelector('#nhActions [data-act="speed"]');
      if (speedBtn) speedBtn.textContent = `${val}×`;
      const miniSpeed = document.getElementById('miniSpeedBadge');
      if (miniSpeed) miniSpeed.textContent = `${val}×`;
      if (!silent) showToast(`Vitesse audio : ${val}×`, 'info');
    }

    function getRepeatCount() {
      const saved = Number(localStorage.getItem('nh_repeat_count'));
      return [1, 3, 5, 10, 0].includes(saved) ? saved : 1;
    }

    function setRepeatCount(count, silent = false) {
      const val = [1, 3, 5, 10, 0].includes(Number(count)) ? Number(count) : 1;
      try { localStorage.setItem('nh_repeat_count', String(val)); } catch (_) {}
      audioRepeatDone = 0;
      const sel = document.getElementById('repeatCountSelect');
      if (sel) sel.value = String(val);
      const toggle = document.getElementById('repeatVerseToggle');
      if (toggle) toggle.checked = (val === 0);
      const repBtn = document.querySelector('#nhActions [data-act="repeat"]');
      if (repBtn) {
        repBtn.textContent = val === 0 ? '∞' : `×${val}`;
        repBtn.setAttribute('aria-pressed', String(val !== 1));
      }
      if (!silent) showToast(val === 0 ? 'Répétition en boucle infinie.' : val === 1 ? 'Lecture simple (1×).' : `Chaque verset sera répété ${val} fois.`, 'info');
    }

    function populateReciterSelect() {
      const sel = document.getElementById('reciterSelect');
      if (!sel) return;
      const groups = new Map();
      Object.entries(RECITERS).forEach(([key, r]) => {
        const g = r.group || 'Récitateurs';
        if (!groups.has(g)) groups.set(g, []);
        groups.get(g).push([key, r]);
      });
      sel.innerHTML = [...groups.entries()].map(([group, list]) =>
        `<optgroup label="${escapeHtml(group)}">${list.map(([k, r]) => `<option value="${escapeHtml(k)}">${escapeHtml(r.name)}</option>`).join('')}</optgroup>`
      ).join('');
      if (!RECITERS[state.reciter]) state.reciter = 'alafasy';
      sel.value = state.reciter;
    }

    function isFullSurahReciter(reciterKey = state.reciter) {
      return (RECITERS[reciterKey] || RECITERS.alafasy).mode === 'surah';
    }

    function syncAudioControlsMode() {
      const full = isFullSurahReciter() && !getTimings();
      const repeatLabel = document.getElementById('repeatAudioLabel');
      const nextLabel = document.getElementById('autoNextAudioLabel');
      const playButton = document.getElementById('playPauseBtn');
      if (repeatLabel) repeatLabel.textContent = full ? 'Boucle sourate' : 'Boucle verset';
      if (nextLabel) nextLabel.textContent = full ? 'Sourate suivante' : 'Verset suivant';
      if (playButton && document.getElementById('quranAudio').paused) setPlayButtonState(false, full);
    }

    function changeReciter(reciterKey) {
      if (!RECITERS[reciterKey]) reciterKey = 'alafasy';
      const audioEl = document.getElementById('quranAudio');
      const wasPlaying = !audioEl.paused;
      state.reciter = reciterKey;
      saveState();
      const sel = document.getElementById('reciterSelect');
      if (sel && sel.value !== reciterKey) sel.value = reciterKey;
      syncAudioControlsMode();
      prepareAudioForVerse(state.currentVerseIndex, wasPlaying, false);
      const reciter = RECITERS[reciterKey];
      showToast(`Récitateur : ${reciter.name}`, 'info');
    }

    function buildVerseAudioUrl(surahNum, ayahNum, reciterKey) {
      const r = RECITERS[reciterKey] || RECITERS.alafasy;
      const sPad = String(surahNum).padStart(3, '0');
      const aPad = String(ayahNum).padStart(3, '0');
      if (r.mode === 'surah') return `${r.baseUrl}${sPad}.mp3`;
      return `https://everyayah.com/data/${r.everyAyahFolder}/${sPad}${aPad}.mp3`;
    }

    // Minutages Al-Luhaidan par verset (données ouvertes CC0, même enregistrement mp3quran).
    const TIMINGS_BASE = 'https://cdn.jsdelivr.net/gh/its3li/quran-word-timings@v1.0.0/data/muhammad-al-luhaidan/quran-com/';
    const timingCache = {};
    function getTimings() { return state.reciter === 'luhaidan' ? timingCache[state.currentSurah] || null : null; }
    async function loadTimings(surah) {
      if (timingCache[surah]) return timingCache[surah];
      try {
        const res = await fetch(`${TIMINGS_BASE}${String(surah).padStart(3, '0')}.json`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const list = (await res.json()).verse_timings;
        if (!Array.isArray(list) || !list.length) throw new Error('minutage vide');
        timingCache[surah] = list;
        return list;
      } catch (error) {
        console.warn('Minutage indisponible :', error);
        return null;
      }
    }
    function seekToVerse(audioEl, index) {
      const t = getTimings();
      if (!t || !t[index]) return;
      const apply = () => { audioEl.currentTime = index ? t[index].timestamp_from / 1000 : 0; };
      audioEl.onloadedmetadata = null;
      if (audioEl.readyState >= 1) apply();
      else audioEl.onloadedmetadata = () => { audioEl.onloadedmetadata = null; apply(); };
    }

    async function playAudioSafely(audioEl) {
      try {
        audioEl.playbackRate = getPlaybackRate();
        await audioEl.play();
      } catch (error) {
        console.warn('Lecture audio impossible :', error);
        if (error && error.name === 'NotAllowedError') {
          showToast('Appuyez sur Lire pour autoriser la lecture audio.', 'warn');
        } else {
          showToast('Cette piste audio ne peut pas être lue. Vérifiez votre connexion puis réessayez.', 'warn');
        }
      }
    }

    function prepareAudioForVerse(index, autoPlay = false, shouldScroll = true) {
      if (isBookMode()) {
        const i = Math.max(0, Math.min(index, bookVerses().length - 1));
        if (i !== state.currentVerseIndex) { state.voiceSpokenText = ''; state.voiceValidationDone = false; }
        syncActiveVerseUI(i, shouldScroll);
        return;
      }
      const meta = SURAHS_META[state.currentSurah - 1] || SURAHS_META[0];
      const maxAyah = meta[4];
      let safeIdx = Math.max(0, Math.min(index, maxAyah - 1));
      const fullSurahMode = isFullSurahReciter();
      const ayahNum = safeIdx + 1;
      if (safeIdx !== state.currentVerseIndex) {
        state.voiceSpokenText = '';
        state.voiceValidationDone = false;
        audioRepeatDone = 0;
      }

      syncActiveVerseUI(safeIdx, shouldScroll);

      const audioEl = document.getElementById('quranAudio');
      const reciterObj = RECITERS[state.reciter] || RECITERS.alafasy;
      const nextSrc = buildVerseAudioUrl(state.currentSurah, ayahNum, state.reciter);
      const currentSrc = audioEl.getAttribute('src') || '';
      const sourceChanged = !currentSrc || new URL(currentSrc, window.location.href).href !== new URL(nextSrc, window.location.href).href;

      if (sourceChanged) {
        audioEl.pause();
        audioEl.src = nextSrc;
        audioEl.load();
      }
      audioEl.playbackRate = getPlaybackRate();

      if (fullSurahMode && state.reciter === 'luhaidan') {
        const surah = state.currentSurah;
        if (getTimings()) seekToVerse(audioEl, safeIdx);
        else loadTimings(surah).then((list) => {
          if (surah !== state.currentSurah || state.reciter !== 'luhaidan') return;
          syncAudioControlsMode();
          if (list) seekToVerse(audioEl, state.currentVerseIndex);
          else showToast('Synchronisation indisponible : suivi estimé.', 'warn');
        });
      }

      syncAudioControlsMode();
      const repTarget = getRepeatCount();
      const repHint = repTarget > 1 ? ` · Répétition ${Math.min(audioRepeatDone + 1, repTarget)}/${repTarget}` : (repTarget === 0 ? ' · Boucle ∞' : '');
      document.getElementById('audioVerseTitle').textContent = fullSurahMode
        ? `Sourate ${state.currentSurah} • ${reciterObj.name}`
        : `Sourate ${state.currentSurah} • Verset ${ayahNum}/${maxAyah} — ${reciterObj.name}`;
      document.getElementById('audioStatusHint').textContent = fullSurahMode
        ? `Texte synchronisé avec la récitation${repHint}`
        : `Vitesse ${getPlaybackRate()}×${repHint} — encadré vert synchronisé`;

      if (autoPlay) playAudioSafely(audioEl);
    }

    function togglePlayCurrentVerse() {
      if (isBookMode()) { showToast('Pas d’audio pour les livres : utilisez « Réciter ».', 'info'); return; }
      const audioEl = document.getElementById('quranAudio');
      if (!audioEl.getAttribute('src')) prepareAudioForVerse(state.currentVerseIndex, false, true);
      if (audioEl.paused) {
        syncActiveVerseUI(state.currentVerseIndex, true);
        playAudioSafely(audioEl);
      } else {
        audioEl.pause();
      }
    }

    function selectAndPlayVerse(idx) {
      audioRepeatDone = 0;
      prepareAudioForVerse(idx, true, true);
    }

    function playPrevVerse() {
      audioRepeatDone = 0;
      if (isBookMode()) { stepBookItem(-1); return; }
      if (isFullSurahReciter() && !getTimings()) {
        if (state.currentSurah > 1) selectSurah(state.currentSurah - 1, true);
        else showToast('Vous êtes déjà sur la première sourate.', 'info');
        return;
      }
      if (state.currentVerseIndex > 0) {
        prepareAudioForVerse(state.currentVerseIndex - 1, true, true);
      } else if (state.currentSurah > 1) {
        selectSurah(state.currentSurah - 1, true);
      }
    }

    function playNextVerse() {
      audioRepeatDone = 0;
      if (isBookMode()) { stepBookItem(1); return; }
      if (isFullSurahReciter() && !getTimings()) {
        if (state.currentSurah < 114) selectSurah(state.currentSurah + 1, true);
        else showToast('Vous êtes à la fin du Coran.', 'info');
        return;
      }
      const meta = SURAHS_META[state.currentSurah - 1] || SURAHS_META[0];
      if (state.currentVerseIndex + 1 < meta[4]) {
        prepareAudioForVerse(state.currentVerseIndex + 1, true, true);
      } else if (state.currentSurah < 114) {
        selectSurah(state.currentSurah + 1, true);
      }
    }

    function setupAudioListeners() {
      const audioEl = document.getElementById('quranAudio');
      syncAudioControlsMode();
      const repeatToggle = document.getElementById('repeatVerseToggle');
      if (repeatToggle) {
        repeatToggle.addEventListener('change', () => {
          setRepeatCount(repeatToggle.checked ? 0 : 1, true);
        });
      }
      audioEl.addEventListener('play', () => { state.playerEngaged = true; audioEl.playbackRate = getPlaybackRate(); syncMiniPlayer(); });
      audioEl.addEventListener('pause', syncMiniPlayer);
      audioEl.addEventListener('emptied', syncMiniPlayer);
      audioEl.addEventListener('timeupdate', updateMiniProgress);
      audioEl.addEventListener('play', () => {
        setPlayButtonState(true, isFullSurahReciter());
        syncActiveVerseUI(state.currentVerseIndex, true);
      });
      audioEl.addEventListener('pause', () => {
        setPlayButtonState(false, isFullSurahReciter());
      });
      audioEl.addEventListener('timeupdate', () => {
        if (!isFullSurahReciter()) return;
        const t = getTimings();
        if (t) {
          const ms = audioEl.currentTime * 1000;
          const current = t[state.currentVerseIndex];
          const repTarget = getRepeatCount();
          const wantRepeat = document.getElementById('repeatVerseToggle').checked || repTarget === 0 || (repTarget > 1 && audioRepeatDone + 1 < repTarget);
          if (!audioEl.paused && current && wantRepeat
              && ms >= current.timestamp_to && ms < current.timestamp_to + 1000) {
            if (repTarget > 1) audioRepeatDone += 1;
            seekToVerse(audioEl, state.currentVerseIndex);
            return;
          }
          if (audioEl.seeking || audioEl.paused) return;
          let index = 0;
          for (let i = 0; i < t.length && t[i].timestamp_from <= ms; i += 1) index = i;
          if (index !== state.currentVerseIndex) { audioRepeatDone = 0; syncActiveVerseUI(index, true); }
          return;
        }
        if (!Number.isFinite(audioEl.duration) || audioEl.duration <= 0) return;
        const cacheKey = `${state.currentSurah}_${state.tafsirSource}`;
        const verses = state.versesCache[cacheKey];
        if (!Array.isArray(verses) || !verses.length) return;
        const weights = verses.map((verse) => Math.max(1, String(verse.ar || '').trim().split(/\s+/).filter(Boolean).length));
        const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
        const progress = Math.min(1, Math.max(0, audioEl.currentTime / audioEl.duration)) * totalWeight;
        let accumulated = 0;
        let estimatedIndex = 0;
        for (let i = 0; i < weights.length; i += 1) {
          accumulated += weights[i];
          if (progress < accumulated) { estimatedIndex = i; break; }
          estimatedIndex = i;
        }
        if (estimatedIndex !== state.currentVerseIndex) syncActiveVerseUI(estimatedIndex, true);
      });
      audioEl.addEventListener('error', () => {
        const code = audioEl.error ? audioEl.error.code : 0;
        console.error('Erreur lecteur audio HTML5, code :', code, 'source :', audioEl.currentSrc);
        document.getElementById('audioStatusHint').textContent = 'Erreur de chargement audio. Essayez un autre récitateur ou réessayez.';
      });
      audioEl.addEventListener('ended', () => {
        const repeatLoop = document.getElementById('repeatVerseToggle').checked;
        const autoNext = document.getElementById('autoNextVerseToggle').checked;
        const repTarget = getRepeatCount();
        if (repeatLoop || repTarget === 0) {
          if (getTimings()) seekToVerse(audioEl, state.currentVerseIndex);
          else audioEl.currentTime = 0;
          if (!isFullSurahReciter()) syncActiveVerseUI(state.currentVerseIndex, true);
          playAudioSafely(audioEl);
        } else if (repTarget > 1 && audioRepeatDone + 1 < repTarget) {
          audioRepeatDone += 1;
          audioEl.currentTime = 0;
          const hint = document.getElementById('audioStatusHint');
          if (hint) hint.textContent = `Vitesse ${getPlaybackRate()}× · Répétition ${audioRepeatDone + 1}/${repTarget}`;
          playAudioSafely(audioEl);
        } else if (autoNext) {
          audioRepeatDone = 0;
          playNextVerse();
        } else {
          audioRepeatDone = 0;
        }
      });
    }

    // -----------------------------------------------------------------------
    // 9. LIVE VOICE TRACKING, GEMINI AI CORRECTION & SIMULATION
    // -----------------------------------------------------------------------
    function getCurrentVerseObject() {
      if (isBookMode()) return bookVerses()[state.currentVerseIndex] || { numberInSurah: state.currentVerseIndex + 1, ar: '', fr: '' };
      const cacheKey = `${state.currentSurah}_${state.tafsirSource}`;
      const list = state.versesCache[cacheKey];
      if (list && list[state.currentVerseIndex]) return list[state.currentVerseIndex];
      return { numberInSurah: state.currentVerseIndex + 1, ar: '', fr: '' };
    }

    function normalizeArabic(text) {
      return String(text || '')
        .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
        .replace(/[إأآٱ]/g, 'ا')
        .replace(/ى/g, 'ي')
        .replace(/ة/g, 'ه')
        .replace(/[^\u0621-\u064A\s]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    }
