import { bare, compileRules, initials, makeEntry, MAX_LETTERS, repeatsFinger, typingDifficulty } from './matcher.js?v=6';
import { rhythmFit } from './rhythm.js?v=6';

// Each index holds references to the same entry objects, grouped by the count a search needs.
function append(index, count, entry) {
  if (!index.has(count)) index.set(count, []);
  index.get(count).push(entry);
}

export function createDictionary(text, lists, estimates = '') {
  // Use spellings as keys so labels survive changes to the dictionary order.
  const estimated = new Set(estimates.trim().split(/\s+/));
  const builtIn = new Map();
  const alternatives = new Map();
  const personal = new Map();
  const byLength = new Map();
  const bySyllables = new Map();

  // Index each row as it arrives. The default and every alternative share
  // the same spelling, difficulty, repeat checks and confidence label.
  for (const row of text.matchAll(/[^\r\n]+/g)) {
    const line = row[0].trim().toLowerCase();
    if (!line) continue;
    const forms = line.split(' ');
    const word = bare(forms[0]);
    if (builtIn.has(word)) throw new Error(`Duplicate dictionary row: ${word}`);
    const difficulty = typingDifficulty(word);
    const repeats = repeatsFinger(word);
    const uncertain = estimated.has(word);
    const choices = forms.length > 1 ? [] : null;
    for (const marked of forms) {
      if (word.length > MAX_LETTERS || !/^[a-z]+(?:\|[a-z]+)*$/.test(marked) ||
          (marked !== forms[0] && bare(marked) !== word)) throw new Error(`Invalid split: ${marked}`);
      const entry = { word, marked, initials: initials(marked), difficulty, repeats, estimated: uncertain };
      if (choices) {
        if (choices.some(e => e.marked === marked)) throw new Error(`Duplicate split: ${marked}`);
        choices.push(entry);
      }
      if (marked === forms[0]) {
        builtIn.set(word, entry);
        append(byLength, word.length, entry);
      }
      append(bySyllables, entry.initials.length, entry);
    }
    if (choices) alternatives.set(word, choices);
  }
  estimated.clear();
  if (!builtIn.size) throw new Error('The dictionary is empty.');

  function lookup(word) {
    return personal.get(word) ?? builtIn.get(word);
  }

  function readings(word) {
    if (!personal.has(word) && alternatives.has(word)) return alternatives.get(word);
    const entry = lookup(word);
    return entry ? [entry] : [];
  }

  function insert(entry) {
    append(byLength, entry.word.length, entry);
    // Neighboring timings stay together in each syllable bucket, even when
    // another pronunciation of the same spelling has a different count.
    const choices = !personal.has(entry.word) && alternatives.get(entry.word);
    if (choices) {
      for (const form of choices) append(bySyllables, form.initials.length, form);
    } else {
      append(bySyllables, entry.initials.length, entry);
    }
  }

  function rebuild() {
    personal.clear();
    for (const [word, marked] of lists.favorites) {
      if (!builtIn.has(word)) personal.set(word, makeEntry(marked));
    }
    for (const [word, marked] of lists.custom) {
      // An explicit custom split overrides automatic syllabification.
      if (marked.includes('|') || !builtIn.has(word)) personal.set(word, makeEntry(marked));
    }
    byLength.clear();
    bySyllables.clear();
    for (const entry of builtIn.values()) insert(lookup(entry.word));
    for (const entry of personal.values()) {
      if (!builtIn.has(entry.word)) insert(entry); // Never duplicate a built-in word.
    }
  }

  function patternKeys(input, syllableMode) {
    if (!syllableMode) return bare(input);
    if (input.includes('|')) return initials(input);
    return lookup(input)?.initials ?? input.slice(0, 1); // Unmarked unknown inputs count once.
  }

  function search({ input, syllableMode, rules, strength, rhythm, filters = {} }) {
    const keys = patternKeys(input, syllableMode);
    const index = syllableMode ? bySyllables : byLength;
    const ticks = syllableMode ? rhythm : null;
    const count = keys.length || ticks?.length || 0;
    // Do not silently discard a hand pattern when a grid edit changes the count.
    if (ticks && ticks.length !== count) return { keys, count, matches: [], mismatch: true };
    const candidates = index.get(count) ?? [];
    const explicit = syllableMode && input.includes('|') ? input.split('|').filter(Boolean).join('|') : '';
    const score = compileRules(keys, rules, strength);
    const { minLength = 1, maxLength = 64, minDifficulty = 0, maxDifficulty = 100, minFit = 0 } = filters;
    // Keep the original dictionary order for pattern searches with the fit filter off.
    const rankByFit = ticks && (!keys || minFit > 0);
    const matches = [];
    let blockedByRepeat = Boolean(candidates.length && rules.repeats);
    let filtered = false;

    for (const entry of candidates) {
      if (!entry.repeats) blockedByRepeat = false;
      // Without a key pattern the rhythm supplies the count. Repeats still apply.
      if (!keys && rules.repeats && entry.repeats) continue;
      const pattern = syllableMode ? entry.initials : entry.word;
      const misses = keys ? score(pattern, entry.repeats) : 0;
      if (misses < 0) continue;
      if (entry.difficulty < minDifficulty || entry.difficulty > maxDifficulty ||
          (syllableMode && (entry.word.length < minLength || entry.word.length > maxLength))) {
        filtered = true;
        continue;
      }
      const fit = ticks ? rhythmFit(entry.marked, ticks) : null;
      if (ticks && fit < minFit) {
        filtered = true;
        continue;
      }
      // Filter and score each timing separately before grouping by spelling.
      const order = misses * 101 + (rankByFit ? 100 - fit : 0);
      const last = matches[matches.length - 1];
      if (last && last.entry.word === entry.word) {
        if (!last.choices) last.choices = [last.entry];
        last.choices.push(entry);
        // Explicit input wins. Otherwise use the best score, then dictionary order.
        if (entry.marked === explicit || (last.entry.marked !== explicit && order < last.order)) {
          Object.assign(last, { entry, misses, fit, order });
        }
      } else {
        matches.push({ entry, misses, fit, order });
      }
    }
    // A spelled-out word is useful as a timing guide even when a filter hides it.
    let guide;
    if (ticks && keys && bare(input).length > count) {
      guide = input.includes('|') ? input.split('|').filter(Boolean).join('|') : lookup(input)?.marked;
    }
    return { keys, count, matches, guide, missing: !candidates.length, blockedByRepeat, filtered };
  }

  if (lists.custom.size || lists.favorites.size) rebuild();
  return { size: builtIn.size, lookup, readings, patternKeys, rebuild, search, isBuiltIn: word => builtIn.has(word) };
}

// Ranking applies only to words that passed the active rules.
export function rank(matches, lists) {
  for (const item of matches) {
    const word = item.entry.word;
    if (lists.favorites.has(word)) item.tier = 0;
    else if (lists.prefer && lists.custom.has(word)) item.tier = 1;
    else item.tier = 2;
  }
  matches.sort((a, b) => a.tier - b.tier || a.order - b.order);
}

export function shuffle(matches) {
  for (let i = matches.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [matches[i], matches[j]] = [matches[j], matches[i]];
  }
  matches.forEach((item, index) => { item.order = index; }); // Rank by tier again after shuffling.
}
