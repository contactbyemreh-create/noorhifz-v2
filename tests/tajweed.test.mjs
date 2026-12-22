import test from 'node:test';
import assert from 'node:assert/strict';
import '../public/js/tajweed-core.js';
const { analyze, decode, logMel } = globalThis.TajweedCore;
const rules = (text, script) => analyze(text, script).map((r) => `${r.rule}:${r.ok}`).join(',');

test('ikhfa entendu ou manqué', () => {
  assert.equal(rules('أُنزِلَ', 'ءُںںںزِلَ'), 'ikhfa:true');
  assert.equal(rules('أُنزِلَ', 'ءُنزِلَ'), 'ikhfa:false');
});
test('iqlab', () => {
  assert.equal(rules('مِنۢ بَعْضِ', 'مِ۾۾۾بَعضِ'), 'iqlab:true');
  assert.equal(rules('مِنۢ بَعْضِ', 'مِنبَعضِ'), 'iqlab:false');
});
test('qalqala à l’arrêt', () => {
  assert.equal(rules('أَحَدٌ', 'ءَحَدڇ'), 'qalqala:true');
  assert.equal(rules('أَحَدٌ', 'ءَحَد'), 'qalqala:false');
});
test('ghunna', () => {
  assert.equal(rules('إِنَّ', 'ءِننننَ'), 'ghunna:true');
  assert.equal(rules('إِنَّ', 'ءِنَ'), 'ghunna:false');
});
test('rien n’est jugé sans récitation', () => assert.equal(analyze('أُنزِلَ', '').length, 0));
test('décodage CTC', () => assert.equal(decode([0, 9, 0, 0, 9, 0, 9, 0, 0, 0, 9, 0, 0, 0, 9], 3, ['a', 'b']), 'aab'));
test('spectrogramme : 80 bandes, trames paires', () => {
  const x = Float32Array.from({ length: 16160 }, (_, i) => Math.sin((2 * Math.PI * 440 * i) / 16000));
  const { data, frames } = logMel(x);
  assert.equal(frames, 100);
  assert.equal(data.length, 8000);
  assert.ok(data.every(Number.isFinite));
});

const say = (text, script, probs) => globalThis.TajweedCore.tashkil(text, script, probs)?.map((x) => x.message.split(' ')[0]).join(',');
const V = 'ٱلْحَمْدُ لِلَّهِ رَبِّ ٱلْعَـٰلَمِينَ';
const OK = 'ءَلحَمدُ لِللَااهِ رَببِ لعَاالَمِۦۦن'.replaceAll(' ', '');
test('tashkil : récitation correcte', () => assert.equal(say(V, OK), ''));
test('tashkil : mauvaise voyelle', () => assert.equal(say(V, OK.replace('حَ', 'حِ')), 'sur'));
test('tashkil : shadda oubliée', () => assert.equal(say(V, OK.replace('بب', 'ب')), 'shadda'));
test('tashkil : mauvaise lettre', () => assert.equal(say(V, OK.replace('ح', 'ه')), 'lettre'));
test('tashkil : doute du modèle, rien signalé', () => assert.equal(say(V, OK.replace('حَ', 'حِ'), Array(60).fill(0.4)), ''));
test('tashkil : autre passage, aucun jugement', () => assert.equal(say(V, 'قُل'), undefined));
test('tashkil : arrêt en milieu de verset', () => assert.equal(say(V, OK.replace('لَااهِ', 'لَااه')), ''));

// --- v33 : FFT, instants, confiance et verdicts par lettre ---
test('FFT : mêmes spectres que la DFT directe', () => {
  const x = Float32Array.from({ length: 4000 }, (_, i) => Math.sin(i * 0.37) + 0.5 * Math.sin(i * 1.9) + ((i * 7919) % 13) / 40);
  const { data, frames } = logMel(x);
  // Référence : DFT directe 400 points + même banque de filtres, recalculée ici indépendamment pour une trame.
  const t = 7, N = 400, frame = Float64Array.from({ length: N }, (_, n) => {
    let i = t * 160 - 200 + n; if (i < 0) i = -i; if (i >= x.length) i = 2 * x.length - 2 - i;
    return x[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * n) / N));
  });
  const power = Array.from({ length: 201 }, (_, k) => {
    let re = 0, im = 0;
    for (let n = 0; n < N; n++) { const a = (2 * Math.PI * k * n) / N; re += frame[n] * Math.cos(a); im -= frame[n] * Math.sin(a); }
    return re * re + im * im;
  });
  const dc = globalThis.TajweedCore._powerSpectrumForTest(frame);
  power.forEach((p, k) => assert.ok(Math.abs(p - dc[k]) <= 1e-9 * Math.max(1, p), `bin ${k}`));
  assert.ok(frames > 0 && data.every(Number.isFinite));
});

test('décodage : instants et confiance maximale de chaque son', () => {
  const L = (best, p = 0.9) => { const row = Array(3).fill(Math.log(0.05)); row[best] = Math.log(p); return row; };
  const lp = Float64Array.from([L(0), L(1, 0.6), L(1, 0.95), L(0), L(2, 0.8), L(0)].flat());
  const probs = [], spans = [];
  assert.equal(decode(lp, 3, ['a', 'b'], probs, spans), 'ab');
  assert.deepEqual(spans.map((s) => [s.from, s.to]), [[1, 3], [4, 5]]);
  assert.ok(Math.abs(spans[0].p - 0.95) < 1e-9 && Math.abs(probs[0] - 0.6) < 1e-9);
});

