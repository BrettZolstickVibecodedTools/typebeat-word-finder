import test from 'node:test';
import assert from 'node:assert/strict';
import { createDictionary, rank } from '../js/dictionary.js';
import { outputFor, typingDifficulty } from '../js/matcher.js';
import { parseBeats, rhythmFit, timeline } from '../js/rhythm.js';

const quarters = [4, 4, 4, 4];
const lists = () => ({ favorites: new Map(), custom: new Map(), prefer: false });
const query = {
  input: '', syllableMode: true, rhythm: quarters, strength: 100,
  rules: { hands: true, fingers: false, repeats: false },
};

test('quarter notes match evenly typed syllables and the requested 80% example', () => {
  assert.equal(rhythmFit('ru|ta|be|ga', quarters), 100);
  assert.equal(rhythmFit('hib|ern|at|ors', quarters), 80);
  assert.equal(rhythmFit('hib|ern|at|ors', [6, 6, 4, 6]), 100);
  assert.equal(rhythmFit('an|al|o|gy', [4, 4, 2, 4]), 100);
  assert.ok(rhythmFit('an|al|o|gy', quarters) < 80);
  assert.equal(rhythmFit('one', [1]), 100);
  assert.equal(rhythmFit('one', quarters), 0);
});

test('direct input and the timeline agree on sixteenths, dotted notes and the final duration', () => {
  const ticks = parseBeats('  0.25  0.5 0.75 1 1.5  2 3 4 ', 8);
  assert.deepEqual(ticks, [1, 2, 3, 4, 6, 8, 12, 16]);
  assert.deepEqual(timeline(ticks), { starts: [0, 1, 3, 6, 10, 16, 24, 36], total: 52 });
  for (const text of ['', '0', '-1', 'Infinity', 'abc', '1 0.3', '1 1 1']) {
    assert.equal(parseBeats(text, 2), null);
  }
});

test('empty pattern searches by rhythm and respects exact length, fit, favorites and custom entries', () => {
  const profile = lists();
  profile.custom.set('rutabega', 'ru|ta|be|ga');
  profile.favorites.set('hibernators', 'hib|ern|at|ors');
  const dictionary = createDictionary('hib|ern|at|ors\nan|al|o|gy\nword', profile);
  const search = filters => {
    const { matches } = dictionary.search({ ...query, filters });
    rank(matches, profile);
    return matches.map(item => [item.entry.word, item.fit]);
  };
  assert.deepEqual(search({ minFit: 80 }), [['hibernators', 80], ['rutabega', 100]]);
  assert.deepEqual(search({ minFit: 81 }), [['rutabega', 100]]);
  assert.deepEqual(search({ minLength: 7, maxLength: 7 }), [['analogy', 67]]);
  assert.deepEqual(search({ minFit: 100, minLength: 9 }), []);
});

test('rhythm keeps hand and finger checks, the independent repeat rule and copied breaks', () => {
  const dictionary = createDictionary('ru|ta|be|ga\nhi|be|rn|at\nff|ja|fi|jo', lists());
  const exact = { ...query, input: '|f||f|f|f|', rules: { ...query.rules, fingers: true } };
  const { matches } = dictionary.search(exact);
  assert.equal(matches.length, 1);
  assert.equal(outputFor(matches[0].entry, exact.input, true), '|ru||ta|be|ga|');
  for (const input of ['', 'f|j|f|j']) {
    for (const strength of [-100, 0, 100]) {
      const result = dictionary.search({ ...query, input, strength, rules: { ...query.rules, repeats: true } });
      assert.ok(result.matches.every(item => !item.entry.repeats));
    }
  }
});

test('difficulty reflects QWERTY effort and can be isolated in either search mode', () => {
  assert.ok(typingDifficulty('fjfj') < typingDifficulty('ffff'));
  assert.ok(typingDifficulty('ffff') < typingDifficulty('fgfg'));
  assert.ok(typingDifficulty('fjfj') < typingDifficulty('fjfjfj'));
  assert.equal(typingDifficulty('z'.repeat(64)), 100);
  const dictionary = createDictionary('f|j|f|j\nf|g|f|g', lists());
  const score = typingDifficulty('fjfj');
  const filters = { minDifficulty: score, maxDifficulty: score };
  for (const syllableMode of [false, true]) {
    const result = dictionary.search({ ...query, input: 'f|j|f|j', strength: 0, filters, syllableMode });
    assert.deepEqual(result.matches.map(item => item.entry.word), ['fjfj']);
    assert.equal(result.matches[0].entry.difficulty, score);
    assert.equal(result.matches[0].fit, syllableMode ? 100 : null);
  }
});
