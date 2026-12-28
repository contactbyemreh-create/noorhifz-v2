// Après la correction mot à mot : trois niveaux regroupés — 1 Mots · 2 Tashkil (strict par défaut) · 3 Tajwid avancé.
// Le tashkil est jugé par le modèle phonétique (Hisnlabs/tajweed-v2), jamais par Whisper seul.
let tajweedWorker = null;
let tajweedQueue = Promise.resolve();

const TAJWEED_NAMES = { ikhfa: 'Ikhfa', iqlab: 'Iqlab', ghunna: 'Ghunna', qalqala: 'Qalqala', idgham: 'Idgham' };

function tajweedRun(parts) {
  const run = () => new Promise((resolve, reject) => {
    tajweedWorker = tajweedWorker || new Worker('/tajweed-worker.js', { type: 'module' });
    const fail = (message) => { clearTimeout(timer); if (tajweedWorker) { tajweedWorker.terminate(); tajweedWorker = null; } reject(new Error(message)); };
    const timer = setTimeout(() => fail('délai dépassé'), 600000);
    tajweedWorker.onerror = (e) => fail(e.message || 'le modèle n’a pas pu démarrer');
    tajweedWorker.onmessage = ({ data }) => {
      if (data.error) return fail(data.error);
      clearTimeout(timer); resolve(data);
    };
    tajweedWorker.postMessage({ parts, advanced: localStorage.getItem('nh_mini') === '1' });
  });
  const next = tajweedQueue.then(run, run);
  tajweedQueue = next.catch(() => {});
  return next;
}

async function listen(blob) {
  const { samples } = await AudioCore.load(blob);
  const prep = AudioCore.normalize(samples, localStorage.getItem('nh_norm') !== '0');
  const heard = await tajweedRun(ReciteCore.chunks(prep.samples));
  return { ...heard, samples };
}

function tashkilText(x) {
  if (x.kind === 'shadda') return `Shadda non détectée sur ${x.letter}`;
  if (x.kind === 'shadda_extra') return `Shadda prononcée en trop sur ${x.letter}`;
  if (x.kind === 'tanwin') return `Tanwin (nounation) non entendu sur ${x.letter}`;
  if (x.kind === 'voyelle') return x.message.charAt(0).toUpperCase() + x.message.slice(1);
  return `Lettre ${x.letter} : « ${x.heard.letter} » entendu`;
}

// Peint les erreurs détectées directement sur le verset dans le lecteur / Mushaf
function paintCorrectionOnReader(target, report, offset) {
  if (!target || typeof target.index !== 'number' || !report) return;
  const spans = document.querySelectorAll(`#mushaf-verse-${target.index} .voice-word, #verse-card-${target.index} .voice-word`);
  if (!spans.length) return;
  spans.forEach((el) => el.classList.remove('nh-tk', 'nh-tk-err'));
  report.issues.forEach((x) => {
    const idx = x.index - offset;
    const matches = [...spans].filter((el) => Number(el.dataset.wordIndex) === idx || Number(el.dataset.wordIndex) === x.index);
    const el = matches[0] || spans[x.index];
    if (!el) return;
    if (x.level === 'certain') { el.classList.remove('nh-tk'); el.classList.add('nh-tk-err'); }
    else if (!el.classList.contains('nh-tk-err')) el.classList.add('nh-tk');
    el.title = `Tashkeel : ${tashkilText(x)}`;
  });
}

