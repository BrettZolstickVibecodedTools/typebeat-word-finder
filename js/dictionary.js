import { bare, compileRules, initials, makeEntry, validEntry } from './matcher.js?v=4';
import { rhythmFit } from './rhythm.js?v=4';

// Each index holds references to the same entry objects, grouped by the count a search needs.
function append(index, count, entry) {
  if (!index.has(count)) index.set(count, []);
  index.get(count).push(entry);
}

export function createDictionary(text, lists, estimates = '') {
  // Use spellings as keys so labels survive changes to the dictionary order.
  const estimated = new Set(estimates.trim().split(/\s+/));
  const builtIn = new Map();
  const personal = new Map();
  const byLength = new Map();
  const bySyllables = new Map();

  for (const line of text.split(/\r?\n/)) {
    const marked = line.trim().toLowerCase();
    if (!marked) continue;
    if (!validEntry(marked)) throw new Error(`Invalid dictionary entry: ${marked}`);
    const entry = makeEntry(marked);
    entry.estimated = estimated.has(entry.word);
    builtIn.set(entry.word, entry);
  }
  if (!builtIn.size) throw new Error('The dictionary is empty.');

  function lookup(word) {
    return personal.get(word) ?? builtIn.get(word);
  }

  function insert(entry) {
    append(byLength, entry.word.length, entry);
    append(bySyllables, entry.initials.length, entry);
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
    const estimatedInput = Boolean(syllableMode && !input.includes('|') && lookup(input)?.estimated);
    const index = syllableMode ? bySyllables : byLength;
    const ticks = syllableMode ? rhythm : null;
    const count = keys.length || ticks?.length || 0;
    // Do not silently discard a hand pattern when a grid edit changes the count.
    if (ticks && ticks.length !== count) return { keys, count, estimatedInput, matches: [], mismatch: true };
    const candidates = index.get(count) ?? [];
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
      // Preserve pattern accuracy first, then prefer a more even typing rate.
      matches.push({ entry, misses, fit, order: misses * 101 + (rankByFit ? 100 - fit : 0) });
    }
    // A spelled-out word is useful as a timing guide even when a filter hides it.
    let guide;
    if (ticks && keys && bare(input).length > count) {
      guide = input.includes('|') ? input.split('|').filter(Boolean).join('|') : lookup(input)?.marked;
    }
    return { keys, count, estimatedInput, matches, guide, missing: !candidates.length, blockedByRepeat, filtered };
  }

  rebuild();
  return { size: builtIn.size, lookup, patternKeys, rebuild, search, isBuiltIn: word => builtIn.has(word) };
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
