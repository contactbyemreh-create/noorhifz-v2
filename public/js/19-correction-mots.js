// Après l'enregistrement : correction mot à mot sur l'appareil ; Gemini reste une explication facultative.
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

function reciteButton(box, text, action) {
  const b = reciteEl('button', text, 'recite-btn');
  b.type = 'button'; b.addEventListener('click', action); box.appendChild(b);
}

function showRecordingChoices(blob, target) {
  stopMeter();
  if (recitationUrl) URL.revokeObjectURL(recitationUrl);
  recitationUrl = URL.createObjectURL(blob);
  const box = document.getElementById('recitationFeedbackBox');
  box.replaceChildren(reciteEl('p', 'Enregistrement prêt. La correction mot à mot reste sur votre appareil (modèle d’environ 70 Mo, téléchargé une fois).'));
  reciteButton(box, 'Corriger mot à mot', () => correctWords(blob, target));
  reciteButton(box, 'Me réécouter', () => new Audio(recitationUrl).play());
  reciteButton(box, 'Analyse Gemini', () => analyzeAudioWithGemini(blob, target));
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

async function correctWords(blob, target) {
  const box = document.getElementById('recitationFeedbackBox');
  const status = (t) => box.replaceChildren(reciteEl('p', t));
  try {
    status('Préparation…');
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
    reciteButton(box, 'Réessayer', () => correctWords(blob, target));
    reciteButton(box, 'Analyse Gemini', () => analyzeAudioWithGemini(blob, target));
  }
}

const RECITE_WHY = {
  correct: 'Mot reconnu.', 'remplacé': 'Un autre mot a été entendu.', 'oublié': 'Mot sauté.',
  'non reconnu': 'Non entendu par le modèle.', prononciation: 'Mot proche : vérifiez les lettres.',
  ordre: 'Mot entendu à une autre place.', voyelle: 'Voyelle ou shadda à vérifier sur la lettre'
};

function renderCorrection(box, result, blob, target) {
  const line = reciteEl('p', '', 'recite-line'); line.dir = 'rtl'; line.lang = 'ar';
  const detail = reciteEl('p', 'Touchez un mot pour le détail.');
  result.words.forEach((w) => {
    const b = reciteEl('button', w.expected, `recite-word recite-${w.status}`);
    b.type = 'button';
    b.addEventListener('click', () => {
      detail.textContent = `Attendu : ${w.expected}. Reconnu : ${w.heard || 'rien'}. ${RECITE_WHY[w.type]}${w.letter ? ` ${w.letter}` : ''}`;
    });
    line.appendChild(b);
  });
  box.replaceChildren(line, detail);
  result.extras.forEach((x) => box.appendChild(reciteEl('p', `${x.type} : ${x.heard}`)));
  box.appendChild(reciteEl('p', 'Vert : correct. Rouge : erreur. Orange : à vérifier. Gris : non reconnu. Indication automatique, qui n’évalue pas le tajwid et ne remplace pas un enseignant.'));
  reciteButton(box, 'Me réécouter', () => new Audio(recitationUrl).play());
  reciteButton(box, 'Recommencer', () => toggleMicRecording());
  reciteButton(box, 'Expliquer avec Gemini', () => analyzeAudioWithGemini(blob, target));
}
