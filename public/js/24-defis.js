// Défis entre amis : un objectif partagé par code. Les autres ne voient que le pseudo et,
// seulement si vous l'acceptez, le nombre de versets connus dans le passage.
(() => {
  const $ = (id) => document.getElementById(id);
  const json = (method, body) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const PSEUDO = 'nh_pseudo';
  let invite = new URLSearchParams(location.search).get('defi') || '';
  invite = /^[A-Za-z0-9]{8}$/.test(invite) ? invite.toUpperCase() : '';

  const surahName = (n) => (SURAHS_META[n - 1] || [])[1] || `Sourate ${n}`;
  const link = (code) => `${location.origin}/?defi=${code}`;

  function card(c) {
    const ranked = c.members.filter((m) => m.known !== null).sort((a, b) => b.known - a.known);
    const hidden = c.members.filter((m) => m.known === null);
    const row = (m) => `<div class="nh-line"><span>${escapeHtml(m.pseudo)}${m.me ? ' (vous)' : ''}</span><strong>${m.known === null ? 'non partagé' : `${m.known} / ${c.total}`}</strong></div>${m.known === null ? '' : `<div class="nh-bar"><i style="width:${Math.round(m.known / c.total * 100)}%"></i></div>`}`;
    return `<article class="nh-card">
      <h3>${escapeHtml(c.title)}</h3>
      <p class="nh-muted">${escapeHtml(surahName(c.surah))}, versets ${c.from} à ${c.to}${c.due ? ` · avant le ${new Date(`${c.due}T12:00:00`).toLocaleDateString('fr-FR')}` : ''}</p>
      ${[...ranked, ...hidden].map(row).join('')}
      <label class="nh-check"><input type="checkbox" ${c.shares ? 'checked' : ''} onchange="NHDefis.share('${c.id}', this.checked)"> Montrer ma progression aux participants</label>
      <div class="nh-row">
        <button type="button" class="nh-btn" onclick="nhGo(${c.surah}, ${c.from})">M’entraîner</button>
        <button type="button" class="nh-btn alt" onclick="NHDefis.invite('${c.code}')">Inviter (code ${c.code})</button>
        <button type="button" class="nh-btn alt" onclick="NHDefis.leave('${c.id}', ${c.owner})">${c.owner ? 'Supprimer' : 'Quitter'}</button>
      </div></article>`;
  }

  async function refresh() {
    const box = $('defisList');
    if (!box) return;
    $('defisForms').hidden = !state.user;
    if (!state.user) {
      box.innerHTML = `<p class="nh-muted">${invite ? `Vous avez une invitation (code ${invite}). ` : ''}Connectez-vous pour créer ou rejoindre un défi.</p><button type="button" class="nh-btn" onclick="openAccountModal()">Se connecter</button>`;
      return;
    }
    box.innerHTML = '<p class="nh-muted">Chargement…</p>';
    try {
      await window.syncProgressNow?.()?.catch?.(() => {});
      const { challenges } = await apiRequest('/challenges');
      box.innerHTML = challenges.length ? challenges.map(card).join('') : '<p class="nh-muted">Aucun défi en cours.</p>';
    } catch (error) {
      box.innerHTML = `<p class="nh-muted">${escapeHtml(navigator.onLine ? error.message : 'Les défis ont besoin d’une connexion.')}</p>`;
    }
  }

  const pseudo = () => {
    const value = $('defiPseudo').value.trim();
    if (value) localStorage.setItem(PSEUDO, value);
    return value;
  };
  const run = async (action, success) => {
    try { await action(); showToast(success, 'success'); await refresh(); }
    catch (error) { showToast(error.message, 'warn'); }
  };

  window.NHDefis = {
    refresh,
    create(event) {
      event.preventDefault();
      run(async () => {
        await apiRequest('/challenges', json('POST', { title: $('defiTitle').value, surah: Number($('defiSurah').value), from: Number($('defiFrom').value), to: Number($('defiTo').value), due: $('defiDue').value, pseudo: pseudo(), shares: $('defiShare').checked }));
        $('defiTitle').value = '';
      }, 'Défi créé. Invitez vos amis avec le bouton « Inviter ».');
    },
    join(event) {
      event.preventDefault();
      run(async () => {
        await apiRequest('/challenges/join', json('POST', { code: $('defiCode').value, pseudo: pseudo(), shares: $('defiShare').checked }));
        $('defiCode').value = ''; invite = '';
      }, 'Vous avez rejoint le défi.');
    },
    share(id, shares) { run(() => apiRequest(`/challenges/${id}`, json('PATCH', { shares })), shares ? 'Progression partagée.' : 'Progression masquée.'); },
    leave(id, owner) {
      if (!confirm(owner ? 'Supprimer ce défi pour tous les participants ?' : 'Quitter ce défi ?')) return;
      run(() => apiRequest(`/challenges/${id}`, { method: 'DELETE' }), owner ? 'Défi supprimé.' : 'Défi quitté.');
    },
    invite(code) {
      const text = `Rejoins mon défi de mémorisation sur NoorHifz : ${link(code)} (code ${code})`;
      if (navigator.share) navigator.share({ text }).catch(() => {});
      else copyTextFallback(text, 'Invitation copiée.');
    },
  };

  const base = switchTab;
  switchTab = (tab) => { base(tab); if (tab === 'challenge') { refresh(); window.renderQuizHistory?.(); } };

  window.addEventListener('DOMContentLoaded', () => {
    $('defiSurah').innerHTML = SURAHS_META.map((m) => `<option value="${m[0]}">${m[0]}. ${escapeHtml(m[1])}</option>`).join('');
    $('defiSurah').value = String(state.currentSurah);
    $('defiPseudo').value = localStorage.getItem(PSEUDO) || '';
    $('defiCode').value = invite;
  });
  // Ouverture par un lien d'invitation ou un raccourci : après le démarrage de l'application.
  window.addEventListener('load', () => {
    const tab = invite ? 'challenge' : new URLSearchParams(location.search).get('onglet');
    if (['quran', 'memo', 'review', 'challenge', 'dashboard'].includes(tab)) setTimeout(() => switchTab(tab), 800);
  });
})();
