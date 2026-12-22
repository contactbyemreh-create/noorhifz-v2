    // -----------------------------------------------------------------------
    // -----------------------------------------------------------------------
    // INTERFACE ÉPURÉE : réglages regroupés, lecteur compact, bouton « Réciter »
    // -----------------------------------------------------------------------
    function setPlayButtonState(playing, full) {
      const btn = document.getElementById('playPauseBtn');
      if (!btn) return;
      btn.dataset.playing = playing ? 'true' : 'false';
      const label = playing ? 'Mettre en pause' : (full ? 'Lire la sourate' : 'Lire le verset');
      btn.setAttribute('aria-label', label);
      btn.title = label;
    }

    function syncMiniPlayer() {
      const audioEl = document.getElementById('quranAudio');
      const mp = document.getElementById('miniPlayer');
      if (!audioEl || !mp) return;
      mp.classList.toggle('hidden', !(state.playerEngaged && audioEl.getAttribute('src')));
    }
    function updateMiniProgress() {
      const audioEl = document.getElementById('quranAudio');
      const bar = document.getElementById('miniProgress');
      if (!audioEl || !bar || !Number.isFinite(audioEl.duration) || audioEl.duration <= 0) return;
      bar.style.width = `${Math.min(100, (audioEl.currentTime / audioEl.duration) * 100)}%`;
    }
    function closeMiniPlayer() {
      const audioEl = document.getElementById('quranAudio');
      if (audioEl) audioEl.pause();
      state.playerEngaged = false;
      syncMiniPlayer();
    }
    function clearAudioForFollow(audioEl) {
      if (audioEl) { audioEl.pause(); audioEl.removeAttribute('src'); }
      syncMiniPlayer();
    }

    // Bouton principal « Réciter » : idle | preparing | active
    function setFollowButton(mode) {
      const btn = document.getElementById('liveVoiceBtn');
      if (!btn) return;
      btn.dataset.state = mode;
      const actions = document.getElementById('voicePanelActions');
      if (actions) actions.classList.toggle('hidden', mode === 'active');
      btn.setAttribute('aria-pressed', mode === 'active' ? 'true' : 'false');
      btn.setAttribute('aria-label', mode === 'active' ? 'Arrêter le suivi automatique'
        : mode === 'preparing' ? 'Préparation du suivi automatique'
        : 'Démarrer le suivi automatique : récitez, l’appli trouve le verset');
      const label = mode === 'active' ? 'Arrêter' : mode === 'preparing' ? 'Préparation…' : 'Réciter';
      document.querySelectorAll('[data-follow-label]').forEach((el) => { el.textContent = label; });
    }

    // ---- Réglages (panneau regroupé) ----
    let settingsOpener = null;
    function openSettings() {
      settingsOpener = document.activeElement;
      document.getElementById('settingsSheet').classList.remove('hidden');
      document.body.classList.add('overflow-hidden');
      setTimeout(() => document.getElementById('settingsClose').focus(), 30);
    }
    function closeSettings() {
      const sheet = document.getElementById('settingsSheet');
      if (sheet.classList.contains('hidden')) return;
      sheet.classList.add('hidden');
      document.body.classList.remove('overflow-hidden');
      if (settingsOpener && typeof settingsOpener.focus === 'function') settingsOpener.focus();
      settingsOpener = null;
    }
    function openAiPanel() {
      closeSettings();
      switchTab('quran');
      const panel = document.getElementById('voicePanel');
      panel.dataset.dismissed = '';
      document.getElementById('recitationFeedbackBox').innerHTML =
        '<p class="text-slate-600 dark:text-slate-300">Correction par IA : placez-vous sur le verset à travailler, appuyez sur <strong>Corriger avec l’IA</strong>, récitez-le, puis appuyez de nouveau pour obtenir l’analyse.</p>';
      panel.classList.remove('hidden');
    }

    (function initCleanUi() {
      const sheet = document.getElementById('settingsSheet');
      document.getElementById('settingsBackdrop').addEventListener('click', closeSettings);
      document.addEventListener('keydown', (e) => {
        if (sheet.classList.contains('hidden')) return;
        if (e.key === 'Escape') { closeSettings(); return; }
        if (e.key === 'Tab') {
          const items = Array.from(sheet.querySelectorAll('button:not([disabled]), input:not(.sr-only), select, summary, a[href]')).filter((el) => el.offsetParent !== null);
          if (!items.length) return;
          const first = items[0], last = items[items.length - 1];
          if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
          else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }
      });

      // Le panneau de récitation n'apparaît que lorsqu'il y a un message ; on peut le fermer.
      const panel = document.getElementById('voicePanel');
      const box = document.getElementById('recitationFeedbackBox');
      new MutationObserver(() => {
        if (panel.dataset.dismissed === 'true') return;
        if (box.textContent.trim()) panel.classList.remove('hidden');
      }).observe(box, { childList: true, subtree: true, characterData: true });
      document.getElementById('voicePanelClose').addEventListener('click', () => { panel.classList.add('hidden'); panel.dataset.dismissed = 'true'; });
      document.addEventListener('click', (e) => {
        if (e.target.closest && e.target.closest('#liveVoiceBtn, #micRecordBtn')) panel.dataset.dismissed = '';
      }, true);

      // Bulle d'aide affichée une seule fois
      try {
        const hint = document.getElementById('micHint');
        if (!localStorage.getItem('noorhifz_mic_hint_seen')) {
          setTimeout(() => {
            if (localStorage.getItem('noorhifz_mic_hint_seen')) return;
            hint.classList.remove('hidden');
            setTimeout(() => hint.classList.add('hidden'), 9000);
          }, 1800);
          document.getElementById('liveVoiceBtn').addEventListener('click', () => {
            hint.classList.add('hidden');
            localStorage.setItem('noorhifz_mic_hint_seen', '1');
          });
        }
      } catch (_) { /* stockage indisponible : pas de bulle */ }

      setFollowButton('idle');
      syncMiniPlayer();
    })();
