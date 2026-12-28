// A tick is a sixteenth note. Integer time keeps onsets and beat clicks aligned.
export const BEAT = 4;
export const DURATIONS = [1, 2, 3, 4, 6, 8, 12, 16];

// Compare the slowest and fastest required typing rates, in letters per tick.
// 2 and 3 letters per beat give 2 × 2 / (2 + 3) = 80%. Tempo cancels out.
export function rhythmFit(marked, ticks) {
  const groups = marked.split('|');
  if (!ticks.length || groups.length !== ticks.length) return 0;
  let slow = Infinity;
  let fast = 0;
  for (let i = 0; i < ticks.length; i++) {
    const rate = groups[i].length / ticks[i];
    slow = Math.min(slow, rate);
    fast = Math.max(fast, rate);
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
