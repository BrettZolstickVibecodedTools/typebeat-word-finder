import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createDictionary } from '../js/dictionary.js';
import { outputFor } from '../js/matcher.js';

const read = name => readFileSync(new URL('../data/' + name + '.txt', import.meta.url), 'utf8');
const words = read('words');
const estimates = read('estimates');
const lists = { favorites: new Map(), custom: new Map() };
const ratings = Buffer.from(read('ratings'), 'base64');
const dictionary = createDictionary(words, lists, ratings);
const query = {
  syllableMode: true, strength: 100, rhythm: [4, 4, 4],
  rules: { hands: true, fingers: true, repeats: false },
};

test('estimate keys are unique spellings in the built-in dictionary', () => {
  const keys = estimates.trim().split(/\s+/);
  assert.equal(keys.length, new Set(keys).size);
  const spellings = words.trimEnd().split('\n');
  const marked = new Set(keys);
  assert.equal(ratings.length, spellings.length);
  for (const [row, line] of spellings.entries()) {
    const word = line.split(' ', 1)[0].replaceAll('|', '');
    assert.equal(Boolean(ratings[row] & 128), marked.delete(word), word);
    assert.ok((ratings[row] & 127) <= 100);
  }
  assert.equal(marked.size, 0);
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
  assert.equal(search('abamp').guide, 'ab|amp');
  assert.equal(search('ab|amp').matches[0].entry.estimated, true);
  assert.equal(search('abamp').matches[0].entry.estimated, true);
  assert.equal(outputFor(dict.lookup('abamp'), 'abamp', true), 'ab|amp');
  profile.custom.set('abamp', 'a|bamp');
  dict.rebuild();
  assert.equal(search('abamp').guide, 'a|bamp');
  assert.ok(!dict.lookup('abamp').estimated);
  profile.custom.clear();
  dict.rebuild();
  assert.equal(search('abamp').matches[0].entry.estimated, true);
  assert.equal(search('abamp').guide, 'ab|amp');
});

test('mapper decisions include every accepted alternative in preferred order', () => {
  for (const [word, forms] of Object.entries({
    impurity: ['im|pur|i|ty'],
    academic: ['ac|a|dem|ic', 'a|ca|de|mic', 'ac|a|de|mic'],
    idolizes: ['i|dol|iz|es', 'i|dol|i|zes'],
    sibelius: ['si|be|li|us', 'si|bel|i|us'],
    isolated: ['i|so|la|ted', 'i|sol|a|ted'],
  })) {
    assert.equal(dictionary.lookup(word).marked, forms[0]);
    assert.deepEqual(dictionary.readings(word).map(entry => entry.marked), forms);
    assert.equal(dictionary.patternKeys(word, true), forms[0].split('|').map(s => s[0]).join(''));
  }
});

test('matching timings share a card, filter independently and respect explicit input', () => {
  const profile = { favorites: new Map(), custom: new Map() };
  const dict = createDictionary('si|be|li|us si|bel|i|us\nfire fi|re', profile);
  const search = changes => dict.search({ ...query, strength: 0, input: 'sibelius',
    rhythm: [4, 4, 4, 4], ...changes }).matches;
  const [card] = search({});
  assert.deepEqual(card.choices.map(entry => entry.marked), ['si|be|li|us', 'si|bel|i|us']);
  assert.equal(search({ input: 'si|bel|i|us' })[0].entry.marked, 'si|bel|i|us');
  assert.equal(search({ input: 's|b|i|u', strength: 100 })[0].entry.marked, 'si|bel|i|us');
  const [exact] = search({ filters: { minFit: 100 } });
  assert.equal(exact.entry.marked, 'si|be|li|us');
  assert.equal(exact.choices, undefined);
  assert.equal(search({ rhythm: [4, 6, 2, 4], filters: { minFit: 100 } })[0].entry.marked, 'si|bel|i|us');
  assert.equal(search({ syllableMode: false }).length, 1);
  assert.equal(search({ input: '', rhythm: [4] })[0].entry.marked, 'fire');
  assert.equal(search({ input: '', rhythm: [4, 4] })[0].entry.marked, 'fi|re');
  profile.custom.set('sibelius', 'sib|el|i|us');
  dict.rebuild();
  assert.deepEqual(dict.readings('sibelius').map(e => e.marked), ['sib|el|i|us']);
  assert.equal(search({})[0].entry.marked, 'sib|el|i|us');
  profile.custom.clear();
  dict.rebuild();
  assert.equal(search({})[0].choices.length, 2);
});

test('malformed alternatives cannot change the spelling or repeat a split', () => {
  assert.throws(() => createDictionary('fire fa|re', lists), /Invalid split/);
  assert.throws(() => createDictionary('fire fire', lists), /Duplicate split/);
  assert.throws(() => createDictionary('fire\nfi|re', lists), /Duplicate dictionary row/);
});

test('sound alignment protects compounds, unstressed vowels and reduced consonants', () => {
  for (const marked of ['check|er|board', 'a|rose', 'a|rouse', 'ar|rive', 'week|end', 'sus|pend',
    'con|tend', 'un|der|wa|ter', 'ab|bre|vi|ate', 'fun|da|men|tal', 'twen|ty']) {
    assert.equal(dictionary.lookup(marked.replaceAll('|', '')).marked, marked);
  }
  for (const word of ['center', 'twenty', 'fundamental', 'checkerboard']) {
    for (const { marked } of dictionary.readings(word)) assert.doesNotMatch(marked, /\|(?:nt|ck)/);
  }
});

test('a pronounced -izes ending favors the final -es without losing the other reading', () => {
  for (const word of ['recognizes', 'realizes', 'agonizes', 'accessorizes']) {
    const forms = dictionary.readings(word).map(entry => entry.marked);
    assert.ok(forms[0].endsWith('iz|es'), word);
    assert.ok(forms.includes(forms[0].slice(0, -5) + 'i|zes'), word);
  }
});

test('the real frequency list has a common endpoint and separate ratings for rare words', () => {
  assert.equal(dictionary.lookup('the').commonness, 100);
  assert.ok(dictionary.lookup('word').commonness > dictionary.lookup('rutabaga').commonness);
  assert.ok(dictionary.lookup('rutabaga').commonness > 0);
});
