// Après l'enregistrement : correction mot à mot + tashkeel sur l'appareil ; Gemini reste une explication facultative.
let recitationUrl = '';
let meter = null;

function stopMeter() {
  if (!meter) return;
  cancelAnimationFrame(meter.frame); meter.ctx.close(); meter.bar.remove(); meter = null;
}

function startMeter(stream, box) {
  stopMeter();
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  const ctx = new Ctx(), an = ctx.createAnalyser(), bar = document.createElement('meter');
  an.fftSize = 1024; ctx.createMediaStreamSource(stream).connect(an);
  bar.className = 'recite-meter'; bar.max = 0.25; bar.setAttribute('aria-label', 'Niveau du micro');
  box.appendChild(bar);
  meter = { ctx, bar };
  const data = new Float32Array(an.fftSize);
  (function draw() {
    an.getFloatTimeDomainData(data);
    bar.value = Math.sqrt(data.reduce((s, v) => s + v * v, 0) / data.length);
    meter.frame = requestAnimationFrame(draw);
  })();
}

function reciteEl(tag, text, cls) {
  const el = document.createElement(tag);
  el.textContent = text || ''; if (cls) el.className = cls;
  return el;
}

function reciteButton(box, text, action, extraCls = '') {
  const b = reciteEl('button', text, extraCls ? `recite-btn ${extraCls}` : 'recite-btn');
  b.type = 'button'; b.addEventListener('click', action); box.appendChild(b);
  return b;
}

function showRecordingChoices(blob, target) {
  stopMeter();
  if (recitationUrl) URL.revokeObjectURL(recitationUrl);
  recitationUrl = URL.createObjectURL(blob);
  const box = document.getElementById('recitationFeedbackBox');
  const actions = reciteEl('div', '', 'nh-action-row');
  reciteButton(actions, 'Corriger (Mots + Tashkeel)', () => correctWords(blob, target), 'recite-btn-primary');
  reciteButton(actions, 'Tashkil seul (plus rapide)', () => tashkilOnly(blob, target));
  reciteButton(actions, 'Me réécouter', () => new Audio(recitationUrl).play());
  reciteButton(actions, 'Professeur Gemini', () => analyzeAudioWithGemini(blob, target));
  box.replaceChildren(
    reciteEl('p', 'Enregistrement prêt. L’analyse locale vérifie les mots, les voyelles (tashkeel) et la shadda sur votre appareil.'),
    actions
  );
}

function transcribeChunk(audio, n) {
  return new Promise((resolve, reject) => {
    const worker = PRECISE.worker, id = `rec-${Date.now()}-${n}`;
    const done = (fn, value) => { clearTimeout(timer); worker.removeEventListener('message', onMessage); fn(value); };
    const onMessage = ({ data: m }) => {
      if (m.id !== id) return;
      if (m.type === 'result') done(resolve, m.text); else done(reject, new Error(m.message));
    };
    const timer = setTimeout(() => done(reject, new Error('délai dépassé')), 120000);
    worker.addEventListener('message', onMessage);
    worker.postMessage({ type: 'run', id, gen: -1, final: true, secs: audio.length / 16000, audio });
  });
}

// Analyse par le seul modèle de tashkil, sans le modèle des mots (trop lent sur certains téléphones).
async function tashkilOnly(blob, target) {
  const box = document.getElementById('recitationFeedbackBox');
  const time = reciteEl('p', '');
  const out = reciteEl('div', '', 'nh-tashkil-panel');
  box.replaceChildren(time, out);
  const words = String(target.verse.ar).split(/\s+/).filter((w) => /[\u0621-\u064A\u0671]/.test(w));
  const start = Date.now();
  const tick = setInterval(() => { time.textContent = `Analyse : ${Math.round((Date.now() - start) / 1000)} s`; }, 1000);
  const heard = await checkRecitation(blob, box, { words }, target, out, () => tashkilOnly(blob, target));
  clearInterval(tick);
  if (heard) time.textContent = `Analyse terminée en ${((Date.now() - start) / 1000).toFixed(1)} s`;
}

