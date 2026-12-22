// Synchronisation fiable : modifications gardées hors ligne, fusion sans écrasement, reprise automatique.
(() => {
  const BASE = 'nh_sync_base', REV = 'nh_sync_rev', POS = 'nh_pos', HIST = 'nh_quiz_history', PENDING = 'nh_sync_pending', GOALS = 'noorhifz_goals_v1';
  const OWNER = 'nh_owner', BACKUP = 'nh_backup_before_v28';
  const readJ = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (_) { return d; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { console.warn('Stockage local plein :', e.message); return false; } };
  const today = () => new Date().toLocaleDateString('sv-SE');

  // ---------- Activité, objectifs, scores, position ----------
  window.nhActivity = () => readJ('nh_activity', {});
  window.nhGoal = () => Number(localStorage.getItem('nh_goal')) || 10;
  window.nhSetGoal = (n) => { localStorage.setItem('nh_goal', String(n)); scheduleProgressSync(); };
  window.nhAddScore = (score, type) => { write(HIST, [...readJ(HIST, []), { at: Date.now(), score, type }].slice(-100)); scheduleProgressSync(); };
  const counts = () => [state.memorizedVerses.length, state.reviewedVerses.length];
  let lastCounts = counts();
  const baseSave = saveState;
  saveState = () => {
    const [m, r] = counts(), dm = m - lastCounts[0], dr = r - lastCounts[1];
    if (dm > 0 || dr > 0) {
      const a = nhActivity(), d = a[today()] || { m: 0, r: 0 };
      d.m += Math.max(0, dm); d.r += Math.max(0, dr); a[today()] = d; write('nh_activity', a);
    }
    lastCounts = [m, r];
    baseSave();
  };
  let trackPosition = false;
  const baseVerseUI = syncActiveVerseUI;
  syncActiveVerseUI = (...args) => {
    baseVerseUI(...args);
    if (!trackPosition || isBookMode()) return;
    const old = readJ(POS, null), s = state.currentSurah, v = state.currentVerseIndex;
    if (!old || old.s !== s || old.v !== v) { write(POS, { s, v, at: Date.now() }); scheduleProgressSync(); }
  };
  // Appelé au démarrage : verset à reprendre ; ensuite seulement on enregistre les déplacements.
  window.nhStartVerse = () => {
    const p = readJ(POS, null);
    setTimeout(() => { trackPosition = true; });
    return p && p.s === state.currentSurah && !isBookMode() ? p.v : 0;
  };

  // ---------- Instantané local ----------
  const snapshot = () => ({
    schema: 2,
    memorizedSurahs: [...state.memorizedSurahs],
    memorizedVerses: [...state.memorizedVerses],
    reviewedVerses: [...state.reviewedVerses],
    verseErrors: { ...(state.verseErrors || {}) },
    srs: { ...(state.srs || {}) },
    reviewLog: [...(state.reviewLog || [])],
    activity: nhActivity(),
    goals: readJ(GOALS, []),
    dailyGoal: nhGoal(),
    bestQuizScore: state.bestQuizScore,
    quizHistory: readJ(HIST, []),
    position: readJ(POS, null),
  });
  const reloadUI = () => {
    window.nhReloadGoals?.();
    if (typeof renderMemorizedVerseSelector === 'function') renderMemorizedVerseSelector();
    const tab = document.body.dataset.tab;
    if (tab && tab !== 'quran' && tab !== 'challenge') switchTab(tab);
  };
  // `initial` : avant le premier affichage, on peut aussi reprendre la sourate de l'autre appareil.
  const apply = (p) => {
    state.memorizedSurahs = [...p.memorizedSurahs];
    state.memorizedVerses = [...p.memorizedVerses];
    state.reviewedVerses = [...p.reviewedVerses];
    state.verseErrors = { ...p.verseErrors };
    state.srs = { ...(p.srs || {}) };
    state.reviewLog = [...(p.reviewLog || [])];
    state.bestQuizScore = p.bestQuizScore;
    expandMemorizedSurahsToVerses();
    if (!trackPosition && p.position) state.currentSurah = p.position.s;
    write('nh_activity', p.activity);
    write(GOALS, p.goals);
    write(HIST, p.quizHistory);
    if (p.position) write(POS, p.position);
    localStorage.setItem('nh_goal', String(p.dailyGoal));
    lastCounts = counts();
    baseSave();
  };

  // ---------- Séparation des comptes sur un même appareil ----------
  const personalKeys = [PENDING, ...['SURAH', 'MEMORIZED', 'REVIEWED_VERSES', 'MEMORIZED_VERSES', 'LEADERBOARD', 'BEST_QUIZ', 'KUTUB', 'VERSE_ERRORS', 'STUDY_SOURCE', 'SRS', 'REVIEW_LOG'].map((k) => STORAGE_KEYS[k]), BASE, REV, POS, HIST, BACKUP, 'nh_activity', 'nh_goal', GOALS];
  const claimLocalData = (id) => {
    const owner = localStorage.getItem(OWNER);
    if (owner === id) return false;
    if (!owner) { localStorage.removeItem(BASE); localStorage.setItem(OWNER, id); return false; } // données d'invité réunies avec le compte
    const current = {};
    personalKeys.forEach((k) => { const v = localStorage.getItem(k); if (v !== null) current[k] = v; });
    localStorage.setItem(`nh_backup:${owner}`, JSON.stringify(current)); // si l'espace manque, on s'arrête ici sans rien effacer
    const mine = readJ(`nh_backup:${id}`, {});
    personalKeys.forEach((k) => { if (k in mine) localStorage.setItem(k, mine[k]); else localStorage.removeItem(k); });
    localStorage.setItem(OWNER, id);
    location.reload();
    return true;
  };
  window.nhForgetAccount = () => [OWNER, BASE, REV].forEach((k) => localStorage.removeItem(k));

  // ---------- Indicateur d'état ----------
  const LABELS = { syncing: ['Synchronisation…', 'bg-amber-400'], ok: ['Synchronisé', 'bg-emerald-400'], offline: ['Hors ligne : modifications gardées sur cet appareil', 'bg-slate-400'], error: ['Synchronisation impossible, nouvel essai automatique', 'bg-rose-500'], expired: ['Session expirée : reconnectez-vous', 'bg-rose-500'] };
  const setStatus = (key) => {
    const [label, color] = LABELS[key];
    const text = key === 'ok' ? `${label} à ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}` : label;
    const dot = document.getElementById('accountStatusDot'), line = document.getElementById('syncStatus'), button = document.getElementById('accountButton');
    if (dot) dot.className = `w-2 h-2 rounded-full ${color}`;
    if (line) line.textContent = text;
    if (button) button.title = text;
  };

  // ---------- Échange avec le serveur ----------
  const send = async (progress, baseRev) => {
    // Si la réponse se perd, cet identifiant permettra de savoir que l'envoi est bien arrivé.
    const writeId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    write(PENDING, { id: writeId, progress });
    const res = await fetch(`${API_BASE}/progress`, { method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ baseRev, writeId, progress: { ...progress, currentSurah: progress.position?.s || state.currentSurah, updatedAt: Date.now() } }) });
    const data = await res.json().catch(() => ({}));
    if (res.status === 409) return null;
    if (!res.ok || data.ok === false) throw Object.assign(new Error(data.error || `Erreur serveur (${res.status})`), { status: res.status });
    return data;
  };
  const exchange = async (userId) => {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const res = await fetch(`${API_BASE}/progress`, { credentials: 'same-origin' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) throw Object.assign(new Error(data.error || `Erreur serveur (${res.status})`), { status: res.status });
      if (state.user?.id !== userId || localStorage.getItem(OWNER) !== userId) return false;
      const remote = data.progress, local = snapshot(), pending = readJ(PENDING, null);
      const base = pending && remote?.writeId === pending.id ? pending.progress : readJ(BASE, null);
      if (remote && !base && localStorage.getItem(BACKUP) === null) write(BACKUP, local); // copie de sécurité avant la première fusion
      const merged = NHSync.merge(base, local, remote);
      if (NHSync.differs(merged, local)) { apply(merged); reloadUI(); }
      const rev = Number(remote?.rev) || 0;
      // La base est ce que le serveur contient : le reste reste « à envoyer » tant qu'il n'a pas confirmé.
      if (remote) { write(BASE, remote); localStorage.setItem(REV, String(rev)); }
      if (remote && !NHSync.differs(merged, remote)) return true;
      const saved = await send(merged, rev);
      if (saved) { write(BASE, saved.progress); localStorage.setItem(REV, String(saved.progress.rev)); return true; }
    }
    throw new Error('Trop de modifications simultanées.');
  };
  let running = null, again = false, retryTimer = null, retryDelay = 5000;
  const sync = () => {
    if (!state.user) return Promise.resolve(false);
    if (claimLocalData(state.user.id)) return Promise.resolve(false);
    if (running) { again = true; return running; }
    const userId = state.user.id;
    clearTimeout(retryTimer);
    running = (async () => {
      setStatus('syncing');
      try {
        let done;
        do { again = false; done = await exchange(userId); } while (again && done);
        retryDelay = 5000;
        if (done) setStatus('ok');
        return done;
      } catch (error) {
        if (error.status === 401) { setStatus('expired'); state.user = null; renderAccountUI(); }
        else {
          setStatus(navigator.onLine ? 'error' : 'offline');
          retryTimer = setTimeout(() => sync().catch(() => {}), retryDelay);
          retryDelay = Math.min(retryDelay * 2, 300000);
        }
        throw error;
      } finally { running = null; }
    })();
    return running;
  };
  syncProgressFromServer = sync;
  syncProgressNow = sync;
  window.nhSyncButton = () => sync().then((ok) => { if (ok) showToast('Progression synchronisée.', 'success'); }).catch((e) => showToast(e.message, 'warn'));

  const resume = () => {
    if (state.user) sync().catch(() => {});
    else if (localStorage.getItem(OWNER) && navigator.onLine) refreshAuthState(); // démarré hors ligne
  };
  window.addEventListener('online', resume);
  window.addEventListener('offline', () => { if (state.user) setStatus('offline'); });
  document.addEventListener('visibilitychange', () => { if (trackPosition) resume(); });
  // Deux onglets ouverts : on recharge ce que l'autre a écrit au lieu de l'écraser.
  window.addEventListener('storage', (e) => {
    if (e.key === OWNER) return location.reload();
    const field = { [STORAGE_KEYS.MEMORIZED]: 'memorizedSurahs', [STORAGE_KEYS.MEMORIZED_VERSES]: 'memorizedVerses', [STORAGE_KEYS.REVIEWED_VERSES]: 'reviewedVerses', [STORAGE_KEYS.VERSE_ERRORS]: 'verseErrors', [STORAGE_KEYS.SRS]: 'srs', [STORAGE_KEYS.REVIEW_LOG]: 'reviewLog', [STORAGE_KEYS.BEST_QUIZ]: 'bestQuizScore', [STORAGE_KEYS.KUTUB]: 'kutub', [STORAGE_KEYS.LEADERBOARD]: 'leaderboard' }[e.key];
    if (!field || e.newValue === null) return;
    try { state[field] = JSON.parse(e.newValue); lastCounts = counts(); reloadUI(); } catch (_) {}
  });
})();
