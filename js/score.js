import { BEAT, DURATIONS, timeline } from './rhythm.js?v=9';
import { MAX_LETTERS } from './matcher.js?v=9';

// One event per syllable. A pause advances playback without adding a letter target.
export const note = (duration = BEAT, rest = 0) => ({ duration, rest });
export const spans = score => score.map(item => item.duration + item.rest);
export const quarters = count => Array.from({ length: count }, () => note());
export const copyScore = score => score.map(item => ({ ...item }));
export const MAX_TICKS = MAX_LETTERS * 16;

export function formatScore(score) {
  return score.map(({ duration, rest }) =>
    String(duration / BEAT) + (rest ? ' r' + rest / BEAT : '')).join(' ');
}

export function parseScore(text) {
  const score = [];
  let total = 0;
  for (const token of text.trim().toLowerCase().split(/\s+/)) {
    if (!/^r?(?:\d+\.?\d*|\.\d+)$/.test(token)) return null;
    const rest = token.startsWith('r');
    const ticks = Number(rest ? token.slice(1) : token) * BEAT;
    total += ticks;
    if (!Number.isInteger(ticks) || ticks < 1 || total > MAX_TICKS) return null;
    if (rest) {
      if (!score.length) return null;
      score.at(-1).rest += ticks;
    } else score.push(note(ticks));
    if (score.length > MAX_LETTERS) return null;
  }
  return score;
}

// Use ties for the lengths a mapper can make by dragging between grid lines.
export function symbolsFor(duration) {
  const parts = [];
  while (duration > 0) {
    const value = DURATIONS.findLast(ticks => ticks <= duration);
    parts.push(value);
    duration -= value;
  }
  return parts;
}

export function subdivide(score, tick, snap, fallback = false) {
  if (score.length >= MAX_LETTERS) return false;
  const { starts } = timeline(spans(score));
  let i = score.findIndex((item, j) => starts[j] < tick && tick < starts[j] + item.duration);
  if (i < 0 && fallback) {
    // D with the caret outside a segment bisects the widest available segment.
    const width = Math.max(...score.map(item => item.duration));
    if (width < 2) return false;
    i = score.findIndex(item => item.duration === width);
    const nearest = Math.round((starts[i] + width / 2) / snap) * snap;
    tick = nearest > starts[i] && nearest < starts[i] + width
      ? nearest : starts[i] + Math.floor(width / 2);
  }
  if (i < 0) return false;
  const item = score[i];
  const left = tick - starts[i];
  score.splice(i, 1, note(left), note(item.duration - left, item.rest));
  return true;
}

export function mergeAt(score, index) {
  const left = score[index];
  const right = score[index + 1];
  if (!left || !right) return false;
  score.splice(index, 2, note(left.duration + left.rest + right.duration, right.rest));
  return true;
}

// Each pointer move is relative to the original word, never to the previous frame.
export function retime(score, index, edge, delta, pause) {
  const next = copyScore(score);
  const left = next[index];
  const right = next[index + 1];
  const limit = (min, max) => Math.max(min, Math.min(max, delta));
  if (edge === 'start') {
    const shift = limit(1 - left.duration, left.rest);
    left.duration += shift;
    left.rest -= shift;
  } else if (edge === 'end') {
    const shift = limit(-left.rest, right.duration - 1);
    left.rest += shift;
    right.duration -= shift;
  } else {
    const shift = limit(1 - left.duration, right.duration - 1);
    left.duration += pause ? Math.min(shift, 0) : shift;
    right.duration -= pause ? Math.max(shift, 0) : shift;
    if (pause) left.rest = Math.abs(shift);
  }
  return next;
}
