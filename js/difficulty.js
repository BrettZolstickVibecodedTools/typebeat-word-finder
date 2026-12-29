import { $ } from './ui.js?v=10';

// Keep a single pair of inclusive bounds for the slider, number fields and search.
export function setupRanges(onChange) {
  const difficulty = rangePair('difficultyTrack', 'easy', 'hard', 'Difficulty', onChange);
  const commonness = rangePair('commonnessTrack', 'rare', 'common', 'Commonness', onChange);
  const wpm = rangePair('wpmTrack', 'lowWpm', 'highWpm', 'Wpm', onChange);
  function resetRules() { difficulty.reset(); commonness.reset(); }
  return {
    resetRules,
    reset() { resetRules(); wpm.reset(); },
    read() { return { ...difficulty.read(), ...commonness.read(), ...wpm.read() }; },
  };
}

function rangePair(trackId, lowId, highId, name, onChange) {
  const track = $(trackId);
  const sliders = [$(lowId), $(highId)];
  const numbers = [$('min' + name), $('max' + name)];
  const maximum = Number(sliders[1].max);
  const limits = [0, maximum];
  const bounds = [...limits];
  const pace = name === 'Wpm';
  let dragging = null;
  let sharedStart = null;

  // Give the first 300 WPM three quarters of the track. The last quarter
  // reaches the fastest possible 64-letter word in the 500 ms minimum window.
  function position(value) {
    if (!pace) return value / maximum;
    return value <= 300 ? value / 400 : 0.75 + 0.25 * (value - 300) / (maximum - 300);
  }

  function fromPosition(fraction) {
    if (!pace) return fraction * maximum;
    return fraction <= 0.75 ? fraction * 400 : 300 + (fraction - 0.75) * 4 * (maximum - 300);
  }

  function paint(editing) {
    for (let i = 0; i < 2; i++) {
      sliders[i].value = bounds[i];
      if (name === 'Commonness') sliders[i].setAttribute('aria-valuetext', bounds[i] + '%');
      const open = pace && bounds[i] === limits[i] && bounds[0] !== bounds[1];
      if (pace) {
        sliders[i].style.setProperty('--position', position(bounds[i]));
        const label = open ? (i ? 'No maximum' : 'No minimum') : bounds[i] + ' WPM';
        sliders[i].setAttribute('aria-valuetext', label);
      }
      if (numbers[i] !== editing) numbers[i].value = open ? '' : bounds[i];
    }
    track.style.setProperty('--low', position(bounds[0]) * 100 + '%');
    track.style.setProperty('--high', position(bounds[1]) * 100 + '%');
  }

  function move(index, raw, editing) {
    const previous = bounds[index];
    const value = Math.round(raw);
    bounds[index] = index === 0 ? Math.max(0, Math.min(value, bounds[1]))
      : Math.min(maximum, Math.max(value, bounds[0]));
    paint(editing);
    if (bounds[index] !== previous) onChange();
  }

  function reset() {
    bounds[0] = 0;
    bounds[1] = maximum;
    paint();
  }

  for (let i = 0; i < 2; i++) {
    const number = numbers[i];
    number.onfocus = () => number.select();
    number.oninput = () => move(i, number.value === '' ? limits[i] : number.valueAsNumber, number);
    number.onblur = () => paint();
    number.onkeydown = event => { if (event.key === 'Enter') number.blur(); };
    sliders[i].oninput = () => move(i, sliders[i].valueAsNumber);
  }

  // A single pointer target lets either thumb move away from an exact-score selection.
  function drag(event) {
    const box = track.getBoundingClientRect();
    const width = box.width - 20;
    let fraction = (event.clientX - box.left - 10) / width;
    // When the handles overlap, let the first movement choose the end.
    // Ignore the offset from the center of the shared thumb on pointer down.
    if (event.type === 'pointerdown' && bounds[0] === bounds[1] &&
        Math.abs(fraction - position(bounds[0])) * width <= 10) {
      sharedStart = { x: event.clientX, at: position(bounds[0]) };
      return;
    }
    if (sharedStart) {
      const delta = event.clientX - sharedStart.x;
      if (dragging === null && !delta) return;
      if (dragging === null) dragging = delta < 0 ? 0 : 1;
      fraction = sharedStart.at + delta / width;
    }
    const value = Math.round(fromPosition(fraction));
    if (dragging === null) {
      dragging = fraction <= (position(bounds[0]) + position(bounds[1])) / 2 ? 0 : 1;
    }
    if (document.activeElement !== sliders[dragging]) sliders[dragging].focus({ preventScroll: true });
    move(dragging, value);
  }
  track.onpointerdown = event => {
    if (!event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    dragging = null;
    sharedStart = null;
    track.setPointerCapture(event.pointerId);
    drag(event);
  };
  track.onpointermove = event => {
    if (track.hasPointerCapture(event.pointerId)) drag(event);
  };
  track.onlostpointercapture = () => { dragging = null; };
  if (!pace) $('any' + name).onclick = () => { reset(); onChange(); };
  reset();
  return { reset, read: () => ({ ['min' + name]: bounds[0], ['max' + name]: bounds[1] }) };
}