function showTashkil(out, box, result, target, heard) {
  const sens = typeof getTashkeelSensitivity === 'function' ? getTashkeelSensitivity() : 'strict';
  const report = TajweedCore.inspect(target.verse.ar, heard.script, heard.probs, heard.spans, { sensitivity: sens });
  if (!report) {
    return out.replaceChildren(reciteEl('p', 'Tashkil non vérifié : la récitation entendue est trop différente du verset attendu.'));
  }
  const count = String(target.verse.ar).split(/\s+/).filter((w) => /[\u0621-\u064A\u0671]/.test(w)).length;
  const offset = count - result.words.length;
  const buttons = box.querySelectorAll('.recite-word');

  // Réinitialise l'état des mots avant de réappliquer la sensibilité courante
  result.words.forEach((w, i) => {
    if (buttons[i]) buttons[i].className = `recite-word recite-${w.status}`;
  });
  report.issues.forEach((x) => {
    const b = buttons[x.index - offset];
    if (!b) return;
    if (x.level === 'certain') b.className = 'recite-word recite-error';
    else if (!b.classList.contains('recite-error')) b.className = 'recite-word recite-unsure';
  });
  paintCorrectionOnReader(target, report, offset);

  // En-tête de synthèse : score % + nombre d'erreurs + sensibilité active
  const summary = reciteEl('div', '', 'nh-tashkil-summary');
  const scoreClass = report.score === null ? '' : report.score >= 90 ? 'is-good' : report.score >= 70 ? 'is-mid' : 'is-bad';
  const sensLabel = { strict: 'Hafiz strict', standard: 'Standard', soft: 'Souple' }[sens] || sens;
  const scoreBadge = reciteEl('span', report.score !== null ? `Tashkeel : ${report.score} %` : 'Tashkeel analysé', `nh-score-badge ${scoreClass}`);
  const countBadge = reciteEl('span', report.issues.length ? `${report.issues.length} erreur${report.issues.length > 1 ? 's' : ''} détectée${report.issues.length > 1 ? 's' : ''}` : 'Aucune erreur détectée', 'nh-count-badge');
  const modeBadge = reciteEl('span', `Mode ${sensLabel}`, 'nh-mode-badge');
  summary.append(scoreBadge, countBadge, modeBadge);

  // Sélecteur rapide de sensibilité (recalcule instantanément sans relancer le modèle !)
  const sensBar = reciteEl('div', '', 'nh-sens-group');
  [['strict', 'Strict'], ['standard', 'Standard'], ['soft', 'Souple']].forEach(([val, lbl]) => {
    const btn = reciteEl('button', lbl, 'nh-sens-btn');
    btn.type = 'button';
    btn.setAttribute('aria-pressed', String(val === sens));
    btn.addEventListener('click', () => {
      if (typeof setTashkeelSensitivity === 'function') setTashkeelSensitivity(val, true);
      showTashkil(out, box, result, target, heard);
    });
    sensBar.appendChild(btn);
  });

  const rows = report.issues.map((x) => {
    const row = reciteEl('div', '', `nh-issue ${x.level === 'certain' ? 'nh-issue-certain' : 'nh-issue-probable'}`);
    const label = x.level === 'certain' ? 'Erreur certaine' : 'Erreur probable';
    const confPct = typeof x.conf === 'number' ? ` (${Math.round(x.conf * 100)} %)` : '';
    const head = reciteEl('p', `${label}${confPct} · ${x.word} — ${tashkilText(x)}`, x.level === 'certain' ? 'recite-error-text' : 'recite-unsure');
    row.appendChild(head);
    if (x.t0 !== undefined) reciteButton(row, '▶ Réécouter', () => AudioCore.playSlice(heard.samples, x.t0, x.t1), 'recite-btn-sm');
    return row;
  });

  const doubtful = report.records.filter((r) => r.verdict === 'incertain').length;
  out.replaceChildren(
    summary,
    sensBar,
    ...(rows.length ? rows : [reciteEl('p', 'Excellent : aucune erreur de voyelle, de shadda ou de lettre détectée sur ce verset.', 'nh-tashkil-ok')]),
    ...(doubtful ? [reciteEl('p', `${doubtful} lettre(s) non tranchée(s) (confiance trop faible).`, 'nh-legend-mini')] : []),
    reciteEl('p', 'Le madd et la durée longue des voyelles ne sont pas jugés. Réécoutez-vous ou utilisez Gemini pour un avis pédagogique complet.', 'nh-legend-mini')
  );
}

function showRules(rulesOut, target, heard) {
  const rules = TajweedCore.analyze(target.verse.ar, heard.script);
  rulesOut.replaceChildren(...(rules.length
    ? rules.map((r) => reciteEl('p', `${r.ok ? '✓' : '⚠'} ${r.word} — ${TAJWEED_NAMES[r.rule] || r.rule} : ${r.ok ? 'entendu' : 'à vérifier'}`, r.ok ? 'nh-rule-ok' : 'recite-unsure'))
    : [reciteEl('p', 'Aucune règle d’ikhfa, iqlab, idgham, ghunna ou qalqala n’a été détectée sur ce passage.', 'nh-legend-mini')]));
}

// Historique des erreurs, gardé sur l'appareil : mots les plus souvent ratés.
function errorHistory(target, heard) {
  let h = {};
  try { h = JSON.parse(localStorage.getItem('nh_errors')) || {}; } catch (_) {}
  const report = TajweedCore.inspect(target.verse.ar, heard.script, heard.probs, heard.spans, { sensitivity: getTashkeelSensitivity() });
  new Set((report ? report.issues : []).map((x) => x.word)).forEach((w) => { h[w] = (h[w] || 0) + 1; });
  try { localStorage.setItem('nh_errors', JSON.stringify(h)); } catch (_) {}
  const top = Object.entries(h).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const d = reciteEl('details', '', 'nh-history');
  d.appendChild(reciteEl('summary', 'Mes erreurs fréquentes'));
  if (!top.length) d.appendChild(reciteEl('p', 'Aucune erreur enregistrée pour le moment.'));
  top.forEach(([w, n]) => d.appendChild(reciteEl('p', `${w} : ${n} fois`)));
  return d;
}

