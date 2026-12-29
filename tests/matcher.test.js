import test from 'node:test';
import assert from 'node:assert/strict';
import { compileRules, hand, makeEntry, outputFor, repeatsFinger } from '../js/matcher.js';

const hands = { hands: true, fingers: false, repeats: false };
const fingers = { ...hands, hands: false, fingers: true };

test('fjfj matches alternating hands, with a narrower exact finger match', () => {
  assert.equal(Array.from('fjfj', hand).join(''), 'LRLR');
  const score = compileRules('fjfj', hands, 100);
  for (const word of ['risk', 'wish', 'corn']) assert.equal(score(word), 0);
  assert.equal(score('keys'), -1);
  const exact = compileRules('fjfj', fingers, 100);
  assert.equal(exact('burn'), 0);
  assert.equal(exact('wish'), -1);
});

test('fuzzy and inverse strength change the comparison, never its length', () => {
  const fuzzy = compileRules('fjfj', hands, 90);
  assert.equal(fuzzy('rise'), 1);
  assert.equal(fuzzy('ring'), -1);
  assert.equal(compileRules('fjfj', hands, -100)('keys'), 0);
  assert.equal(compileRules('fjfj', hands, -100)('risk'), -1);
  assert.equal(compileRules('fjfj', hands, 0)('test'), 0);
  assert.equal(compileRules('fjfj', hands, 0)('ear'), -1);
});

test('the repeat filter works across syllables at every slider position', () => {
  const rules = { hands: false, fingers: false, repeats: true };
  const entry = makeEntry('af|go');
  assert.equal(entry.repeats, true); // F and G share a finger.
  assert.equal(repeatsFinger(entry.initials), false);
  for (let strength = -100; strength <= 100; strength++) {
    const score = compileRules('fj', rules, strength);
    assert.equal(score(entry.initials, entry.repeats), -1);
    assert.equal(score('fj'), 0);
  }
});

test('clipboard output preserves timing markers and displays use the plain word', () => {
  const risk = makeEntry('risk');
  assert.equal(outputFor(risk, 'fj|fj', false), 'ri|sk');
  assert.equal(outputFor(risk, '|f||jfj|', false), '|r||isk|');
  const tomorrow = makeEntry('to|mor|row');
  assert.equal(tomorrow.word, 'tomorrow');
  assert.equal(outputFor(tomorrow, 'f|j|f', true), 'to|mor|row');
  assert.equal(outputFor(tomorrow, 'ff|j|fj', true), 'to|mor|row');
});
