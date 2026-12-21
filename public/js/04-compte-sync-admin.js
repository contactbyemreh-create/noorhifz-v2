
    // -----------------------------------------------------------------------
    // 4. THEME & GEMINI KEY MANAGEMENT
    // -----------------------------------------------------------------------
    function initTheme() {
      const saved = localStorage.getItem(STORAGE_KEYS.THEME);
      const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
      if (saved === 'dark' || (!saved && prefersDark)) {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
    }

    function toggleTheme() {
      document.documentElement.classList.toggle('dark');
      localStorage.setItem(STORAGE_KEYS.THEME, document.documentElement.classList.contains('dark') ? 'dark' : 'light');
    }

    function getGeminiKeyStorageKey() {
      return `${STORAGE_KEYS.GEMINI_KEY}:${state.user?.id || 'guest'}`;
    }

    function migrateLegacyGeminiKey() {
      const legacy = localStorage.getItem(STORAGE_KEYS.GEMINI_KEY);
      const guestKey = `${STORAGE_KEYS.GEMINI_KEY}:guest`;
      if (legacy && !localStorage.getItem(guestKey)) localStorage.setItem(guestKey, legacy);
      if (legacy) localStorage.removeItem(STORAGE_KEYS.GEMINI_KEY);
    }

    function updateGeminiStatusDot() {
      const dot = document.getElementById('geminiStatusDot');
      const key = localStorage.getItem(getGeminiKeyStorageKey()) || '';
      dot.className = key.trim().length > 10 ? 'w-2 h-2 rounded-full bg-emerald-400' : 'w-2 h-2 rounded-full bg-amber-400';
    }

    function openApiKeyModal() {
      document.getElementById('geminiApiKeyInput').value = localStorage.getItem(getGeminiKeyStorageKey()) || '';
      const modal = document.getElementById('apiKeyModal');
      modal.classList.remove('hidden'); modal.classList.add('flex');
    }
    function closeApiKeyModal() {
      const modal = document.getElementById('apiKeyModal');
      modal.classList.add('hidden'); modal.classList.remove('flex');
    }
    function saveGeminiApiKey() {
      const val = document.getElementById('geminiApiKeyInput').value.trim();
      if (val) localStorage.setItem(getGeminiKeyStorageKey(), val);
      else localStorage.removeItem(getGeminiKeyStorageKey());
      updateGeminiStatusDot(); closeApiKeyModal();
      showToast(val ? 'Clé personnelle enregistrée sur cet appareil.' : 'Aucune clé enregistrée.', 'success');
    }
    function clearGeminiApiKey() {
      localStorage.removeItem(getGeminiKeyStorageKey());
      document.getElementById('geminiApiKeyInput').value = '';
      updateGeminiStatusDot(); showToast('Votre clé personnelle a été effacée de cet appareil.', 'info');
    }

    async function apiRequest(path, options = {}) {
      const response = await fetch(`${API_BASE}${path}`, { credentials: 'same-origin', ...options, headers: { ...(options.headers || {}) } });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.ok === false) throw new Error(data.error || `Erreur serveur (${response.status})`);
      return data;
    }

    function openAccountModal() {
      document.getElementById('accountMessage').textContent = '';
      const modal = document.getElementById('accountModal'); modal.classList.remove('hidden'); modal.classList.add('flex');
      renderAccountUI();
    }
    function closeAccountModal() {
      const modal = document.getElementById('accountModal'); modal.classList.add('hidden'); modal.classList.remove('flex');
    }
    function renderAccountUI() {
      const signedIn = !!state.user;
      document.getElementById('accountForm').classList.toggle('hidden', signedIn);
      document.getElementById('accountSignedIn').classList.toggle('hidden', !signedIn);
      document.getElementById('accountModalInfo').textContent = signedIn ? 'Votre compte est connecté. Votre progression peut être synchronisée.' : 'Créez un compte pour synchroniser votre progression entre vos appareils.';
      document.getElementById('accountSignedInText').textContent = signedIn ? `${state.user.email} — ${state.user.role === 'admin' ? 'Administrateur' : 'Utilisateur'}` : '';
      document.getElementById('accountButtonLabel').textContent = signedIn ? 'Mon compte' : 'Connexion';
      document.getElementById('accountStatusDot').className = `w-2 h-2 rounded-full ${signedIn ? 'bg-emerald-400' : 'bg-slate-400'}`;
      document.getElementById('adminButton').classList.toggle('hidden', state.user?.role !== 'admin');
    }
    function loginWithGoogle() { window.location.href = `${API_BASE}/auth/google/start`; }
    async function submitAccount(action) {
      const email = document.getElementById('accountEmail').value.trim();
      const password = document.getElementById('accountPassword').value;
      const msg = document.getElementById('accountMessage'); msg.textContent = '';
      try {
        const data = await apiRequest(`/auth/${action}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
        state.user = data.user;
        updateGeminiStatusDot(); renderAccountUI();
        try { await syncProgressFromServer(); } catch (syncError) { console.warn('Synchronisation initiale :', syncError.message); }
        renderDashboard();
        msg.className = 'text-xs text-emerald-600'; msg.textContent = action === 'register' ? 'Compte créé. Vous êtes connecté.' : 'Connexion réussie.';
      } catch (error) { msg.className = 'text-xs text-rose-600'; msg.textContent = error.message; }
    }
    async function logoutAccount() {
      clearTimeout(progressSyncTimer);
      try { await apiRequest('/auth/logout', { method: 'POST' }); } catch (_) {}
      state.user = null; updateGeminiStatusDot(); renderAccountUI(); closeAccountModal();
      showToast('Déconnexion effectuée. Votre progression locale reste disponible.', 'info');
    }
    async function logoutEverywhere() {
      try {
        await apiRequest('/auth/logout-all', { method: 'POST' });
        clearTimeout(progressSyncTimer);
        state.user = null; updateGeminiStatusDot(); renderAccountUI(); closeAccountModal();
        showToast('Tous vos appareils sont déconnectés.', 'success');
      } catch (error) { showToast(error.message, 'warn'); }
    }
    async function exportAccountData() {
      try {
        const data = await apiRequest('/account/export');
        const blob = new Blob([JSON.stringify(data.export, null, 2)], { type: 'application/json' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = 'noorhifz-mes-donnees.json';
        document.body.appendChild(link); link.click(); link.remove();
        setTimeout(() => URL.revokeObjectURL(link.href), 2000);
        showToast('Export téléchargé.', 'success');
      } catch (error) { showToast(error.message, 'warn'); }
    }
    async function deleteAccount() {
      if (!state.user) return;
      const answer = prompt('Cette action est définitive : votre compte et votre progression synchronisée seront supprimés de nos serveurs (les données stockées sur cet appareil restent présentes).\n\nPour confirmer, tapez SUPPRIMER :');
      if (answer !== 'SUPPRIMER') return;
      try {
        await apiRequest('/account', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ confirm: 'SUPPRIMER' }) });
        localStorage.removeItem(getGeminiKeyStorageKey());
        window.nhForgetAccount?.();
        state.user = null; updateGeminiStatusDot(); renderAccountUI(); closeAccountModal();
        showToast('Votre compte a été supprimé.', 'success');
      } catch (error) { showToast(error.message, 'warn'); }
    }
    // Les sourates marquées « mémorisées » sans détail par verset (anciennes données ou autre appareil)
    // sont considérées comme entièrement connues. Renvoie true si quelque chose a changé.
    function expandMemorizedSurahsToVerses() {
      let changed = false;
      (state.memorizedSurahs || []).forEach((surahNum) => {
        if (!state.memorizedVerses.some((key) => key.startsWith(`${surahNum}:`))) {
          const meta = SURAHS_META[surahNum - 1] || SURAHS_META[0];
          for (let ayah = 1; ayah <= Number(meta[4] || 0); ayah += 1) state.memorizedVerses.push(`${surahNum}:${ayah}`);
          changed = true;
        }
      });
      return changed;
    }

    function scheduleProgressSync() {
      clearTimeout(progressSyncTimer);
      progressSyncTimer = setTimeout(() => syncProgressNow()?.catch(err => console.warn('Sync NoorHifz:', err.message)), 1200);
    }
    // syncProgressNow et syncProgressFromServer : définies dans 15-synchro.js.
    async function refreshAuthState() {
      try { const data = await apiRequest('/auth/me'); state.user = data.user || null; }
      catch (_) { state.user = null; }
      renderAccountUI(); updateGeminiStatusDot();
      if (state.user) {
        try { await syncProgressFromServer(); }
        catch (error) { console.warn('Progression non synchronisée :', error.message); }
      }
    }

    // Bibliothèque commune et ouvrages de l’administration : js/library.js.
    function openAdminPanel() {
      if (state.user?.role !== 'admin') return showToast('Accès réservé à l’administrateur.', 'warn');
      const modal = document.getElementById('adminModal'); modal.classList.remove('hidden'); modal.classList.add('flex');
      loadAdminBooks();
      loadAdminUsers();
    }
    function closeAdminPanel() { const modal = document.getElementById('adminModal'); modal.classList.add('hidden'); modal.classList.remove('flex'); }
    async function loadAdminUsers() {
      const box = document.getElementById('adminUserList'); box.innerHTML = 'Chargement…';
      try {
        const data = await apiRequest('/admin/users');
        box.innerHTML = data.users.map(user => `<div class="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 dark:border-slate-700 py-2"><div><b>${escapeHtml(user.email)}</b><p class="text-xs text-slate-500">${user.role === 'admin' ? 'Administrateur' : 'Utilisateur'}</p></div><button onclick="changeUserRole('${user.id}','${user.role === 'admin' ? 'user' : 'admin'}')" class="text-xs underline">${user.role === 'admin' ? 'Retirer admin' : 'Promouvoir admin'}</button></div>`).join('') || '<p class="text-xs text-slate-500">Aucun compte.</p>';
      } catch (error) { box.textContent = error.message; }
    }
    async function changeUserRole(id, role) {
      const action = role === 'admin' ? 'promouvoir cet utilisateur administrateur' : 'retirer ses droits administrateur';
      if (!confirm(`Confirmer : ${action} ?`)) return;
      try { await apiRequest(`/admin/users/${id}/role`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role }) }); await loadAdminUsers(); }
      catch (error) { showToast(error.message, 'warn'); }
    }

    async function toggleAdminPublish(id, published) {
      try { await apiRequest(`/admin/books/${id}/publish`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ published }) }); await loadAdminBooks(); await loadSharedBooks(); }
      catch (error) { showToast(error.message, 'warn'); }
    }
    async function deleteAdminBook(id) {
      if (!confirm('Supprimer définitivement cette ressource et son PDF ?')) return;
      try { await apiRequest(`/admin/books/${id}`, { method: 'DELETE' }); await loadAdminBooks(); await loadSharedBooks(); }
      catch (error) { showToast(error.message, 'warn'); }
    }

    // -----------------------------------------------------------------------
    // 5. TAB NAVIGATION
    // -----------------------------------------------------------------------
    function switchTab(tabName) {
      document.querySelectorAll('.tab-panel').forEach((panel) => {
        panel.classList.toggle('hidden', panel.id !== `tab-${tabName}`);
      });
      document.querySelectorAll('[data-tab]').forEach((btn) => {
        if (btn.dataset.tab === tabName) btn.setAttribute('aria-current', 'page');
        else btn.removeAttribute('aria-current');
      });
      if (tabName === 'dashboard') renderDashboard();
      else if (tabName === 'challenge') renderLeaderboard();
      window.scrollTo({ top: 0 });
    }
