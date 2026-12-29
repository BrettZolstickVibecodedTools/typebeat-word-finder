import test from 'node:test';
import assert from 'node:assert/strict';
import { wordTile } from '../js/ui.js';
import { bare, side } from '../js/matcher.js';

// The spelling uses ordinary elements. The triangles themselves are CSS.
test('word tiles show only internal breaks of the exact reading being copied', t => {
  class Element {
    children = [];
    dataset = {};
    classList = { add() {} };
    append(...children) { this.children.push(...children); }
    setAttribute(name, value) { this[name] = value; }
  }
  const previous = globalThis.document;
  globalThis.document = { createElement: () => new Element(), createElementNS: () => new Element() };
  t.after(() => { globalThis.document = previous; });

  for (const [clipboardText, expected] of [
    ['ad|vo|ca|cy', ['ad', 'vo', 'ca', 'cy']],
    ['im|pur|i|ty', ['im', 'pur', 'i', 'ty']],
    ['si|be|li|us', ['si', 'be', 'li', 'us']],
    ['si|bel|i|us', ['si', 'bel', 'i', 'us']],
    ['|ri||sk|', ['ri', 'sk']],
    ['risk', ['risk']],
  ]) {
    const word = bare(clipboardText);
    const [button] = wordTile({ word, clipboardText }).children;
    const [spelling] = button.children;
    const groups = spelling.children.map(group => {
      assert.equal(group.className, 'syllable');
      for (const glyph of group.children) assert.equal(glyph.className, side(glyph.textContent));
      return group.children.map(glyph => glyph.textContent).join('');
    });
    assert.deepEqual(groups, expected);
    assert.equal(button['aria-label'].includes('syllables ' + expected.join(', ')), expected.length > 1);
  }
});
