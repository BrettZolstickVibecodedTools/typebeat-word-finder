import { bare, fingerName, hand, side, MAX_LETTERS, MAX_INPUT } from './matcher.js?v=9';
import { $, makeButton, notify } from './ui.js?v=10';
import { setupRanges } from './difficulty.js?v=10';
import { setupRhythm } from './editor.js?v=10';

function setupFilters(onChange) {
  const ranges = setupRanges(onChange);
  const fit = $('minFit');
  const percent = $('fitValue');
  const fields = document.querySelectorAll('.filters input[type=number]');
  function value(field, fallback = Number(field.defaultValue)) {
    if (field.value === '') return fallback;
    const upper = field.max === '' ? Infinity : Number(field.max);
    return Math.min(upper, Math.max(Number(field.min), Math.round(field.valueAsNumber)));
  }
  function clear() {
    for (const field of fields) field.value = field.defaultValue;
    ranges.reset();
    fit.value = 0;
    onChange();
  }
  $('clearFilters').onclick = clear;
  fit.oninput = () => {
    percent.value = fit.value;
    onChange();
  };
  for (const field of fields) {
    field.onfocus = () => field.select();
    field.oninput = () => {
      if (field === percent) fit.value = value(field);
      onChange();
    };
    field.onblur = () => {
      // Blank WPM bounds stay open. The fit percentage has a numeric default.
      if (field.value || field.defaultValue) field.value = value(field);
    };
    field.onkeydown = event => { if (event.key === 'Enter') field.blur(); };
  }
  return {
    clear, resetRanges: ranges.reset,
    read(syllables) {
      $('fitFilter').parentElement.hidden = !syllables;
      $('fitFilter').hidden = $('wpmFilter').hidden = !syllables;
      return {
        ...ranges.read(),
        minWpm: value($('minWpm'), 0), maxWpm: value($('maxWpm'), Infinity),
        minFit: Number(fit.value),
      };
    },
  };
}

