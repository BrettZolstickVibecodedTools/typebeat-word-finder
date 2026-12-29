import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createDictionary } from '../js/dictionary.js';
import { outputFor } from '../js/matcher.js';

const read = name => readFileSync(new URL('../data/' + name + '.txt', import.meta.url), 'utf8');
const words = read('words');
const estimates = read('estimates');
const lists = { favorites: new Map(), custom: new Map() };
const dictionary = createDictionary(words, lists, estimates);
const query = {
  syllableMode: true, strength: 100, rhythm: [4, 4, 4],
  rules: { hands: true, fingers: true, repeats: false },
};

test('estimate keys are unique spellings in the built-in dictionary', () => {
  const keys = estimates.trim().split(/\s+/);
  assert.equal(keys.length, new Set(keys).size);
  for (const word of keys) {
    assert.match(word, /^[a-z]+$/);
    assert.ok(dictionary.lookup(word)?.estimated, word);
  }
  assert.ok(dictionary.lookup('wpm').estimated);
  assert.ok(dictionary.lookup('abamp').estimated);
});

test('spoken breaks handle quiet letters, vowel sequences and pronounced endings', () => {
  for (const marked of [
    'to|mor|row', 'yes|ter|day', 'ex|am|ple', 'syl|la|ble', 'rhy|thm', 'qui|et',
    'beau|ti|ful', 'pi|a|no', 'ba|na|na', 'wednes|day', 'busi|ness', 'be|gin',
    'trou|bling', 'jug|gler', 'match|es', 'need|ed', 'walked', 'through', 'queue',
  ]) {
    const entry = dictionary.lookup(marked.replaceAll('|', ''));
    assert.equal(entry.marked, marked);
    assert.equal(entry.estimated, false, marked);
  }
});

test('the same breaks drive unmarked input, first-key matching, rhythm and pasting', () => {
  for (const [word, pattern, keys, marked] of [
    ['tomorrow', 'f|j|f', 'tmr', 'to|mor|row'],
    ['yesterday', 'j|f|d', 'ytd', 'yes|ter|day'],
  ]) {
    const result = dictionary.search({ ...query, input: word });
    assert.equal(result.keys, keys);
    assert.equal(result.guide, marked);
    assert.equal(result.estimatedInput, false);
    const match = dictionary.search({ ...query, input: pattern }).matches.find(m => m.entry.word === word);
    assert.equal(outputFor(match.entry, pattern, true), marked);
    assert.equal(match.fit, word === 'tomorrow' ? 80 : 100);
    assert.equal(outputFor(match.entry, word, false), word);
  }
});

test('an estimate stays playable and a personal split takes precedence until removed', () => {
  const profile = { favorites: new Map(), custom: new Map() };
  const dict = createDictionary('ab|amp\nword', profile, 'abamp\n');
  const search = input => dict.search({ ...query, input, rhythm: [4, 4] });
  assert.ok(search('abamp').estimatedInput);
  assert.equal(search('ab|amp').estimatedInput, false);
  assert.equal(search('abamp').matches[0].entry.estimated, true);
  assert.equal(outputFor(dict.lookup('abamp'), 'abamp', true), 'ab|amp');
  profile.custom.set('abamp', 'a|bamp');
  dict.rebuild();
  assert.equal(search('abamp').estimatedInput, false);
  assert.equal(search('abamp').guide, 'a|bamp');
  assert.ok(!dict.lookup('abamp').estimated);
  profile.custom.clear();
  dict.rebuild();
  assert.ok(search('abamp').estimatedInput);
  assert.equal(search('abamp').guide, 'ab|amp');
});
