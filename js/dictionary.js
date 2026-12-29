import { bare, compileRules, initials, makeEntry, typingProfile } from './matcher.js?v=9';
import { rhythmFit } from './rhythm.js?v=9';
import { wpmByLength } from './pace.js?v=10';
import { createCatalog } from './catalog.js?v=9';

// Keep only IDs for the full result set. Decode cards when they are shown or copied.
class Match {
  constructor(group, id, row, misses, fit, order, wpm) {
    this.group = group;
    this.id = id;
    this.row = row;
    this.misses = misses;
    this.fit = fit;
    this.wpm = wpm;
    this.order = order;
    this.tier = 2;
    this.alternatives = null;
  }

  // Rhythm-only bulk copy needs the marked strings, without card metadata.
  appendReadings(output) {
    if (this.alternatives) {
      for (const id of this.alternatives) output.push(this.group.marked(id));
    } else output.push(this.group.marked(this.id));
  }

  get entry() { return this.group.entry(this.id); }
  get choices() { return this.alternatives?.map(this.group.entry); }
}

export function createDictionary(text, lists, ratings = '') {
  const catalog = createCatalog(text, ratings);
  const { data, rows, offsets, profiles, find } = catalog;
  const size = profiles.length;
  let personal = new Map();
  let overrides = new Set();
  let cached;

  function lookup(word) {
    if (personal.has(word)) return personal.get(word);
    const id = find(word);
    return id === -1 ? undefined : catalog.entry(id);
  }

  function readings(word) {
    if (personal.has(word)) return [personal.get(word)];
    const first = find(word);
    const result = [];
    if (first >= 0) {
      for (let id = first; rows[id] === rows[first]; id++) result.push(catalog.entry(id));
    }
    return result;
  }

  // Keep the built-in indexes immutable. Personal entries replace their
  // original row or follow the last built-in in list insertion order.
  function rebuild() {
    cached = null;
    personal = new Map();
    overrides = new Set();
    function insert(word, marked, id) {
      const entry = makeEntry(marked);
      entry.row = id < 0 ? size + personal.size : rows[id];
      entry.commonness = id < 0 ? 0 : catalog.ratings[entry.row] & 127;
      entry.profile = typingProfile(entry.marked);
      if (id >= 0) overrides.add(entry.row);
      personal.set(word, entry);
    }
    for (const [word, marked] of lists.favorites) {
      if (find(word) < 0) insert(word, lists.custom.get(word) ?? marked, -1);
    }
    for (const [word, marked] of lists.custom) {
      const id = find(word);
      if (!personal.has(word) && (marked.includes('|') || id < 0)) insert(word, marked, id);
    }
  }

  function bucket(syllables, count) {
    if (cached && cached.syllables === syllables && cached.count === count) return cached;
    const builtIn = (syllables ? catalog.bySyllables : catalog.byLength)[count] ?? [];
    let ids = builtIn;
    const extra = [];
    for (const entry of personal.values()) {
      if ((syllables ? entry.initials.length : entry.word.length) === count) extra.push(entry);
    }
    if (!overrides.size && extra.length) {
      ids = builtIn.concat(extra.map((_, i) => -i - 1));
    } else if (overrides.size) {
      // Negative IDs reference the personal entries of this particular result.
      ids = [];
      extra.sort((a, b) => a.row - b.row);
      let pos = 0;
      for (const id of builtIn) {
        while (pos < extra.length && extra[pos].row < rows[id]) ids.push(-(++pos));
        if (!overrides.has(rows[id])) ids.push(id);
      }
      while (pos < extra.length) ids.push(-(++pos));
    }
    const entry = id => id < 0 ? extra[-id - 1] : catalog.entry(id);
    const marked = id => id < 0 ? extra[-id - 1].marked : catalog.readMarked(id);
    cached = { ids, entry, marked, extra, syllables, count };
    return cached;
  }

  function patternKeys(input, syllableMode) {
    if (!syllableMode) return bare(input);
    if (input.includes('|')) return initials(input);
    return lookup(input)?.initials ?? input.slice(0, 1); // Unmarked unknown inputs count once.
  }

  function search({ input, syllableMode, rules, strength, rhythm, bpm = 120, rests, filters = {} }) {
    const keys = patternKeys(input, syllableMode);
    const ticks = syllableMode ? rhythm : null;
    const count = keys.length || ticks?.length || 0;
    // Do not silently discard a hand pattern when a grid edit changes the count.
    if (ticks && ticks.length !== count) return { keys, count, matches: [], mismatch: true };
    const group = bucket(syllableMode, count);
    const candidates = group.ids;
    // Reuse timing scores when only a slider or key pattern changed.
    const timing = ticks?.join(',');
    const sameRhythm = ticks && group.timing === timing;
    if (ticks && !sameRhythm) {
      group.timing = timing;
      group.fits = new Uint8Array(candidates.length);
    }
    const explicit = syllableMode && input.includes('|') ? input.split('|').filter(Boolean).join('|') : '';
    let selected;
    if (explicit) {
      const first = find(bare(input));
      if (first >= 0) {
        for (let id = first; rows[id] === rows[first]; id++) {
          if (catalog.entry(id).marked === explicit) selected = id;
        }
      }
    }
    const score = compileRules(keys, rules, strength);
    const { minCommonness = 0, maxCommonness = 100 } = filters;
    const { minWpm = 0, maxWpm = Infinity } = filters;
    const rates = ticks ? wpmByLength(ticks, bpm, rests) : null;
    const { minDifficulty = 0, maxDifficulty = 100, minFit = 0 } = filters;
    // Keep the original dictionary order for pattern searches with the fit filter off.
    const rankByFit = ticks && (!keys || minFit > 0);
    const matches = [];
    let blockedByRepeat = Boolean(candidates.length && rules.repeats);
    let filtered = false;

    for (let i = 0; i < candidates.length; i++) {
      const id = candidates[i];
      const extra = id < 0 ? group.extra[-id - 1] : null;
      const row = extra ? extra.row : rows[id];
      const profile = extra ? extra.profile : profiles[row];
      const repeats = Boolean(profile & 128);
      if (!repeats) blockedByRepeat = false;
      if (!keys && rules.repeats && repeats) continue;
      const source = extra ? extra.marked : data;
      const start = extra ? 0 : offsets[id];
      const misses = keys ? score(source, repeats, syllableMode, start) : 0;
      if (misses < 0) continue;
      const difficulty = profile & 127;
      const commonness = extra ? extra.commonness : catalog.ratings[row] & 127;
      const wpm = rates ? rates[profile >> 8] : null;
      if (difficulty < minDifficulty || difficulty > maxDifficulty ||
          commonness < minCommonness || commonness > maxCommonness ||
          (rates && (wpm < minWpm || wpm > maxWpm))) {
        filtered = true;
        continue;
      }
      let fit = null;
      if (ticks) {
        // Zero marks an unscored reading, including ones hidden by earlier filters.
        if (!group.fits[i]) {
          const stop = extra ? source.length : offsets[id + 1] - 1;
          group.fits[i] = rhythmFit(source, ticks, start, stop) + 1;
        }
        fit = group.fits[i] - 1;
      }
      if (ticks && fit < minFit) {
        filtered = true;
        continue;
      }
      // Filter and score each timing separately before grouping by spelling.
      const order = misses * 101 + (rankByFit ? 100 - fit : 0);
      const last = matches[matches.length - 1];
      if (last && last.row === row) {
        (last.alternatives ??= [last.id]).push(id);
        // A typed split wins. Otherwise compare the score, then dictionary order.
        if (id === selected || (last.id !== selected && order < last.order)) {
          last.id = id;
          last.misses = misses;
          last.fit = fit;
          last.order = order;
        }
      } else {
        matches.push(new Match(group, id, row, misses, fit, order, wpm));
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
  return { size, lookup, readings, patternKeys, rebuild, search, isBuiltIn: word => find(word) >= 0 };
}

// Ranking applies only to words that passed the active rules.
export function rank(matches, lists, lookup) {
  const favorites = lists.favorites.size > 0;
  const custom = lists.prefer && lists.custom.size > 0;
  const tiersByRow = new Map();
  if (lookup && (favorites || custom)) {
    if (custom) for (const word of lists.custom.keys()) tiersByRow.set(lookup(word)?.row, 1);
    for (const word of lists.favorites.keys()) tiersByRow.set(lookup(word)?.row, 0);
  }
  let maxOrder = 0;
  let previous;
  let sorted = true;
  for (const item of matches) {
    if (!favorites && !custom) item.tier = 2;
    else if (lookup) item.tier = tiersByRow.get(item.row) ?? 2;
    else if (favorites && lists.favorites.has(item.entry.word)) item.tier = 0;
    else if (custom && lists.custom.has(item.entry.word)) item.tier = 1;
    else item.tier = 2;
    if (previous && (item.tier < previous.tier ||
        (item.tier === previous.tier && item.order < previous.order))) sorted = false;
    previous = item;
    maxOrder = Math.max(maxOrder, item.order);
  }
  if (sorted) return;

  // Stable counting sort by tier and score. Ties retain their previous order,
  // and shuffling a large result set does not allocate an array per word.
  const width = maxOrder + 1;
  const positions = new Uint32Array(3 * width);
  for (const item of matches) positions[item.tier * width + item.order]++;
  let offset = 0;
  for (let i = 0; i < positions.length; i++) {
    const count = positions[i];
    positions[i] = offset;
    offset += count;
  }
  const ordered = new Array(matches.length);
  for (const item of matches) ordered[positions[item.tier * width + item.order]++] = item;
  for (let i = 0; i < ordered.length; i++) matches[i] = ordered[i];
}

export function shuffle(matches) {
  for (let i = matches.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [matches[i], matches[j]] = [matches[j], matches[i]];
  }
  matches.forEach((item, index) => { item.order = index; }); // Rank by tier again after shuffling.
}