// Both input methods use the same text field, cursor position and change handler.
export function setupControls(onChange, patternKeys) {
  const pattern = $('pattern');
  const range = $('strength');
  const amount = $('amount');
  const keys = new Map();
  let syllableMode;
  let usingExample = true;
  const editor = setupRhythm(onChange);
  const filters = setupFilters(onChange);

  function query() {
    return {
      input: pattern.value,
      syllableMode,
      ...editor.read(syllableMode, patternKeys(pattern.value, syllableMode).length),
      filters: filters.read(syllableMode),
      strength: Number(range.value),
      rules: {
        hands: $('hands').checked,
        fingers: $('fingers').checked,
        repeats: $('repeats').checked,
      },
    };
  }

  function updatePattern() {
    const raw = pattern.value;
    const normalized = raw.toLowerCase().replace(/[^a-z|]/g, '');
    let letters = 0;
    const clean = normalized.replace(/[a-z]/g, key => ++letters <= MAX_LETTERS ? key : '').slice(0, MAX_INPUT);
    if (clean !== raw) {
      const pos = raw.slice(0, pattern.selectionStart).replace(/[^a-zA-Z|]/g, '').length;
      pattern.value = clean;
      pattern.setSelectionRange(pos, pos);
      if (clean.length !== raw.length) notify(`Use up to ${MAX_LETTERS} letters and | for syllable breaks.`);
    }
    onChange();
  }

  function typeKey(key) {
    usingExample = false;
    const end = pattern.selectionEnd;
    let start = pattern.selectionStart;
    if (key === 'Backspace' && start === end) start = Math.max(0, start - 1);
    if (key !== 'Backspace' && start === end && (
      pattern.value.length >= MAX_INPUT || (key !== '|' && bare(pattern.value).length >= MAX_LETTERS)
    )) {
      notify(`Patterns can contain up to ${MAX_LETTERS} letters.`);
      return;
    }
    pattern.setRangeText(key === 'Backspace' ? '' : key, start, end, 'end');
    updatePattern();
    if (matchMedia('(pointer:fine)').matches) pattern.focus({ preventScroll: true });
  }

  function buildKeyboard() {
    const rows = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
    for (const row of rows) {
      const holder = document.createElement('div');
      holder.className = 'keyrow';
      for (const key of row) {
        const label = `${key.toUpperCase()} · ${side(key)} ${fingerName(key)}`;
        const button = makeButton('key ' + side(key) + ('fj'.includes(key) ? ' home' : ''), label);
        button.textContent = key.toUpperCase();
        button.onclick = () => typeKey(key);
        holder.append(button);
        keys.set(key, button);
      }
      if (row === rows.at(-1)) {
        const back = makeButton('key back', 'Backspace', 'back');
        back.onclick = () => typeKey('Backspace');
        holder.append(back);
        keys.set('Backspace', back);
      }
      $('keyboard').append(holder);
    }
    $('pipe').onclick = () => typeKey('|');
    keys.set('|', $('pipe'));
    const heights = [3,4,5,4,7,3,5,8,12,6,5,12,18,11,8,5,9,14,23,17,8,12,6,4,9,6,4,7,3,4,2,3];
    document.querySelectorAll('.wave').forEach(wave => {
      for (const height of heights) {
        const bar = document.createElement('i');
        bar.style.height = height + 'px';
        wave.append(bar);
      }
    });
  }

  function display(compared, count) {
    const sequence = Array.from(compared, key => {
      const label = document.createElement('span');
      label.className = side(key);
      label.textContent = hand(key);
      label.title = `${key.toUpperCase()} · ${side(key)} ${fingerName(key)}`;
      return label;
    });
    $('sequence').replaceChildren(...sequence);
    $('sequence').scrollLeft = $('sequence').scrollWidth;
    $('patternReadout').textContent = Array.from(compared, side).join(', ');
    const unit = syllableMode ? 'syllable' : 'letter';
    $('length').textContent = count + ' ' + unit + (count === 1 ? '' : 's');
    $('clear').hidden = !pattern.value;
    for (const [key, button] of keys) button.classList.toggle('lit', compared.includes(key));
  }

  function selectMode(useSyllables) {
    syllableMode = useSyllables;
    // Keep the demo in Letters and start Syllables with the rhythm alone.
    if (usingExample) pattern.value = useSyllables ? '' : 'fjfj';
    $('lettersMode').setAttribute('aria-pressed', String(!useSyllables));
    $('syllablesMode').setAttribute('aria-pressed', String(useSyllables));
    pattern.placeholder = useSyllables ? 'Optional, e.g. f|j|f' : 'Type a pattern…';
  }

  function switchMode(useSyllables) {
    selectMode(useSyllables);
    updatePattern();
  }

  function handleKey(event) {
    if (document.querySelector('dialog[open]') || event.ctrlKey || event.altKey || event.metaKey || event.isComposing) return;
    const focused = document.activeElement;
    if (event.defaultPrevented || focused.closest('#composer')) return;
    if (focused !== pattern && focused.matches('textarea, input[type=number], input[type=text]')) return;
    if (event.key === '/' && focused !== pattern) {
      event.preventDefault();
      pattern.focus();
      pattern.select();
      return;
    }
    if (event.key === 'Escape' && focused === pattern) {
      $('clear').click();
      return;
    }
    const key = event.key === 'Backspace' ? event.key : event.key.toLowerCase();
    const keycap = keys.get(key);
    if (!keycap) return;
    keycap.classList.add('pressed');
    setTimeout(() => keycap.classList.remove('pressed'), 130);
    if (focused === pattern) return; // Let the browser handle normal editing and undo.
    event.preventDefault();
    if (focused === document.body && pattern.value === 'fjfj' && key !== 'Backspace') pattern.select();
    typeKey(key);
    pattern.focus({ preventScroll: true });
  }

  function setStrength(raw, editing = false) {
    const value = Math.max(-100, Math.min(100, Math.round(Number(raw))));
    range.value = String(value);
    if (!editing) amount.value = String(value);
    const panel = range.parentElement;
    panel.style.setProperty('--from', Math.min(50, 50 + value / 2) + '%');
    panel.style.setProperty('--to', Math.max(50, 50 + value / 2) + '%');
    panel.style.setProperty('--active', value < 0 ? '#ff9cbb' : value > 0 ? 'var(--purple)' : 'var(--mint)');
    panel.querySelectorAll('.ticks button').forEach(button => {
      button.classList.toggle('current', Number(button.dataset.value) === value);
    });
    const description = value < 0 ? ', inverse patterns' : value === 0 ? ', any pattern' : '';
    range.setAttribute('aria-valuetext', value + ' percent' + description);
    onChange();
  }

  $('lettersMode').onclick = () => switchMode(false);
  $('syllablesMode').onclick = () => switchMode(true);
  pattern.maxLength = MAX_INPUT;
  pattern.addEventListener('input', () => {
    usingExample = false;
    updatePattern();
  });
  $('clear').onclick = () => {
    usingExample = false;
    pattern.value = '';
    pattern.focus();
    updatePattern();
  };
  document.querySelector('.entry').addEventListener('click', event => {
    if (!event.target.closest('button')) pattern.focus();
  });
  document.addEventListener('keydown', handleKey);
  range.oninput = () => setStrength(range.value);
  amount.oninput = () => {
    if (Number.isFinite(amount.valueAsNumber)) setStrength(amount.valueAsNumber, true);
  };
  amount.onblur = () => { amount.value = range.value; };
  amount.onkeydown = event => { if (event.key === 'Enter') amount.blur(); };
  amount.onfocus = () => amount.select();
  document.querySelectorAll('.ticks button').forEach(button => {
    button.onclick = () => setStrength(button.dataset.value);
  });
  for (const name of ['hands', 'fingers', 'repeats']) $(name).onchange = onChange;
  $('reset').onclick = () => {
    filters.resetRanges();
    $('hands').checked = true;
    $('fingers').checked = $('repeats').checked = false;
    setStrength(100);
  };
  // Reset the mode and example even if the browser restored old form values.
  selectMode(true);
  buildKeyboard();
  pattern.setSelectionRange(pattern.value.length, pattern.value.length);
  document.querySelector('[data-value="100"]').classList.add('current');

  return {
    query, display, setStrength, clearFilters: filters.clear, preview: editor.labelNotes,
    useSplit(marked) {
      usingExample = false;
      pattern.value = marked;
      updatePattern();
      pattern.focus();
    },
    example() {
      usingExample = false;
      pattern.value = syllableMode ? 'f|j|f' : 'fjfj';
      updatePattern();
    },
  };
}
