    // -----------------------------------------------------------------------
    const STORAGE_KEYS = {
      THEME: 'noorhifz_theme_v2',
      GEMINI_KEY: 'noorhifz_gemini_key_v2', // ancienne clé migrée vers un espace local par compte
      SURAH: 'noorhifz_current_surah_v2',
      RECITER: 'noorhifz_reciter_v2',
      VIEW_MODE: 'noorhifz_view_mode_v2',
      TAFSIR_SRC: 'noorhifz_tafsir_src_v2',
      HIFZ_MASK: 'noorhifz_hifz_mask_v2',
      AUTO_SCROLL: 'noorhifz_auto_scroll_v2',
      ERROR_SOUND: 'noorhifz_error_sound_v1',
      TOLERANCE: 'noorhifz_tolerance_v1',
      ENGINE: 'noorhifz_engine_v1',
      MEMORIZED: 'noorhifz_memorized_surahs_v2',
      REVIEWED_VERSES: 'noorhifz_reviewed_verses_v2',
      MEMORIZED_VERSES: 'noorhifz_memorized_verses_v1',
      LEADERBOARD: 'noorhifz_leaderboard_v2',
      BEST_QUIZ: 'noorhifz_best_quiz_v2',
      KUTUB: 'noorhifz_kutub_v2',
      VERSE_ERRORS: 'noorhifz_verse_errors_v1',
      STUDY_SOURCE: 'noorhifz_study_source_v1',
      SRS: 'noorhifz_srs_v1',                 // calendrier de révision : une carte par verset mémorisé
      REVIEW_LOG: 'noorhifz_review_log_v1',   // historique des 300 dernières révisions
    };

    // Lecture tolérante : des données corrompues ne doivent jamais empêcher l'application de démarrer.
    function readStoredJson(key, fallback) {
      try {
        const raw = localStorage.getItem(key);
        if (raw === null) return fallback;
        const value = JSON.parse(raw);
        return Array.isArray(fallback) ? (Array.isArray(value) ? value : fallback) : (value ?? fallback);
      } catch (_) { return fallback; }
    }

    const state = {
      currentSurah: Math.min(114, Math.max(1, Math.trunc(Number(localStorage.getItem(STORAGE_KEYS.SURAH))) || 1)),
      currentVerseIndex: 0,
      reciter: localStorage.getItem(STORAGE_KEYS.RECITER) || 'alafasy',
      viewMode: 'mushaf',
      tafsirSource: localStorage.getItem(STORAGE_KEYS.TAFSIR_SRC) || 'ar-tafsir-ibn-kathir',
      hifzMaskMode: localStorage.getItem(STORAGE_KEYS.HIFZ_MASK) || 'none',
      autoScroll: localStorage.getItem(STORAGE_KEYS.AUTO_SCROLL) !== 'false',
      errorSound: localStorage.getItem(STORAGE_KEYS.ERROR_SOUND) !== 'false',
      engine: localStorage.getItem(STORAGE_KEYS.ENGINE) === 'precise' ? 'precise' : 'fast',
      tolerance: ['soft', 'normal', 'strict'].includes(localStorage.getItem(STORAGE_KEYS.TOLERANCE)) ? localStorage.getItem(STORAGE_KEYS.TOLERANCE) : 'soft',
      // À chaque ouverture : Mushaf de Médine, arabe seul. Les autres affichages durent le temps de la visite.
      showArabic: true, showPhonetics: false, showFrench: false, showTafsir: false,
      versesCache: {},
      memorizedSurahs: readStoredJson(STORAGE_KEYS.MEMORIZED, []),
      reviewedVerses: readStoredJson(STORAGE_KEYS.REVIEWED_VERSES, []),
      memorizedVerses: readStoredJson(STORAGE_KEYS.MEMORIZED_VERSES, []),
      leaderboard: readStoredJson(STORAGE_KEYS.LEADERBOARD, null) || [
        { name: 'Bilal', score: 88, rank: 'Hafiz en route', date: 'Aujourd\'hui' },
        { name: 'Amina', score: 75, rank: 'Récitant assidu', date: 'Hier' },
      ],
      bestQuizScore: Number(localStorage.getItem(STORAGE_KEYS.BEST_QUIZ)) || 0,
      kutub: readStoredJson(STORAGE_KEYS.KUTUB, []),
      studySource: localStorage.getItem(STORAGE_KEYS.STUDY_SOURCE) || 'quran',   // « quran » ou l'identifiant d'un kitab
      verseErrors: (() => { const v = readStoredJson(STORAGE_KEYS.VERSE_ERRORS, {}); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; })(),
      srs: (() => { const v = readStoredJson(STORAGE_KEYS.SRS, {}); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; })(),
      reviewLog: readStoredJson(STORAGE_KEYS.REVIEW_LOG, []),
      quiz: {
        active: false,
        questions: [],
        index: 0,
        score: 0,
        playerName: 'Hafiz Ami',
      },
      isRecording: false,
      mediaRecorder: null,
      audioChunks: [],
      isLiveVoiceActive: false,
      speechRec: null,
      user: null,
      voiceSpokenText: '',
      voiceLastFinalResultIndex: -1,
      voiceValidationDone: false,
    };

    // Migration : les sourates déjà marquées comme mémorisées avant le suivi par verset
    // sont considérées comme entièrement connues dans la nouvelle liste détaillée.
    state.memorizedVerses = [...new Set([
      ...state.memorizedVerses,
      ...state.memorizedSurahs.flatMap((surahNum) => {
        const meta = SURAHS_META[surahNum - 1] || SURAHS_META[0];
        return Array.from({ length: Number(meta[4]) || 0 }, (_, i) => `${surahNum}:${i + 1}`);
      })
    ])];

    // Si le livre choisi n'existe plus, on revient au Coran.
    if (state.studySource !== 'quran' && !state.kutub.some((k) => k && k.id === state.studySource)) state.studySource = 'quran';

    // Une carte de révision par verset mémorisé (créée à la volée, supprimée si le verset est décoché).
    function reconcileSrs() {
      const r = NHHifz.reconcile(state.srs, state.memorizedVerses, NHHifz.isoDay());
      if (r.changed) state.srs = r.srs;
      return r.changed;
    }
    reconcileSrs();

    const API_BASE = '/api';
    let progressSyncTimer = null;

    function saveState() {
      try {
      reconcileSrs();
      localStorage.setItem(STORAGE_KEYS.SURAH, String(state.currentSurah));
      localStorage.setItem(STORAGE_KEYS.RECITER, state.reciter);
      localStorage.setItem(STORAGE_KEYS.TAFSIR_SRC, state.tafsirSource);
      localStorage.setItem(STORAGE_KEYS.HIFZ_MASK, state.hifzMaskMode);
      localStorage.setItem(STORAGE_KEYS.AUTO_SCROLL, String(state.autoScroll));
      localStorage.setItem(STORAGE_KEYS.ERROR_SOUND, String(state.errorSound));
      localStorage.setItem(STORAGE_KEYS.TOLERANCE, state.tolerance);
      localStorage.setItem(STORAGE_KEYS.ENGINE, state.engine);
      localStorage.setItem(STORAGE_KEYS.MEMORIZED, JSON.stringify(state.memorizedSurahs));
      localStorage.setItem(STORAGE_KEYS.REVIEWED_VERSES, JSON.stringify(state.reviewedVerses));
      localStorage.setItem(STORAGE_KEYS.MEMORIZED_VERSES, JSON.stringify(state.memorizedVerses));
      localStorage.setItem(STORAGE_KEYS.LEADERBOARD, JSON.stringify(state.leaderboard));
      localStorage.setItem(STORAGE_KEYS.BEST_QUIZ, String(state.bestQuizScore));
      localStorage.setItem(STORAGE_KEYS.KUTUB, JSON.stringify(state.kutub));
      localStorage.setItem(STORAGE_KEYS.VERSE_ERRORS, JSON.stringify(state.verseErrors || {}));
      localStorage.setItem(STORAGE_KEYS.STUDY_SOURCE, state.studySource || 'quran');
      localStorage.setItem(STORAGE_KEYS.SRS, JSON.stringify(state.srs || {}));
      localStorage.setItem(STORAGE_KEYS.REVIEW_LOG, JSON.stringify(state.reviewLog || []));
      } catch (error) { console.warn('Stockage local indisponible :', error && error.message ? error.message : error); }
      if (state.user) scheduleProgressSync();
    }
