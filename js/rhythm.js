// A tick is a sixteenth note. Integer time keeps onsets and beat clicks aligned.
export const BEAT = 4;
export const DURATIONS = [1, 2, 3, 4, 6, 8, 12, 16];

// Compare the slowest and fastest required typing rates, in letters per tick.
// 2 and 3 letters per beat give 2 × 2 / (2 + 3) = 80%. Tempo cancels out.
export function rhythmFit(marked, ticks, start = 0, stop = marked.length) {
  // Count letters in place. A single search can score over 100,000 readings.
  if (!ticks.length) return 0;
  let slow = Infinity;
  let fast = 0;
  for (let i = 0; i < ticks.length; i++) {
    const separator = i === ticks.length - 1 && stop < marked.length ? -1 : marked.indexOf('|', start);
    if ((separator < 0) !== (i === ticks.length - 1)) return 0;
    const end = separator < 0 ? stop : separator;
    const rate = (end - start) / ticks[i];
    slow = Math.min(slow, rate);
    fast = Math.max(fast, rate);
    start = end + 1;
  }
  // Reserve 100 for exactly proportional durations, even with long custom words.
  return slow === fast ? 100 : Math.min(99, Math.round(200 * slow / (slow + fast)));
}

export function timeline(ticks) {
  let total = 0;
  const starts = ticks.map(duration => {
    const start = total;
    total += duration;
    return start;
  });
  return { starts, total };
}

export function parseBeats(text, maxCount) {
  const ticks = text.trim().split(/\s+/).map(value => Number(value) * BEAT);
  if (ticks.length > maxCount || ticks.some(tick => !DURATIONS.includes(tick))) return null;
  return ticks;
}
