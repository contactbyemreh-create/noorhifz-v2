    // Modèles Gemini essayés dans l'ordre (Google renomme et retire régulièrement ses modèles :
    // si le premier n'existe plus pour la clé de l'utilisateur, on passe au suivant).
    const GEMINI_MODELS = ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'];
    const GEMINI_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models/';
    const MAX_RECORDING_SECONDS = 120;

    function encodeWav16(samples, sampleRate) {
      const dataLen = samples.length * 2;
      const buf = new ArrayBuffer(44 + dataLen);
      const v = new DataView(buf);
      const str = (offset, s) => { for (let i = 0; i < s.length; i++) v.setUint8(offset + i, s.charCodeAt(i)); };
      str(0, 'RIFF'); v.setUint32(4, 36 + dataLen, true); str(8, 'WAVE');
      str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
      v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * 2, true);
      v.setUint16(32, 2, true); v.setUint16(34, 16, true);
      str(36, 'data'); v.setUint32(40, dataLen, true);
      let o = 44;
      for (let i = 0; i < samples.length; i++, o += 2) {
        const s = Math.max(-1, Math.min(1, samples[i]));
        v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      }
      return buf;
    }

    // Gemini lit sans surprise le WAV : on convertit l'enregistrement (webm/mp4 selon le navigateur)
    // en WAV mono 16 kHz. En cas d'échec de conversion, on envoie l'enregistrement tel quel.
    async function prepareAudioForGemini(blob) {
      try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx || typeof OfflineAudioContext === 'undefined') throw new Error('Web Audio indisponible');
        const ctx = new Ctx();
        let decoded;
        try { decoded = await ctx.decodeAudioData(await blob.arrayBuffer()); }
        finally { try { Promise.resolve(ctx.close()).catch(() => {}); } catch (_) {} }
        const rate = 16000;
        const offline = new OfflineAudioContext(1, Math.max(1, Math.ceil(decoded.duration * rate)), rate);
        const src = offline.createBufferSource();
        src.buffer = decoded; src.connect(offline.destination); src.start();
        const samples = (await offline.startRendering()).getChannelData(0);
        let peak = 0;
        for (let i = 0; i < samples.length; i++) { const a = Math.abs(samples[i]); if (a > peak) peak = a; }
        const wav = new Blob([encodeWav16(samples, rate)], { type: 'audio/wav' });
        return { base64: await blobToBase64(wav), mimeType: 'audio/wav', duration: decoded.duration, peak };
      } catch (_) {
        return { base64: await blobToBase64(blob), mimeType: (blob.type || 'audio/webm').split(';')[0], duration: null, peak: null };
      }
    }

    function describeGeminiFailure(status, detail) {
      const text = String(detail || '');
      if ((status === 400 && /api key not valid|api_key_invalid|invalid api key/i.test(text)) || status === 401) return 'Clé API invalide. Vérifiez-la dans Réglages › Clé Gemini.';
      if (status === 403) return 'Clé refusée par Google (supprimée, restreinte à un autre site, ou API non activée).';
      if (status === 429) return 'Quota Gemini atteint (limite par minute ou par jour). Patientez un moment puis réessayez.';
      if (status >= 500) return 'Les serveurs Gemini rencontrent un problème. Réessayez dans quelques instants.';
      return `Gemini a refusé la demande${text ? ` : ${text.slice(0, 160)}` : '.'}`;
    }

    async function analyzeAudioWithGemini(audioBlob, target) {
      const box = document.getElementById('recitationFeedbackBox');
      // Verset et sourate figés au moment où l'enregistrement a commencé (la page a pu changer de verset depuis)
      const verse = (target && target.verse) || getCurrentVerseObject();
      const surahNum = (target && target.surah) || state.currentSurah;
      const apiKey = (localStorage.getItem(getGeminiKeyStorageKey()) || '').trim();

      if (!apiKey) {
        box.innerHTML = `
          <p class="font-bold text-amber-600 dark:text-amber-400">Clé API Gemini non configurée.</p>
          <p class="text-slate-600 dark:text-slate-300">Cliquez sur <strong>Clé Gemini</strong> en haut à droite pour ajouter votre clé personnelle, ou testez avec <strong>Simuler</strong>.</p>
        `;
        return;
      }

      box.innerHTML = `<p class="text-noor-700 dark:text-noor-400 font-semibold">Analyse de votre récitation par Gemini en cours...</p>`;

      try {
        const audio = await prepareAudioForGemini(audioBlob);
        if (audio.duration !== null && audio.duration < 0.8) throw new Error('Enregistrement trop court : récitez le verset en entier avant de cliquer sur Analyser.');
        if (audio.peak !== null && audio.peak < 0.01) throw new Error("Aucun son détecté : vérifiez que le bon micro est sélectionné et rapprochez-vous.");

        const prompt = `Tu es un professeur de Coran, de Hifz et de Tajwid (récitation Hafs 'an 'Asim), bienveillant, précis et honnête.
La sourate cible est la sourate ${surahNum}, verset ${verse.numberInSurah}.
Texte coranique attendu : ${verse.ar}
Écoute l'enregistrement audio de l'utilisateur (n'imagine pas qu'il a récité le texte attendu : base-toi sur ce que tu entends) et réponds en français, de façon courte :
1) Fidélité de la mémorisation : mots oubliés, ajoutés, remplacés ou inversés.
2) Audit strict du Tashkeel (voyelles brèves fatha/damma/kasra, soukoun, tanwin et shadda) : cite précisément chaque mot et chaque lettre où la voyelle ou la shadda entendue diffère du texte attendu (ex. : « sur رَبِّ : damma entendue au lieu de kasra »). Ne valide jamais une erreur de haraka comme juste.
3) Points de Tajwid à améliorer (makharij, madd, ghunna, qalqala, ikhfa, iqlab, idgham…), en nommant la règle.
4) Un court encouragement.
Si tu n'es pas sûr d'un point, dis-le plutôt que d'inventer une erreur. Si l'audio est silencieux ou ne correspond pas au verset, dis-le clairement.`;

        const payload = {
          contents: [{ role: 'user', parts: [{ text: prompt }, { inlineData: { mimeType: audio.mimeType, data: audio.base64 } }] }]
        };

        let response = null;
        let data = null;
        for (const model of GEMINI_MODELS) {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 90000);
          try {
            response = await fetch(`${GEMINI_ENDPOINT}${model}:generateContent`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
              body: JSON.stringify(payload),
              signal: controller.signal
            });
          } catch (networkError) {
            throw new Error(networkError && networkError.name === 'AbortError'
              ? "Gemini n'a pas répondu à temps. Réessayez avec un enregistrement plus court."
              : 'Impossible de joindre Gemini. Vérifiez votre connexion internet.');
          } finally { clearTimeout(timer); }
          data = await response.json().catch(() => ({}));
          if (response.status !== 404) break; // modèle introuvable : on essaie le suivant
        }
        if (!response.ok) throw new Error(describeGeminiFailure(response.status, data?.error?.message));

        const parts = data?.candidates?.[0]?.content?.parts || [];
        const text = parts.filter(p => p && p.text && !p.thought).map(p => p.text).join('\n').trim();
        if (!text) {
          if (data?.promptFeedback?.blockReason) throw new Error("Gemini a refusé d'analyser cet enregistrement.");
          throw new Error('Gemini n’a renvoyé aucune réponse exploitable. Réessayez.');
        }

        box.innerHTML = `<div class="whitespace-pre-line text-slate-800 dark:text-slate-200 leading-relaxed">${escapeHtml(text)}</div>
          <p class="mt-2 text-[11px] text-slate-500 dark:text-slate-400">Analyse indicative générée par IA : elle peut se tromper et ne remplace pas un professeur qualifié.</p>`;
      } catch (err) {
        box.innerHTML = `<p class="text-rose-600 font-medium">Erreur Gemini : ${escapeHtml(err.message || 'Échec de l’analyse')}</p>`;
      }
    }
