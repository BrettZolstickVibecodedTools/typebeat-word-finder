import { BEAT, timeline } from './rhythm.js?v=4';

// The audio clock drives both the click schedule and the playhead. Timers only
// fill a short buffer ahead of playback, so a late repaint won't move a click.
export function createPlayer(onFrame, onStop) {
  let context;
  let output;
  let metronome;
  let timer;
  let frame;

  function stop() {
    clearInterval(timer);
    cancelAnimationFrame(frame);
    output?.disconnect(); // Silence queued clicks as well as the current one.
    output = null;
    onStop();
  }

  function click(destination, time, frequency, volume) {
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.frequency.value = frequency;
    envelope.gain.setValueAtTime(0, time);
    envelope.gain.linearRampToValueAtTime(volume, time + 0.001);
    envelope.gain.exponentialRampToValueAtTime(0.0001, time + 0.036);
    oscillator.connect(envelope).connect(destination);
    oscillator.start(time);
    oscillator.stop(time + 0.04);
  }

  async function play(ticks, bpm, withMetronome) {
    stop();
    context ??= new AudioContext();
    const session = context.createGain();
    output = session;
    output.connect(context.destination);
    metronome = context.createGain();
    metronome.gain.value = Number(withMetronome);
    metronome.connect(output);
    await context.resume();
    if (output !== session) return; // Stopped while the device was waking up.

    const { starts, total } = timeline(ticks);
    const onsets = new Set(starts);
    const seconds = 60 / bpm / BEAT;
    const start = context.currentTime + 0.05;
    let next = 0;

    function schedule() {
      const now = context.currentTime;
      next = Math.max(next, Math.ceil((now - start) / seconds)); // Skip stale ticks after a stall.
      while (start + next * seconds < now + 0.15) {
        const time = start + next * seconds;
        if (onsets.has(next % total)) click(output, time, 1350, 0.28);
        if (next % BEAT === 0) click(metronome, time, 580, 0.18);
        next++;
      }
    }

    function draw() {
      const position = Math.max(0, (context.currentTime - start) / seconds) % total;
      onFrame(position / total);
      frame = requestAnimationFrame(draw);
    }

    schedule();
    timer = setInterval(schedule, 30);
    draw();
  }

  return {
    play, stop,
    get playing() { return Boolean(output); },
    setMetronome(enabled) {
      if (output) metronome.gain.value = Number(enabled);
    },
  };
}
