import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildOffline } from '../tools/build-offline.js';

test('the offline export embeds working modules, the dictionary, credits and four fonts', async () => {
  const page = buildOffline();
  const words = readFileSync(new URL('../data/words.txt', import.meta.url), 'utf8');
  assert.ok(page.includes(words));
  const ratings = readFileSync(new URL('../data/ratings.txt', import.meta.url), 'utf8');
  assert.ok(page.includes(`<script id="embeddedRatings" type="text/plain">${ratings}</script>`));
  assert.doesNotMatch(page, /<link rel="(?:stylesheet|preload)"|href="CREDITS\.txt"/);
  assert.equal(page.match(/data:font\/woff;base64,/g)?.length, 4);
  const moduleURL = page.match(/<script type="module" src="([^"]+)"/)?.[1];
  assert.ok(moduleURL?.startsWith('data:text/javascript;base64,'));
  const app = await import(moduleURL);
  assert.equal(typeof app.start, 'function');
});
