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
    if (finger[word[i - 1]] === finger[word[i]]) return true;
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

// A repeatable estimate of QWERTY effort, independent of tempo and syllable marks.
export function typingDifficulty(word) {
  let effort = 0;
  let previousRow;
  for (let i = 0; i < word.length; i++) {
    const key = word[i];
    const row = 'qwertyuiop'.includes(key) ? 0 : 'asdfghjkl'.includes(key) ? 1 : 2;
    const column = finger[key];
    if (row !== 1) effort++;
    if (column === 0 || column === 7) effort += 2; // Pinky reach.
    if (i) {
      const previous = word[i - 1];
      effort += 3; // Each additional keystroke takes time.
      if (hand(previous) === hand(key)) {
        effort += 2 + Math.abs(previousRow - row);
        if (finger[previous] === column) effort += previous === key ? 4 : 8;
      }
    }
    previousRow = row;
  }
  return Math.min(100, effort);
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

  return (keys, repeated = repeatsFinger(keys)) => {
    if (keys.length !== target.length) return -1;
    if (rules.repeats && repeated) return -1; // The slider never relaxes or inverts this rule.
    if (strength === 0 || !checks) return 0;

    let misses = 0;
    for (let i = 0; i < keys.length; i++) {
      const current = finger[keys[i]];
      const sameHand = (current < 4) === (target[i] < 4);
      const sameFinger = current === target[i];
      if (rules.hands && sameHand === inverse) misses++;
      if (rules.fingers && sameFinger === inverse) misses++;
      if (misses > limit) return -1;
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
