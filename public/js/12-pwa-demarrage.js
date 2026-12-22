
    // -----------------------------------------------------------------------
    // INSTALLATION (PWA) & MODE HORS LIGNE
    // -----------------------------------------------------------------------
    let deferredInstallPrompt = null;
    function isStandaloneDisplay() {
      return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
    }
    function isIosDevice() {
      return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    }
    function setInstallButtonVisible(visible) {
      const btn = document.getElementById('installButton');
      if (!btn) return;
      btn.classList.toggle('hidden', !visible);
      btn.classList.toggle('flex', visible);
    }
    window.addEventListener('beforeinstallprompt', (event) => {
      event.preventDefault();
      deferredInstallPrompt = event;
      if (!isStandaloneDisplay()) setInstallButtonVisible(true);
    });
    window.addEventListener('appinstalled', () => {
      deferredInstallPrompt = null;
      setInstallButtonVisible(false);
      showToast('NoorHifz est installé sur cet appareil.', 'success');
    });
    async function installApp() {
      if (deferredInstallPrompt) {
        deferredInstallPrompt.prompt();
        const choice = await deferredInstallPrompt.userChoice.catch(() => ({ outcome: 'dismissed' }));
        deferredInstallPrompt = null;
        if (choice.outcome === 'accepted') setInstallButtonVisible(false);
        return;
      }
      if (isIosDevice()) showToast('Sur iPhone/iPad : touchez Partager, puis « Sur l’écran d’accueil ».', 'info');
      else showToast('Utilisez le menu du navigateur : « Installer l’application » ou « Ajouter à l’écran d’accueil ».', 'info');
    }
    if (!isStandaloneDisplay() && isIosDevice()) setInstallButtonVisible(true);

    window.addEventListener('offline', () => showToast('Vous êtes hors ligne : l’audio, le tafsir et la correction IA ont besoin d’internet.', 'warn'));
    window.addEventListener('online', () => showToast('Connexion rétablie.', 'success'));

    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
      // Nouvelle version installée pendant la visite : on le dit, sans recharger en pleine récitation.
      const hadController = !!navigator.serviceWorker.controller;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!hadController || document.getElementById('nhUpdate')) return;
        const button = document.createElement('button');
        button.id = 'nhUpdate';
        button.type = 'button';
        button.className = 'pointer-events-auto nh-btn px-4';
        button.textContent = 'Nouvelle version : toucher pour actualiser';
        button.onclick = () => location.reload();
        document.getElementById('toastContainer').appendChild(button);
      });
      window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch((error) => console.warn('Service worker :', error)); });
    }

    window.addEventListener('DOMContentLoaded', async () => {
      initTheme();
      migrateLegacyGeminiKey();
      if (expandMemorizedSurahsToVerses()) saveState();
      await refreshAuthState();
      updateGeminiStatusDot();
      populateSurahSelect();
      populateStudySourceSelect();
      populateReciterSelect();
      document.body.classList.toggle('book-mode', isBookMode());
      document.getElementById('reciterSelect').value = state.reciter;
      setPlaybackRate(getPlaybackRate(), true);
      setRepeatCount(getRepeatCount(), true);
      if (typeof syncTashkeelSensitivityUI === 'function') syncTashkeelSensitivityUI();
      document.getElementById('tafsirSourceSelect').value = state.tafsirSource;
      document.getElementById('hifzMaskSelect').value = state.hifzMaskMode;
      syncViewModeButtons();
      syncAutoScrollButtonUI();
      syncErrorSoundButtonUI();
      document.getElementById('toleranceSelect').value = state.tolerance;
      document.getElementById('engineSelect').value = state.engine;
      setupAudioListeners();
      switchTab('quran');
      updateSurahBanner();
      await loadAndRenderSurah(state.currentSurah);
      prepareAudioForVerse(window.nhStartVerse?.() || 0, false, false);
      renderLeaderboard();
      await loadSharedBooks();
    });