async function correctWords(blob, target) {
  const box = document.getElementById('recitationFeedbackBox');
  const status = (t) => box.replaceChildren(reciteEl('p', t));
  try {
    status('Préparation du moteur de récitation…');
    await preciseLoad(status);
    status('Analyse de votre récitation…');
    const { samples, duration } = await AudioCore.load(blob);
    const prep = AudioCore.normalize(samples, localStorage.getItem('nh_norm') !== '0');
    if (duration < 0.8 || prep.silent) return status('Aucune récitation audible : vérifiez le micro et recommencez.');
    const parts = ReciteCore.chunks(prep.samples);
    const texts = [];
    for (let i = 0; i < parts.length; i++) texts.push(await transcribeChunk(parts[i], i));
    renderCorrection(box, ReciteCore.align(target.verse.ar, texts.join(' ')), blob, target);
  } catch (error) {
    console.warn('Correction mot à mot :', error);
    status('La correction sur l’appareil n’a pas fonctionné. Vous pouvez réessayer ou utiliser Gemini.');
    const row = reciteEl('div', '', 'nh-action-row');
    reciteButton(row, 'Réessayer', () => correctWords(blob, target), 'recite-btn-primary');
    reciteButton(row, 'Professeur Gemini', () => analyzeAudioWithGemini(blob, target));
    box.appendChild(row);
    // Le tashkil utilise un autre modèle : on l'analyse même si celui des mots échoue.
    const out = reciteEl('div', '', 'nh-tashkil-panel');
    box.appendChild(out);
    const words = String(target.verse.ar).split(/\s+/).filter((w) => /[\u0621-\u064A\u0671]/.test(w));
    const run = () => checkRecitation(blob, box, { words }, target, out, run);
    run();
  }
}

const RECITE_WHY = {
  correct: 'Mot reconnu.', 'remplacé': 'Un autre mot a été entendu.', 'oublié': 'Mot sauté.',
  'non reconnu': 'Non entendu par le modèle.', prononciation: 'Mot proche : vérifiez les lettres.',
  ordre: 'Mot entendu à une autre place.', voyelle: 'Voyelle ou shadda à vérifier sur la lettre'
};

function renderCorrection(box, result, blob, target) {
  const line = reciteEl('p', '', 'recite-line'); line.dir = 'rtl'; line.lang = 'ar';
  const detail = reciteEl('p', 'Touchez un mot ci-dessus pour voir le détail.', 'nh-detail-hint');
  result.words.forEach((w) => {
    const b = reciteEl('button', w.expected, `recite-word recite-${w.status}`);
    b.type = 'button';
    b.addEventListener('click', () => {
      detail.textContent = `Attendu : ${w.expected}. Reconnu : ${w.heard || 'rien'}. ${RECITE_WHY[w.type]}${w.letter ? ` ${w.letter}` : ''}`;
    });
    line.appendChild(b);
  });
  const actions = reciteEl('div', '', 'nh-action-row');
  reciteButton(actions, '▶ Me réécouter', () => new Audio(recitationUrl).play());
  reciteButton(actions, '🔊 Comparer récitateur', () => {
    if (target && typeof target.index === 'number') selectAndPlayVerse(target.index);
  });
  reciteButton(actions, '↻ Recommencer', () => toggleMicRecording());
  reciteButton(actions, '✦ Professeur Gemini', () => analyzeAudioWithGemini(blob, target));

  box.replaceChildren(line, detail);
  result.extras.forEach((x) => box.appendChild(reciteEl('p', `${x.type} : ${x.heard}`, 'recite-unsure')));
  box.appendChild(reciteEl('p', 'Vert : correct · Rouge : erreur · Orange : à vérifier · Gris : non reconnu.', 'nh-legend-mini'));
  box.appendChild(actions);
}
