// Phase 7 : révisions espacées, séance de révision, suivi par sourate et par Juz, indice de masquage.
// La logique (calendrier, masquage, calculs) est dans hifz-core.js ; ce fichier ne fait que l'afficher et l'enregistrer.
(() => {
  const $ = (id) => document.getElementById(id);
  const meta = (n) => SURAHS_META[n - 1] || SURAHS_META[0];
  const COUNTS = SURAHS_META.map((m) => Number(m[4]));
  const SESSION_SIZE = 10;
  const today = () => NHHifz.isoDay();
  const parse = (k) => k.split(':').map(Number);
  const label = (k) => { const [s, a] = parse(k); return `${meta(s)[1]} · verset ${a}`; };
  const day = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;
  const STATUS = {
    recent: ['Récents', '#d9a441', 'appris récemment ou encore peu révisés'],
    steady: ['En consolidation', '#4f9d7a', 'révisés plusieurs fois, de plus en plus espacés'],
    difficult: ['Difficiles', '#c2410c', 'oubliés ou hésités, ou souvent faux'],
    mastered: ['Maîtrisés', 'var(--accent)', '5 révisions réussies à des jours différents'],
  };

  // ---------- Enregistrement d'une révision ----------
  // Ne concerne que les versets mémorisés : les autres n'ont pas de calendrier.
  function record(list) {
    const known = new Set(state.memorizedVerses), t = today(), now = Date.now();
    let n = 0;
    list.forEach(([key, grade]) => {
      if (!known.has(key)) return;
      state.srs[key] = NHHifz.review(state.srs[key], grade, t, now);
      state.reviewLog = NHHifz.pushLog(state.reviewLog, key, grade, now);
      if (grade !== 'fail' && !state.reviewedVerses.includes(key)) state.reviewedVerses.push(key);
      n += 1;
    });
    if (n) saveState();
    return n;
  }

  // Fin d'une récitation suivie au micro : chaque verset mémorisé récité en entier est noté.
  // Une reprise en mode strict ou plusieurs erreurs empêchent la note « su ».
  window.nhOnSessionEnd = (S) => {
    try {
      if (!S || FINDER.corpus !== 'quran') return;
      const per = new Map();
      for (const [wi, st] of S.status) {
        const gid = FINDER.verseOf[wi], r = per.get(gid) || { c: 0, e: 0 };
        if (st === 'correct') r.c += 1; else if (st === 'error') r.e += 1;
        per.set(gid, r);
      }
      const batch = [];
      per.forEach((r, gid) => {
        const v = FINDER.verses[gid];
        if (!v || !v.s) return;
        const g = NHHifz.gradeFromWords(r.c, r.e, v.count, ((S.tries || {})[gid] || 0) > 0);
        if (g) batch.push([`${v.s}:${v.a}`, g]);
      });
      const n = batch.length && record(batch);
      if (n) { showToast(`${plural(n, 'verset enregistré', 'versets enregistrés')} dans vos révisions.`, 'success'); if (document.body.dataset.tab === 'review') renderReview(); }
    } catch (error) { console.warn('Révisions : enregistrement impossible', error); }
  };

  // ---------- Texte d'un verset (séance de révision) ----------
  const textCache = {};
  async function surahTexts(s) {
    if (textCache[s]) return textCache[s];
    const cached = state.versesCache[`${s}_${state.tafsirSource}`];
    let list;
    if (cached) list = cached.map((v) => ({ a: v.numberInSurah, ar: v.ar }));
    else {
      const res = await fetch(`https://api.alquran.cloud/v1/surah/${s}/quran-uthmani`);
      if (!res.ok) throw new Error('réseau');
      list = (await res.json()).data.ayahs.map((x) => ({ a: x.numberInSurah, ar: x.text }));
    }
    return (textCache[s] = list);
  }
  function wordsOf(s, a, text) {
    const w = String(text).trim().split(/\s+/);
    return a === 1 && s !== 1 && s !== 9 && w.length > 4 && w[0].includes('بِسْمِ') ? w.slice(4) : w;   // la basmala n'est pas le début du verset 1
  }

  // ---------- Séance de révision ----------
  let sess = null, audio = null;
  const hintSetting = () => { const n = Number(localStorage.getItem('nh_sess_hint')); return [0, 1, 3].includes(n) ? n : 1; };
  const stopAudio = () => { if (audio) { audio.pause(); audio = null; } };

  function startSession() {
    const q = NHHifz.dueQueue(state.srs, state.verseErrors, today(), SESSION_SIZE);
    if (!q.keys.length) { showToast('Rien à réviser pour le moment.', 'info'); return; }
    sess = { queue: [...q.keys], total: q.keys.length, i: 0, res: { good: 0, hard: 0, fail: 0 }, again: new Set(), words: null, shown: 0, loading: false, error: false, finished: false };
    loadCurrent();
  }
  async function loadCurrent() {
    const S = sess;
    if (!S) return;
    const key = S.queue[S.i], [s, a] = parse(key);
    Object.assign(S, { words: null, shown: 0, loading: true, error: false });
    renderReview();
    try {
      const v = (await surahTexts(s)).find((x) => x.a === a);
      if (!v) throw new Error('verset absent');
      if (sess !== S || S.queue[S.i] !== key) return;
      S.words = wordsOf(s, a, v.ar);
      S.shown = Math.min(hintSetting(), Math.max(0, S.words.length - 1));
    } catch (error) { if (sess !== S) return; S.error = true; }
    S.loading = false;
    renderReview();
  }
  function grade(g) {
    const S = sess;
    if (!S || S.finished) return;
    const key = S.queue[S.i];
    record([[key, g]]);
    if (S.i < S.total) S.res[g] += 1;
    if (g === 'fail' && !S.again.has(key)) { S.again.add(key); S.queue.push(key); }   // un oubli revient en fin de séance
    S.i += 1;
    stopAudio();
    if (S.i >= S.queue.length) { S.finished = true; renderReview(); } else loadCurrent();
  }
  function quit() { stopAudio(); sess = null; renderReview(); }
  function more(n) { if (sess && sess.words) { sess.shown = Math.min(sess.words.length, sess.shown + n); renderReview(); } }
  function listen() {
    if (!sess || sess.finished) return;
    const [s, a] = parse(sess.queue[sess.i]), r = RECITERS[state.reciter];
    stopAudio();
    // Les récitateurs en fichier de sourate entière n'ont pas de fichier par verset : on prend Al-Afasy.
    audio = new Audio(buildVerseAudioUrl(s, a, r && r.mode === 'surah' ? 'alafasy' : state.reciter));
    audio.play().catch(() => showToast('Audio indisponible (connexion ?).', 'warn'));
  }
  function mic() {
    if (!sess || sess.finished) return;
    const [s, a] = parse(sess.queue[sess.i]);
    stopAudio();
    nhGo(s, a, 'verses').then(() => toggleLiveVoiceTracking());
  }
  function setHint(v) { localStorage.setItem('nh_sess_hint', String(Number(v) || 0)); }

  function sessionHtml() {
    const S = sess, pct = Math.round(Math.min(S.i, S.queue.length) / S.queue.length * 100);
    const head = (title) => `<div class="nh-goal"><h2>${title}</h2><button type="button" class="nh-btn alt" style="padding:0 1rem" onclick="nhRev.quit()">${S.finished ? 'Terminer' : 'Quitter'}</button></div><div class="nh-bar nh-bar2"><b style="width:${pct}%"></b></div>`;
    if (S.finished) {
      const r = S.res;
      return `<div class="nh-card">${head('Séance terminée')}<p>${plural(S.total, 'verset révisé', 'versets révisés')} : <strong>${r.good}</strong> su${r.good > 1 ? 's' : ''}, <strong>${r.hard}</strong> hésité${r.hard > 1 ? 's' : ''}, <strong>${r.fail}</strong> oublié${r.fail > 1 ? 's' : ''}.</p>
        <p class="nh-muted">${r.fail ? 'Les versets oubliés reviennent demain ; les hésités sont rapprochés. ' : ''}Les versets sus sont revus à intervalles de plus en plus longs.</p></div>`;
    }
    const key = S.queue[S.i], [s, a] = parse(key), st = NHHifz.status(state.srs[key], (state.verseErrors || {})[key] || 0);
    const again = S.i >= S.total ? '<span class="nh-chip">à revoir</span> ' : '';
    let verse;
    if (S.loading) verse = '<div class="nh-skeleton" role="status" aria-label="Chargement du verset"><i></i><i></i></div>';
    else if (S.error) verse = '<p class="nh-muted">Texte indisponible (hors connexion ?). Récitez de mémoire, puis évaluez-vous.</p>';
    else verse = `<div class="nh-verse" dir="rtl" lang="ar">${S.words.map((w, i) => `<span class="${i < S.shown ? '' : 'hifz-hidden-word px-1'}">${escapeHtml(w)}</span>`).join(' ')}</div>`;
    const left = S.words ? S.words.length - S.shown : 0;
    return `<div class="nh-card">${head(`Révision ${Math.min(S.i + 1, S.queue.length)} / ${S.queue.length}`)}
      <p class="nh-muted">${again}${escapeHtml(meta(s)[1])} · ${escapeHtml(meta(s)[2])} · <b>verset ${a}</b> · Juz ${NHHifz.juzOf(s, a)}${st === 'difficult' ? ' · <span class="nh-chip">difficile</span>' : ''}</p>
      ${verse}
      <div class="nh-row">
        <button type="button" class="nh-btn alt" onclick="nhRev.more(1)" ${left > 0 ? '' : 'disabled'}>Indice : mot suivant</button>
        <button type="button" class="nh-btn alt" onclick="nhRev.more(999)" ${left > 0 ? '' : 'disabled'}>Tout révéler</button>
        <button type="button" class="nh-btn alt" onclick="nhRev.listen()">Écouter</button>
        <button type="button" class="nh-btn alt" onclick="nhRev.mic()">Réciter avec le micro</button></div>
      <p class="nh-muted" style="margin-top:.9rem">Récitez ce verset de mémoire, puis évaluez-vous honnêtement :</p>
      <div class="nh-grades">
        <button type="button" class="nh-btn nh-g-fail" onclick="nhRev.grade('fail')">Oublié</button>
        <button type="button" class="nh-btn nh-g-hard" onclick="nhRev.grade('hard')">Hésité</button>
        <button type="button" class="nh-btn nh-g-good" onclick="nhRev.grade('good')">Su</button></div>
      <label class="nh-muted" for="nhHint">Au départ, afficher</label>
      <select id="nhHint" class="nh-field" onchange="nhRev.setHint(this.value)"><option value="0" ${hintSetting() === 0 ? 'selected' : ''}>Rien</option><option value="1" ${hintSetting() === 1 ? 'selected' : ''}>Le 1er mot</option><option value="3" ${hintSetting() === 3 ? 'selected' : ''}>Les 3 premiers mots</option></select></div>`;
  }

  // ---------- Onglet Révisions ----------
  function todayCard(sum, q) {
    if (!sum.total) return `<div class="nh-card"><h2>Révisions</h2><p>Aucun verset mémorisé pour le moment. Cochez les versets que vous connaissez dans l’onglet Mémoriser : leur calendrier de révision se crée tout seul.</p><div class="nh-row"><button type="button" class="nh-btn" onclick="switchTab('memo')">Choisir mes versets</button></div></div>`;
    if (!sum.due) {
      const next = Object.values(state.srs).map((c) => c.d).sort()[0];
      return `<div class="nh-card"><h2>À réviser aujourd’hui</h2><div class="nh-goal"><span><strong>0</strong> verset</span></div><p>Rien à réviser aujourd’hui${next ? ` : prochaine révision ${day(next)}` : ''}.</p></div>`;
    }
    return `<div class="nh-card"><h2>À réviser aujourd’hui</h2><div class="nh-goal"><span><strong>${sum.due}</strong> ${sum.due > 1 ? 'versets' : 'verset'}</span></div>
      <p>La séance en propose ${q.keys.length} : les plus difficiles d’abord, puis les plus en retard.</p>
      <div class="nh-row"><button type="button" class="nh-btn" onclick="nhRev.start()">Commencer la séance</button></div></div>`;
  }
  function statusCard(sum) {
    if (!sum.total) return '';
    const order = ['mastered', 'steady', 'recent', 'difficult'];
    return `<div class="nh-card"><h2>Où en sont vos versets</h2>
      <div class="nh-bar nh-bar2 nh-stack" role="img" aria-label="${order.map((k) => `${STATUS[k][0]} : ${sum[k]}`).join(', ')}">${order.map((k) => `<b style="width:${sum[k] / sum.total * 100}%;background:${STATUS[k][1]}"></b>`).join('')}</div>
      <ul class="nh-legend">${order.map((k) => `<li><i style="background:${STATUS[k][1]}"></i><span><b>${sum[k]}</b> ${STATUS[k][0].toLowerCase()}<small class="nh-muted"> · ${STATUS[k][2]}</small></span></li>`).join('')}</ul>
      <p class="nh-muted">Un verset n’est « maîtrisé » qu’après 5 révisions réussies à des jours différents, avec au moins 30 jours d’écart : une seule récitation, ou plusieurs le même jour, ne suffit jamais. Un oubli le fait redescendre.</p></div>`;
  }
  function fragileCard() {
    const rows = Object.entries(state.verseErrors || {}).filter(([, n]) => n > 0).sort((x, y) => y[1] - x[1]).slice(0, 8);
    return `<div class="nh-card"><h2>Erreurs récurrentes</h2><p class="nh-muted">Les versets où vous vous trompez le plus en récitant. Touchez ✓ quand un verset est corrigé.</p>
      ${rows.length ? rows.map(([k, n]) => { const [s, a] = parse(k), lvl = errorLevel(n)[0]; return `<div class="nh-item"><button type="button" onclick="nhGo(${s},${a},'verses')"><b>${escapeHtml(label(k))}</b><span class="nh-chip">${lvl} · ${n}×</span></button><button type="button" class="nh-ok" aria-label="Marquer ${escapeHtml(label(k))} comme corrigé" onclick="nhRev.clearError('${k}')">✓</button></div>`; }).join('') : '<p class="nh-muted">Aucune erreur enregistrée : récitez avec le micro pour alimenter cette liste.</p>'}</div>`;
  }
  function historyCard() {
    const log = state.reviewLog || [], week = Date.now() - 7 * 864e5;
    const G = { g: ['su', 'nh-g-good'], h: ['hésité', 'nh-g-hard'], f: ['oublié', 'nh-g-fail'] };
    return `<div class="nh-card"><h2>Historique des révisions</h2>
      ${log.length ? `<p class="nh-muted">${plural(log.filter((e) => e.t >= week).length, 'révision', 'révisions')} ces 7 derniers jours.</p>` + log.slice(-10).reverse().map((e) => `<div class="nh-hist"><span class="nh-muted">${new Date(e.t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</span><span>${escapeHtml(label(e.k))}</span><span class="nh-chip ${G[e.g][1]}">${G[e.g][0]}</span></div>`).join('') : '<p class="nh-muted">Vos révisions apparaîtront ici.</p>'}</div>`;
  }
  function renderReview() {
    const el = $('tab-review');
    if (!el) return;
    if (sess) { el.innerHTML = `<div id="nhSession">${sessionHtml()}</div>`; return; }
    const t = today(), sum = NHHifz.summary(state.srs, state.verseErrors, t), q = NHHifz.dueQueue(state.srs, state.verseErrors, t, SESSION_SIZE);
    el.innerHTML = todayCard(sum, q) + statusCard(sum) + fragileCard() + historyCard();
  }

  // ---------- Onglet Mémoriser : cases, plages, progression ----------
  function syncSurahFlag(s) {
    const all = Array.from({ length: COUNTS[s - 1] }, (_, i) => `${s}:${i + 1}`).every((k) => state.memorizedVerses.includes(k));
    state.memorizedSurahs = all ? [...new Set([...state.memorizedSurahs, s])] : state.memorizedSurahs.filter((n) => n !== s);
  }
  function range(on) {
    const s = state.currentSurah, total = COUNTS[s - 1];
    const a = Math.max(1, Math.min(total, Math.trunc(Number($('nhFrom').value)) || 1)), b = Math.max(a, Math.min(total, Math.trunc(Number($('nhTo').value)) || total));
    const keys = Array.from({ length: b - a + 1 }, (_, i) => `${s}:${a + i}`);
    state.memorizedVerses = on ? [...new Set([...state.memorizedVerses, ...keys])] : state.memorizedVerses.filter((k) => !keys.includes(k));
    syncSurahFlag(s);
    saveState(); renderMemorizedVerseSelector(); renderDashboard(); nhRenderMemo();
    showToast(`${plural(keys.length, 'verset', 'versets')} ${on ? 'coché' : 'décoché'}${keys.length > 1 ? 's' : ''} (${a}–${b}).`, 'success');
  }
  function blindLoop() {
    const s = state.currentSurah, a = Math.max(1, Math.min(COUNTS[s - 1], Math.trunc(Number($('nhFrom').value)) || 1));
    nhGo(s, 0, 'verses').then(() => { $('repeatVerseToggle').checked = true; prepareAudioForVerse(a - 1, true, true); showToast('Boucle audio sans texte : touchez un mot pour le voir.', 'info'); });
  }
  const pctText = (known, total) => `${Math.floor(known / total * 100)} %`;
  function progressRows(items, name) {
    const rows = items.filter((x) => x.known > 0);
    if (!rows.length) return '<p class="nh-muted">Aucun verset coché pour le moment.</p>';
    return rows.map((x) => `<div class="nh-prow"><span>${name(x)}</span><span class="nh-muted">${x.known}/${x.total} · ${pctText(x.known, x.total)}${x.mastered ? ` · ${x.mastered} maîtrisé${x.mastered > 1 ? 's' : ''}` : ''}</span><div class="nh-bar nh-bar2"><i style="width:${x.known / x.total * 100}%"></i><b style="width:${x.mastered / x.total * 100}%"></b></div></div>`).join('');
  }
  function memoExtra() {
    if (isBookMode()) return '';
    const s = state.currentSurah, total = COUNTS[s - 1], known = new Set(state.memorizedVerses);
    const p = NHHifz.progress(state.memorizedVerses, state.srs, state.verseErrors, COUNTS), started = (list) => list.filter((x) => x.known > 0).length;
    const cells = Array.from({ length: total }, (_, i) => { const a = i + 1, on = known.has(`${s}:${a}`); return `<label class="nh-cell ${on ? 'on' : ''}"><input type="checkbox" ${on ? 'checked' : ''} aria-label="Verset ${a}" onchange="toggleMemorizedVerse(${s},${a});nhRenderMemo()"><span>${a}</span></label>`; }).join('');
    return `<div class="nh-card"><h2>Versets que je connais</h2><p class="nh-muted">Cochez ce que vous savez réciter de mémoire. Chaque verset coché entre dans votre calendrier de révision.</p>
      <div class="nh-grid">${cells}</div>
      <div class="nh-range"><label class="nh-muted">Du verset<input id="nhFrom" type="number" inputmode="numeric" min="1" max="${total}" value="1"></label><label class="nh-muted">au verset<input id="nhTo" type="number" inputmode="numeric" min="1" max="${total}" value="${total}"></label></div>
      <div class="nh-row"><button type="button" class="nh-btn" onclick="nhRev.range(true)">Cocher la plage</button><button type="button" class="nh-btn alt" onclick="nhRev.range(false)">Décocher la plage</button></div>
      <div class="nh-row"><button type="button" class="nh-btn alt" onclick="nhRev.blindLoop()">Écouter en boucle, texte caché</button></div></div>
      <div class="nh-card"><h2>Ma progression</h2><p class="nh-muted">Clair : versets connus. Foncé : versets maîtrisés.</p>
      <details><summary>Par sourate (${started(p.surahs)} commencée${started(p.surahs) > 1 ? 's' : ''})</summary>${progressRows(p.surahs, (x) => `${x.s}. ${escapeHtml(meta(x.s)[1])}`)}</details>
      <details><summary>Par Juz (${started(p.juz)} commencé${started(p.juz) > 1 ? 's' : ''})</summary>${progressRows(p.juz, (x) => `Juz ${x.j}`)}</details></div>`;
  }

  function clearError(key) {
    delete state.verseErrors[key];
    saveState();
    renderReview();
  }

  // ---------- Bouton « Indice » dans le lecteur (visible quand un masquage est actif) ----------
  const hintBtn = document.createElement('button');
  hintBtn.id = 'nhHintBtn'; hintBtn.type = 'button'; hintBtn.textContent = 'Indice';
  hintBtn.setAttribute('aria-label', 'Révéler le mot suivant du verset en cours');
  hintBtn.addEventListener('click', revealNextHidden);
  document.body.appendChild(hintBtn);
  const syncHint = () => { hintBtn.hidden = !(document.body.dataset.tab === 'quran' && state.hifzMaskMode !== 'none'); };
  const baseMask = setHifzMaskMode;
  setHifzMaskMode = (mode) => { baseMask(mode); syncHint(); };
  const baseTab = switchTab;
  switchTab = (t) => { if (t !== 'review') stopAudio(); baseTab(t); syncHint(); };
  syncHint();

  window.nhRev = { record, renderReview, memoExtra, start: startSession, grade, quit, more, listen, mic, setHint, clearError, range, blindLoop };
})();
