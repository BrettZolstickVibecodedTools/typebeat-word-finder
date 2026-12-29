import { MAX_LETTERS } from './matcher.js?v=9';
import { BEAT, DURATIONS, timeline } from './rhythm.js?v=9';
import { createPlayer } from './player.js?v=9';
import { names, noteSymbol } from './notation.js?v=6';
import { note, quarters, copyScore, spans, MAX_TICKS, parseScore, formatScore,
  symbolsFor, mergeAt, subdivide, retime } from './score.js?v=9';
import { $, makeButton, notify } from './ui.js?v=10';

const notationKey = 'typebeat.sheet-music';
const percent = value => (value * 100) + '%';

export function setupRhythm(onChange) {
  const play = $('playRhythm');
  const tempo = $('bpm');
  const metro = $('metronome');
  const track = $('track');
  const viewport = $('timeline');
  const notes = $('notes');
  const handles = $('dividers');
  const ruler = $('ruler');
  const palette = $('durations');
  const playhead = $('playhead');
  const beats = $('beatsDialog');
  let score = quarters(4);
  // Keep the full rhythm even while a new key pattern is only partially typed.
  let composed = score;
  let keyCount = 0;
  let selected = BEAT;
  let writingRest = false;
  let caret = 0;
  let zoom = 1;
  let sheet = false;
  let preview = '';
  let drag;
  const past = [];
  const future = [];
  const snap = () => Number($('snap').value);
  const total = () => timeline(spans(score)).total;
  try { sheet = localStorage.getItem(notationKey) === 'true'; }
  catch { /* Storage is optional. */ }

  function playbackUI(playing) {
    play.querySelector('use').setAttribute('href', playing ? '#i-stop' : '#i-play');
    play.querySelector('span').textContent = playing ? 'Stop' : 'Play loop';
    playhead.hidden = !playing;
  }

  const player = createPlayer(fraction => {
    playhead.style.left = percent(fraction);
    const x = fraction * track.offsetWidth;
    if (x < viewport.scrollLeft || x > viewport.scrollLeft + viewport.clientWidth) {
      viewport.scrollLeft = Math.max(0, x - 20);
    }
  }, () => playbackUI(false));

  function bpm() {
    return Math.min(400, Math.max(20, Math.round(Number(tempo.value) || 120)));
  }

  async function startPlayback() {
    try {
      const started = player.play(spans(score), bpm(), metro.checked);
      playbackUI(true);
      await started;
    } catch {
      player.stop();
      notify('Unable to play clicks. Check your browser’s audio settings.');
    }
  }

  play.onclick = () => player.playing ? player.stop() : startPlayback();
  tempo.oninput = onChange; // Refresh WPM while editing, restart audio only after committing.
  tempo.onchange = () => {
    tempo.value = bpm();
    if (player.playing) startPlayback();
  };
  tempo.onkeydown = event => { if (event.key === 'Enter') tempo.blur(); };
  metro.onchange = () => player.setMetronome(metro.checked);
  window.addEventListener('pagehide', player.stop);
  document.addEventListener('visibilitychange', () => { if (document.hidden) player.stop(); });

  function labelNotes(marked) {
    preview = marked || '';
    const parts = preview.split('|');
    let index = 0;
    for (const block of notes.children) {
      if (block.dataset.rest) continue;
      const label = parts[index] || index + 1;
      block.lastElementChild.textContent = label;
      const beats = score[index].duration / BEAT;
      block.title = 'Syllable ' + (index + 1) + ' · ' + label + ' · ' + beats + (beats === 1 ? ' beat' : ' beats');
      block.setAttribute('aria-label', block.title);
      index++;
    }
  }

  function updateHistory() {
    $('undo').disabled = !past.length;
    $('redo').disabled = !future.length;
  }

  function commit(next) {
    if (next.length > MAX_LETTERS || timeline(spans(next)).total > MAX_TICKS) {
      notify('A rhythm can have up to 64 syllables and 256 beats.');
      return;
    }
    if (!next.length || formatScore(next) === formatScore(score)) return;
    past.push(score);
    if (past.length > 100) past.shift();
    future.length = 0;
    apply(next);
  }

  function apply(next) {
    player.stop();
    score = next;
    composed = next;
    caret = Math.min(caret, total());
    draw();
    onChange();
  }

  $('undo').onclick = () => {
    if (!past.length) return;
    future.push(score);
    apply(past.pop());
  };
  $('redo').onclick = () => {
    if (!future.length) return;
    past.push(score);
    apply(future.pop());
  };

  function position(clientX) {
    const rect = track.getBoundingClientRect();
    const tick = (clientX - rect.left) / rect.width * total();
    return Math.max(0, Math.min(total(), Math.round(tick / snap()) * snap()));
  }

  function setCaret(tick) {
    caret = Math.max(0, Math.min(total(), tick));
    $('caret').style.left = percent(caret / total());
    $('caret').hidden = sheet;
  }

  function divide(fallback) {
    const next = copyScore(score);
    if (subdivide(next, caret, snap(), fallback)) commit(next);
    else notify('Choose a point inside a syllable or use a finer snap.');
  }

  function merge(index) {
    const next = copyScore(score);
    if (mergeAt(next, index)) commit(next);
  }

  function eraseRest(index) {
    const next = copyScore(score);
    next[index].duration += next[index].rest;
    next[index].rest = 0;
    commit(next);
  }

  function handle(index, edge, tick, length) {
    const split = edge === 'split';
    const button = makeButton('divider ' + edge, (split ? 'Syllable break' : 'Pause edge') +
      ' at ' + tick / BEAT + ' beats. Drag or use arrows. Double-click to remove.');
    button.style.left = percent(tick / length);
    button.onpointerdown = event => {
      if (event.button !== 0 || !event.isPrimary) return;
      event.preventDefault();
      viewport.focus({ preventScroll: true });
      player.stop();
      drag = { index, edge, tick, id: event.pointerId, pause: split && event.shiftKey };
      // Capture on the lane so redrawing the divider does not break a drag.
      track.setPointerCapture(event.pointerId);
    };
    button.ondblclick = () => split ? merge(index) : eraseRest(index);
    button.onkeydown = event => {
      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        split ? merge(index) : eraseRest(index);
      } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        const offset = event.key === 'ArrowLeft' ? -snap() : snap();
        const focus = Array.from(handles.children).indexOf(button);
        commit(retime(score, index, edge, offset, split && event.shiftKey));
        handles.children[focus]?.focus();
      }
    };
    handles.append(button);
  }

  track.onpointermove = event => {
    if (drag?.id !== event.pointerId) return;
    const { index, edge, tick, pause } = drag;
    drag.next = retime(score, index, edge, position(event.clientX) - tick, pause);
    drawLane(drag.next);
  };
  track.onpointerup = event => {
    if (drag?.id !== event.pointerId) return;
    const next = drag.next;
    drag = null;
    if (next) commit(next);
  };
  track.onlostpointercapture = () => {
    if (drag) { drag = null; draw(); }
  };

  function write(index, rest) {
    const next = copyScore(score);
    if (rest || writingRest) next[index].rest = selected;
    else next[index].duration = selected;
    commit(next);
  }

  function block(index, ticks, rest = false) {
    const button = makeButton('note' + (rest ? ' pause' : ''), rest ? 'Pause after syllable ' + (index + 1) : 'Syllable ' + (index + 1));
    button.style.flex = ticks + ' 0 0px';
    if (rest) button.dataset.rest = 'true';
    if (sheet) {
      let offset = 0;
      for (const piece of symbolsFor(ticks)) {
        const symbol = noteSymbol(piece, rest);
        symbol.style.left = 'calc(' + percent(offset / ticks) + ' + 3px)';
        if (!rest && offset + piece < ticks) {
          const tie = document.createElement('i');
          tie.style.left = 'calc(' + percent(offset / ticks) + ' + 13px)';
          tie.style.width = percent(piece / ticks);
          button.append(tie);
        }
        offset += piece;
        button.append(symbol);
      }
    }
    const label = document.createElement('span');
    if (rest) label.textContent = 'Rest';
    button.append(label);
    button.onclick = event => {
      if (sheet) write(index, rest);
      else if (!rest) {
        const tick = event.detail ? position(event.clientX) : timeline(spans(score)).starts[index] + Math.floor(ticks / 2);
        setCaret(tick);
        viewport.focus({ preventScroll: true });
        divide(false);
      }
    };
    if (rest && !sheet) button.ondblclick = () => eraseRest(index);
    notes.append(button);
  }

  function drawLane(items) {
    const { starts, total } = timeline(spans(items));
    notes.replaceChildren();
    handles.replaceChildren();
    items.forEach(({ duration, rest }, i) => {
      block(i, duration);
      if (rest) block(i, rest, true);
      if (sheet) return;
      if (rest) handle(i, 'start', starts[i] + duration, total);
      if (i + 1 < items.length) handle(i, rest ? 'end' : 'split', starts[i + 1], total);
    });
    labelNotes(preview);
  }

  function draw() {
    const length = total();
    const count = score.length;
    const beats = length / BEAT;
    $('rhythmSummary').textContent = count + (count === 1 ? ' syllable' : ' syllables') +
      ' · ' + beats + (beats === 1 ? ' beat' : ' beats');
    $('sheetMusic').setAttribute('aria-pressed', sheet);
    $('nativeMode').setAttribute('aria-pressed', !sheet);
    $('gridTools').hidden = sheet;
    $('clearRhythm').textContent = sheet ? 'Start with one note' : 'Clear splits';
    $('staffTools').hidden = !sheet;
    $('writeNext').hidden = !sheet;
    track.classList.toggle('sheet', sheet);
    const minTicks = Math.min(...spans(score));
    track.style.minWidth = Math.ceil(length * Math.max(18, 42 / minTicks)) + 'px';
    track.style.flexBasis = 'calc(' + (zoom * 100) + '% - ' + (sheet ? 56 : 0) + 'px)';
    track.style.setProperty('--tick', percent(1 / length));
    track.style.setProperty('--snap', percent(snap() / length));
    ruler.replaceChildren();
    for (let i = 0; i < length; i += BEAT) {
      const label = document.createElement('span');
      label.style.left = percent(i / length);
      label.textContent = i / BEAT + 1;
      ruler.append(label);
    }
    drawLane(score);
    setCaret(caret);
    $('merge').disabled = count < 2;
    $('removeNote').disabled = count < 2 && !score.at(-1).rest;
    $('addNote').disabled = $('writeNext').disabled = count >= MAX_LETTERS && !(sheet && writingRest);
    $('rhythmHint').textContent = sheet
      ? 'Choose a value, then click a note to replace it or + to append. A rest goes after a note.'
      : 'Click to split · Drag a dotted line to retime · Double-click to remove · Shift-drag for a pause';
    const conflict = keyCount && keyCount !== count;
    $('timingWarning').hidden = !conflict;
    $('conflict').textContent = conflict ? 'Key pattern · ' + keyCount + '   /   Rhythm · ' + count : '';
    updateHistory();
  }

  function chooseValue(value) {
    selected = value;
    $('writeRest').setAttribute('aria-pressed', writingRest);
    palette.replaceChildren();
    DURATIONS.forEach((duration, i) => {
      const label = names[i] + (writingRest ? ' rest' : ' note');
      const button = makeButton('', label);
      button.append(noteSymbol(duration, writingRest));
      button.setAttribute('aria-pressed', duration === selected);
      button.onclick = () => {
        selected = duration;
        Array.from(palette.children).forEach((item, pos) => item.setAttribute('aria-pressed', pos === i));
      };
      palette.append(button);
    });
  }

  function setView(useSheet) {
    sheet = useSheet;
    try { localStorage.setItem(notationKey, String(sheet)); }
    catch { /* Keep the session preference. */ }
    draw();
  }
  $('nativeMode').onclick = () => setView(false);
  $('sheetMusic').onclick = () => setView(true);
  $('writeRest').onclick = () => { writingRest = !writingRest; chooseValue(selected); draw(); };
  $('snap').onchange = draw;
  $('divide').onclick = () => divide(true);
  $('merge').onclick = () => {
    let smallest = Infinity;
    let index = 0;
    for (let i = 0; i < score.length - 1; i++) {
      const size = score[i].duration + score[i + 1].duration;
      if (size < smallest) { smallest = size; index = i; }
    }
    merge(index);
  };
  ruler.onclick = event => {
    setCaret(position(event.clientX));
    viewport.focus({ preventScroll: true });
  };
  // Pointer capture sends a completed mouse double-click to the track itself.
  track.ondblclick = event => {
    if (event.target !== track || sheet) return;
    const divider = Array.from(handles.children).find(item => {
      const box = item.getBoundingClientRect();
      return event.clientX >= box.left && event.clientX <= box.right;
    });
    divider?.ondblclick();
  };
  viewport.onwheel = event => {
    if (event.shiftKey || event.ctrlKey || !viewport.contains(document.activeElement) ||
        Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    event.preventDefault();
    const x = event.clientX - viewport.getBoundingClientRect().left;
    const ratio = (viewport.scrollLeft + x) / track.offsetWidth;
    zoom = Math.min(8, Math.max(1, zoom * (event.deltaY < 0 ? 1.25 : 0.8)));
    draw();
    viewport.scrollLeft = ratio * track.offsetWidth - x;
  };
  $('composer').onkeydown = event => {
    if (event.defaultPrevented || event.target.matches('select, input')) return;
    const key = event.key.toLowerCase();
    if ((event.ctrlKey || event.metaKey) && (key === 'z' || key === 'y')) {
      $(event.shiftKey || key === 'y' ? 'redo' : 'undo').click();
    } else if (event.ctrlKey || event.metaKey || event.altKey) return;
    else if (!sheet && key === 'd') divide(true);
    else if (key === ' ' && event.target === viewport) play.click();
    else if (!sheet && (key === 'arrowleft' || key === 'arrowright')) {
      setCaret(caret + (key === 'arrowleft' ? -snap() : snap()));
    } else return;
    event.preventDefault();
  };

  $('addNote').onclick = $('writeNext').onclick = () => {
    const next = copyScore(score);
    if (sheet && writingRest) next.at(-1).rest += selected;
    else next.push(note(sheet ? selected : BEAT));
    commit(next);
    viewport.scrollLeft = viewport.scrollWidth;
  };
  $('removeNote').onclick = () => {
    const next = copyScore(score);
    if (next.at(-1).rest) next.at(-1).rest = 0;
    else next.pop();
    commit(next);
  };
  $('quarters').onclick = () => commit(quarters(keyCount || score.length));
  $('clearRhythm').onclick = () => {
    caret = 0;
    if (sheet) {
      // Start a fresh staff with the chosen value; subsequent clicks append notes.
      writingRest = false;
      chooseValue(selected);
      commit([note(selected)]);
    } else commit([note(total())]);
  };
  $('fitPattern').onclick = () => commit(resize(keyCount));
  $('removePattern').onclick = () => $('clear').click();
  $('typeRhythm').onclick = () => {
    $('beatText').value = formatScore(score);
    $('beatError').textContent = '';
    beats.showModal();
    $('beatText').select();
  };
  $('beatsForm').onsubmit = event => {
    event.preventDefault();
    const next = parseScore($('beatText').value);
    if (!next) {
      $('beatError').textContent = 'Start with a note. Use multiples of 0.25, up to 64 notes and 256 beats.';
      return;
    }
    beats.close();
    commit(next);
    viewport.scrollLeft = 0;
  };

  function resize(count) {
    const resized = composed.slice(0, count);
    while (resized.length < count) resized.push(note());
    return timeline(spans(resized)).total > MAX_TICKS ? quarters(count) : resized;
  }

  chooseValue(BEAT);
  return {
    labelNotes,
    read(enabled, count) {
      const entering = $('rhythm').hidden;
      $('rhythm').hidden = !enabled;
      if (!enabled) {
        if (!entering) player.stop();
        return { rhythm: null };
      }
      if (entering || keyCount !== count) {
        player.stop();
        if (count && keyCount !== count && count !== score.length) {
          score = resize(count);
          caret = Math.min(caret, total());
        }
        keyCount = count;
        draw();
      }
      // Fit only uses sung durations. Average WPM also needs the gaps and tempo.
      return {
        rhythm: score.map(item => item.duration),
        rests: score.map(item => item.rest),
        bpm: bpm(),
      };
    },
  };
}
