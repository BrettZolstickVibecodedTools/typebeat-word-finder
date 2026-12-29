import { bare, outputFor } from './matcher.js?v=9';
import { rank, shuffle } from './dictionary.js?v=10';
import { $, copyWords, format, makeButton, wordTile } from './ui.js?v=10';

const FIRST_PAGE = 36;
const NEXT_PAGE = 60;

// Changing the ranking should keep the current page size and shuffle order.
export function setupResults(lists, actions) {
  let state;
  let shown;

  function copyText(entry) {
    // Preserve extra timing bars only when the chosen reading fits the input.
    const template = !state.syllableMode || state.keys.length === entry.initials.length
      ? state.input : '';
    return outputFor(entry, template, state.syllableMode);
  }

  function showSplits(choices, selected) {
    const dialog = $('splits');
    $('splitTitle').textContent = choices[0].word;
    const rows = choices.map(entry => {
      const row = document.createElement('div');
      row.className = 'split-row';
      const groups = entry.marked.split('|');
      const copy = makeButton('copy-split', 'Copy ' + groups.join(' · '));
      if (entry.marked === selected) copy.className += ' selected-split';
      for (const group of groups) {
        const part = document.createElement('span');
        part.textContent = group;
        copy.append(part);
      }
      copy.onclick = () => {
        dialog.close();
        copyWords([copyText(entry)]);
      };
      const use = makeButton('plain use-split', 'Use ' + groups.join(' · ') + ' as the pattern');
      use.textContent = 'Use pattern';
      use.onclick = () => {
        dialog.close();
        actions.useSplit(entry.marked);
      };
      row.append(copy, use);
      return row;
    });
    $('splitRows').replaceChildren(...rows);
    dialog.showModal();
  }

  function restorePreview() {
    actions.preview(state.guide || state.matches[0]?.entry.marked);
  }

  function tiles(from, to) {
    const fragment = document.createDocumentFragment();
    for (const item of state.matches.slice(from, to)) {
      const { entry, choices } = item;
      const word = entry.word;
      const tile = wordTile({
        word,
        clipboardText: copyText(entry),
        saved: lists.favorites.has(word),
        added: lists.custom.has(word),
        misses: item.misses,
        difficulty: entry.difficulty,
        commonness: entry.commonness,
        fit: item.fit,
        wpm: item.wpm,
        estimated: state.syllableMode && entry.estimated,
        onStar: actions.toggleStar,
      });
      if (choices) {
        const button = makeButton('split-count', `View ${choices.length} matching splits of ${word}`);
        button.textContent = String(choices.length);
        button.setAttribute('aria-haspopup', 'dialog');
        button.onclick = () => showSplits(choices, entry.marked);
        tile.append(button);
      }
      if (state.syllableMode) {
        const preview = () => actions.preview(entry.marked);
        tile.addEventListener('mouseenter', preview);
        tile.addEventListener('focusin', preview);
        tile.addEventListener('mouseleave', restorePreview);
        tile.addEventListener('focusout', restorePreview);
      }
      fragment.append(tile);
    }
    return fragment;
  }

  function showEmpty() {
    const { count, missing, blockedByRepeat, syllableMode, filtered, filters } = state;
    const retry = $('retry');
    const note = $('emptyNote');
    $('emptyTitle').textContent = count ? 'No matching words' : 'Start with a key pattern';

    if (state.mismatch) {
      note.textContent = 'The rhythm and key pattern have different syllable counts.';
      retry.textContent = 'Use pattern count';
      retry.onclick = () => $('fitPattern').click();
    } else if (!count) {
      note.textContent = syllableMode
        ? 'Type one or more keys per syllable, separated by |.'
        : 'Type letters or click the keys above to find words.';
      retry.textContent = syllableMode ? 'Try f|j|f' : 'Try fjfj';
      retry.onclick = actions.example;
    } else if (missing) {
      note.textContent = 'No entries have this many ' + (syllableMode ? 'syllables.' : 'letters.');
      retry.textContent = 'Add words';
      retry.onclick = actions.addWords;
    } else if (filtered) {
      const reversed = filters.minDifficulty > filters.maxDifficulty ||
        (syllableMode && filters.minWpm > filters.maxWpm);
      note.textContent = reversed ? 'The minimum must be at most the maximum.'
        : 'No words meet these filters. Try a wider range.';
      retry.textContent = 'Clear filters';
      retry.onclick = actions.clearFilters;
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
    rank(state.matches, lists, actions.lookup);
    if (state.syllableMode) restorePreview();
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
      ? Math.min(300, Math.max(205, state.count * 34 + 94))
      : Math.min(720, keys.length * 13 + 83);
    $('grid').style.setProperty('--tile-width', `max(var(--base-width, 164px), ${width}px)`);

    const inputChoices = syllableMode ? actions.readings(bare(input)) : [];
    const inspect = $('inputSplits');
    inspect.hidden = inputChoices.length < 2;
    inspect.textContent = inputChoices.length + ' splits';
    inspect.onclick = inspect.hidden ? null : () =>
      showSplits(inputChoices, input.includes('|') ? input : inputChoices[0].marked);

    const hint = $('modeHint');
    hint.hidden = !syllableMode && !input.includes('|');
    if (syllableMode) {
      hint.textContent = !keys ? 'Rhythm only. Add a key pattern like f|j|f to match hands or fingers.'
        : (rules.hands || rules.fingers) && strength !== 0
          ? 'Only the first key of each syllable sets the pattern. Use | between syllables.'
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
  $('copyAll').onclick = () => {
    const output = [];
    if (state.syllableMode && !state.input.includes('|')) {
      for (const item of state.matches) item.appendReadings(output);
      return copyWords(output);
    }
    for (const item of state.matches) {
      const choices = item.choices;
      if (choices) {
        for (const choice of choices) output.push(copyText(choice));
      } else {
        output.push(copyText(item.entry));
      }
    }
    return copyWords(output);
  };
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
