// Cinq espaces : Lecture, Mémoriser, Révisions, Défis, Mon espace (données réelles uniquement).
(() => {
  const $ = (id) => document.getElementById(id);
  const meta = (n) => SURAHS_META[n - 1] || [n, 'Sourate ' + n, '', '', 0];
  const count = (list, n) => list.filter((k) => k.startsWith(n + ':')).length;
  const ic = (d) => `<svg class="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const items = [
    ['quran', 'Lecture', '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/>'],
    ['memo', 'Mémoriser', '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/>'],
    ['review', 'Révisions', '<path d="M21 12a9 9 0 1 1-3-6.7M21 4v5h-5"/>'],
    ['challenge', 'Défis', '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3"/>'],
    ['dashboard', 'Mon espace', '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'],
  ];
  const navs = [...document.querySelectorAll('nav[aria-label="Navigation principale"]')];
  const nav = navs.find((n) => n.classList.contains('fixed'));
  const deskNav = navs.find((n) => n !== nav);
  if (deskNav) deskNav.innerHTML = items.map(([t, l]) => `<button type="button" data-tab="${t}" onclick="switchTab('${t}')" class="nav-tab px-4 py-2 rounded-full text-sm font-semibold transition whitespace-nowrap">${l}</button>`).join('');
  nav.innerHTML = items.map(([t, l, d]) => `<button type="button" data-tab="${t}" onclick="switchTab('${t}')" class="bnav-item" style="min-height:60px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px">${ic(d)}<span style="font-size:.72rem;font-weight:700">${l}</span></button>`).join('');
  document.querySelectorAll('[data-tab="quran"]').forEach((b) => b.setAttribute('aria-current', 'page'));
  ['memo', 'review'].forEach((t) => {
    const sec = document.createElement('section');
    sec.id = 'tab-' + t; sec.className = 'tab-panel hidden space-y-4';
    $('tab-quran').after(sec);
  });
  window.nhGo = async (s, a, mask) => {
    if (isBookMode()) setStudySource('quran', { persist: false });
    if (mask) { setHifzMaskMode(mask); const sel = $('hifzMaskSelect'); if (sel) sel.value = mask; }
    await selectSurah(s);
    if (a) syncActiveVerseUI(a - 1, true);
    switchTab('quran');
  };
  const renderMemo = () => {
    const s = state.currentSurah, m = meta(s), done = count(state.memorizedVerses, s), total = Number(m[4]) || 1;
    const maskHints = { pick: 'Dans la lecture, touchez un mot pour le masquer ou le réafficher.', third: 'Toujours les mêmes mots pour un verset donné.', 'one-word': 'Toujours le même mot pour un verset donné.', half: 'La seconde moitié du verset est cachée.' };
    $('tab-memo').innerHTML = `<div class="nh-card"><h2>Mémoriser</h2><p class="nh-muted">Choisissez la sourate et le niveau de masquage, puis récitez : les mots corrects passent au vert.</p>
      <label class="nh-muted" for="nhMemoSource">Je révise</label>
      <select id="nhMemoSource" onchange="setStudySource(this.value);nhRenderMemo()" class="nh-field">${studySourceOptionsHtml()}</select>
      ${isBookMode() ? `<p class="nh-muted">${bookVerses().length} passages à réciter. Chaque passage est un « verset » du livre.</p>` : `<label class="nh-muted" for="nhMemoSurah">Sourate</label>
      <select id="nhMemoSurah" onchange="selectSurah(Number(this.value)).then(nhRenderMemo)" class="nh-field">${SURAHS_META.map((x) => `<option value="${x[0]}" ${x[0] === s ? 'selected' : ''}>${x[0]}. ${x[1]} — ${x[2]}</option>`).join('')}</select>`}
      ${isBookMode() ? '' : `<div class="nh-bar"><i style="width:${Math.round(done / total * 100)}%"></i></div><p class="nh-muted">${done} / ${total} versets connus</p>`}
      <label class="nh-muted" for="nhMask" style="display:block;margin-top:.75rem">Niveau de masquage</label>
      <select id="nhMask" class="nh-field" onchange="setHifzMaskMode(this.value);const h=document.getElementById('nhMaskHelp');if(h)h.textContent=this.selectedOptions[0].dataset.help||''">${NHHifz.MASK_MODES.map(([v, l]) => `<option value="${v}" data-help="${maskHints[v] || ''}" ${state.hifzMaskMode === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <p id="nhMaskHelp" class="nh-muted">${maskHints[state.hifzMaskMode] || ''}</p>
      <p class="nh-muted">Dans la lecture, le bouton « Indice » révèle le mot suivant, un mot à la fois.</p>
      <label class="nh-muted" style="display:flex;gap:.5rem;align-items:center;min-height:44px;margin-top:.75rem"><input type="checkbox" ${localStorage.getItem('nh_strict') !== '0' ? 'checked' : ''} onchange="localStorage.setItem('nh_strict', this.checked ? '1' : '0')"> Ne passer au verset suivant que lorsqu’il est juste</label><div class="nh-row"><button type="button" class="nh-btn" onclick="nhGo(${s}).then(()=>toggleLiveVoiceTracking())">Réciter avec le micro</button><button type="button" class="nh-btn alt" onclick="nhGo(${s})">Ouvrir la sourate</button></div></div>${window.nhRev ? nhRev.memoExtra() : ''}`;
  };
  window.nhRenderMemo = renderMemo;
  const renderReview = () => nhRev.renderReview();   // séance, calendrier espacé, erreurs récurrentes, historique : js/22-revision.js
  const activityHtml = () => {
    const act = nhActivity(), goal = nhGoal(), days = [];
    for (let i = 6; i >= 0; i -= 1) { const d = new Date(); d.setDate(d.getDate() - i); const k = d.toLocaleDateString('sv-SE'); days.push([d.toLocaleDateString('fr-FR', { weekday: 'narrow' }), (act[k]?.m || 0) + (act[k]?.r || 0), k]); }
    const today = days[6][1], max = Math.max(goal, ...days.map((x) => x[1]));
    return `<div class="nh-card"><div class="nh-goal"><h2>Objectif du jour</h2><span><strong>${today}</strong> / ${goal} versets</span></div>
      <div class="nh-bar"><i style="width:${Math.min(100, today / goal * 100)}%"></i></div>
      <div class="nh-week" role="img" aria-label="Versets des 7 derniers jours : ${days.map((x) => x[1]).join(', ')}">${days.map(([l, n, k]) => `<div title="${k} : ${n}"><i><b style="height:${n / max * 100}%"></b></i>${l}</div>`).join('')}</div>
      <label class="nh-muted" for="nhGoalSel">Objectif quotidien</label>
      <select id="nhGoalSel" class="nh-field" onchange="nhSetGoal(Number(this.value));switchTab('dashboard')">${[5, 10, 20, 50, 100].map((n) => `<option value="${n}" ${n === goal ? 'selected' : ''}>${n} versets</option>`).join('')}</select></div>`;
  };
  const renderHome = () => {
    let hero = $('nhHero');
    if (!hero) { hero = document.createElement('div'); hero.id = 'nhHero'; $('tab-dashboard').prepend(hero); }
    const known = state.memorizedVerses.length, nSur = state.memorizedSurahs.length, frag = Object.values(state.verseErrors || {}).filter((n) => n > 0).length, m = meta(state.currentSurah), due = NHHifz.summary(state.srs, state.verseErrors, NHHifz.isoDay()).due;
    hero.innerHTML = `<div class="nh-resume"><div><p>Assalamu alaykum, reprenez où vous en étiez</p><div class="nh-ar" lang="ar">${m[2]}</div><b>${m[1]}</b><p>Sourate ${m[0]}, ${m[4]} versets</p><button type="button" onclick="nhGo(${state.currentSurah})">Reprendre la lecture</button></div></div>`
      + activityHtml()
      + `<div class="nh-card"><h2>Votre Hifz</h2><div class="nh-bar"><i style="width:${Math.min(100, known / 62.36).toFixed(1)}%"></i></div><p>${known ? `${known} versets mémorisés sur 6 236, ${nSur} sourate${nSur > 1 ? 's' : ''} complète${nSur > 1 ? 's' : ''}, ${frag} passage${frag > 1 ? 's' : ''} fragile${frag > 1 ? 's' : ''}.` : 'Choisissez une sourate et commencez par quelques versets.'}</p>${due ? `<p><strong>${due}</strong> verset${due > 1 ? 's' : ''} à réviser aujourd’hui.</p>` : ''}
      <div class="nh-row"><button type="button" class="nh-btn" onclick="switchTab('memo')">Mémoriser</button><button type="button" class="nh-btn alt" onclick="switchTab('review')">Réviser${due ? ` (${due})` : ''}</button><button type="button" class="nh-btn alt" onclick="openSettings()">Réglages</button></div></div>`;
  };
  document.body.dataset.tab = 'quran';
  const base = switchTab;
  switchTab = (t) => {
    base(t);
    document.body.dataset.tab = t;
    if (t === 'memo') renderMemo(); else if (t === 'review') renderReview(); else if (t === 'dashboard') renderHome();
    document.body.classList.toggle('nh-focus', t === 'quran' && window.innerWidth <= 640);
  };
})();
