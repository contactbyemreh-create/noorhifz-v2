import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import '../public/js/hifz-core.js';
const H = globalThis.NHHifz;

// Les données de l'application (01-donnees.js) servent de référence.
const src = fs.readFileSync(new URL('../public/js/01-donnees.js', import.meta.url), 'utf8');
const META = new Function(`${src.match(/const SURAHS_META = \[[\s\S]*?\n\s*\];/)[0]}; return SURAHS_META;`)();
const COUNTS = META.map((m) => m[4]);

test('Juz : 30 débuts, 6 236 versets, Juz de chaque sourate identique aux données', () => {
  assert.equal(H.JUZ_START.length, 30);
  assert.equal(H.juzTotals(COUNTS).reduce((a, b) => a + b, 0), 6236);
  META.forEach((m) => assert.equal(H.juzOf(m[0], 1), m[6], `sourate ${m[0]}`));
  assert.equal(H.juzOf(2, 141), 1); assert.equal(H.juzOf(2, 142), 2);
  assert.equal(H.juzOf(114, 6), 30);
  // Nombre de versets de chaque Juz, valeurs publiées du Mushaf de Médine.
  assert.deepEqual(H.juzTotals(COUNTS), [148, 111, 126, 131, 124, 110, 149, 142, 159, 127, 151, 170, 154, 227, 185, 269, 190, 202, 339, 171, 178, 169, 357, 175, 246, 195, 399, 137, 431, 564]);
});

test('masquage : chaque mode cache ce qu’il annonce', () => {
  const hidden = (mode, n, seed) => H.maskPlan(mode, n, seed).filter(Boolean).length;
  assert.equal(hidden('none', 8), 0);
  assert.equal(hidden('pick', 8), 0);
  assert.equal(hidden('bidon', 8), 0);
  assert.equal(hidden('verses', 8), 8);
  assert.deepEqual(H.maskPlan('first-word', 4), [false, true, true, true]);
  assert.deepEqual(H.maskPlan('words-even', 5), [false, true, false, true, false]);
  assert.deepEqual(H.maskPlan('last-word', 4), [false, false, false, true]);
  assert.deepEqual(H.maskPlan('half', 6), [false, false, false, true, true, true]);
  assert.equal(hidden('one-word', 9, 'x'), 1);
  assert.equal(hidden('third', 9, 'x'), 3);
  assert.equal(hidden('third', 2, 'x'), 1);
  assert.equal(H.maskPlan('one-word', 0).length, 0);
});

test('masquage au hasard : stable pour un même verset, varié d’un verset à l’autre', () => {
  assert.deepEqual(H.maskPlan('third', 12, 'بسم الله'), H.maskPlan('third', 12, 'بسم الله'));
  const plans = new Set(['a', 'b', 'c', 'd', 'e', 'f'].map((s) => H.maskPlan('one-word', 10, s).indexOf(true)));
  assert.ok(plans.size > 1);
});

