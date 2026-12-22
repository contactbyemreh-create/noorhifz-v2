import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const Q = createRequire(import.meta.url)('../public/js/quiz-core.js');

const verses = [112, 113].flatMap((s) => [1, 2, 3, 4].map((a) => ({ s, a, ar: `ك${s} ل${a} م${s}${a} ن${a} و${s}`, fr: '' })));
const surahNames = { 112: 'Al-Ikhlas', 113: 'Al-Falaq', 114: 'An-Nas' };

test('chaque type de question a une seule bonne réponse parmi des choix distincts', () => {
  for (const [type] of Q.TYPES) {
    const questions = Q.build({ type, verses, surahNames, count: 4 });
    assert.ok(questions.length, type);
    for (const q of questions) {
      assert.equal(q.options.filter((o) => o === q.correct).length, 1, type);
      assert.equal(new Set(q.options).size, q.options.length, type);
    }
  }
});
test('révision des erreurs : seuls les versets ciblés sont interrogés', () => {
  const questions = Q.build({ type: 'complete', verses, surahNames, count: 8, targets: ['113:2'] });
  assert.deepEqual(questions.map((q) => q.key), ['113:2']);
});
test('basmala retirée du premier verset, sauf Al-Fatiha', () => {
  const text = 'بِّسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ وَٱلتِّينِ وَٱلزَّيْتُونِ';
  assert.equal(Q.stripBasmala(text, 95, 1), 'وَٱلتِّينِ وَٱلزَّيْتُونِ');
  assert.equal(Q.stripBasmala(text, 1, 1), text);
  assert.equal(Q.stripBasmala(text, 95, 2), text);
});
