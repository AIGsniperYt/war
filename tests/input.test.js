import test from 'node:test';
import assert from 'node:assert/strict';
import { remapIndexAfterSwapRemove } from '../src/input.js';

test('input indices: removed soldier references are cleared', () => {
  assert.equal(remapIndexAfterSwapRemove(3, 3, 8), -1);
  assert.equal(remapIndexAfterSwapRemove(-1, 3, 8), -1);
});

test('input indices: references to the swapped soldier follow it to the removed slot', () => {
  assert.equal(remapIndexAfterSwapRemove(8, 3, 8), 3);
});

test('input indices: unrelated soldier references remain unchanged', () => {
  assert.equal(remapIndexAfterSwapRemove(5, 3, 8), 5);
});

test('input indices: removing the last soldier clears its reference', () => {
  assert.equal(remapIndexAfterSwapRemove(8, 8, 8), -1);
});
