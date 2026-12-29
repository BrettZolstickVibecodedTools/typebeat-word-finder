import { bare, initials, MAX_LETTERS, typingProfile } from './matcher.js?v=9';

// Only the source-file build needs to validate and join the two text lists.
// The browser uses the compact ratings, already aligned with the checked rows.
export function validateSource(text, estimates) {
  const estimated = new Set(estimates.trim().split(/\s+/));
  const seen = new Set();
  const rows = text.toLowerCase().split('\n').map(line => line.trim()).filter(Boolean);
  const ratings = new Uint8Array(rows.length);
  rows.forEach((line, i) => {
    const forms = line.split(' ');
    const word = bare(forms[0]);
    if (seen.has(word)) throw new Error('Duplicate dictionary row: ' + word);
    seen.add(word);
    if (new Set(forms).size !== forms.length) throw new Error('Duplicate split: ' + word);
    for (const marked of forms) {
      if (word.length > MAX_LETTERS || bare(marked) !== word || !/^[a-z]+(?:\|[a-z]+)*$/.test(marked)) {
        throw new Error('Invalid split: ' + marked);
      }
    }
    if (estimated.has(word)) ratings[i] = 128;
  });
  return { text: rows.join('\n'), ratings };
}

// Find a spelling by length and outer letters, then verify the whole word.
// This avoids keeping a second copy of every spelling without its bars.
function groupKey(length, first, last) {
  return (length * 26 + first - 97) * 26 + last - 97;
}

export function createCatalog(source, flags) {
  const { text, ratings } = flags instanceof Uint8Array
    ? { text: source, ratings: flags } : validateSource(source, flags);
  const data = text.replaceAll('\r', '').trimEnd() + '\n';
  const byLength = [];
  const bySyllables = [];
  const bySpelling = [];
  const profiles = new Uint16Array(ratings.length);
  // A reading ID points into the original string. Consecutive alternatives
  // share one row and therefore the same effort, commonness and estimate.
  const offsets = [];
  const rows = [];
  let row = 0;
  let space = data.indexOf(' ');
  for (let start = 0; start < data.length; row++) {
    const end = data.indexOf('\n', start);
    const firstEnd = space >= 0 && space < end ? space : end;
    const profile = typingProfile(data, start, firstEnd);
    const length = profile >> 8;
    if (!length || length > MAX_LETTERS) throw new Error('Invalid dictionary row ' + row);
    profiles[row] = profile;
    const key = groupKey(length, data.charCodeAt(start), data.charCodeAt(firstEnd - 1));
    (bySpelling[key] ??= []).push(rows.length);
    (byLength[length] ??= []).push(rows.length);
    while (start <= end) {
      const stop = space >= 0 && space < end ? space : end;
      const count = stop - start - length + 1;
      (bySyllables[count] ??= []).push(rows.length);
      offsets.push(start);
      rows.push(row);
      start = stop + 1;
      if (stop === space) space = data.indexOf(' ', start);
    }
  }
  offsets.push(data.length);
  if (!row || row !== ratings.length) throw new Error('Dictionary and ratings do not match.');

  function find(word) {
    if (!word) return -1;
    const key = groupKey(word.length, word.charCodeAt(0), word.charCodeAt(word.length - 1));
    const bucket = bySpelling[key];
    if (!bucket) return -1;
    outer: for (const id of bucket) {
      let j = 0;
      for (let i = offsets[id]; i < offsets[id + 1] - 1; i++) {
        if (data[i] !== '|' && data[i] !== word[j++]) continue outer;
      }
      return id;
    }
    return -1;
  }

  const readMarked = id => data.slice(offsets[id], offsets[id + 1] - 1);

  function entry(id) {
    const marked = readMarked(id);
    const row = rows[id];
    const profile = profiles[row];
    return { row, marked, word: bare(marked), initials: initials(marked),
      difficulty: profile & 127, repeats: Boolean(profile & 128),
      estimated: Boolean(ratings[row] & 128), commonness: ratings[row] & 127 };
  }

  return { bySyllables, byLength, data, offsets, rows, profiles, ratings, find, entry, readMarked };
}
