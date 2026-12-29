import test from 'node:test';
import assert from 'node:assert/strict';
import { setupRanges } from '../js/difficulty.js';
import { wpmByLength } from '../js/pace.js';
import { MAX_LETTERS } from '../js/matcher.js';

function controls(t) {
  const original = globalThis.document;
  const fields = {};
  const field = id => fields[id] ??= {
    max: id === 'highWpm' ? '1536' : '100',
    style: { setProperty(key, value) { this[key] = value; } },
    get valueAsNumber() { return Number(this.value); },
    setAttribute(key, value) { this[key] = value; },
    focus() { document.activeElement = this; },
    getBoundingClientRect: () => ({ left: 0, width: 420 }),
    setPointerCapture() {},
    hasPointerCapture: () => true,
  };
  globalThis.document = { getElementById: field };
  t.after(() => { globalThis.document = original; });
  const ranges = setupRanges(() => {});
  function edit(id, value) {
    fields[id].value = String(value);
    fields[id].oninput();
    fields[id].onblur?.();
  }
  function drag(from, to) {
    const track = fields.wpmTrack;
    track.onpointerdown({ type: 'pointerdown', clientX: 10 + from, isPrimary: true, button: 0, preventDefault() {} });
    track.onpointermove({ type: 'pointermove', clientX: 10 + to });
    track.onlostpointercapture();
  }
  return { fields, ranges, edit, drag };
}

test('WPM fields and handles stay in sync across the entire speed scale', t => {
  const { fields, ranges, edit, drag } = controls(t);
  const fastest = wpmByLength([1], 400)[MAX_LETTERS];
  assert.equal(ranges.read().maxWpm, fastest);
  drag(0, 48);
  drag(400, 150);
  assert.equal(Number(fields.minWpm.value), 48);
  assert.equal(Number(fields.maxWpm.value), 150);
  edit('maxWpm', 918);
  assert.equal(Number(fields.highWpm.value), 918);
  assert.equal(fields.wpmTrack.style['--high'], '87.5%');
  drag(350, 300);
  assert.equal(ranges.read().maxWpm, 300);
  edit('lowWpm', 60);
  assert.equal(Number(fields.minWpm.value), 60);
  edit('maxWpm', '');
  assert.equal(ranges.read().maxWpm, fastest);
  assert.equal(ranges.read().minWpm, 60);
  ranges.resetRules();
  assert.equal(ranges.read().minWpm, 60);
  ranges.reset();
  assert.equal(fields.minWpm.value, '');
  assert.equal(fields.maxWpm.value, '');
});

test('a shared WPM handle can reopen in either direction and cannot cross its partner', t => {
  const { ranges, edit, drag } = controls(t);
  edit('maxWpm', 72);
  edit('minWpm', 90);
  assert.equal(ranges.read().minWpm, 72);
  drag(75, 51);
  assert.equal(ranges.read().minWpm, 48);
  assert.equal(ranges.read().maxWpm, 72);
  drag(72, 20);
  assert.equal(ranges.read().maxWpm, 48);
  drag(45, 95);
  assert.equal(ranges.read().minWpm, 48);
  assert.equal(ranges.read().maxWpm, 98);
});
