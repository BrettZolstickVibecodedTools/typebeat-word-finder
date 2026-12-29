import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createDictionary, rank, shuffle } from '../js/dictionary.js';
import { bare, validEntry } from '../js/matcher.js';

const sample = 'risk\nwish\ncorn\nex|am|ple\nto|mor|row\nyes|ter|day\n';
const newLists = () => ({ custom: new Map(), favorites: new Map(), prefer: false });
const rules = { hands: true, fingers: false, repeats: false };
const query = { input: 'f|j|f', syllableMode: true, strength: 100, rules };

test('the public dictionary groups distinct valid splits in one row per spelling', () => {
  const text = readFileSync(new URL('../data/words.txt', import.meta.url), 'utf8');
  const lines = text.trim().split(/\r?\n/);
  const words = new Set();
  for (const [index, line] of lines.entries()) {
    const forms = line.split(' ');
    const word = bare(forms[0]);
    assert.ok(!words.has(word), `Duplicate spelling on line ${index + 1}: ${word}`);
    assert.equal(new Set(forms).size, forms.length, line);
    for (const marked of forms) {
      assert.ok(validEntry(marked), `Invalid split on line ${index + 1}: ${marked}`);
      assert.equal(bare(marked), word);
    }
    words.add(word);
  }
  for (const word of ['risk', 'wish', 'corn']) assert.ok(words.has(word));
});

test('syllable mode matches initials or just counts, including known unmarked input', () => {
  const dictionary = createDictionary(sample, newLists());
  const exact = dictionary.search(query);
  assert.deepEqual(exact.matches.map(item => item.entry.word), ['tomorrow']);
  assert.equal(dictionary.search({ ...query, input: 'yesterday' }).keys, 'ytd');
  const countOnly = dictionary.search({ ...query, rules: { ...rules, hands: false } });
  assert.equal(countOnly.matches.length, 3);
  const fingers = dictionary.search({ ...query, input: 't|m|r', rules: { ...rules, fingers: true } });
  assert.equal(fingers.matches[0].entry.word, 'tomorrow');
});

test('personal breaks override built-ins once and removing them restores the original', () => {
  const lists = newLists();
  const dictionary = createDictionary(sample, lists);
  lists.custom.set('example', 'exam|ple');
  dictionary.rebuild();
  assert.equal(dictionary.lookup('example').marked, 'exam|ple');
  assert.equal(dictionary.search({ ...query, strength: 0 }).matches.length, 2);
  lists.custom.clear();
  dictionary.rebuild();
  assert.equal(dictionary.lookup('example').marked, 'ex|am|ple');
});

test('favorites stay ahead of preferred custom words, even after shuffle', () => {
  const lists = newLists();
  lists.prefer = true;
  lists.favorites.set('wish', 'wish');
  lists.custom.set('corn', 'corn');
  const dictionary = createDictionary(sample, lists);
  const { matches } = dictionary.search({ ...query, syllableMode: false, input: 'fj|fj' });
  shuffle(matches);
  rank(matches, lists);
  assert.deepEqual(matches.map(item => item.entry.word), ['wish', 'corn', 'risk']);
});
