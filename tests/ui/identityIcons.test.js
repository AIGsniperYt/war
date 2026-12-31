import test from 'node:test';
import assert from 'node:assert/strict';
import { getArchetypeIcon } from '../../src/ui/identityIcons.js';

test('each supported archetype has a distinct cosmetic inspector icon', () => {
  const infantry = getArchetypeIcon('Infantry');
  const heavy = getArchetypeIcon('Heavy');
  const skirmisher = getArchetypeIcon('Skirmisher');

  assert.equal(infantry, '⚔️');
  assert.equal(heavy, '🛡️');
  assert.equal(skirmisher, '⚡');
  assert.equal(new Set([infantry, heavy, skirmisher]).size, 3);
});

test('unknown archetypes receive a neutral fallback icon', () => {
  assert.equal(getArchetypeIcon('Unknown'), '◇');
});
