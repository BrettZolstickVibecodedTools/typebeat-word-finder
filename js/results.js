import { outputFor } from './matcher.js';
import { rank, shuffle } from './dictionary.js';
import { $, copyWords, format, wordTile } from './ui.js';

const FIRST_PAGE = 36;
const NEXT_PAGE = 60;

// Changing the ranking should keep the current page size and shuffle order.
export function setupResults(lists, actions) {
  let state;
  let shown;

  function copyText(item) {
    return outputFor(item.entry, state.input, state.syllableMode);
  }

  function tiles(from, to) {
    const fragment = document.createDocumentFragment();
    for (const item of state.matches.slice(from, to)) {
      const word = item.entry.word;
      fragment.append(wordTile({
        word,
        clipboardText: copyText(item),
        saved: lists.favorites.has(word),
        added: lists.custom.has(word),
        misses: item.misses,
        onStar: actions.toggleStar,
      }));
    }
    return fragment;
  }

  function showEmpty() {
    const { keys, missing, blockedByRepeat, syllableMode } = state;
    const retry = $('retry');
    const note = $('emptyNote');
    $('emptyTitle').textContent = keys ? 'No matching words' : 'Start with a key pattern';

    if (!keys) {
      note.textContent = syllableMode
        ? 'Type one or more keys per syllable, separated by |.'
        : 'Type letters or click the keys above to find words.';
      retry.textContent = syllableMode ? 'Try f|j|j' : 'Try fjfj';
      retry.onclick = actions.example;
    } else if (missing) {
      note.textContent = 'No entries have this many ' + (syllableMode ? 'syllables.' : 'letters.');
      retry.textContent = 'Add words';
      retry.onclick = actions.addWords;
    } else if (blockedByRepeat) {
      note.textContent = 'All candidates use the same finger twice in a row.';
      retry.textContent = 'Allow same-finger repeats';
      retry.onclick = actions.allowRepeats;
    } else {
      note.textContent = 'Try a lower match strength or switch off one of the rules.';
      retry.textContent = 'Show any pattern';
      retry.onclick = actions.anyPattern;
    }
  }

  function render() {
    rank(state.matches, lists);
    const count = state.matches.length;
    $('count').textContent = format(count);
    $('announcement').textContent = count === 1 ? '1 matching word' : format(count) + ' matching words';
    $('copyAll').disabled = !count;
    $('shuffle').disabled = count < 2;
    $('moreRow').hidden = shown >= count;
    $('empty').hidden = count > 0;
    $('grid').hidden = count === 0;
    $('grid').replaceChildren(tiles(0, shown));
    if (!count) showEmpty();
  }

  function show(result, query) {
    state = { ...result, ...query };
    shown = FIRST_PAGE;
    const { keys, syllableMode, input, rules, strength } = state;
    const width = syllableMode
      ? Math.min(300, Math.max(190, keys.length * 34 + 94))
      : Math.min(720, keys.length * 13 + 83);
    $('grid').style.setProperty('--tile-width', `max(var(--base-width, 164px), ${width}px)`);

    const hint = $('modeHint');
    hint.hidden = !syllableMode && !input.includes('|');
    if (syllableMode) {
      hint.textContent = (rules.hands || rules.fingers) && strength !== 0
        ? 'Use | between syllables, as in f|j|j. Only the first key of each syllable sets the pattern.'
        : 'Matching by syllable count. Copied words use their own breaks.';
    } else {
      hint.textContent = 'Copied words keep your | marks in the same positions.';
    }
    render();
  }

  $('shuffle').onclick = () => {
    shuffle(state.matches);
    render();
  };
  $('copyAll').onclick = () => copyWords(state.matches.map(copyText));
  $('more').onclick = () => {
    const start = shown;
    shown += NEXT_PAGE;
    $('grid').append(tiles(start, shown));
    $('moreRow').hidden = shown >= state.matches.length;
    if ($('more').matches(':focus-visible')) {
      $('grid').children[start]?.firstElementChild.focus({ preventScroll: true });
    }
  };
  $('prefer').checked = lists.prefer;
  $('prefer').onchange = () => {
    lists.prefer = $('prefer').checked;
    actions.save();
    render();
  };
  return { show, render };
}