const report = (script, probs, spans) => globalThis.TajweedCore.inspect(V, script, probs, spans);
test('verdicts : certain / probable / incertain selon la confiance', () => {
  const bad = OK.replace('حَ', 'حِ');
  const at = [...bad].findIndex((c, i) => c === 'ح') + 1;   // son de la voyelle entendue
  const withConf = (c) => { const p = Array(60).fill(1); p[at] = c; return p; };
  assert.equal(report(bad, withConf(0.95)).issues[0].level, 'certain');
  assert.equal(report(bad, withConf(0.8)).issues[0].level, 'probable');
  const doubt = report(bad, withConf(0.5));
  assert.equal(doubt.issues.length, 0);
  assert.ok(doubt.records.some((r) => r.verdict === 'incertain'));
});

test('rapport par lettre : haraka attendue/entendue, instants, récitation correcte', () => {
  const spans = [...OK].map((_, i) => ({ t0: i * 0.1, t1: i * 0.1 + 0.1 }));
  const bad = OK.replace('حَ', 'حِ');
  const r = report(bad, [], spans).records.find((x) => x.letter === 'ح');
  assert.deepEqual([r.expected.vowel, r.heard.vowel, r.verdict], ['fatha', 'kasra', 'certain']);
  assert.ok(r.t1 > r.t0);
  assert.ok(report(OK, [], spans).records.every((x) => x.verdict !== 'certain' && x.verdict !== 'probable'));
  assert.ok(report(OK, [], spans).records.some((x) => x.verdict === 'correct'));
});

test('shadda oubliée : champs attendu/entendu', () => {
  const x = report(OK.replace('بب', 'ب')).issues.find((i) => i.kind === 'shadda');
  assert.equal(x.expected.shadda, true);
  assert.equal(x.letter, 'ب');
});

// --- v36 : lettres muettes (Lam Shamsiyya), confiance maximale (spans.p), sensibilité stricte, liaison et tanwin ---
test('v36 : Lam Shamsiyya ne casse plus l’ancrage sur la lettre solaire suivante', () => {
  const txt = 'ٱلرَّحْمَٰنِ ٱلرَّحِيمِ';
  const ok  = 'ءَررَحمَاانِررَحِۦۦم';
  assert.equal(globalThis.TajweedCore.tashkil(txt, ok, [], [], { sensitivity: 'strict' }).length, 0);
  const bad = ok.replace('رَحم', 'رُحم'); // damma au lieu de fatha sur رَّ
  const issues = globalThis.TajweedCore.tashkil(txt, bad, [], [], { sensitivity: 'strict' });
  assert.ok(issues.some((x) => x.kind === 'voyelle' && x.letter === 'ر'));
});

test('v36 : confiance maximale spans[i].p prioritaire sur une 1re trame CTC faible', () => {
  const bad = OK.replace('حَ', 'حِ');
  const at = [...bad].findIndex((c) => c === 'ح') + 1;
  const probs = Array(60).fill(0.45); // 1re trame faible (ancienne cause des erreurs ratées)
  const spans = [...bad].map((_, i) => ({ t0: i * 0.08, t1: (i + 1) * 0.08, p: i === at ? 0.92 : 0.95 }));
  const res = globalThis.TajweedCore.inspect(V, bad, probs, spans, { sensitivity: 'strict' });
  assert.ok(res.issues.length >= 1);
  assert.equal(res.issues[0].level, 'certain');
});

test('v36 : sensibilité strict détecte une erreur à confiance modérée (0.55) ignorée en souple', () => {
  const bad = OK.replace('حَ', 'حِ');
  const at = [...bad].findIndex((c) => c === 'ح') + 1;
  const probs = Array(60).fill(0.95); probs[at] = 0.55;
  assert.equal(globalThis.TajweedCore.inspect(V, bad, probs, [], { sensitivity: 'strict' }).issues.length, 1);
  assert.equal(globalThis.TajweedCore.inspect(V, bad, probs, [], { sensitivity: 'soft' }).issues.length, 0);
});

test('v36 : voyelle de fin de mot avalée en liaison sans pause détectée, mais tolérée si pause >= 220 ms', () => {
  const dropped = OK.replace('دُ', 'د'); // دُ en fin de ٱلْحَمْدُ lu sans damma
  // Liaison rapide (écart 50 ms) : erreur détectée
  const fastSpans = [...dropped].map((_, i) => ({ t0: i * 0.08, t1: i * 0.08 + 0.06, p: 0.92 }));
  const fast = globalThis.TajweedCore.inspect(V, dropped, [], fastSpans, { sensitivity: 'strict' });
  assert.ok(fast.issues.some((x) => x.kind === 'voyelle' && x.letter === 'د'));
  // Vrai arrêt (pause 400 ms après د) : toléré
  const dIdx = [...dropped].indexOf('د');
  const pauseSpans = [...dropped].map((_, i) => ({
    t0: i * 0.08 + (i > dIdx ? 0.45 : 0),
    t1: i * 0.08 + 0.06 + (i > dIdx ? 0.45 : 0),
    p: 0.92,
  }));
  const paused = globalThis.TajweedCore.inspect(V, dropped, [], pauseSpans, { sensitivity: 'strict' });
  assert.ok(!paused.issues.some((x) => x.kind === 'voyelle' && x.letter === 'د'));
});

test('v36 : score de fidélité tashkeel (%) calculé dans inspect()', () => {
  const okRep = globalThis.TajweedCore.inspect(V, OK, [], [], { sensitivity: 'strict' });
  assert.equal(okRep.score, 100);
  const badRep = globalThis.TajweedCore.inspect(V, OK.replace('حَ', 'حِ'), [], [], { sensitivity: 'strict' });
  assert.ok(badRep.score < 100 && badRep.score >= 0);
});
