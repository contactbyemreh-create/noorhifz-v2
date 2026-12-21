// Quiz : quatre types de questions, révision des erreurs, historique des scores.
(() => {
  const $ = (id) => document.getElementById(id);
  const HISTORY = 'nh_quiz_history';
  const textCache = new Map();
  const names = () => Object.fromEntries(SURAHS_META.map((m) => [m[0], m[1]]));
  const history = () => { try { const h = JSON.parse(localStorage.getItem(HISTORY)); return Array.isArray(h) ? h : []; } catch (_) { return []; } };

  // Même adresse que le lecteur : disponible hors ligne après téléchargement du Coran.
  async function surahText(n) {
    if (textCache.has(n)) return textCache.get(n);
    const res = await fetch(`https://api.alquran.cloud/v1/surah/${n}/editions/quran-uthmani,en.transliteration,fr.hamidullah`);
    if (!res.ok) throw new Error('Texte indisponible');
    const data = (await res.json()).data;
    const list = data[0].ayahs.map((ay, i) => ({ s: n, a: ay.numberInSurah, ar: NHQuiz.stripBasmala(ay.text, n, ay.numberInSurah), fr: data[2]?.ayahs?.[i]?.text || '' }));
    textCache.set(n, list);
    return list;
  }
  const pick = (list, n) => [...list].sort(() => Math.random() - 0.5).slice(0, n);
  const fragileKeys = () => {
    const errors = Object.entries(state.verseErrors || {}).filter(([, n]) => Number(n) > 0).sort((a, b) => b[1] - a[1]).map(([k]) => k);
    const forgotten = Object.entries(state.srs || {}).filter(([, card]) => Number(card.l) > 0).map(([k]) => k);
    return [...new Set([...errors, ...forgotten])].slice(0, 30);
  };
  let loading = false;

  window.startHifzQuiz = async () => {
    if (loading) return;
    const scope = $('quizScopeSelect').value;
    const count = Number($('quizQuestionCount').value) || 8;
    let type = $('quizTypeSelect').value;
    let surahs = [state.currentSurah];
    let targets = null;
    if (scope === 'juz-30') surahs = SURAHS_META.filter((m) => m[0] >= 78).map((m) => m[0]);
    else if (scope === 'short-surahs') surahs = SURAHS_META.filter((m) => m[0] >= 93).map((m) => m[0]);
    else if (scope === 'all-114') surahs = SURAHS_META.map((m) => m[0]);
    else if (scope === 'errors') {
      targets = fragileKeys();
      if (!targets.length) { showToast('Aucune erreur à revoir pour le moment.', 'info'); return; }
      surahs = [...new Set(targets.map((k) => Number(k.split(':')[0])))];
      if (type === 'surah' || type === 'position') type = 'complete';
    }
    loading = true;
    const button = $('quizStartBtn');
    button.disabled = true; button.textContent = 'Préparation…';
    try {
      let chosen = pick(surahs, 6);
      // Pour deviner la sourate, il en faut plusieurs : on complète avec les voisines.
      if (type === 'surah' && chosen.length < 4) chosen = [...new Set([...chosen, ...[1, -1, 2, -2, 3].map((d) => ((chosen[0] - 1 + d + 114) % 114) + 1)])].slice(0, 4);
      const results = await Promise.allSettled(chosen.map(surahText));
      const verses = results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
      if (!verses.length) { showToast('Texte indisponible hors ligne. Téléchargez le Coran dans les réglages.', 'warn'); return; }
      const questions = NHQuiz.build({ type, verses, surahNames: names(), count, targets });
      if (!questions.length) { showToast('Pas assez de versets pour ce type de question. Élargissez le périmètre.', 'warn'); return; }
      state.quiz = { active: true, questions, index: 0, score: 0, type, playerName: ($('quizPlayerName').value || 'Moi').trim().slice(0, 30) };
      $('quizSetupPanel').classList.add('hidden');
      $('quizResultPanel').classList.add('hidden');
      $('quizActivePanel').classList.remove('hidden');
      renderQuestion();
    } finally {
      loading = false;
      button.disabled = false; button.textContent = 'Démarrer le quiz';
    }
  };

  function renderQuestion() {
    const q = state.quiz.questions[state.quiz.index];
    $('quizProgressLabel').textContent = `Question ${state.quiz.index + 1} / ${state.quiz.questions.length}`;
    $('quizLiveScoreLabel').textContent = `${state.quiz.score} juste${state.quiz.score > 1 ? 's' : ''}`;
    $('quizPromptText').textContent = q.title;
    $('quizArabicPrompt').textContent = q.prompt;
    $('quizTranslationHint').textContent = q.hint ? `Traduction : ${q.hint}` : '';
    $('quizOptionsGrid').innerHTML = q.options.map((option, i) => `<button type="button" onclick="answerQuizOption(${i})" class="nh-option${q.arabic ? ' nh-option-ar' : ''}" ${q.arabic ? 'dir="rtl" lang="ar"' : ''}>${escapeHtml(option)}</button>`).join('');
  }

  window.answerQuizOption = (index) => {
    const quiz = state.quiz;
    const q = quiz.questions[quiz.index];
    if (q.answered) return;
    q.answered = true;
    const right = q.options[index] === q.correct;
    const buttons = $('quizOptionsGrid').querySelectorAll('button');
    buttons[q.options.indexOf(q.correct)]?.classList.add('is-right');
    if (right) quiz.score += 1;
    else {
      buttons[index]?.classList.add('is-wrong');
      recordVerseError({ s: q.surah, a: q.ayah });
    }
    $('quizLiveScoreLabel').textContent = `${quiz.score} juste${quiz.score > 1 ? 's' : ''}`;
    setTimeout(() => {
      if (state.quiz !== quiz) return;
      if (quiz.index + 1 < quiz.questions.length) { quiz.index += 1; renderQuestion(); } else finish();
    }, right ? 600 : 1800);
  };

  function finish() {
    const total = state.quiz.questions.length;
    const pct = Math.round((state.quiz.score / total) * 100);
    const rank = getQuizRank(pct);
    if (pct > state.bestQuizScore) state.bestQuizScore = pct;
    window.nhAddScore?.(pct, 'quiz');
    state.leaderboard.push({ name: state.quiz.playerName, score: pct, rank, date: new Date().toLocaleDateString('fr-FR') });
    state.leaderboard = state.leaderboard.sort((a, b) => b.score - a.score).slice(0, 20);
    saveState();
    renderLeaderboard();
    $('quizActivePanel').classList.add('hidden');
    $('quizResultPanel').classList.remove('hidden');
    $('quizFinalScoreTitle').textContent = `${state.quiz.score} / ${total} (${pct} %)`;
    $('quizRankBadge').textContent = rank;
    $('quizSummaryText').textContent = state.quiz.score === total ? 'Toutes les réponses sont justes.' : 'Les versets manqués sont ajoutés à vos passages fragiles : choisissez « Mes erreurs » pour les revoir.';
    renderQuizHistory();
  }

  window.renderQuizHistory = () => {
    const box = $('quizHistory');
    if (!box) return;
    const rows = history().slice(-10).reverse();
    box.innerHTML = rows.length
      ? rows.map((h) => `<div class="nh-line"><span>${escapeHtml(h.type === 'examen' ? 'Examen' : 'Quiz')} · ${new Date(Number(h.at) || 0).toLocaleDateString('fr-FR')}</span><strong>${Math.round(Number(h.score)) || 0} %</strong></div>`).join('')
      : '<p class="nh-muted">Aucun quiz terminé pour le moment.</p>';
  };
})();
