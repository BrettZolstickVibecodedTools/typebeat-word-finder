import { bare } from './matcher.js?v=9';
import { backupData, mergeWords, restoreBackup } from './lists.js?v=9';
import { $, format, wordTile } from './ui.js?v=10';

function saveDownload(name, data, type) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([data], { type }));
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}

// Custom words and favorites share a dialog, with different tile actions.
export function setupCollections(lists, actions) {
  const pageSize = 48;
  const dialog = $('collection');
  let active;
  let limit = pageSize;

  function feedback(message) {
    if (message) dialog.querySelector('.modal-body').scrollTop = 0;
    $('feedback').textContent = message;
    $('feedback').hidden = !message;
  }

  function storageNotice() {
    $('storageNote').textContent = lists.persistent
      ? 'Saved in this browser on this device.'
      : 'Session only. Browser storage is unavailable or full. Export your list before closing.';
  }

  function removeWord(word) {
    lists.custom.delete(word);
    actions.reindex();
    render();
    const suffix = lists.favorites.has(word) ? ' It is still in favorites.' : '';
    feedback(`Removed “${word}”.${suffix}`);
  }

  function render() {
    const custom = active === 'custom';
    const source = lists[active];
    const filter = bare($('filter').value.trim().toLowerCase());
    const matches = [...source.keys()].reverse().filter(word => word.includes(filter));
    const count = filter ? `${format(matches.length)} of ${format(source.size)}` : format(source.size);
    $('collectionCount').textContent = count + (source.size === 1 ? ' word' : ' words');
    $('download').disabled = !source.size;
    $('filter').hidden = !source.size;
    const note = $('listNote');
    if (!source.size) {
      note.textContent = custom
        ? 'Words you add will appear here and in matching results.'
        : 'Select the star on a word to save it here and put it first in matching results.';
    } else if (!matches.length) {
      note.textContent = 'No words contain that text.';
    } else {
      note.textContent = custom
        ? 'A purple dot marks your words in results.'
        : 'Favorites appear first when they match your pattern.';
    }
    const tiles = matches.slice(0, limit).map(word => wordTile({
      word,
      clipboardText: source.get(word),
      commonness: actions.lookup(word)?.commonness ?? 0,
      saved: !custom,
      onRemove: custom ? removeWord : null,
      onStar(word, text) {
        actions.toggleStar(word, text, false);
        render();
      },
    }));
    $('list').replaceChildren(...tiles);
    $('listMore').hidden = matches.length <= limit;
  }

  function open(name) {
    active = name;
    limit = pageSize;
    const custom = name === 'custom';
    $('collectionTitle').textContent = custom ? 'My dictionary' : 'Favorites';
    $('dictForm').hidden = !custom;
    $('filter').value = '';
    feedback('');
    storageNotice();
    render();
    dialog.showModal();
    dialog.querySelector('.modal-body').scrollTop = 0;
    if (custom && matchMedia('(pointer:fine)').matches) $('newWords').focus();
  }

  function refresh() {
    limit = pageSize;
    $('filter').value = '';
    actions.reindex();
    render();
  }

  function addWords(raw, name, typed = false) {
    const parts = raw.trim().split(/[\s,;]+/).filter(Boolean);
    if (!parts.length) {
      feedback('Enter one or more words first.');
      return;
    }
    const { added, updated, skipped, duplicates } = mergeWords(lists, name, parts, typed);
    const report = ['Added ' + format(added) + (added === 1 ? ' word.' : ' words.')];
    if (updated) report.push('Updated breaks for ' + format(updated) + (updated === 1 ? ' word.' : ' words.'));
    if (duplicates) report.push(format(duplicates) + ' already in your list.');
    if (skipped) report.push('Skipped ' + format(skipped) + ' invalid ' + (skipped === 1 ? 'entry.' : 'entries.'));
    if (added || updated) {
      if (typed) $('newWords').value = '';
      refresh();
    }
    feedback(report.join(' '));
  }

  function restore(raw) {
    const merged = restoreBackup(lists, raw);
    if (!merged) {
      feedback('This backup is invalid. Choose a JSON file from Export backup. Your lists are unchanged.');
      return;
    }
    refresh();
    const words = format(merged.words.added);
    const stars = format(merged.stars.added);
    feedback(`Merged both lists. Added ${words} custom and ${stars} favorite words. Existing entries kept their custom breaks.`);
  }

  $('openDict').onclick = () => open('custom');
  $('openFav').onclick = () => open('favorites');
  $('filter').oninput = () => { limit = pageSize; render(); };
  $('listMore').onclick = () => { limit += pageSize; render(); };
  $('add').onclick = () => addWords($('newWords').value, 'custom', true);
  $('newWords').onkeydown = event => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') $('add').click();
  };
  $('import').onclick = () => $('file').click();
  $('restore').onclick = () => $('backupFile').click();
  for (const id of ['file', 'backupFile']) {
    $(id).onchange = async () => {
      const file = $(id).files[0];
      if (!file) return;
      const target = active; // The user can switch lists while the file loads.
      try {
        const text = (await file.text()).replace(/^\uFEFF/, '');
        if (id === 'backupFile') restore(text);
        else addWords(text, target);
      } catch {
        feedback('Could not read this file. Please try a different file.');
      } finally {
        $(id).value = '';
      }
    };
  }
  $('download').onclick = () => {
    const name = active === 'custom' ? 'dictionary.txt' : 'favorites.txt';
    const lines = [...lists[active].values()].join('\n') + '\n';
    saveDownload(name, lines, 'text/plain;charset=utf-8');
  };
  $('backup').onclick = () => saveDownload('word-lists.json', JSON.stringify(backupData(lists), null, 2), 'application/json');
  return { open, storageNotice };
}
