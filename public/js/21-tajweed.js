// Après la correction mot à mot : trois niveaux au choix — 1 mots · 2 tashkil (voyelles, shadda, lettres) · 3 règles de tajwid.
// Le tashkil est jugé par le modèle phonétique (tajweed-v2), jamais par Whisper. Aucune erreur n'est annoncée en cas de doute.
let tajweedWorker = null;
let tajweedQueue = Promise.resolve();

const TAJWEED_NAMES = { ikhfa: 'Ikhfa', iqlab: 'Iqlab', ghunna: 'Ghunna', qalqala: 'Qalqala' };

function tajweedRun(parts) {
  const run = () => new Promise((resolve, reject) => {
    tajweedWorker = tajweedWorker || new Worker('/tajweed-worker.js', { type: 'module' });
    const fail = (message) => { clearTimeout(timer); tajweedWorker.terminate(); tajweedWorker = null; reject(new Error(message)); };
    const timer = setTimeout(() => fail('délai dépassé'), 180000);
    tajweedWorker.onerror = (e) => fail(e.message || 'le modèle n’a pas pu démarrer');
    tajweedWorker.onmessage = ({ data }) => {
      if (data.error) return fail(data.error);
      clearTimeout(timer); resolve(data);
    };
    tajweedWorker.postMessage({ parts });
  });
  // Un seul passage à la fois : deux demandes simultanées ne s'écrasent plus.
  const next = tajweedQueue.then(run, run);
  tajweedQueue = next.catch(() => {});
  return next;
}

async function listen(blob) {
  const { samples } = await AudioCore.load(blob);
  const prep = AudioCore.normalize(samples, localStorage.getItem('nh_norm') !== '0');
  const heard = await tajweedRun(ReciteCore.chunks(prep.samples));
  return { ...heard, samples };   // échantillons d'origine : pour réécouter un passage
}

function tashkilText(x) {
  if (x.kind === 'shadda') return `Shadda non détectée sur ${x.letter}`;
  if (x.kind === 'voyelle') return `Sur ${x.letter} : ${x.expected.vowel} attendue, ${x.heard.vowel} entendue`;
  return `Lettre ${x.letter} : « ${x.heard.letter} » entendu`;
}

function showTashkil(out, box, result, target, heard) {
  const report = TajweedCore.inspect(target.verse.ar, heard.script, heard.probs, heard.spans);
  if (!report) return out.replaceChildren(reciteEl('p', 'Tashkil non vérifié : la récitation entendue est trop différente du verset.'));
  const count = String(target.verse.ar).split(/\s+/).filter((w) => /[\u0621-\u064A\u0671]/.test(w)).length;
  const offset = count - result.words.length;   // basmala non comptée par la correction mot à mot
  const buttons = box.querySelectorAll('.recite-word');
  report.issues.forEach((x) => {
    const b = buttons[x.index - offset];
    if (!b) return;
    if (x.level === 'certain') b.className = 'recite-word recite-error';
    else if (!b.classList.contains('recite-error')) b.className = 'recite-word recite-unsure';
  });
  const rows = report.issues.map((x) => {
    const row = reciteEl('div', '', 'nh-issue');
    const label = x.level === 'certain' ? 'Erreur certaine' : 'Erreur probable';
    const head = reciteEl('p', `${label} · ${x.word} — ${tashkilText(x)}`, x.level === 'certain' ? 'recite-error-text' : 'recite-unsure');
    row.appendChild(head);
    if (x.t0 !== undefined) reciteButton(row, 'Réécouter', () => AudioCore.playSlice(heard.samples, x.t0, x.t1));
    return row;
  });
  const doubtful = report.records.filter((r) => r.verdict === 'incertain').length;
  out.replaceChildren(...(rows.length ? rows : [reciteEl('p', 'Aucune erreur de tashkil ou de lettre détectée.')]),
    ...(doubtful ? [reciteEl('p', `${doubtful} lettre(s) non jugée(s) : le modèle n’était pas assez sûr pour affirmer une erreur.`)] : []),
    reciteEl('p', 'Le madd et la durée des voyelles ne sont pas jugés. La dernière voyelle avant l’arrêt n’est pas jugée. Cet outil peut se tromper : réécoutez-vous.'));
}

function showRules(rulesOut, target, heard) {
  const rules = TajweedCore.analyze(target.verse.ar, heard.script);
  rulesOut.replaceChildren(...(rules.length ? rules.map((r) => reciteEl('p', `${r.word} — ${TAJWEED_NAMES[r.rule]} : ${r.ok ? 'entendu' : 'à vérifier'}`, r.ok ? '' : 'recite-unsure'))
    : [reciteEl('p', 'Aucune des quatre règles n’a pu être vérifiée sur ce passage.')]));
}

async function checkRecitation(blob, box, result, target, tashkilOut, retry) {
  tashkilOut.replaceChildren(reciteEl('p', 'Vérification du tashkil… (le premier essai télécharge environ 23 Mo)'));
  try {
    const heard = await listen(blob);
    showTashkil(tashkilOut, box, result, target, heard);
    return heard;
  } catch (error) {
    console.warn('Tashkil :', error);
    tashkilOut.replaceChildren(reciteEl('p', 'La vérification du tashkil n’a pas fonctionné. Vérifiez la connexion.'));
    reciteButton(tashkilOut, 'Réessayer', retry);
    return null;
  }
}

(() => {
  const render = renderCorrection;
  renderCorrection = function (box, result, blob, target) {
    render(box, result, blob, target);
    const LEVELS = [['Mots', 1], ['Tashkil', 2], ['Tajwid avancé', 3]];
    const tashkilOut = reciteEl('div'), rulesOut = reciteEl('div'), bar = reciteEl('div', '', 'nh-levels');
    const more = reciteEl('button', 'Voir aussi le tajwid (expérimental)', 'recite-btn');
    more.type = 'button';
    let current = Number(localStorage.getItem('nh_level')) || 2, heard = null, started = false;
    const buttons = LEVELS.map(([text, lv]) => { const b = reciteEl('button', text, 'recite-btn'); b.type = 'button'; b.addEventListener('click', () => choose(lv)); bar.appendChild(b); return b; });
    const refresh = () => {
      buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(i + 1 === current)));
      tashkilOut.hidden = current < 2; rulesOut.hidden = current < 3; more.hidden = !(current === 2 && heard);
      if (current === 3 && heard) showRules(rulesOut, target, heard);
    };
    const run = async () => { started = true; heard = await checkRecitation(blob, box, result, target, tashkilOut, run); started = !!heard; refresh(); };
    function choose(lv) { current = lv; localStorage.setItem('nh_level', String(lv)); if (lv >= 2 && !started) run(); refresh(); }
    more.addEventListener('click', () => choose(3));
    box.append(bar, tashkilOut, more, rulesOut);
    refresh();
    if (current >= 2) run();   // au niveau 1, le modèle de tashkil n'est même pas téléchargé
  };
})();
