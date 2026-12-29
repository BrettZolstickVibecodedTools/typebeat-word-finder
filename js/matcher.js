// QWERTY finger assignments run from the left pinky to the right pinky.
// The two index fingers each cover two columns. B is left and Y is right.
const columns = ['qaz', 'wsx', 'edc', 'rfvtgb', 'yhnujm', 'ik', 'ol', 'p'];
const fingerNames = ['pinky', 'ring', 'middle', 'index', 'index', 'middle', 'ring', 'pinky'];
const finger = Object.create(null);

columns.forEach((keys, index) => {
  for (const key of keys) finger[key] = index;
});

export const side = key => finger[key] < 4 ? 'left' : 'right';
export const hand = key => finger[key] < 4 ? 'L' : 'R';
export const fingerName = key => fingerNames[finger[key]];
export const bare = text => text.replaceAll('|', ''); // Markers do not consume a keystroke.
export const MAX_LETTERS = 64;
export const MAX_INPUT = 191; // Allow extra space for timing markers.

export function validEntry(text, favorite = false) {
  if (typeof text !== 'string' || text.length > MAX_INPUT) return false;
  const word = bare(text);
  if (!/^[a-z]+$/.test(word) || word.length > MAX_LETTERS) return false;
  // A favorite can keep exact copy formatting, including repeated bars.
  return favorite || /^[a-z]+(?:\|[a-z]+)*$/.test(text);
}

export function repeatsFinger(word) {
  for (let i = 1; i < word.length; i++) {
    if (fingers[word.charCodeAt(i - 1)] === fingers[word.charCodeAt(i)]) return true;
  }
  return false;
}

export function initials(marked) {
  let keys = '';
  for (let i = 0; i < marked.length; i++) {
    if (marked[i] !== '|' && (i === 0 || marked[i - 1] === '|')) keys += marked[i];
  }
  return keys;
}

// A keystroke's cost only depends on it and the preceding key. Compute
// these small QWERTY tables once instead of looking up rows on every word.
const fingers = new Uint8Array(128);
const effort = new Uint8Array(128 * 128);
const alphabet = 'qwertyuiopasdfghjklzxcvbnm';
const row = key => key < 10 ? 0 : key < 19 ? 1 : 2;
for (let i = 0; i < alphabet.length; i++) {
  const key = alphabet[i];
  const code = alphabet.charCodeAt(i);
  const column = finger[key];
  fingers[code] = column;
  const reach = Number(row(i) !== 1) + (column === 0 || column === 7 ? 2 : 0);
  effort[code] = reach; // No preceding key.
  for (let j = 0; j < alphabet.length; j++) {
    const previous = alphabet[j];
    let cost = 3 + reach;
    if (hand(previous) === hand(key)) cost += 2 + Math.abs(row(j) - row(i));
    if (finger[previous] === column) cost += previous === key ? 4 : 8;
    effort[alphabet.charCodeAt(j) * 128 + code] = cost;
  }
}

// Pack length, repeat flag and score into a single number. Ignore bars
// without interrupting transitions between adjacent syllables.
export function typingProfile(marked, start = 0, end = marked.length) {
  let total = 0;
  let previous = 0;
  let length = 0;
  let repeats = 0;
  for (let i = start; i < end; i++) {
    const code = marked.charCodeAt(i);
    if (code === 124) continue; // |
    total += effort[previous * 128 + code];
    if (previous && fingers[previous] === fingers[code]) repeats = 128;
    previous = code;
    length++;
  }
  return (length << 8) | repeats | Math.min(100, total);
}

export function typingDifficulty(word) {
  return typingProfile(word) & 127;
}

export function makeEntry(marked) {
  const word = bare(marked);
  return {
    word,
    marked: marked.split('|').filter(Boolean).join('|'),
    initials: initials(marked),
    difficulty: typingDifficulty(word),
    repeats: repeatsFinger(word), // Check the whole word, including pairs across syllables.
  };
}

function allowedMisses(checks, strength) {
  if (Math.abs(strength) === 100 || checks < 2) return 0;
  const budget = Math.round(checks * (100 - Math.abs(strength)) / 100);
  return Math.max(1, Math.min(checks - 1, budget)); // Keep short fuzzy searches useful.
}

// Compile one query, then score many candidates. A negative score rejects a word.
export function compileRules(pattern, rules, strength) {
  const checks = pattern.length * (Number(rules.hands) + Number(rules.fingers));
  const target = Array.from(pattern, key => finger[key]);
  const inverse = strength < 0;
  const limit = allowedMisses(checks, strength);

  return (keys, repeated = repeatsFinger(keys), syllableMode, start = 0) => {
    // Indexed searches already have the right count. Compare the marked
    // string directly so changing a pattern creates no per-word substrings.
    if (syllableMode === undefined && keys.length !== target.length) return -1;
    if (rules.repeats && repeated) return -1; // The slider never relaxes or inverts this rule.
    if (strength === 0 || !checks) return 0;

    let misses = 0;
    let next = start;
    for (let i = 0; i < target.length; i++) {
      const current = fingers[keys.charCodeAt(next)];
      const sameHand = (current < 4) === (target[i] < 4);
      const sameFinger = current === target[i];
      if (rules.hands && sameHand === inverse) misses++;
      if (rules.fingers && sameFinger === inverse) misses++;
      if (misses > limit) return -1;
      if (i + 1 === target.length) break;
      if (syllableMode) next = keys.indexOf('|', next) + 1;
      else if (keys[++next] === '|') next++;
    }
    return misses;
  };
}

export function outputFor(entry, input, syllableMode) {
  if (!input.includes('|')) return syllableMode ? entry.marked : entry.word;

  // Replace either one key or one group at a time. Leave every pipe in place.
  let index = 0;
  if (!syllableMode) return input.replace(/[a-z]/g, () => entry.word[index++]);
  const groups = entry.marked.split('|');
  return input.replace(/[a-z]+/g, () => groups[index++]);
}
