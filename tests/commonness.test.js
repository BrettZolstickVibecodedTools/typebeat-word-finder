import test from 'node:test';
import assert from 'node:assert/strict';
import { createDictionary, rank, shuffle } from '../js/dictionary.js';

// Tiny fixture with a missing frequency, both endpoints and a multi-split word.
const source = 'the\nbee\nxyz\nsi|be|li|us si|bel|i|us\nru|ta|ba|ga\n';
const ratings = Uint8Array.of(100, 1, 128, 32, 45);
const rules = { hands: false, fingers: false, repeats: false };
const letters = { input: 'f|jf', syllableMode: false, rules, strength: 100 };
const quarters = { input: '', syllableMode: true, rhythm: [4, 4, 4, 4], rules, strength: 100 };

function fixture() {
  const lists = { favorites: new Map(), custom: new Map(), prefer: true };
  const dictionary = createDictionary(source, lists, ratings);
  const search = (query, filters) => dictionary.search({ ...query, filters }).matches;
  return { lists, dictionary, search };
}

test('commonness includes both bounds and keeps unlisted spellings at zero', () => {
  const { search, dictionary } = fixture();
  const words = filters => search(letters, filters).map(match => match.entry.word);
  assert.deepEqual(words(), ['the', 'bee', 'xyz']);
  assert.deepEqual(words({ maxCommonness: 0 }), ['xyz']);
  assert.deepEqual(words({ minCommonness: 1 }), ['the', 'bee']);
  assert.deepEqual(words({ minCommonness: 1, maxCommonness: 1 }), ['bee']);
  assert.deepEqual(words({ minCommonness: 100 }), ['the']);
  assert.equal(dictionary.lookup('xyz').estimated, true);
  assert.equal(dictionary.lookup('xyz').commonness, 0);
  assert.throws(() => createDictionary(source, { custom: new Map(), favorites: new Map() },
    ratings.slice(1)), /do not match/);
});

test('changing commonness preserves every eligible timing and refreshes hidden rhythm scores', () => {
  const { search } = fixture();
  const one = search(quarters, { maxCommonness: 32 });
  assert.equal(one.length, 1);
  assert.deepEqual(one[0].choices.map(e => e.commonness), [32, 32]);
  assert.equal(one[0].entry.marked, 'si|be|li|us');
  const two = search(quarters, { minFit: 100 });
  assert.deepEqual(two.map(item => item.entry.word), ['sibelius', 'rutabaga']);
  const unequal = { ...quarters, rhythm: [4, 6, 2, 4] };
  assert.equal(search(unequal, { minCommonness: 33, minFit: 100 }).length, 0);
  const changed = search(unequal, { minFit: 100 });
  assert.equal(changed.length, 1);
  assert.equal(changed[0].entry.marked, 'si|bel|i|us');
  const copies = [];
  one[0].appendReadings(copies);
  two[1].appendReadings(copies);
  assert.deepEqual(copies, ['si|be|li|us', 'si|bel|i|us', 'ru|ta|ba|ga']);
});

test('personal splits inherit frequency and favorites never bypass filters', () => {
  const { lists, dictionary, search } = fixture();
  lists.custom.set('bee', 'b|ee');
  lists.custom.set('bzz', 'b|zz');
  lists.favorites.set('xyz', 'xyz');
  dictionary.rebuild();
  assert.equal(dictionary.lookup('bee').commonness, 1);
  assert.equal(dictionary.lookup('bzz').commonness, 0);
  assert.equal(search({ ...quarters, rhythm: [4, 4] }, { minCommonness: 1 })[0].entry.marked, 'b|ee');
  const matches = search(letters, { minCommonness: 1 });
  shuffle(matches);
  rank(matches, lists, dictionary.lookup);
  assert.deepEqual(matches.map(m => m.entry.word), ['bee', 'the']);
  lists.custom.clear();
  dictionary.rebuild();
  assert.equal(dictionary.lookup('bee').marked, 'bee');
  assert.equal(dictionary.lookup('bee').commonness, 1);
  assert.equal(dictionary.lookup('bzz'), undefined);
});
