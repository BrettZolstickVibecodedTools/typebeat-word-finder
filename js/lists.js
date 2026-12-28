import { bare, validEntry } from './matcher.js?v=3';

// Keep the same keys as the standalone app so existing lists work on the same origin.
const storageKey = 'typebeat.word-lists.v2';
const previousKey = 'keyflow.dictionary.v1';

function readList(values, favorite = false) {
  const list = new Map();
  if (Array.isArray(values)) {
    for (const value of values) {
      if (validEntry(value, favorite)) list.set(bare(value), value);
    }
  }
  return list;
}

export function loadLists() {
  let profile = {};
  let persistent = true;
  try {
    const raw = localStorage.getItem(storageKey) || localStorage.getItem(previousKey);
    profile = JSON.parse(raw || '{}') || {};
  } catch {
    persistent = false; // Storage may be blocked by a browser or a local file policy.
  }
  return {
    custom: readList(profile.custom),
    favorites: readList(profile.favorites, true),
    prefer: profile.prefer === true,
    persistent,
  };
}

export function backupData(lists) {
  return {
    version: 2,
    custom: [...lists.custom.values()],
    favorites: [...lists.favorites.values()],
  };
}

export function saveLists(lists) {
  try {
    const profile = { ...backupData(lists), prefer: lists.prefer };
    localStorage.setItem(storageKey, JSON.stringify(profile));
    lists.persistent = true;
  } catch {
    lists.persistent = false; // Leave the in-memory maps usable for export.
  }
}

export function mergeWords(lists, name, parts, replaceSplits = false) {
  const destination = lists[name];
  const counts = { added: 0, updated: 0, skipped: 0, duplicates: 0 };
  for (const part of parts) {
    const marked = typeof part === 'string' ? part.toLowerCase() : '';
    if (!validEntry(marked, name === 'favorites')) {
      counts.skipped++;
      continue;
    }

    const word = bare(marked);
    const previous = destination.get(word);
    if (!previous) counts.added++;
    else if (previous !== marked && marked.includes('|') && (replaceSplits || !previous.includes('|'))) {
      counts.updated++;
    } else {
      counts.duplicates++;
      continue;
    }
    destination.set(word, marked);
  }
  return counts;
}

export function restoreBackup(lists, raw) {
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  // Validate both arrays before touching either list. A broken backup is a no-op.
  if (!Array.isArray(data?.custom) || !Array.isArray(data?.favorites)) return null;
  if (!data.custom.every(item => validEntry(item))) return null;
  if (!data.favorites.every(item => validEntry(item, true))) return null;

  const words = mergeWords(lists, 'custom', data.custom);
  const stars = mergeWords(lists, 'favorites', data.favorites);
  return { words, stars };
}
