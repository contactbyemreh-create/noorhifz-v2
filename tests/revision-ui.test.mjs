// Charge les vrais scripts du navigateur (donnees, hifz-core, etat, revision) dans un faux DOM minimal.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function boot(initial = {}) {
  const store = new Map(Object.entries(initial));
  const els = {};
  const fake = (id) => ({ id, innerHTML: '', value: '', checked: false, hidden: false, dataset: {}, classList: { add() {}, remove() {}, toggle() {} }, addEventListener() {}, setAttribute() {}, querySelector: () => null });
  const document = { getElementById: (id) => (els[id] ||= fake(id)), createElement: () => fake('new'), querySelectorAll: () => [], addEventListener() {},
    body: { dataset: { tab: 'review' }, appendChild() {}, classList: { toggle() {} } } };
  const toasts = [];
  const ctx = vm.createContext({
    document, console, Date, Math, JSON, Set, Map, Object, Array, Number, String, Promise, setTimeout, clearTimeout,
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
    fetch: async () => ({ ok: true, json: async () => ({ data: { ayahs: [{ numberInSurah: 1, text: 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ' }, { numberInSurah: 2, text: 'ٱلْحَمْدُ لِلَّهِ رَبِّ ٱلْعَـٰلَمِينَ' }] } }) }),
    Audio: class { play() { return Promise.resolve(); } pause() {} },
    navigator: {},
  });
  ctx.window = ctx; ctx.globalThis = ctx;
  const load = (f) => vm.runInContext(fs.readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8'), ctx, { filename: f });
  load('js/01-donnees.js'); load('js/hifz-core.js'); load('js/02-etat.js');
  // Éléments fournis par les autres scripts de l'application.
  vm.runInContext(`
    var __toasts = []; function showToast(m) { __toasts.push(m); }
    function escapeHtml(x) { return String(x).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';'); }
    function errorLevel(n) { return [n >= 5 ? 'Fréquente' : 'Rare', '']; }
    function setHifzMaskMode(m) { state.hifzMaskMode = m; } function switchTab(t) { document.body.dataset.tab = t; }
    function revealNextHidden() {} function renderMemorizedVerseSelector() {} function renderDashboard() {}
    function isBookMode() { return false; } function buildVerseAudioUrl(s, a, r) { return 'https://x/' + r + s + ':' + a; }
    function nhGo() { return Promise.resolve(); } function toggleLiveVoiceTracking() {} function prepareAudioForVerse() {}
    var FINDER = { corpus: 'quran', verseOf: [], verses: [] }; function nhRenderMemo() {}
  `, ctx);
  load('js/22-revision.js');
  // Les valeurs viennent d'un autre contexte JS : on les copie pour pouvoir les comparer.
  const run = (code) => { const v = vm.runInContext(code, ctx); return v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v; };
  return { ctx, els, store, run, html: (id) => els[id].innerHTML, toasts: () => run('__toasts') };
}
const keys = (s, n) => Array.from({ length: n }, (_, i) => `${s}:${i + 1}`);

test('démarrage : une carte par verset mémorisé, étalée sur plusieurs jours', () => {
  const t = boot({ noorhifz_memorized_verses_v1: JSON.stringify(keys(2, 25)) });
  assert.equal(t.run('Object.keys(state.srs).length'), 25);
  assert.equal(new Set(t.run('Object.values(state.srs).map((c) => c.d)')).size, 3);
});

test('onglet Révisions vide : explication et bouton, pas de séance', () => {
  const t = boot();
  t.run('nhRev.renderReview()');
  assert.match(t.html('tab-review'), /Aucun verset mémorisé/);
  assert.doesNotMatch(t.html('tab-review'), /Commencer la séance/);
});

test('séance : verset dû, évaluation, calendrier et historique mis à jour', async () => {
  const t = boot({ noorhifz_memorized_verses_v1: JSON.stringify(['1:1', '1:2']) });
  const yesterday = t.run('NHHifz.addDays(NHHifz.isoDay(), -1)');
  t.run(`state.srs['1:1'].d = '${yesterday}'; state.srs['1:2'].d = '${yesterday}'; state.verseErrors['1:2'] = 6;`);
  t.run('nhRev.renderReview()');
  assert.match(t.html('tab-review'), /<strong>2<\/strong> versets/);
  assert.match(t.html('tab-review'), /Fréquente · 6×/);
  t.run('nhRev.start()');
  await new Promise((r) => setTimeout(r, 10));
  assert.match(t.html('tab-review'), /Révision 1 \/ 2/);
  assert.match(t.html('tab-review'), /verset 2/);           // le verset en erreur (difficile) vient d'abord
  assert.match(t.html('tab-review'), /hifz-hidden-word/);   // texte masqué sauf l'indice de départ
  t.run("nhRev.grade('good')");
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(t.run("state.srs['1:2'].b"), 1);
  t.run("nhRev.grade('fail')");                              // oubli : le verset revient en fin de séance
  await new Promise((r) => setTimeout(r, 10));
  assert.match(t.html('tab-review'), /Révision 3 \/ 3/);
  assert.match(t.html('tab-review'), /à revoir/);
  t.run("nhRev.grade('good')");
  assert.match(t.html('tab-review'), /Séance terminée/);
  assert.equal(t.run("state.srs['1:1'].l"), 1);
  assert.equal(t.run('state.reviewLog.length'), 3);
  assert.ok(t.store.get('noorhifz_srs_v1').includes('"1:1"'));
  t.run('nhRev.quit()');
  assert.match(t.html('tab-review'), /Historique des révisions/);
  assert.match(t.html('tab-review'), /oublié/);
});

test('une révision ne compte que pour un verset mémorisé', () => {
  const t = boot({ noorhifz_memorized_verses_v1: JSON.stringify(['1:1']) });
  assert.equal(t.run("nhRev.record([['1:1', 'good'], ['5:5', 'good']])"), 1);
  assert.equal(t.run('state.reviewLog.length'), 1);
  assert.equal(t.run("state.srs['5:5']"), undefined);
});

test('fin d’une récitation au micro : versets couverts en entier notés, les autres ignorés', () => {
  const t = boot({ noorhifz_memorized_verses_v1: JSON.stringify(['1:2', '1:3', '1:4']) });
  t.run(`FINDER.verses = [{ s: 1, a: 2, start: 0, count: 3 }, { s: 1, a: 3, start: 3, count: 3 }, { s: 1, a: 4, start: 6, count: 3 }];
    FINDER.verseOf = [0, 0, 0, 1, 1, 1, 2, 2, 2];`);
  const due = t.run('NHHifz.addDays(NHHifz.isoDay(), -1)');
  t.run(`Object.values(state.srs).forEach((c) => { c.d = '${due}'; })`);
  t.run(`nhOnSessionEnd({ tries: {}, status: new Map([[0,'correct'],[1,'correct'],[2,'correct'], [3,'correct'],[4,'error'],[5,'error'], [6,'correct']]) })`);
  assert.equal(t.run("state.srs['1:2'].b"), 1);            // récité sans erreur : su
  assert.equal(t.run("state.srs['1:3'].l"), 1);            // 2 erreurs sur 3 mots : oublié
  assert.equal(t.run("state.srs['1:4'].b"), 0);            // verset commencé seulement : non noté
  assert.equal(t.run('state.reviewLog.length'), 2);
  t.run(`nhOnSessionEnd({ tries: { 0: 1 }, status: new Map([[0,'correct'],[1,'correct'],[2,'correct']]) })`);   // reprise en mode strict
  assert.equal(t.run("state.srs['1:2'].e"), 1);
});

test('onglet Mémoriser : cases, plage, progression par sourate et par Juz', () => {
  const t = boot({ noorhifz_memorized_verses_v1: JSON.stringify(['1:1', '1:2']), noorhifz_current_surah_v2: '1' });
  const html = t.run('nhRev.memoExtra()');
  assert.equal((html.match(/class="nh-cell/g) || []).length, 7);
  assert.match(html, /2\/7/);
  assert.match(html, /Juz 1/);
  t.els.nhFrom = { value: '3' }; t.els.nhTo = { value: '7' };
  t.run('nhRev.range(true)');
  assert.equal(t.run('state.memorizedVerses.length'), 7);
  assert.deepEqual(t.run('state.memorizedSurahs'), [1]);   // sourate entière : marquée comme mémorisée
  t.els.nhFrom = { value: '5' }; t.els.nhTo = { value: '5' };
  t.run('nhRev.range(false)');
  assert.equal(t.run('state.memorizedVerses.length'), 6);
  assert.deepEqual(t.run('state.memorizedSurahs'), []);
  assert.equal(t.run('Object.keys(state.srs).length'), 6);   // la carte du verset décoché est supprimée
});

test('erreur récurrente marquée corrigée', () => {
  const t = boot();
  t.run("state.verseErrors['2:5'] = 4; nhRev.clearError('2:5')");
  assert.equal(t.run("state.verseErrors['2:5']"), undefined);
});

test('texte indisponible hors connexion : la séance reste utilisable', async () => {
  const t = boot({ noorhifz_memorized_verses_v1: JSON.stringify(['1:1']) });
  t.ctx.fetch = async () => { throw new Error('offline'); };
  t.run(`state.srs['1:1'].d = NHHifz.addDays(NHHifz.isoDay(), -1); nhRev.start()`);
  await new Promise((r) => setTimeout(r, 10));
  assert.match(t.html('tab-review'), /Texte indisponible/);
  assert.match(t.html('tab-review'), /nhRev\.grade\('good'\)/);
});

// Rendu du masquage dans le lecteur : la vraie fonction de 05-lecteur.js, avec les vrais plans de hifz-core.js.
test('lecteur : rendu des mots cachés selon le mode', () => {
  const t = boot();
  const src = fs.readFileSync(new URL('../public/js/05-lecteur.js', import.meta.url), 'utf8');
  t.run(src.match(/function formatArabicWithHifzMask[\s\S]*?\n    }\n/)[0]);
  const verse = 'ٱلْحَمْدُ لِلَّهِ رَبِّ ٱلْعَـٰلَمِينَ';
  const render = (mode) => { t.run(`state.hifzMaskMode = '${mode}'`); return t.run(`formatArabicWithHifzMask(${JSON.stringify(verse)})`); };
  const hidden = (h) => (h.match(/class="voice-word hifz-hidden-word/g) || []).length;   // mots réellement masqués
  assert.equal(hidden(render('none')), 0);
  assert.equal(hidden(render('verses')), 4);
  assert.equal(hidden(render('first-word')), 3);
  assert.equal(hidden(render('last-word')), 1);
  assert.equal(hidden(render('half')), 2);
  assert.equal(hidden(render('one-word')), 1);
  assert.equal(render('third'), render('third'));            // stable d'un affichage à l'autre
  const pick = render('pick');
  assert.equal(hidden(pick), 0);
  assert.equal((pick.match(/Toucher pour masquer/g) || []).length, 4);   // chaque mot peut être masqué au toucher
  assert.match(render('verses'), /Cliquer pour révéler/);
});
