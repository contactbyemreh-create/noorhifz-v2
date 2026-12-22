// Audio partagé par la correction mot à mot (Whisper) et la vérification du tashkil (tajweed-v2) :
// un seul décodage, un seul niveau sonore, et la relecture d'un passage précis. La partie pure est testée par Node.
(function (g) {
  const RATE = 16000;

  // Remet un enregistrement faible à un niveau utile, sans jamais déformer le signal (gain simple, plafonné).
  // Désactivable : localStorage nh_norm = '0'.
  function normalize(samples, enabled = true, target = 0.9, maxGain = 8, floor = 0.01) {
    let peak = 0;
    for (let i = 0; i < samples.length; i++) { const a = Math.abs(samples[i]); if (a > peak) peak = a; }
    if (peak < floor) return { samples, peak, gain: 1, silent: true };
    const gain = enabled ? Math.min(maxGain, target / peak) : 1;
    return { samples: gain === 1 ? samples : samples.map((v) => v * gain), peak, gain, silent: false };
  }

  // Bornes (en secondes) d'un passage à relire, avec une marge avant et après, dans les limites de l'enregistrement.
  function sliceBounds(length, t0, t1, pad = 0.25, rate = RATE) {
    const from = Math.max(0, Math.floor((t0 - pad) * rate));
    const to = Math.min(length, Math.ceil((t1 + pad) * rate));
    return to > from ? { from, to } : null;
  }

  const cache = new WeakMap();
  // Décode un enregistrement (webm, mp4…) en mono 16 kHz ; le résultat est gardé pour ne pas refaire le travail.
  function load(blob) {
    if (!cache.has(blob)) {
      const job = (async () => {
        const Ctx = g.AudioContext || g.webkitAudioContext;
        const ctx = new Ctx();
        let decoded;
        try { decoded = await ctx.decodeAudioData(await blob.arrayBuffer()); } finally { ctx.close(); }
        const offline = new OfflineAudioContext(1, Math.ceil(decoded.duration * RATE), RATE);
        const src = offline.createBufferSource();
        src.buffer = decoded; src.connect(offline.destination); src.start();
        return { samples: (await offline.startRendering()).getChannelData(0), duration: decoded.duration };
      })();
      job.catch(() => cache.delete(blob));
      cache.set(blob, job);
    }
    return cache.get(blob);
  }

  let playing = null;
  // Rejoue une portion de l'enregistrement (échantillons 16 kHz) : plus fiable qu'un déplacement dans un fichier webm.
  function playSlice(samples, t0, t1) {
    const b = sliceBounds(samples.length, t0, t1);
    if (!b) return false;
    if (playing) { try { playing.stop(); } catch (_) {} }
    const Ctx = g.AudioContext || g.webkitAudioContext;
    const ctx = new Ctx();
    const buffer = ctx.createBuffer(1, b.to - b.from, RATE);
    buffer.copyToChannel(samples.subarray(b.from, b.to), 0);
    const node = ctx.createBufferSource();
    node.buffer = buffer; node.connect(ctx.destination);
    node.onended = () => { if (playing === node) playing = null; ctx.close(); };
    playing = node; node.start();
    return true;
  }

  g.AudioCore = { RATE, normalize, sliceBounds, load, playSlice };
})(globalThis);
