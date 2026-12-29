import { $ } from './ui.js?v=10';

// Keep a single pair of inclusive bounds for the slider, number fields and search.
export function setupRanges(onChange) {
  const difficulty = rangePair('difficultyTrack', 'easy', 'hard', 'Difficulty', onChange);
  const commonness = rangePair('commonnessTrack', 'rare', 'common', 'Commonness', onChange);
  return {
    reset() { difficulty.reset(); commonness.reset(); },
    read() { return { ...difficulty.read(), ...commonness.read() }; },
  };
}

function rangePair(trackId, lowId, highId, name, onChange) {
  const track = $(trackId);
  const sliders = [$(lowId), $(highId)];
  const numbers = [$('min' + name), $('max' + name)];
  const bounds = [0, 100];
  let dragging = null;

  function paint(editing) {
    for (let i = 0; i < 2; i++) {
      sliders[i].value = bounds[i];
      if (name === 'Commonness') sliders[i].setAttribute('aria-valuetext', bounds[i] + '%');
      if (numbers[i] !== editing) numbers[i].value = bounds[i];
    }
    track.style.setProperty('--low', bounds[0] + '%');
    track.style.setProperty('--high', bounds[1] + '%');
  }

  function move(index, raw, editing) {
    const previous = bounds[index];
    const value = Math.round(raw);
    bounds[index] = index === 0 ? Math.max(0, Math.min(value, bounds[1]))
      : Math.min(100, Math.max(value, bounds[0]));
    paint(editing);
    if (bounds[index] !== previous) onChange();
  }

  function reset() {
    bounds[0] = 0;
    bounds[1] = 100;
    paint();
  }

  for (let i = 0; i < 2; i++) {
    const number = numbers[i];
    number.onfocus = () => number.select();
    number.oninput = () => move(i, number.value === '' ? i * 100 : number.valueAsNumber, number);
    number.onblur = () => paint();
    number.onkeydown = event => { if (event.key === 'Enter') number.blur(); };
    sliders[i].oninput = () => move(i, sliders[i].valueAsNumber);
  }

  // A single pointer target lets either thumb move away from an exact-score selection.
  function drag(event) {
    const box = track.getBoundingClientRect();
    const value = Math.round((event.clientX - box.left - 10) * 100 / (box.width - 20));
    if (dragging === null) {
      if (bounds[0] === bounds[1] && value === bounds[0]) return;
      dragging = value <= (bounds[0] + bounds[1]) / 2 ? 0 : 1;
      sliders[dragging].focus({ preventScroll: true });
    }
    move(dragging, value);
  }
  track.onpointerdown = event => {
    if (!event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    dragging = null;
    track.setPointerCapture(event.pointerId);
    drag(event);
  };
  track.onpointermove = event => {
    if (track.hasPointerCapture(event.pointerId)) drag(event);
  };
  track.onlostpointercapture = () => { dragging = null; };
  $('any' + name).onclick = () => { reset(); onChange(); };
  reset();
  return { reset, read: () => ({ ['min' + name]: bounds[0], ['max' + name]: bounds[1] }) };
}
