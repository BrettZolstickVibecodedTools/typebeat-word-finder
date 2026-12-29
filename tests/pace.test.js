import test from 'node:test';
import assert from 'node:assert/strict';
import { wpmByLength } from '../js/pace.js';
import { createDictionary } from '../js/dictionary.js';
import { parseScore } from '../js/score.js';

const speed = (text, bpm, letters) => {
  const score = parseScore(text);
  return wpmByLength(score.map(item => item.duration), bpm, score.map(item => item.rest))[letters];
};

test('each five typed letters count as a word over the complete rhythm', () => {
  assert.equal(speed('1 1 1 1', 120, 8), 48);
  assert.equal(speed('1 1 1 1', 180, 8), 72);
  assert.equal(speed('1.5 0.5 1 1', 120, 8), 48);
  assert.equal(speed('0.5 0.5 0.5 0.5', 120, 8), 96);
  assert.equal(speed('1 1 1 1', 125, 10), 63); // Match the whole-number display at 62.5.
});

test('the half-second minimum applies once to the line, even for very short notes', () => {
  assert.equal(speed('0.25', 150, 5), 120); // Five letters in 100 ms in LyricPaceStatisticsTest.
  assert.equal(speed('0.25 0.25 0.25 0.25', 240, 8), 192);
  assert.equal(speed('0.25', 400, 64), 1536);
  assert.equal(speed('1', 60, 5), 60);
});

test('internal pauses count up to one second each and silence after the word is ignored', () => {
  assert.equal(speed('1 r1 1', 120, 5), 40);
  assert.equal(speed('1 r8 1', 120, 5), 30);
  assert.equal(speed('1 r8 1 r8 1', 120, 7), 24);
  assert.equal(speed('1 1 r8', 120, 5), 60);
  assert.equal(speed('0.25 r0.5 0.25', 120, 5), 120);
  assert.equal(speed('1 r1 1', 30, 5), 12); // Same beat count now exceeds the pause cap.
});

const lists = { custom: new Map(), favorites: new Map(), prefer: false };
const dictionary = createDictionary('ru|ta|ba|ga\nsi|be|li|us si|bel|i|us\ncal|cu|la|tor\nrisk', lists);
const query = {
  input: '', syllableMode: true, rhythm: [4, 4, 4, 4], bpm: 120, strength: 100,
  rules: { hands: false, fingers: false, repeats: false },
};
const search = (filters, changes) => dictionary.search({ ...query, filters, ...changes }).matches;

test('WPM updates independently of fit, including on a cached rhythm or a rest edit', () => {
  const exact = { minWpm: 48, maxWpm: 48 };
  const matches = search(exact);
  assert.deepEqual(matches.map(m => m.entry.word), ['rutabaga', 'sibelius']);
  assert.equal(matches[1].choices.length, 2);
  assert.equal(search(exact, { bpm: 180 }).length, 0);
  assert.equal(search(exact, { rests: [4, 0, 0, 0] })[0].entry.word, 'calculator');
  assert.equal(search(exact, { rests: [0, 0, 0, 4] }).length, 2);
  assert.equal(search({ minWpm: 72, minFit: 100 }, { bpm: 180 })[0].fit, 100);
  assert.equal(search({ maxWpm: 47 }).length, 0);
  assert.equal(search({ minWpm: 60, maxWpm: 40 }).length, 0);
  assert.equal(search({ minWpm: 63, maxWpm: 63 }, { bpm: 125 })[0].wpm, 63);
  assert.equal(matches[0].wpm, 48);
});

test('bars never count as letters and Letters mode ignores hidden WPM bounds', () => {
  const match = search({ minWpm: 48, maxWpm: 48 }, { input: '|si||bel|i|us|' })
    .find(item => item.entry.word === 'sibelius');
  assert.equal(match.entry.marked, 'si|bel|i|us');
  assert.equal(match.wpm, 48);
  const [risk] = search({ minWpm: 999 }, { input: 'ri|sk', syllableMode: false });
  assert.equal(risk.entry.word, 'risk');
  assert.equal(risk.wpm, null);
});
