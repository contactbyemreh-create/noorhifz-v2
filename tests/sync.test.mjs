import test from 'node:test';
import assert from 'node:assert/strict';
import '../public/js/sync-core.js';
const { merge, differs } = globalThis.NHSync;
const P = (o = {}) => ({ schema: 2, memorizedSurahs: [], memorizedVerses: [], reviewedVerses: [], verseErrors: {}, activity: {}, goals: [], dailyGoal: 10, bestQuizScore: 0, quizHistory: [], position: null, ...o });

test('deux appareils hors ligne : ajouts et décochages conservés', () => {
  const base = P({ memorizedVerses: ['1:1', '1:2'] });
  const out = merge(base, P({ memorizedVerses: ['1:1', '2:1'] }), P({ memorizedVerses: ['1:1', '1:2', '3:1'] }));
  assert.deepEqual(out.memorizedVerses.sort(), ['1:1', '2:1', '3:1']);
});
test('compteurs additionnés, même quand les deux appareils ajoutent autant', () => {
  const base = P({ verseErrors: { '2:1': 1 }, activity: { '2026-12-21': { m: 1, r: 0 } } });
  const local = P({ verseErrors: { '2:1': 3 }, activity: { '2026-12-21': { m: 4, r: 0 } } });
  const out = merge(base, local, P({ verseErrors: { '2:1': 2 }, activity: { '2026-12-21': { m: 3, r: 1 } } }));
  assert.equal(out.verseErrors['2:1'], 4);
  assert.deepEqual(out.activity['2026-12-21'], { m: 6, r: 1 });
  assert.equal(merge(base, local, local).verseErrors['2:1'], 5);
  assert.deepEqual(merge(base, P(), base).verseErrors, {});
});
test('nouvel appareil : rien n’est perdu, réglages du serveur repris', () => {
  const remote = P({ memorizedVerses: ['1:1'], dailyGoal: 20, position: { s: 18, v: 4, at: 5 } });
  const out = merge(null, P({ memorizedVerses: ['2:2'] }), remote);
  assert.deepEqual(out.memorizedVerses.sort(), ['1:1', '2:2']);
  assert.equal(out.dailyGoal, 20);
  assert.equal(out.position.s, 18);
  assert.equal(differs(merge(remote, remote, remote), remote), false);
});
test('objectifs : suppression propagée, sessions réunies', () => {
  const g = { id: 1, next: 1, log: [] }, h = { id: 2, next: 1, log: [] };
  const base = P({ goals: [g, h] });
  const out = merge(base, P({ goals: [{ ...g, next: 6, log: ['2026-12-20'] }] }), P({ goals: [{ ...g, next: 11, log: ['2026-12-21'] }, h] }));
  assert.equal(out.goals.length, 1);
  assert.equal(out.goals[0].next, 11);
  assert.deepEqual(out.goals[0].log, ['2026-12-20', '2026-12-21']);
});

// ---- Phase 7 : calendrier de révision ----
const card = (extra = {}) => ({ b: 1, d: '2026-12-22', n: 1, l: 0, t: 100, e: 2, ...extra });
test('révisions : un verset révisé sur un seul appareil garde sa révision', () => {
  const base = P({ memorizedVerses: ['1:1'], srs: { '1:1': card() } });
  const local = P({ memorizedVerses: ['1:1'], srs: { '1:1': card({ b: 2, n: 2, t: 200, d: '2026-12-25' }) } });
  const out = merge(base, local, base);
  assert.equal(out.srs['1:1'].b, 2);
  assert.equal(merge(base, base, local).srs['1:1'].b, 2);
});
test('révisions : les deux appareils ont révisé le même verset, la plus récente gagne', () => {
  const base = P({ srs: { '1:1': card() } });
  const a = P({ srs: { '1:1': card({ b: 2, t: 300 }) } }), b = P({ srs: { '1:1': card({ b: 0, l: 1, t: 200, e: 0 }) } });
  assert.equal(merge(base, a, b).srs['1:1'].t, 300);
  assert.equal(merge(base, b, a).srs['1:1'].t, 300);
});
test('révisions : versets différents sur deux appareils, rien n’est perdu ; suppression conservée', () => {
  const base = P({ srs: { '1:1': card(), '1:2': card() } });
  const local = P({ srs: { '1:1': card({ t: 500 }), '1:2': card(), '2:1': card() } });
  const remote = P({ srs: { '1:1': card(), '3:3': card() } });   // 1:2 supprimé sur le serveur
  const out = merge(base, local, remote);
  assert.deepEqual(Object.keys(out.srs).sort(), ['1:1', '2:1', '3:3']);
  assert.equal(out.srs['1:1'].t, 500);
});
test('révisions : nouvel appareil sans base, tout est réuni', () => {
  const out = merge(null, P({ srs: { '1:1': card() } }), P({ srs: { '2:2': card() } }));
  assert.deepEqual(Object.keys(out.srs).sort(), ['1:1', '2:2']);
});
test('historique des révisions : réunion sans doublon', () => {
  const e = (t, k) => ({ t, k, g: 'g' });
  const out = merge(null, P({ reviewLog: [e(1, '1:1'), e(3, '1:2')] }), P({ reviewLog: [e(1, '1:1'), e(2, '2:1')] }));
  assert.deepEqual(out.reviewLog.map((x) => x.t), [1, 2, 3]);
  assert.equal(merge(null, P({ reviewLog: Array.from({ length: 350 }, (_, i) => e(i, '1:1')) }), P()).reviewLog.length, 300);
});
test('anciennes données sans calendrier : fusion et comparaison sans erreur', () => {
  const out = merge(P(), P({ memorizedVerses: ['1:1'] }), P());
  assert.deepEqual(out.srs, {}); assert.deepEqual(out.reviewLog, []);
  assert.equal(differs(P({ srs: {} , reviewLog: [] }), P()), false);
  assert.equal(differs(P({ srs: { '1:1': card() } }), P()), true);
});
