import { MAX_LETTERS } from './matcher.js?v=9';
import { BEAT } from './rhythm.js?v=9';

// Match type!beat's ActiveLineDetailPanel.paceOf → LyricPaceStatistics.AverageWpm.
// Each match is a line with one word. Syllable bars and a trailing rest add no typing.
// https://github.com/Sparpp/typebeat/blob/d58ff8cb60b6b0ea08615df55e6dd2fb87a54e55/typebeat.Game.Rulesets.TypeBeat/Beatmaps/LyricPaceStatistics.cs
export function wpmByLength(ticks, bpm, rests = []) {
  const charsPerWord = 5;
  const ticksPerMinute = bpm * BEAT;
  // Measure time in 60ths of a tick. One second is exactly ticksPerMinute
  // units, so even fractional-beat pauses stay exact until the final rounding.
  const second = ticksPerMinute;
  let duration = 0;
  for (let i = 0; i < ticks.length; i++) {
    duration += ticks[i] * 60;
    if (i + 1 < ticks.length) duration += Math.min((rests[i] ?? 0) * 60, second);
  }
  duration = Math.max(duration, second / 2); // The editor uses a 500 ms minimum per line.

  // Every candidate has the same time budget. Reuse one rounded value per
  // length for filtering and display, even if a spelling has several splits.
  const rates = new Uint16Array(MAX_LETTERS + 1);
  for (let letters = 1; letters <= MAX_LETTERS; letters++) {
    rates[letters] = Math.round(letters * 60 * second / (charsPerWord * duration));
  }
  return rates;
}
