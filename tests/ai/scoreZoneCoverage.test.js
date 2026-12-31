import test from 'node:test';
import assert from 'node:assert/strict';
import { TEAM_RED, TEAM_BLUE } from '../../src/sim/constants.js';
import { summariseScoreZoneOwnership } from '../../src/sim/scoreZoneCoverage.js';

test('score-zone summary counts red, blue and neutral zones without changing input', () => {
  const owners = Object.freeze([TEAM_RED, TEAM_BLUE, -1, TEAM_RED, -1]);

  assert.deepEqual(summariseScoreZoneOwnership(owners), {
    totalZones: 5,
    redOwnedZones: 2,
    blueOwnedZones: 1,
    neutralZones: 2,
    redShare: 0.4,
    blueShare: 0.2,
  });
  assert.deepEqual(owners, [TEAM_RED, TEAM_BLUE, -1, TEAM_RED, -1]);
});

test('score-zone summary accepts typed arrays', () => {
  assert.deepEqual(summariseScoreZoneOwnership(new Int8Array([TEAM_BLUE, -1])), {
    totalZones: 2,
    redOwnedZones: 0,
    blueOwnedZones: 1,
    neutralZones: 1,
    redShare: 0,
    blueShare: 0.5,
  });
});

test('score-zone summary returns zero shares for an empty collection', () => {
  assert.deepEqual(summariseScoreZoneOwnership([]), {
    totalZones: 0,
    redOwnedZones: 0,
    blueOwnedZones: 0,
    neutralZones: 0,
    redShare: 0,
    blueShare: 0,
  });
});

test('score-zone summary rejects unknown ownership values', () => {
  assert.throws(
    () => summariseScoreZoneOwnership([TEAM_RED, 2]),
    /Invalid score-zone owner at index 1/
  );
});

test('score-zone summary rejects non-array-like input', () => {
  assert.throws(() => summariseScoreZoneOwnership(null), TypeError);
  assert.throws(() => summariseScoreZoneOwnership({}), TypeError);
});