// Installation à la demande du modèle tajwid avancé.
function advancedInstall(heard) {
  const wrap = reciteEl('div', '', 'nh-history');
  if (localStorage.getItem('nh_mini') === '1') {
    wrap.appendChild(reciteEl('p', heard.advanced ? 'Vérifié avec la correction avancée (Muaalem mini).'
      : 'Correction avancée installée. Si cette analyse ne l’a pas utilisée, le modèle standard a pris le relais.'));
  }
  const on = localStorage.getItem('nh_mini') === '1';
  const btn = reciteEl('button', on ? 'Désinstaller la correction avancée' : 'Installer la correction tajwid avancée (133 Mo)', 'recite-btn');
  btn.type = 'button';
  btn.onclick = async () => {
    btn.disabled = true;
    try {
      if (on) { await caches.delete('nh-model-muaalem-mini'); localStorage.removeItem('nh_mini'); btn.textContent = 'Désinstallée'; return; }
      btn.textContent = 'Téléchargement… gardez la page ouverte';
      const cache = await caches.open('nh-model-muaalem-mini');
      await cache.add('https://huggingface.co/tifa613/itqan-muaalem-mini-onnx/resolve/main/mini_int4.onnx');
      localStorage.setItem('nh_mini', '1');
      btn.textContent = 'Installée : récitez à nouveau';
    } catch (_) { btn.disabled = false; btn.textContent = 'Échec du téléchargement, réessayer'; }
  };
  wrap.appendChild(btn);
  wrap.appendChild(reciteEl('p', 'Modèle Muaalem mini (AGPL-3.0, usage non commercial). Gratuit, l’audio reste sur votre téléphone.'));
  return wrap;
}

async function checkRecitation(blob, box, result, target, tashkilOut, retry) {
  tashkilOut.replaceChildren(reciteEl('p', 'Analyse phonétique du tashkeel en cours… (le 1er essai télécharge 23 Mo une seule fois)'));
  try {
    const heard = await listen(blob);
    showTashkil(tashkilOut, box, result, target, heard);
    tashkilOut.appendChild(errorHistory(target, heard));
    tashkilOut.appendChild(advancedInstall(heard));
    return heard;
  } catch (error) {
    console.warn('Tashkil :', error);
    tashkilOut.replaceChildren(reciteEl('p', 'La vérification du tashkeel n’a pas fonctionné. Vérifiez votre connexion puis réessayez.'));
    reciteButton(tashkilOut, 'Réessayer', retry, 'recite-btn-primary');
    return null;
  }
}

(() => {
  const render = renderCorrection;
  renderCorrection = function (box, result, blob, target) {
    render(box, result, blob, target);
    const LEVELS = [['1. Mots', 1], ['2. Tashkeel', 2], ['3. Tajwid', 3]];
    const tashkilOut = reciteEl('div', '', 'nh-tashkil-panel');
    const rulesOut = reciteEl('div', '', 'nh-rules-panel');
    const bar = reciteEl('div', '', 'nh-levels nh-segmented');
    bar.setAttribute('role', 'tablist');
    bar.setAttribute('aria-label', 'Niveau de vérification');

    let current = Number(localStorage.getItem('nh_level')) || 2, heard = null, started = false;
    const buttons = LEVELS.map(([text, lv]) => {
      const b = reciteEl('button', text, 'nh-seg-btn');
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.addEventListener('click', () => choose(lv));
      bar.appendChild(b);
      return b;
    });
    const refresh = () => {
      buttons.forEach((b, i) => {
        const active = i + 1 === current;
        b.setAttribute('aria-pressed', String(active));
        b.setAttribute('aria-selected', String(active));
      });
      tashkilOut.hidden = current < 2;
      rulesOut.hidden = current < 3;
      if (current === 3 && heard) showRules(rulesOut, target, heard);
    };
    const run = async () => {
      started = true;
      heard = await checkRecitation(blob, box, result, target, tashkilOut, run);
      started = !!heard;
      refresh();
    };
    function choose(lv) {
      current = lv;
      localStorage.setItem('nh_level', String(lv));
      if (lv >= 2 && !started) run();
      refresh();
    }
    box.append(bar, tashkilOut, rulesOut);
    refresh();
    if (current >= 2) run();
  };
})();
