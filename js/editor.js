import { MAX_LETTERS } from './matcher.js';
import { BEAT, DURATIONS, parseBeats, timeline } from './rhythm.js';
import { createPlayer } from './player.js';
import { $, makeButton, notify } from './ui.js';

const notationKey = 'typebeat.sheet-music';
const names = ['Sixteenth', 'Eighth', 'Dotted eighth', 'Quarter', 'Dotted quarter', 'Half', 'Dotted half', 'Whole'];
const fractions = ['¼', '½', '¾', '1', '1½', '2', '3', '4'];

// Draw the rhythm on one pitch. SVG avoids relying on a music font being installed.
function noteSymbol(ticks) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 30 44');
  svg.setAttribute('aria-hidden', 'true');
  const hollow = ticks >= 8;
  const head = ticks === 16 ? 7 : 5;
  let paths = `<ellipse cx="10" cy="34" rx="${head}" ry="3.6" transform="rotate(-20 10 34)"
    fill="${hollow ? 'none' : 'currentColor'}" stroke="currentColor" stroke-width="2"/>`;
  if (ticks < 16) paths += '<path stroke="currentColor" stroke-width="2" d="M15 33V6"/>';
  const flag = '<path fill="currentColor" d="M14 6c2 8 15 8 8 21 3-10-6-10-8-13z"/>';
  if (ticks < 4) paths += flag;
  if (ticks === 1) paths += '<g transform="translate(0 7)">' + flag + '</g>';
  if ([3, 6, 12].includes(ticks)) paths += '<circle fill="currentColor" cx="23" cy="30" r="2"/>';
  svg.innerHTML = paths;
  return svg;
}

