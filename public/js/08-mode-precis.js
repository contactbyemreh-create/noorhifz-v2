    // ---- Mode « Précis » : modèle Whisper ajusté sur le Coran (Tarteel), exécuté dans le navigateur ----
    // Le micro est découpé en « fenêtres » (une par phrase récitée, séparées par les pauses). Pendant que vous récitez,
    // la fenêtre en cours est retranscrite régulièrement ; à chaque pause, une dernière transcription la clôt.
    // Le texte obtenu passe par le même suivi à votre rythme que le mode rapide.
    const PRECISE = {
      worker: null, loading: null, ready: false, device: '', forceWasm: false, disabled: false,
      gen: 0, seq: 0, inflight: null,
      ctx: null, stream: null, src: null, node: null, mute: null, ratio: 1,
      win: null, tick: null, noise: 0.004,
    };
    const PRECISE_RATE = 16000;
    const PRECISE_MAX_WORDS_PER_SEC = 7;   // au-delà : sortie répétitive/inventée du modèle, on l'ignore

    function preciseSupported() {
      return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.Worker && (window.AudioContext || window.webkitAudioContext));
    }

    function preciseKillWorker() {
      if (PRECISE.worker) { try { PRECISE.worker.terminate(); } catch (_) {} }
      PRECISE.worker = null; PRECISE.ready = false; PRECISE.loading = null; PRECISE.inflight = null;
    }

    // Le modèle est-il déjà gardé sur l'appareil ? (cache utilisé par Transformers.js)
    async function preciseInstalled() {
      try {
        const cache = await caches.open('transformers-cache');
        return (await cache.keys()).some((r) => r.url.includes('decoder_model_merged'));
      } catch (_) { return false; }
    }

    async function preciseShowInstalled() {
      const installed = await preciseInstalled();
      const btn = document.getElementById('modelDownloadBtn');
      if (installed && btn) btn.textContent = 'Modèle installé ✓';
      return installed;
    }
    preciseShowInstalled();

    function preciseLoad(onStatus) {
      if (PRECISE.ready) return Promise.resolve();
      if (PRECISE.loading) return PRECISE.loading;
      // S'assure que le panneau vocal est visible pour afficher la progression du téléchargement
      const vp = document.getElementById('voicePanel');
      if (vp) { vp.dataset.dismissed = ''; vp.classList.remove('hidden'); }
      let installed = false;
      preciseInstalled().then((v) => { installed = v; });
      const promise = new Promise((resolve, reject) => {
        let worker, settled = false;
        const done = (fn, val) => { if (settled) return; settled = true; clearTimeout(bootTimer); fn(val); };
        // Si le worker ou le CDN reste muet 45 s avant le premier octet, on renvoie une erreur explicite
        let bootTimer = setTimeout(() => done(reject, new Error('aucune réponse du téléchargement (vérifiez la connexion ou les bloqueurs de contenu)')), 45000);
        const touchTimer = () => {
          clearTimeout(bootTimer);
          bootTimer = setTimeout(() => done(reject, new Error('téléchargement interrompu (délai dépassé)')), 180000);
        };
        try { worker = new Worker('/asr-worker.js', { type: 'module' }); }
        catch (error) { done(reject, error); return; }
        PRECISE.worker = worker;
        worker.onmessage = (event) => {
          const m = event.data || {};
          if (m.type === 'status') {
            touchTimer();
            if (onStatus) onStatus(m.message || 'Connexion au modèle Coran…');
          } else if (m.type === 'progress') {
            touchTimer();
            const label = installed ? `Ouverture du modèle déjà installé… ${m.pct || 0} %` : m.pct > 0 ? `Téléchargement du modèle Coran… ${m.pct} % (une seule fois, ~70-100 Mo)` : 'Démarrage du téléchargement du modèle Coran…';
            if (onStatus) onStatus(label);
          } else if (m.type === 'ready') {
            PRECISE.ready = true; PRECISE.device = m.device || ''; worker.onmessage = preciseOnMessage;
            done(resolve);
            // Demande à Chrome de ne pas effacer le modèle quand l'espace manque.
            if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
            preciseShowInstalled();
          } else if (m.type === 'error') {
            done(reject, new Error(m.message || 'chargement impossible'));
          }
        };
        worker.onerror = (event) => {
          const msg = (event && event.message) || 'le worker du modèle n’a pas pu démarrer (CSP ou navigateur incompatible)';
          done(reject, new Error(msg));
        };
        if (onStatus) onStatus('Préparation du modèle Coran…');
        worker.postMessage({ type: 'load', forceWasm: PRECISE.forceWasm });
      });
      PRECISE.loading = promise;
      promise.catch(() => { if (PRECISE.loading === promise) preciseKillWorker(); });
      return promise;
    }

    // Téléchargement explicite depuis les Réglages : progression et erreur restent visibles à cet endroit.
    async function preciseDownload() {
      const out = document.getElementById('modelStatus');
      const btn = document.getElementById('modelDownloadBtn');
      if (!preciseSupported()) { out.textContent = 'Ce navigateur ne prend pas en charge le mode précis.'; return; }
      btn.disabled = true;
      PRECISE.disabled = false;
      out.textContent = 'Préparation du modèle Coran…';
      try {
        await preciseLoad((msg) => { out.textContent = msg; });
        state.engine = 'precise';
        saveState();
        document.getElementById('engineSelect').value = 'precise';
        out.textContent = (await preciseShowInstalled())
          ? 'Modèle installé sur ce téléphone. Le mode précis est activé.'
          : 'Modèle prêt pour cette fois, mais Chrome n’a pas pu le garder. Libérez de l’espace et évitez la navigation privée.';
      } catch (error) {
        out.textContent = `Échec du téléchargement : ${(error && error.message) || error}`;
      } finally { btn.disabled = false; }
    }

    // Ligne d'état du micro, sous le message principal : ce qui est entendu, ou pourquoi rien ne l'est.
    function nhShowHeard(text) {
      const box = document.getElementById('recitationFeedbackBox');
      let el = document.getElementById('nhHeard');
      if (!el && box) { el = document.createElement('p'); el.id = 'nhHeard'; el.dir = 'auto'; box.after(el); }
      if (el) el.textContent = text;
    }

    function preciseNewWindow() {
      return { chunks: [], len: 0, sentLen: 0, voicedSamples: 0, voiceStarted: false, lastVoiceAt: 0 };
    }

    function preciseResample(x, ratio) {
      const n = Math.floor(x.length / ratio);
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const a = Math.floor(i * ratio), b = Math.min(x.length, Math.floor((i + 1) * ratio));
        let s = 0;
        for (let j = a; j < b; j++) s += x[j];
        out[i] = s / Math.max(1, b - a);
      }
      return out;
    }

    function preciseConcat(chunks, len) {
      const all = new Float32Array(len);
      let o = 0;
      for (const c of chunks) { all.set(c, o); o += c.length; }
      return all;
    }

    function preciseOnAudio(raw) {
      const W = PRECISE.win;
      if (!W) return;
      PRECISE.got = true;
      const x = PRECISE.ratio === 1 ? raw : preciseResample(raw, PRECISE.ratio);
      let s = 0;
      for (let i = 0; i < x.length; i++) s += x[i] * x[i];
      const rms = Math.sqrt(s / Math.max(1, x.length));
      const voiced = rms > Math.max(0.004, PRECISE.noise * 2.5);
      if (!voiced) PRECISE.noise = PRECISE.noise * 0.98 + rms * 0.02;   // bruit de fond estimé en continu
      const now = performance.now();
      if (voiced && !W.voiceStarted) nhShowHeard('Voix détectée, transcription en cours…');
      if (voiced) { W.lastVoiceAt = now; W.voicedSamples += x.length; W.voiceStarted = true; PRECISE.everVoiced = true; }
      W.chunks.push(x); W.len += x.length;
      if (!W.voiceStarted) {   // pas encore de voix : on ne garde qu'une courte marge avant la parole (0,6 s)
        while (W.chunks.length > 1 && W.len - W.chunks[0].length >= 9600) { W.len -= W.chunks[0].length; W.chunks.shift(); }
      }
    }

    function preciseRun(final) {
      const W = PRECISE.win;
      if (!W || !PRECISE.worker || !PRECISE.ready || PRECISE.inflight !== null) return;
      const all = preciseConcat(W.chunks, W.len);
      const MAX = 28 * PRECISE_RATE;   // Whisper traite 30 s au maximum
      const audio = all.length > MAX ? all.slice(all.length - MAX) : all;
      W.sentLen = W.len;
      const id = ++PRECISE.seq;
      PRECISE.inflight = id;
      if (final) {
        PRECISE.win = preciseNewWindow();   // ce qui arrive ensuite appartient à la phrase suivante
        // Garde une copie PCM 16 kHz pour l'analyse phonétique réelle du tashkeel (tajweed-v2) en direct
        PRECISE.lastFinalAudio = new Float32Array(audio);
        PRECISE.lastFinalId = id;
      }
      PRECISE.worker.postMessage({ type: 'run', id, gen: PRECISE.gen, final: !!final, secs: audio.length / PRECISE_RATE, audio }, [audio.buffer]);
    }

    function preciseTick() {
      const W = PRECISE.win;
      if (!W || !FINDER.session || !PRECISE.ready || PRECISE.inflight !== null) return;
      if (!W.voiceStarted || W.voicedSamples < 3200) return;   // moins de 0,2 s de voix : rien à analyser
      const silentFor = performance.now() - W.lastVoiceAt;
      const secs = W.len / PRECISE_RATE;
      const pause = silentFor >= 900 || (secs > 14 && silentFor >= 300) || secs >= 27;
      if (pause) { preciseRun(true); return; }
      if (W.len - W.sentLen >= 9600) preciseRun(false);   // au moins 0,6 s de nouveau son
    }

    function preciseOnMessage(event) {
      const m = event.data || {};
      if (m.type === 'result') {
        if (m.id === PRECISE.inflight) PRECISE.inflight = null;
        preciseHandleResult(m);
      } else if (m.type === 'error' && m.where === 'run') {
        if (m.id === PRECISE.inflight) PRECISE.inflight = null;
        preciseHandleRunError(m);
      }
    }

    function preciseHandleResult(m) {
      const S = FINDER.session;
      if (!S || m.gen !== PRECISE.gen) return;
      const toks = tokenizeTranscript(m.text);
      if (toks.length) { S.heard = true; nhShowHeard('Entendu : ' + m.text.trim().split(/\s+/).slice(-6).join(' ')); }
      const secs = Math.max(1, Number(m.secs) || 1);
      if (toks.length && toks.length / secs <= PRECISE_MAX_WORDS_PER_SEC) {
        try { finderProcess(toks.map(t => ({ m: t, alts: [] })), !!m.final); } catch (error) { console.warn('Suivi précis :', error); }
      }
      if (m.final) {
        // la phrase suivante repart d'une liste de mots vide : on remet à zéro les repères de la fenêtre
        if (S.timer) { clearTimeout(S.timer); S.timer = null; }
        S.pendKey = ''; S.lastFlat = []; S.tokOff = 0; S.sessionCommitted = 0;
      }
    }

    function preciseHandleRunError(m) {
      if (m.gen !== PRECISE.gen) return;
      console.warn('Modèle Coran :', m.message);
      if (PRECISE.device === 'webgpu' && !PRECISE.forceWasm) {
        PRECISE.forceWasm = true;
        preciseKillWorker();
        showToast('Accélération graphique indisponible : passage au mode compatible…', 'info');
        preciseLoad((msg) => finderShowStatus(msg)).catch(() => preciseFallbackFast());
      } else {
        preciseFallbackFast();
      }
    }

    function preciseFallbackFast() {
      PRECISE.disabled = true;
      stopAutoFollow();
      showToast('Mode précis indisponible sur cet appareil : retour au mode rapide.', 'info');
      toggleLiveVoiceTracking();
    }

    // Le micro et l'audio s'ouvrent dès l'appui sur le bouton : après le chargement du modèle,
    // le navigateur (surtout sur téléphone) laisse l'audio suspendu et rien n'est entendu.
    function preciseRelease(mic) {
      if (!mic || mic.error) return;
      try { mic.stream.getTracks().forEach(t => t.stop()); } catch (_) {}
      try { mic.ctx.close(); } catch (_) {}
    }

    function preciseOpenMic() {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      let ctx;
      try { ctx = new Ctx(); } catch (_) { return (PRECISE.pending = Promise.resolve({ error: 'fail' })); }
      ctx.resume().catch(() => {});   // pendant le geste de l'utilisateur
      PRECISE.pending = navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
        .then((stream) => ({ stream, ctx }), () => { ctx.close().catch(() => {}); return { error: 'denied' }; });
      return PRECISE.pending;
    }

    // Ancienne méthode de capture, utilisée si l'AudioWorklet échoue ou reste muet
    function preciseScriptNode(ctx) {
      const node = ctx.createScriptProcessor(4096, 1, 1);
      node.onaudioprocess = (event) => preciseOnAudio(new Float32Array(event.inputBuffer.getChannelData(0)));
      return node;
    }

    async function preciseStartMic() {
      const pending = PRECISE.pending || preciseOpenMic();
      const mic = await pending;
      if (PRECISE.pending !== pending) return 'cancelled';
      PRECISE.pending = null;
      if (mic.error) return mic.error;
      const { stream, ctx } = mic;
      try {
        // resume() peut ne jamais répondre : on n'attend pas plus d'une seconde
        if (ctx.state !== 'running') await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 1000))]);
        if (ctx.state !== 'running') {
          showToast('Touchez l’écran une fois pour activer le micro.', 'info');
          document.addEventListener('pointerdown', () => ctx.resume().catch(() => {}), { once: true });
        }
        const src = ctx.createMediaStreamSource(stream);
        const mute = ctx.createGain(); mute.gain.value = 0; mute.connect(ctx.destination);   // le micro n'est jamais rejoué
        let node = null;
        if (ctx.audioWorklet && window.AudioWorkletNode) {
          try {
            await ctx.audioWorklet.addModule('/mic-worklet.js');
            node = new AudioWorkletNode(ctx, 'mic-capture');
            node.port.onmessage = (event) => preciseOnAudio(event.data);
          } catch (error) { console.warn('AudioWorklet indisponible :', error); node = null; }
        }
        if (!node) node = preciseScriptNode(ctx);
        src.connect(node); node.connect(mute);
        Object.assign(PRECISE, { ctx, stream, src, node, mute, ratio: ctx.sampleRate / PRECISE_RATE, noise: 0.003, got: false, everVoiced: false });
        const gen = PRECISE.gen + 1;
        setTimeout(() => {
          if (PRECISE.gen !== gen || PRECISE.got || ctx.state !== 'running' || !node.port) return;
          node.port.onmessage = null; src.disconnect(); node.disconnect();
          PRECISE.node = preciseScriptNode(ctx); src.connect(PRECISE.node); PRECISE.node.connect(mute);
        }, 2500);
        PRECISE.gen++;
        PRECISE.win = preciseNewWindow();
        PRECISE.tick = setInterval(preciseTick, 200);
        const S = FINDER.session;
        if (S) { S.stableFinal = true; S.minHold = 1600; }   // le dernier mot d'une transcription en cours peut être coupé : on lui laisse sa chance
        state.isLiveVoiceActive = true;
        setFollowButton('active');
        const box = document.getElementById('recitationFeedbackBox');
        if (box) box.innerHTML = `<p class="text-emerald-700 dark:text-emerald-300 font-bold">● Je vous écoute (mode précis + tashkeel phonétique) — récitez à votre rythme.</p><p class="text-xs text-slate-500 dark:text-slate-400 mt-1">Les mots apparaissent un court instant après avoir été dits.${PRECISE.device === 'webgpu' ? '' : ' Mode compatible : un peu plus lent sur cet appareil.'}</p>`;
        return 'ok';
      } catch (error) {
        console.warn('Micro (mode précis) :', error);
        try { stream.getTracks().forEach(t => t.stop()); } catch (_) {}
        try { if (ctx) ctx.close(); } catch (_) {}
        return 'fail';
      }
    }

    function preciseStop() {
      if (PRECISE.pending) { PRECISE.pending.then(preciseRelease); PRECISE.pending = null; }
      if (PRECISE.tick) { clearInterval(PRECISE.tick); PRECISE.tick = null; }
      PRECISE.gen++;
      PRECISE.win = null;
      try { if (PRECISE.node) { PRECISE.node.disconnect(); if (PRECISE.node.port) PRECISE.node.port.onmessage = null; } } catch (_) {}
      try { if (PRECISE.src) PRECISE.src.disconnect(); } catch (_) {}
      try { if (PRECISE.stream) PRECISE.stream.getTracks().forEach(t => t.stop()); } catch (_) {}
      try { if (PRECISE.ctx) PRECISE.ctx.close(); } catch (_) {}
      PRECISE.ctx = PRECISE.stream = PRECISE.src = PRECISE.node = PRECISE.mute = null;
    }

    function stopAutoFollow(message) {
      state.isLiveVoiceActive = false;
      preciseStop();
      if (state.speechRec) {
        state.speechRec.onend = null;
        try { state.speechRec.stop(); } catch (_) {}
        state.speechRec = null;
      }
      if (FINDER.session && FINDER.session.timer) clearTimeout(FINDER.session.timer);
      if (FINDER.session && window.nhOnSessionEnd) window.nhOnSessionEnd(FINDER.session);   // enregistre les versets récités dans les révisions
      FINDER.session = null;
      setFollowButton('idle');
      if (message) finderShowStatus(message);
    }

    async function toggleLiveVoiceTracking() {
      const btn = document.getElementById('liveVoiceBtn');
      const box = document.getElementById('recitationFeedbackBox');

      if (state.isLiveVoiceActive || state.liveVoiceStarting) {
        state.liveVoiceStarting = false;
        stopAutoFollow('Suivi arrêté. Appuyez sur le micro <strong>Réciter</strong> pour reprendre.');
        return;
      }
      if (state.isRecording) { showToast('Terminez d’abord l’enregistrement de la correction IA.', 'info'); return; }

      const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
      const wantPrecise = false; // v52 : le modèle Coran en direct n'entend rien sur mobile, on force le mode rapide
      if (!wantPrecise && !SpeechRec) {
        box.innerHTML = `<p class="text-amber-600 font-medium">La reconnaissance vocale n’est pas disponible sur ce navigateur (Firefox, par exemple). Utilisez <strong>Chrome</strong>, <strong>Edge</strong> ou <strong>Safari</strong>. Vous pouvez aussi choisir un verset à la main puis utiliser <strong>Corriger avec l’IA</strong> (Réglages).</p>`;
        return;
      }

      switchTab('quran');
      primeErrorSound();   // le navigateur n'autorise le son qu'après un clic : on prépare ici
      state.liveVoiceStarting = true;
      setFollowButton('preparing');
      if (wantPrecise) preciseOpenMic();   // à faire tout de suite, pendant le clic
      try {
        await ensureFinderIndex((msg) => finderShowStatus(msg));
      } catch (error) {
        state.liveVoiceStarting = false;
        preciseStop();
        setFollowButton('idle');
        box.innerHTML = `<p class="text-rose-600 font-medium">Impossible de préparer la reconnaissance automatique : ${escapeHtml(error.message || 'connexion indisponible')}. Vérifiez votre connexion puis réessayez.</p>`;
        return;
      }
      if (!state.liveVoiceStarting) return; // l'utilisateur a annulé pendant la préparation
      let preciseReady = false;
      if (wantPrecise) {
        try { await preciseLoad((msg) => finderShowStatus(msg)); preciseReady = true; }
        catch (error) {
          preciseStop();   // libère le micro pour le mode rapide
          console.warn('Modèle Coran indisponible :', error);
          const why = (error && error.message) ? ` (${error.message})` : '';
          finderShowStatus(`<span class="text-amber-600 dark:text-amber-400 font-semibold">Modèle précis indisponible${escapeHtml(why)}. Retour au mode rapide.</span>`);
          showToast(`Modèle précis indisponible${why}`, 'warn');
        }
        if (!state.liveVoiceStarting) return;
      }
      state.liveVoiceStarting = false;

      const audioEl = document.getElementById('quranAudio');
      if (audioEl && !audioEl.paused) audioEl.pause();

      FINDER.session = finderNewSession();
      const mine = FINDER.session;
      nhShowHeard('');
      setTimeout(() => {
        if (FINDER.session !== mine || mine.heard) return;
        nhShowHeard(!PRECISE.stream ? 'Rien entendu. Vérifiez l’autorisation du micro.'
          : !PRECISE.got ? 'Le micro n’envoie aucun son. Fermez les autres applis qui l’utilisent, puis relancez.'
          : !PRECISE.everVoiced ? 'Son trop faible. Rapprochez le téléphone et récitez plus fort.'
          : 'Voix détectée, mais la transcription prend du temps sur ce téléphone. Patientez.');
      }, 9000);
      if (preciseReady) {
        const result = await preciseStartMic();
        if (result === 'ok' || result === 'cancelled') return;
        if (result === 'denied') { stopAutoFollow('<span class="text-rose-600 font-medium">Micro refusé : autorisez-le dans votre navigateur puis réessayez.</span>'); return; }
      }
      if (!SpeechRec) { stopAutoFollow('<span class="text-rose-600 font-medium">Le mode précis n’a pas pu démarrer et la reconnaissance du navigateur n’est pas disponible ici.</span>'); return; }
      const rec = new SpeechRec();
      rec.lang = 'ar-SA';
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 4;

      let timer = null;
      let latest = null;
      rec.onstart = () => {
        state.isLiveVoiceActive = true;
        if (FINDER.session) { FINDER.session.tokOff = 0; FINDER.session.sessionCommitted = 0; }   // nouvelle écoute : le navigateur repart d'une liste de mots vide
        setFollowButton('active');
        if (!FINDER.session.status.size) {
          box.innerHTML = `<p class="text-emerald-700 dark:text-emerald-300 font-bold">● Je vous écoute — récitez n’importe quel passage ${isBookMode() ? 'de ce livre' : 'du Coran'}, je trouve l’endroit tout seul.</p>${FINDER.partial ? '<p class="text-xs text-amber-600 mt-1">Mode limité : seules les sourates déjà ouvertes sont reconnues.</p>' : ''}`;
        }
      };
      rec.onresult = (event) => {
        latest = finderTokensFromEvent(event);
        // Montre ce que le navigateur entend : si rien ne s'affiche ici, le problème vient du micro et non du suivi.
        if (FINDER.session) FINDER.session.heard = true;
        nhShowHeard('Entendu : ' + Array.from(event.results, (r) => r[0].transcript).pop().trim().split(/\s+/).slice(-6).join(' '));
        if (timer) return;
        timer = setTimeout(() => {   // on regroupe les mises à jour rapides
          timer = null;
          try { finderProcess(latest.flat, latest.isFinal); } catch (error) { console.warn('Suivi auto :', error); }
        }, 60);
      };
      rec.onerror = (event) => {
        const code = event && event.error;
        if (code === 'no-speech' || code === 'aborted') return;   // relancé par onend
        const messages = {
          'not-allowed': 'Micro refusé : autorisez-le dans votre navigateur puis réessayez.',
          'service-not-allowed': 'Reconnaissance vocale non autorisée par ce navigateur ou cet appareil.',
          'audio-capture': 'Aucun micro détecté.',
          'network': 'La reconnaissance vocale a besoin d’une connexion internet.',
          'language-not-supported': 'Le navigateur ne propose pas la reconnaissance vocale en arabe.'
        };
        stopAutoFollow(`<span class="text-rose-600 font-medium">${escapeHtml(messages[code] || 'Reconnaissance vocale interrompue (' + (code || 'erreur') + ').')}</span>`);
      };
      rec.onend = () => {
        // Le navigateur coupe l'écoute après un silence : on relance sans perdre la position.
        if (state.isLiveVoiceActive && FINDER.session) {
          const again = (n) => setTimeout(() => {
            if (!state.isLiveVoiceActive || state.speechRec !== rec) return;
            try { rec.start(); } catch (_) {
              if (n < 5) again(n + 1);
              else stopAutoFollow('L’écoute s’est arrêtée. Touchez le micro pour reprendre.');
            }
          }, 40 + n * 300);
          again(0);
        }
      };

      state.speechRec = rec;
      try { rec.start(); } catch (error) { stopAutoFollow('<span class="text-rose-600">Impossible de démarrer l’écoute.</span>'); }
    }

    function runSimulationRecitation() {
      const verse = getCurrentVerseObject();
      const box = document.getElementById('recitationFeedbackBox');
      syncActiveVerseUI(state.currentVerseIndex, true);

      box.innerHTML = `
        <div class="font-bold text-noor-700 dark:text-noor-400">Simulation — Sourate ${state.currentSurah}, Verset ${verse.numberInSurah}</div>
        <div class="quran-text text-lg text-slate-900 dark:text-white">${escapeHtml(verse.ar || 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ')}</div>
        <p class="text-slate-700 dark:text-slate-300">
          <strong>Verset validé (96%) :</strong> Passage automatique au verset suivant avec synchronisation de l'encadré vert...
        </p>
      `;

      setTimeout(() => {
        const meta = SURAHS_META[state.currentSurah - 1] || SURAHS_META[0];
        if (state.currentVerseIndex + 1 < meta[4]) {
          prepareAudioForVerse(state.currentVerseIndex + 1, false, true);
        }
      }, 900);
    }

    async function toggleMicRecording() {
      const box = document.getElementById('recitationFeedbackBox');
      const label = document.getElementById('micBtnLabel');
      const dot = document.getElementById('micDot');

      if (!state.isRecording) {
        if (state.isLiveVoiceActive || state.liveVoiceStarting) { state.liveVoiceStarting = false; stopAutoFollow(); }
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          box.innerHTML = `<p class="text-amber-600 font-medium">Micro indisponible sur ce navigateur. Utilisez <strong>Simuler</strong>.</p>`;
          return;
        }
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
          state.audioChunks = [];
          const recordingTarget = { surah: state.currentSurah, index: state.currentVerseIndex, verse: getCurrentVerseObject() };
          state.mediaRecorder = new MediaRecorder(stream);
          state.mediaRecorder.ondataavailable = (e) => {
            if (e.data.size > 0) state.audioChunks.push(e.data);
          };
          state.mediaRecorder.onstop = async () => {
            stream.getTracks().forEach(t => t.stop());
            const blob = new Blob(state.audioChunks, { type: state.mediaRecorder.mimeType || 'audio/webm' });
            showRecordingChoices(blob, recordingTarget);
          };
          state.mediaRecorder.start();
          state.isRecording = true;
          clearTimeout(state.recordingTimeout);
          state.recordingTimeout = setTimeout(() => {
            if (state.isRecording) { showToast('Durée maximale atteinte (2 min) : enregistrement terminé.', 'info'); toggleMicRecording(); }
          }, MAX_RECORDING_SECONDS * 1000);
          label.textContent = 'Terminer';
          dot.classList.add('animate-ping');
          syncActiveVerseUI(state.currentVerseIndex, true);
          box.innerHTML = `<p class="text-rose-600 dark:text-rose-400 font-bold">● Enregistrement en cours... Récitez le verset encadré en vert puis cliquez sur Terminer.</p>`;
          startMeter(stream, box);
        } catch (err) {
          box.innerHTML = `<p class="text-amber-600 font-medium">Autorisation micro refusée ou indisponible. Vous pouvez utiliser <strong>Simuler</strong>.</p>`;
        }
      } else {
        clearTimeout(state.recordingTimeout);
        state.isRecording = false;
        label.textContent = 'Corriger avec l’IA';
        dot.classList.remove('animate-ping');
        if (state.mediaRecorder && state.mediaRecorder.state !== 'inactive') {
          state.mediaRecorder.stop();
        }
      }
    }

    function blobToBase64(blob) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          const base64 = String(reader.result || '').split(',')[1] || '';
          resolve(base64);
        };
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
    }