test('dates : ajout de jours, changement de mois et d’année', () => {
  assert.equal(H.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(H.addDays('2026-02-28', 1), '2026-03-01');
  assert.equal(H.addDays('2026-03-29', 1), '2026-03-30');
  assert.equal(H.daysBetween('2026-12-21', '2027-01-20'), 30);
});

test('répétition espacée : un verset n’est jamais maîtrisé après une seule récitation', () => {
  const t0 = '2026-12-01';
  let c = H.newCard(t0, 0);
  c = H.review(c, 'good', t0);
  assert.equal(c.b, 1);
  for (let i = 0; i < 10; i += 1) c = H.review(c, 'good', t0);   // même jour : rien ne change
  assert.equal(c.b, 1); assert.equal(c.n, 1);
  assert.notEqual(H.status(c), 'mastered');
});

test('répétition espacée : les révisions faites avant l’échéance ne font pas monter la boîte', () => {
  let c = H.review(H.newCard('2026-12-01', 0), 'good', '2026-12-01');
  assert.equal(c.d, '2026-12-02');
  c = H.review(c, 'good', '2026-12-01');
  assert.equal(c.b, 1);
});

test('répétition espacée : maîtrisé seulement après 5 réussites à des jours différents', () => {
  let day = '2026-12-01', c = H.newCard(day, 0);
  const seen = [];
  for (let i = 0; i < 5; i += 1) { c = H.review(c, 'good', day); seen.push(H.status(c)); day = c.d; }
  assert.deepEqual(seen.slice(0, 4).filter((s) => s === 'mastered'), []);
  assert.equal(H.status(c), 'mastered');
  assert.ok(H.daysBetween('2026-12-01', day) >= 30);
  // un oubli fait retomber de deux boîtes et rend le verset difficile
  c = H.review(c, 'fail', day);
  assert.equal(c.b, 3); assert.equal(c.l, 1);
  assert.equal(H.status(c), 'difficult');
  c = H.review(c, 'good', c.d);
  assert.notEqual(H.status(c), 'difficult');
});

test('répétition espacée : hésitation = rapprochement, pas de progression', () => {
  let c = H.newCard('2026-12-01', 0);
  c = H.review(c, 'good', '2026-12-01'); c = H.review(c, 'good', c.d); c = H.review(c, 'good', c.d);
  const b = c.b, day = c.d;
  const h = H.review(c, 'hard', day);
  assert.equal(h.b, b); assert.equal(h.n, c.n);
  assert.ok(H.daysBetween(day, h.d) < H.GAPS[b]);
  assert.equal(H.status(h) === 'difficult', false);
});

test('versets récurrents en erreur ou deux oublis : difficiles', () => {
  const c = { b: 2, d: '2026-12-10', n: 2, l: 2, t: 1, e: 2 };
  assert.equal(H.status(c), 'difficult');
  assert.equal(H.status({ ...c, l: 0 }, 5), 'difficult');
  assert.equal(H.status({ ...c, l: 0 }, 4), 'recent');
  assert.equal(H.status({ b: 4, d: 'x', n: 4, l: 0, t: 1, e: 2 }), 'steady');
  assert.notEqual(H.status({ b: 7, d: 'x', n: 2, l: 0, t: 1, e: 2 }), 'mastered'); // carte falsifiée : n trop faible
});

test('reconcile : cartes créées, retirées, étalées pour une grosse sourate', () => {
  const memo = Array.from({ length: 25 }, (_, i) => `2:${i + 1}`);
  const r = H.reconcile({ '9:9': H.newCard('2026-12-01') }, memo, '2026-12-21');
  assert.equal(r.added, 25); assert.equal(r.removed, 1); assert.equal(r.srs['9:9'], undefined);
  const days = new Set(Object.values(r.srs).map((c) => c.d));
  assert.equal(days.size, 3);                         // 10 + 10 + 5
  assert.equal(r.srs['2:1'].d, '2026-12-22');
  assert.equal(r.srs['2:25'].d, '2026-12-24');
  const again = H.reconcile(r.srs, memo, '2026-12-21');
  assert.equal(again.changed, false);
  assert.equal(again.srs['2:3'], r.srs['2:3']);       // cartes existantes intactes
});

test('file de révision : difficiles d’abord, puis les plus en retard, limite respectée', () => {
  const today = '2026-12-21', card = (d, extra = {}) => ({ b: 3, d, n: 3, l: 0, t: 1, e: 2, ...extra });
  const srs = { '1:1': card('2026-12-20'), '1:2': card('2026-12-10'), '1:3': card('2026-12-21', { e: 0, b: 1 }), '1:4': card('2026-12-25') };
  const q = H.dueQueue(srs, {}, today, 2);
  assert.equal(q.total, 3);
  assert.deepEqual(q.keys, ['1:3', '1:2']);
});

test('résumé et progression par sourate et par Juz', () => {
  const today = '2026-12-21';
  const mastered = { b: 6, d: '2027-03-01', n: 6, l: 0, t: 1, e: 2 };
  const memo = ['1:1', '1:2', '1:3', '2:141', '2:142', '114:1'];
  const srs = { '1:1': mastered, '1:2': H.newCard('2026-12-20'), '1:3': H.newCard(today), '2:141': { ...mastered }, '2:142': H.newCard(today), '114:1': H.newCard(today) };
  const s = H.summary(srs, {}, today);
  assert.deepEqual(s, { total: 6, due: 1, recent: 4, steady: 0, mastered: 2, difficult: 0 });
  const p = H.progress(memo, srs, {}, COUNTS);
  assert.deepEqual(p.surahs[0], { s: 1, total: 7, known: 3, mastered: 1 });
  assert.equal(p.surahs[1].known, 2);
  assert.equal(p.juz[0].known, 4);                    // 1:1 à 1:3 et 2:141
  assert.equal(p.juz[0].mastered, 2);
  assert.equal(p.juz[1].known, 1);                    // 2:142
  assert.equal(p.juz[29].known, 1);                   // 114:1
  assert.equal(p.surahs.length, 114); assert.equal(p.juz.length, 30);
  assert.equal(H.progress(['999:1', '1:50', 'x'], {}, {}, COUNTS).surahs[0].known, 0);
});

test('note issue du micro : verset couvert en entier seulement', () => {
  assert.equal(H.gradeFromWords(10, 0, 10), 'good');
  assert.equal(H.gradeFromWords(10, 0, 10, true), 'hard');   // réussi après une reprise
  assert.equal(H.gradeFromWords(9, 1, 10), 'hard');
  assert.equal(H.gradeFromWords(6, 4, 10), 'fail');
  assert.equal(H.gradeFromWords(5, 0, 10), null);            // verset non terminé : aucune note
  assert.equal(H.gradeFromWords(0, 0, 0), null);
});

test('historique des révisions : borné aux 300 dernières', () => {
  let log = [];
  for (let i = 0; i < 305; i += 1) log = H.pushLog(log, '1:1', i % 2 ? 'fail' : 'good', i);
  assert.equal(log.length, 300);
  assert.equal(log[0].t, 5);
  assert.deepEqual(H.pushLog([], '2:5', 'hard', 7), [{ t: 7, k: '2:5', g: 'h' }]);
});
