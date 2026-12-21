/* NoorHifz 1.7 — Objectifs, Examen de mémorisation, Révision des passages fragiles (inspiré de Tarteel) */
(function () {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const K = 'noorhifz_goals_v1', DAYS = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
  const iso = (d) => d.toISOString().slice(0, 10);
  let goals = []; try { goals = JSON.parse(localStorage.getItem(K)) || []; } catch (_) {}
  if (!Array.isArray(goals)) goals = [];
  const save = () => { try { localStorage.setItem(K, JSON.stringify(goals)); } catch (_) {} if (typeof scheduleProgressSync === 'function') scheduleProgressSync(); };
  window.nhReloadGoals = () => { try { goals = JSON.parse(localStorage.getItem(K)) || []; } catch (_) { goals = []; } renderGoals(); };
  const meta = (n) => SURAHS_META[n - 1] || SURAHS_META[0];
  const opts = () => SURAHS_META.map((m) => `<option value="${m[0]}">${m[0]}. ${esc(m[1])}</option>`).join('');
  const inp = 'w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs';
  const card = 'rounded-3xl bg-white dark:bg-slate-900 border border-stone-200/90 dark:border-slate-800 p-5 sm:p-6 shadow-sm space-y-3';

  // ---------- Objectifs ----------
  function missed(g) {
    let n = 0; const t = new Date();
    for (let i = 1; i <= 7; i++) {
      const d = new Date(t.getTime() - i * 864e5), k = iso(d);
      if (k < g.created) break;
      if ((!g.days || g.days.includes(d.getDay())) && !(g.log || []).includes(k)) n++;
    }
    return n;
  }
  function badge(g) {
    const t = new Date(), done = (g.log || []).includes(iso(t)), due = !g.days || g.days.includes(t.getDay());
    if (g.next > meta(g.s)[4]) return ['bg-emerald-100 text-emerald-800', 'Objectif atteint'];
    if (done) return ['bg-emerald-100 text-emerald-800', 'Session terminée'];
    const m = missed(g);
    if (m) return ['bg-rose-100 text-rose-800', `Manquée ×${m}`];
    return due ? ['bg-yellow-100 text-yellow-800', 'À faire aujourd’hui'] : ['bg-stone-100 text-stone-600', 'Repos'];
  }
  function renderGoals() {
    const box = $('goalsList'); if (!box) return;
    box.innerHTML = goals.length ? goals.map((g, i) => {
      const total = Number(meta(g.s)[4]), pct = Math.min(100, Math.round(((g.next - g.from) / (total - g.from + 1)) * 100));
      const [cls, lab] = badge(g), left = Math.max(0, total - g.next + 1), sess = Math.ceil(left / g.per);
      return `<div class="rounded-2xl border border-stone-200 dark:border-slate-700 p-3 space-y-2">
        <div class="flex items-start justify-between gap-2"><div><p class="text-sm font-bold">${esc(g.name)}</p>
        <p class="text-xs text-slate-500">${esc(g.type)} · ${esc(meta(g.s)[1])} · prochain verset ${Math.min(g.next, total)} · ${g.per} v./session · ${g.days ? g.days.map((d) => DAYS[d]).join(' ') : 'chaque jour'} · ${sess} session(s) restante(s)</p></div>
        <span class="px-2 py-0.5 rounded-full text-xs font-bold shrink-0 ${cls}">${lab}</span></div>
        <div class="h-2 rounded-full bg-stone-200 dark:bg-slate-700 overflow-hidden"><div class="h-full bg-noor-600" style="width:${pct}%"></div></div>
        <div class="flex flex-wrap gap-2 text-xs font-bold">
          <button type="button" onclick="NH.read(${i})" class="px-3 py-1.5 rounded-xl bg-noor-100 text-noor-800">Lire</button>
          <button type="button" onclick="NH.done(${i})" class="px-3 py-1.5 rounded-xl bg-noor-600 text-white">Session faite</button>
          <button type="button" onclick="NH.del(${i})" class="px-3 py-1.5 rounded-xl text-rose-600">Supprimer</button></div></div>`;
    }).join('') : '<p class="text-xs text-slate-500">Aucun objectif. Créez-en un ci-dessus.</p>';
    const fr = Object.entries((window.state && state.verseErrors) || {}).sort((a, b) => b[1] - a[1]).slice(0, 3);
    $('reviewToday').innerHTML = fr.length ? fr.map(([k, n]) => { const [s, a] = k.split(':'); return `<button type="button" onclick="selectSurah(${+s});switchTab('quran')" class="px-3 py-1.5 rounded-xl text-xs font-bold bg-amber-100 text-amber-800">${esc(meta(+s)[1])} : ${a} (${n}×)</button>`; }).join(' ') : '<span class="text-xs text-slate-500">Rien de fragile pour l’instant.</span>';
  }
  function addGoal(e) {
    e.preventDefault();
    const s = +$('gSurah').value, from = Math.max(1, Math.min(+$('gFrom').value || 1, meta(s)[4]));
    const mode = $('gFreq').value, days = mode === 'daily' ? null : mode === 'weekly' ? [new Date().getDay()] : [...document.querySelectorAll('.gDay:checked')].map((c) => +c.value);
    if (days && !days.length) { showToast('Choisissez au moins un jour.', 'warn'); return; }
    goals.push({ id: Date.now(), name: $('gName').value.trim() || meta(s)[1], type: $('gType').value, s, from, next: from, per: Math.max(1, +$('gPer').value || 1), days, log: [], created: iso(new Date()) });
    save(); renderGoals(); showToast('Objectif créé.', 'success');
  }
  window.NH = {
    read(i) { const g = goals[i]; selectSurah(g.s); switchTab('quran'); },
    done(i) { const g = goals[i], t = iso(new Date()); if ((g.log || []).includes(t)) return; (g.log = g.log || []).push(t); if (g.type === 'Mémoriser') g.next += g.per; save(); renderGoals(); },
    del(i) { if (confirm('Supprimer cet objectif ?')) { goals.splice(i, 1); save(); renderGoals(); } },
  };

  // ---------- Examen ----------
  const cache = {}; let ex = null, timer = null;
  async function getSurah(n) {
    if (cache[n]) return cache[n];
    const r = await fetch(`https://api.alquran.cloud/v1/surah/${n}/quran-uthmani`); if (!r.ok) throw new Error('Texte indisponible (réseau).');
    const ay = (await r.json()).data.ayahs.map((a) => ({ a: a.numberInSurah, w: a.text.trim().split(/\s+/) }));
    if (n !== 1 && n !== 9 && ay[0].w.length > 4 && ay[0].w[0].includes('بِسْمِ')) ay[0].w = ay[0].w.slice(4);
    return (cache[n] = ay);
  }
  const mount = () => $('exMount');
  async function startExam() {
    const s = +$('exSurah').value, len = +$('exLen').value; let list;
    try { list = await getSurah(s); } catch (e) { showToast(e.message, 'warn'); return; }
    const mins = Math.max(0, Math.min(60, +$('exMin').value || 0));
    ex = { s, list, len, n: Math.max(1, Math.min(99, +$('exN').value || 10)), q: 0, err: 0, tot: 0, end: mins ? Date.now() + mins * 6e4 : 0, w: [], shown: 0 };
    clearInterval(timer); timer = setInterval(tick, 1000); nextQ();
  }
  function nextQ() {
    if (ex.q >= ex.n) return finish();
    ex.q++; const max = Math.max(0, ex.list.length - ex.len), i = Math.floor(Math.random() * (max + 1));
    ex.w = []; ex.list.slice(i, i + ex.len).forEach((v) => v.w.forEach((w) => ex.w.push({ t: w, a: v.a })));
    ex.shown = Math.min(3, ex.w.length - 1); ex.tot += ex.w.length - ex.shown; drawQ();
  }
  function drawQ() {
    const hidden = ex.w.length - ex.shown, left = ex.end ? Math.max(0, Math.round((ex.end - Date.now()) / 1000)) : null;
    mount().innerHTML = `<div class="flex justify-between text-xs font-bold"><span>Question ${ex.q}/${ex.n}</span><span id="exClock">${left === null ? 'Illimité' : Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0')}</span><span>Erreurs : ${ex.err}</span></div>
      <div class="quran-text text-2xl leading-loose rounded-2xl bg-stone-50 dark:bg-slate-800 p-4" dir="rtl">${ex.w.slice(0, ex.shown).map((x) => esc(x.t)).join(' ')} ${hidden ? '<span class="text-slate-400">' + '…'.repeat(Math.min(hidden, 8)) + '</span>' : ''}</div>
      <p class="text-xs text-slate-500">Récitez la suite de mémoire (${hidden} mot(s) cachés). Un mot révélé compte comme une erreur.</p>
      <div class="flex flex-wrap gap-2 text-xs font-bold"><button type="button" onclick="NH.word()" class="px-3 py-2 rounded-xl bg-amber-100 text-amber-800" ${hidden ? '' : 'disabled'}>Révéler un mot</button>
      <button type="button" onclick="NH.rest()" class="px-3 py-2 rounded-xl bg-rose-100 text-rose-800" ${hidden ? '' : 'disabled'}>Révéler la suite</button>
      <button type="button" onclick="NH.next()" class="px-3 py-2 rounded-xl bg-noor-600 text-white">Question suivante</button>
      <button type="button" onclick="NH.stop()" class="px-3 py-2 rounded-xl text-slate-500">Arrêter</button></div>`;
  }
  function reveal(k) { for (let j = 0; j < k && ex.shown < ex.w.length; j++) { const x = ex.w[ex.shown++]; ex.err++; try { recordVerseError({ s: ex.s, a: x.a }); } catch (_) {} } drawQ(); }
  function tick() { if (!ex) return; if (ex.end && Date.now() >= ex.end) return finish(); const c = $('exClock'); if (c && ex.end) { const l = Math.max(0, Math.round((ex.end - Date.now()) / 1000)); c.textContent = Math.floor(l / 60) + ':' + String(l % 60).padStart(2, '0'); } }
  function finish() {
    clearInterval(timer); if (!ex) return; const sc = ex.tot ? Math.max(0, Math.round(100 * (1 - ex.err / ex.tot))) : 100;
    window.nhAddScore?.(sc, 'examen');
    try { if (sc > state.bestQuizScore) { state.bestQuizScore = sc; saveState(); } } catch (_) {}
    mount().innerHTML = `<p class="text-2xl font-extrabold">${sc}%</p><p class="text-xs text-slate-500">${ex.q} question(s) · ${ex.err} mot(s) révélé(s) sur ${ex.tot}. Les versets ratés sont ajoutés à vos passages fragiles.</p>`;
    ex = null; try { renderDashboard(); renderGoals(); } catch (_) {}
  }
  Object.assign(window.NH, { word: () => reveal(1), rest: () => reveal(ex.w.length), next: nextQ, stop: finish });

  // ---------- Montage dans l'onglet Progrès ----------
  function mountUI() {
    const tab = $('tab-dashboard'); if (!tab || $('goalsCard')) return;
    const d = document.createElement('div'); d.className = 'grid grid-cols-1 lg:grid-cols-2 gap-5';
    d.innerHTML = `<div id="goalsCard" class="${card}"><span class="text-xs font-bold uppercase tracking-wider text-noor-600">Objectifs</span><h3 class="text-lg font-extrabold">Mon plan de Hifdh</h3>
      <form id="goalForm" class="grid grid-cols-2 gap-2"><input id="gName" class="${inp} col-span-2" placeholder="Nom (ex. Al-Kahf)" maxlength="60">
      <select id="gType" class="${inp}"><option>Mémoriser</option><option>Réviser</option><option>Réciter</option></select><select id="gSurah" class="${inp}">${opts()}</select>
      <label class="text-xs">Verset de départ<input id="gFrom" type="number" min="1" value="1" class="${inp}"></label><label class="text-xs">Versets / session<input id="gPer" type="number" min="1" value="5" class="${inp}"></label>
      <select id="gFreq" class="${inp} col-span-2" onchange="document.getElementById('gDays').classList.toggle('hidden',this.value!=='custom')"><option value="daily">Chaque jour</option><option value="weekly">Chaque semaine</option><option value="custom">Jours choisis</option></select>
      <div id="gDays" class="hidden col-span-2 flex flex-wrap gap-2 text-xs">${DAYS.map((n, i) => `<label><input type="checkbox" class="gDay" value="${i}"> ${n}</label>`).join('')}</div>
      <button class="col-span-2 py-2 rounded-xl bg-noor-600 text-white text-xs font-bold">Créer l’objectif</button></form>
      <div><p class="text-xs font-bold mb-1">À réviser en priorité</p><div id="reviewToday" class="flex flex-wrap gap-2"></div></div><div id="goalsList" class="space-y-2"></div></div>
      <div class="${card}"><span class="text-xs font-bold uppercase tracking-wider text-gold-600">Examen</span><h3 class="text-lg font-extrabold">Récitation de mémoire</h3>
      <div class="grid grid-cols-2 gap-2"><select id="exSurah" class="${inp} col-span-2">${opts()}</select>
      <label class="text-xs">Questions (1–99)<input id="exN" type="number" min="1" max="99" value="10" class="${inp}"></label><label class="text-xs">Minutes (0 = illimité, max 60)<input id="exMin" type="number" min="0" max="60" value="10" class="${inp}"></label>
      <select id="exLen" class="${inp} col-span-2"><option value="1">Courte : 1 verset</option><option value="2">Moyenne : 2 versets</option><option value="3">Longue : 3 versets</option></select>
      <button type="button" onclick="NH.start()" class="col-span-2 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold">Démarrer l’examen</button></div><div id="exMount" class="space-y-3"></div></div>`;
    tab.insertBefore(d, tab.children[1] || null);
    $('goalForm').addEventListener('submit', addGoal); NH.start = startExam; renderGoals();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountUI); else mountUI();
})();