export function setupRhythm(onChange) {
  const sheet = $('sheetMusic');
  const play = $('playRhythm');
  const tempo = $('bpm');
  const metro = $('metronome');
  const track = $('track');
  const notes = $('notes');
  const ruler = $('ruler');
  const durations = $('durations');
  const playhead = $('playhead');
  const beats = $('beatsDialog');
  const values = Array(MAX_LETTERS).fill(BEAT);
  let count = 4;
  let selected = 0;
  let patternCount = 0;
  let preview = '';
  const ticks = () => values.slice(0, count);

  try { sheet.checked = localStorage.getItem(notationKey) === 'true'; }
  catch { /* The toggle still works without storage. */ }

  function playbackUI(playing) {
    play.querySelector('use').setAttribute('href', playing ? '#i-stop' : '#i-play');
    play.querySelector('span').textContent = playing ? 'Stop' : 'Play loop';
    playhead.hidden = !playing;
  }

  const player = createPlayer(fraction => {
    playhead.style.left = (fraction * 100) + '%';
    const viewport = $('timeline');
    const x = fraction * track.offsetWidth;
    if (x < viewport.scrollLeft || x > viewport.scrollLeft + viewport.clientWidth) {
      viewport.scrollLeft = Math.max(0, x - 20);
    }
  }, () => playbackUI(false));

  async function startPlayback() {
    try {
      const started = player.play(ticks(), Number(tempo.value), metro.checked);
      playbackUI(true);
      await started;
    } catch {
      player.stop();
      notify('Unable to play clicks. Check your browser’s audio settings.');
    }
  }

  play.onclick = () => player.playing ? player.stop() : startPlayback();
  tempo.onchange = () => {
    tempo.value = Math.min(400, Math.max(20, Math.round(Number(tempo.value) || 120)));
    if (player.playing) startPlayback();
  };
  tempo.onkeydown = event => { if (event.key === 'Enter') tempo.blur(); };
  metro.onchange = () => player.setMetronome(metro.checked);
  window.addEventListener('pagehide', player.stop);
  document.addEventListener('visibilitychange', () => { if (document.hidden) player.stop(); });

  function labelNotes(marked) {
    preview = marked || '';
    const parts = preview.split('|');
    Array.from(notes.children).forEach((button, i) => {
      const name = names[DURATIONS.indexOf(values[i])];
      button.lastElementChild.textContent = parts[i] || i + 1;
      button.title = 'Syllable ' + (i + 1) + (parts[i] ? ' · ' + parts[i] : '') + ' · ' + name + ' note';
      button.setAttribute('aria-label', button.title);
    });
  }

  function select(index) {
    selected = index;
    $('beatLabel').textContent = 'Syllable ' + (index + 1) + (sheet.checked ? ' · Note' : ' · Beats');
    Array.from(notes.children).forEach((button, i) => button.setAttribute('aria-pressed', i === index));
    Array.from(durations.children).forEach((button, i) => {
      button.setAttribute('aria-pressed', DURATIONS[i] === values[index]);
    });
  }

  function drawTrack() {
    const { total } = timeline(ticks());
    const length = total / BEAT;
    $('rhythmSummary').textContent = count + (count === 1 ? ' syllable' : ' syllables') +
      ' · ' + length + (length === 1 ? ' beat' : ' beats');
    track.classList.toggle('sheet', sheet.checked);
    // Preserve the exact width ratios even when short notes need horizontal scrolling.
    const tickWidth = Math.max(13, 48 / Math.min(...ticks()));
    track.style.minWidth = Math.ceil(tickWidth * total) + 'px';
    track.style.setProperty('--tick', (100 / total) + '%');
    ruler.replaceChildren();
    for (let i = 0; i < total; i += BEAT) {
      const label = document.createElement('span');
      label.style.left = (100 * i / total) + '%';
      label.textContent = i / BEAT + 1;
      ruler.append(label);
    }
    notes.replaceChildren();
    ticks().forEach((duration, i) => {
      const button = makeButton('note', 'Syllable ' + (i + 1));
      button.style.flex = duration + ' 0 0px';
      if (sheet.checked) button.append(noteSymbol(duration));
      button.append(document.createElement('span'));
      button.onclick = () => select(i);
      notes.append(button);
    });
    labelNotes(preview);
    select(Math.min(selected, count - 1));
    $('removeNote').disabled = !!patternCount || count <= 1;
    $('addNote').disabled = !!patternCount || count >= MAX_LETTERS;
    $('rhythmHint').textContent = 'Select a syllable to change its duration. ' +
      (patternCount ? 'Your key pattern sets the count. Clear it to use + or −.' : 'Use + or − to change the syllable count.');
  }

  function update() {
    player.stop();
    drawTrack();
    onChange();
  }

  function buildPalette() {
    durations.replaceChildren();
    DURATIONS.forEach((duration, i) => {
      const label = names[i] + ' note · ' + duration / BEAT + (duration === BEAT ? ' beat' : ' beats');
      const button = makeButton('', label);
      if (sheet.checked) button.append(noteSymbol(duration));
      else button.textContent = fractions[i];
      button.onclick = () => {
        values[selected] = duration;
        update();
      };
      durations.append(button);
    });
  }

  $('rhythmSettings').onclick = () => $('settingsDialog').showModal();
  sheet.onchange = () => {
    try { localStorage.setItem(notationKey, String(sheet.checked)); }
    catch { /* Keep the current session's preference. */ }
    buildPalette();
    drawTrack();
  };
  $('addNote').onclick = () => {
    values[count] = BEAT;
    selected = count++;
    update();
    $('timeline').scrollLeft = track.offsetWidth;
  };
  $('removeNote').onclick = () => {
    count--;
    update();
  };
  $('quarters').onclick = () => {
    values.fill(BEAT);
    update();
  };
  $('typeRhythm').onclick = () => {
    $('beatText').value = ticks().map(tick => tick / BEAT).join(' ');
    $('beatError').textContent = patternCount ? 'Enter ' + count + ' durations to match your key pattern.' : '';
    beats.showModal();
    $('beatText').select();
  };
  $('beatsForm').onsubmit = event => {
    event.preventDefault();
    const next = parseBeats($('beatText').value, MAX_LETTERS);
    if (!next || (patternCount && next.length !== patternCount)) {
      $('beatError').textContent = !next ? 'Use 1 to 64 durations from the list above.'
        : 'Enter ' + count + ' durations, or clear the key pattern to change the count.';
      return;
    }
    count = next.length;
    next.forEach((duration, i) => { values[i] = duration; });
    selected = 0;
    beats.close();
    update();
    $('timeline').scrollLeft = 0;
  };

  buildPalette();
  return {
    labelNotes,
    read(enabled, keyCount) {
      const wasHidden = $('rhythm').hidden;
      $('rhythm').hidden = !enabled;
      if (!enabled) {
        if (!wasHidden) player.stop();
        return null;
      }
      // Keep existing durations while the user edits a partially entered pattern.
      if (wasHidden || keyCount !== patternCount) {
        player.stop();
        patternCount = keyCount;
        if (keyCount) count = keyCount;
        drawTrack();
      }
      return ticks();
    },
  };
}
