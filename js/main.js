import { createDictionary } from './dictionary.js?v=6';
import { loadLists, saveLists } from './lists.js?v=6';
import { setupControls } from './controls.js?v=6';
import { setupResults } from './results.js?v=6';
import { setupCollections } from './collections.js?v=6';
import { $, format, notify, setupDialogs } from './ui.js?v=6';

// Connect the views here so none of them needs to import another view.
export function start(words, estimates) {
  const lists = loadLists();
  const dictionary = createDictionary(words, lists, estimates);
  const controls = setupControls(search, dictionary.patternKeys);
  const collections = setupCollections(lists, { reindex, toggleStar });
  const results = setupResults(lists, {
    example: controls.example,
    readings: dictionary.readings,
    useSplit: controls.useSplit,
    clearFilters: controls.clearFilters,
    preview: controls.preview,
    addWords: () => collections.open('custom'),
    anyPattern: () => controls.setStrength(0),
    allowRepeats() {
      $('repeats').checked = false;
      search();
    },
    save,
    toggleStar,
  });

  function search() {
    const query = controls.query();
    const result = dictionary.search(query);
    controls.display(result.keys, result.count);
    results.show(result, query);
  }

  function save() {
    saveLists(lists);
    collections.storageNotice();
    if (!lists.persistent) notify('Session only. Export your lists before closing this page.');
  }

  function updateFavoriteCount() {
    const count = lists.favorites.size;
    $('favCount').textContent = format(count);
    $('favCount').hidden = !count;
    $('openFav').setAttribute('aria-label', `Favorites, ${count} words`);
    $('openFav').querySelector('svg').style.color = count ? 'var(--gold)' : '';
  }

  function reindex() {
    dictionary.rebuild();
    save();
    updateFavoriteCount();
    search();
  }

  function toggleStar(word, clipboardText, fromKeyboard) {
    const saved = lists.favorites.has(word);
    if (saved) lists.favorites.delete(word);
    else lists.favorites.set(word, clipboardText.includes('|') ? clipboardText : lists.custom.get(word) || word);

    if (saved && !dictionary.isBuiltIn(word) && !lists.custom.has(word)) {
      reindex(); // The last copy of this personal word was removed.
    } else {
      save();
      updateFavoriteCount();
      results.render(); // Keep the current shuffle and page size.
    }
    if (fromKeyboard) {
      const moved = document.querySelector(`#grid [data-word="${word}"] .icon-only`);
      (moved || $('shuffle')).focus({ preventScroll: true });
    }
    if (lists.persistent) {
      notify(saved ? `Removed “${word}” from favorites` : `Added “${word}” to favorites`);
    }
  }

  $('sourceLabel').textContent = format(dictionary.size) + ' built-in words';
  setupDialogs();
  updateFavoriteCount();
  search();
  $('startup').hidden = true;
  $('appHeader').removeAttribute('inert');
  $('finder').removeAttribute('inert');
}

async function loadText(path) {
  const response = await fetch(path); // Relative URLs also work under a GitHub Pages repository path.
  if (!response.ok) throw new Error(`Could not load ${path} (${response.status})`);
  return response.text();
}

async function boot() {
  try {
    // The optional single-file export embeds its dictionary and credits.
    const embedded = $('embeddedWords');
    if (embedded) {
      start(embedded.textContent, $('embeddedEstimates').textContent);
      return;
    }
    $('startup').textContent = 'Loading the dictionary…';
    loadText('CREDITS.txt?v=6').then(text => { $('credits').textContent = text; })
      .catch(error => console.warn(error)); // The direct credits link stays available.
    const [words, estimates] = await Promise.all([
      loadText('data/words.txt?v=6'),
      loadText('data/estimates.txt?v=6'),
    ]);
    start(words, estimates);
  } catch (error) {
    console.error(error);
    $('startup').textContent = 'The word finder could not start. Check the dictionary and reload the page.';
  }
}

if (typeof document !== 'undefined') await boot();
