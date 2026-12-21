import test from 'node:test';
import assert from 'node:assert/strict';
import '../public/js/audio-core.js';
import { detectionByType, phonemeErrorRate } from '../bench/metrics.mjs';
const { normalize, sliceBounds } = globalThis.AudioCore;

test('audio faible remis à niveau (gain plafonné à 8)', () => {
  const r = normalize(Float32Array.from([0.05, -0.1, 0.02]));
  assert.equal(r.gain, 8);
  assert.ok(Math.abs(r.samples[1] + 0.8) < 1e-6);
});
test('audio normal : gain proportionnel, signal non déformé', () => {
  const r = normalize(Float32Array.from([0.3, -0.45]));
  assert.ok(Math.abs(r.samples[0] / r.samples[1] - 0.3 / -0.45) < 1e-6);
});
test('silence : détecté, rien n’est amplifié', () => {
  const r = normalize(new Float32Array(100).fill(0.001));
  assert.equal(r.silent, true); assert.equal(r.gain, 1);
});
test('normalisation désactivée : gain 1', () => assert.equal(normalize(Float32Array.from([0.1]), false).gain, 1));
test('passage à relire : marge, bornes de l’enregistrement', () => {
  assert.deepEqual(sliceBounds(16000 * 10, 1, 2), { from: 12000, to: 36000 });
  assert.deepEqual(sliceBounds(16000 * 10, 0, 0.1), { from: 0, to: 5600 });
  assert.deepEqual(sliceBounds(16000 * 2, 1.9, 5), { from: 26400, to: 32000 });
  assert.equal(sliceBounds(100, 50, 60), null);
});

// Ces tests vérifient l'arithmétique des mesures sur de petits exemples inventés pour l'occasion : ce ne sont pas des résultats du moteur.
test('PER', () => { assert.equal(phonemeErrorRate('abcd', 'abxd'), 0.25); assert.equal(phonemeErrorRate('', 'a'), null); });
test('détection : précision, rappel, faux positifs ; non mesurable plutôt que 0 %', () => {
  const r = detectionByType([
    { type: 'shadda', injected: true, flagged: true }, { type: 'shadda', injected: true, flagged: false },
    { type: 'shadda', injected: false, flagged: true }, { type: 'shadda', injected: false, flagged: false },
    { type: 'kasra', injected: false, flagged: false },
  ]);
  assert.equal(r.shadda.precision, 0.5); assert.equal(r.shadda.recall, 0.5); assert.equal(r.shadda.falsePositiveRate, 0.5);
  assert.equal(r.kasra.recall, null); assert.equal(r.kasra.precision, null);
});
