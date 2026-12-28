import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlayer } from '../js/player.js';

test('the audio clock loops on syllable boundaries while the optional click keeps quarter time', async t => {
  // Capture the actual scheduled oscillator times without requiring speakers in CI.
  const clicks = [];
  const gains = [];
  let now = 0;
  let schedule;
  class Clock {
    get currentTime() { return now; }
    async resume() {}
    createOscillator() {
      return {
        frequency: {},
        connect(node) { return node; },
        start(time) { clicks.push([this.frequency.value, Math.round(time * 1000)]); },
        stop() {},
      };
    }
    createGain() {
      const node = {
        gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {},
        disconnect() { this.disconnected = true; },
      };
      gains.push(node);
      return node;
    }
  }

  for (const name of ['AudioContext', 'requestAnimationFrame', 'cancelAnimationFrame']) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, name, previous);
      else delete globalThis[name];
    });
  }
  globalThis.AudioContext = Clock;
  globalThis.requestAnimationFrame = globalThis.cancelAnimationFrame = () => {};
  t.mock.method(globalThis, 'setInterval', fn => { schedule = fn; });

  const player = createPlayer(() => {}, () => {});
  await player.play([2, 4], 120, false);
  assert.equal(gains[1].gain.value, 0);
  player.setMetronome(true);
  assert.equal(gains[1].gain.value, 1);
  for (now = 0.03; now < 1; now += 0.03) schedule();
  assert.deepEqual(clicks, [
    [1350, 50], [580, 50], [1350, 300], [580, 550],
    [1350, 800], [1350, 1050], [580, 1050],
  ]);
  player.stop();
  assert.ok(gains[0].disconnected);
  assert.equal(player.playing, false);

  clicks.length = 0;
  now = 0;
  await player.play([4, 4], 60, true);
  for (now = 0.03; now < 1; now += 0.03) schedule();
  assert.deepEqual(clicks, [[1350, 50], [580, 50], [1350, 1050], [580, 1050]]);
  player.stop();
});
