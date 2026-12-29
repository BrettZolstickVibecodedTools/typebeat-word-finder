import { bare, side, typingDifficulty } from './matcher.js?v=9';

export const $ = id => document.getElementById(id);
export const format = number => number.toLocaleString('en-US');

let toastTimer;

export function notify(message) {
  clearTimeout(toastTimer);
  const toast = $('toast');
  const dialog = document.querySelector('dialog[open]');
  (dialog || document.body).append(toast); // Put feedback above the current dialog.
  toast.textContent = message;
  toast.hidden = false;
  toastTimer = setTimeout(() => { toast.hidden = true; }, 2000);
}

export async function copyWords(words) {
  const text = words.join('\n');
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // Older browsers and local files may only support copying selected text.
    const field = document.createElement('textarea');
    field.value = text;
    field.style.cssText = 'position:fixed;left:-10000px;top:0';
    const focused = document.activeElement;
    (document.querySelector('dialog[open]') || document.body).append(field);
    field.select();
    let copied = false;
    try { copied = document.execCommand('copy'); } catch { /* Use the manual dialog below. */ }
    field.remove();
    focused?.focus({ preventScroll: true });
    if (!copied) {
      $('copyText').value = text;
      $('copyDialog').showModal();
      $('copyText').select();
      return;
    }
  }
  notify(words.length === 1 ? `Copied “${bare(text)}”` : `Copied ${format(words.length)} words`);
}

export function makeButton(className, label, iconName) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.title = label;
  button.setAttribute('aria-label', label);
  if (iconName) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const use = document.createElementNS(svg.namespaceURI, 'use');
    svg.classList.add('icon');
    svg.setAttribute('aria-hidden', 'true');
    use.setAttribute('href', '#i-' + iconName);
    svg.append(use);
    button.append(svg);
  }
  return button;
}

// Draw boundaries from the exact timing the button copies, including personal splits.
export function wordTile({ word, clipboardText, saved, added, misses, fit, wpm, estimated, commonness,
  difficulty = typingDifficulty(word), onRemove, onStar }) {
  const tile = document.createElement('div');
  tile.className = 'word' + (saved && !onRemove ? ' saved' : '') + (added ? ' custom' : '');
  tile.dataset.word = word;
  const text = makeButton('letters', 'Copy ' + word);
  if (added) text.title += ' · Custom word';
  if (misses) text.title += ' · ' + misses + (misses === 1 ? ' missed check' : ' missed checks');
  const spelling = document.createElement('span');
  spelling.className = 'spelling';
  // Extra bars used for timing do not create empty syllables or duplicate markers.
  const groups = clipboardText.split('|').filter(Boolean);
  for (const group of groups) {
    const syllable = document.createElement('span');
    syllable.className = 'syllable';
    for (const key of group) {
      const glyph = document.createElement('span');
      glyph.textContent = key;
      glyph.className = side(key);
      syllable.append(glyph);
    }
    spelling.append(syllable);
  }
  const scores = document.createElement('span');
  scores.className = 'scores';
  if (fit != null) {
    const timing = document.createElement('span');
    timing.className = 'rhythm-fit';
    timing.textContent = fit + '% fit';
    scores.append(timing);
  }
  if (wpm != null) {
    const pace = document.createElement('span');
    pace.className = 'word-pace';
    pace.textContent = wpm + ' WPM';
    scores.append(pace);
  }
  const effort = document.createElement('span');
  effort.className = 'effort';
  effort.textContent = 'Difficulty ' + difficulty;
  scores.append(effort);
  const frequency = commonness ? commonness + '%' : '0% (unlisted)';
  if (commonness != null) {
    const label = document.createElement('span');
    label.className = 'frequency';
    label.textContent = 'Commonness ' + frequency;
    scores.append(label);
  }
  if (estimated) {
    const label = document.createElement('span');
    label.className = 'estimate-label';
    label.textContent = 'Estimated syllables';
    scores.append(label);
  }
  text.append(spelling, scores);
  const breaks = groups.length > 1 ? ', syllables ' + groups.join(', ') : '';
  text.setAttribute('aria-label', 'Copy ' + word + breaks + (fit == null ? '' : ', rhythm fit ' + fit + '%') +
    (wpm == null ? '' : ', ' + wpm + ' WPM') +
    ', typing difficulty ' + difficulty + ' out of 100' +
    (commonness == null ? '' : ', commonness ' + frequency) +
    (estimated ? ', estimated pronunciation or syllable breaks' : ''));
  text.onclick = () => copyWords([clipboardText]);
  tile.append(text);

  if (onRemove) {
    const remove = makeButton('icon-only remove', `Remove ${word} from my dictionary`, 'close');
    remove.onclick = () => onRemove(word);
    tile.append(remove);
  } else {
    const label = saved ? `Remove ${word} from favorites` : `Favorite ${word}`;
    const star = makeButton('icon-only', label, 'star');
    star.setAttribute('aria-pressed', String(saved));
    star.onclick = () => onStar(word, clipboardText, star.matches(':focus-visible'));
    tile.append(star);
  }
  return tile;
}

export function setupDialogs() {
  $('openHelp').onclick = () => {
    $('notices').open = false;
    $('help').showModal();
    $('help').querySelector('.modal-body').scrollTop = 0;
  };
  $('source').onclick = () => {
    $('notices').open = true;
    $('help').showModal();
    $('notices').scrollIntoView({ block: 'start' });
  };
  for (const dialog of document.querySelectorAll('dialog')) {
    dialog.querySelector('.dismiss').onclick = () => dialog.close();
    dialog.addEventListener('click', event => {
      if (event.target !== dialog) return;
      const { left, right, top, bottom } = dialog.getBoundingClientRect();
      if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) {
        dialog.close();
      }
    });
    dialog.addEventListener('close', () => {
      if (dialog.contains($('toast'))) $('toast').hidden = true;
    });
  }
}
