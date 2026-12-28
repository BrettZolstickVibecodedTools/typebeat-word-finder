import assert from 'node:assert/strict';
import test from 'node:test';
import { parseScore, formatScore, mergeAt, quarters, retime, spans, subdivide, symbolsFor } from '../js/score.js';
import { rhythmFit, timeline } from '../js/rhythm.js';

test('a split, a drag and a merge keep the original word span intact', () => {
  const score = quarters(4);
  assert.ok(subdivide(score, 2, 1));
  assert.equal(formatScore(score), '0.5 0.5 1 1 1');
  assert.equal(subdivide(score, 2, 1), false);
  assert.ok(mergeAt(score, 0));
  const changed = retime(score, 0, 'split', 2, false);
  assert.equal(formatScore(changed), '1.5 0.5 1 1');
  assert.equal(formatScore(score), '1 1 1 1');
  assert.equal(timeline(spans(changed)).total, 16);
  assert.equal(formatScore(retime(score, 0, 'split', -100, false)), '0.25 1.75 1 1');
  assert.equal(formatScore(retime(score, 0, 'split', 100, false)), '1.75 0.25 1 1');
});

test('shift-drag creates a pause on either side and each edge can move independently', () => {
  const score = quarters(2);
  const pause = retime(score, 0, 'split', 2, true);
  assert.equal(formatScore(pause), '1 r0.5 0.5');
  assert.equal(formatScore(retime(score, 0, 'split', -2, true)), '0.5 r0.5 1');
  assert.equal(formatScore(retime(pause, 0, 'start', -1)), '0.75 r0.75 0.5');
  assert.equal(formatScore(retime(pause, 0, 'end', -2)), '1 1');
  assert.deepEqual(timeline(spans(pause)), { starts: [0, 6], total: 8 });
  assert.equal(rhythmFit('ab|c', pause.map(s => s.duration)), 100);
});

test('typing a rhythm preserves note lengths and rejects invalid inputs', () => {
  assert.equal(formatScore(parseScore('1 r.5  .75  1.25 r1')), '1 r0.5 0.75 1.25 r1');
  for (const text of ['', 'x', '0', '0.01', '1 -1', 'r1 1', '1 r0', '257', '1 '.repeat(65)]) {
    assert.equal(parseScore(text), null);
  }
  assert.equal(parseScore('1 '.repeat(64)).length, 64);
  assert.deepEqual(symbolsFor(7), [6, 1]);
  assert.deepEqual(symbolsFor(21), [16, 4, 1]);
});

test('D uses the caret if possible and otherwise bisects the widest syllable', () => {
  const score = parseScore('1 2 1');
  assert.ok(subdivide(score, 0, 1, true));
  assert.deepEqual(score, quarters(4));
  assert.ok(subdivide(score, 9, 1, true));
  assert.equal(formatScore(score), '1 1 0.25 0.75 1');
  assert.equal(subdivide(quarters(64), 1, 1, true), false);
});
