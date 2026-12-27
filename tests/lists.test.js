import test from 'node:test';
import assert from 'node:assert/strict';
import { backupData, mergeWords, restoreBackup } from '../js/lists.js';

const emptyLists = () => ({ custom: new Map(), favorites: new Map() });

test('a typed correction updates the spelling without duplicating the word', () => {
  const lists = emptyLists();
  const counts = mergeWords(lists, 'custom', ['EX|AM|PLE', 'example', 'bad||split']);
  assert.deepEqual(counts, { added: 1, updated: 0, skipped: 1, duplicates: 1 });
  mergeWords(lists, 'custom', ['exam|ple'], true);
  assert.deepEqual([...lists.custom.values()], ['exam|ple']);
});

test('a backup restores both lists and respects existing custom breaks', () => {
  const lists = emptyLists();
  mergeWords(lists, 'custom', ['ex|am|ple']);
  mergeWords(lists, 'favorites', ['ri|sk', 'to|morr|ow']);
  const json = JSON.stringify(backupData(lists));
  const restored = emptyLists();
  restoreBackup(restored, json);
  assert.deepEqual(backupData(restored), backupData(lists));
  mergeWords(restored, 'custom', ['exam|ple'], true);
  restoreBackup(restored, json);
  assert.equal(restored.custom.get('example'), 'exam|ple');
  assert.equal(restored.favorites.size, 2);
});

test('a malformed backup cannot partially change either list', () => {
  const lists = emptyLists();
  mergeWords(lists, 'favorites', ['wish']);
  const original = backupData(lists);
  assert.equal(restoreBackup(lists, '{'), null);
  assert.equal(restoreBackup(lists, '{"custom":["new"],"favorites":[42]}'), null);
  assert.deepEqual(backupData(lists), original);
});
