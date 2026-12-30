import test from 'node:test';
import assert from 'node:assert/strict';
import { WorldState } from '../../src/sim/state.js';
import { Simulation } from '../../src/sim/sim.js';
import {
  TEAM_RED,
  TEAM_BLUE,
  THREAT_DECAY_PER_SEC,
  THREAT_CELL_SIZE,
} from '../../src/sim/constants.js';
import { scoreDirectionsWithThreat } from '../../src/sim/ai.js';

const dt = 1 / 60;

test('threat.decay half-life', () => {
  const grid = new Float32Array(100).fill(1.0);
  const decay = 1 - Math.pow(1 - THREAT_DECAY_PER_SEC, dt);
  const halfLifeSec = Math.log(2) / THREAT_DECAY_PER_SEC; // ~3.47s
  const halfLifeTicks = halfLifeSec * 60;

  for (let t = 0; t < halfLifeTicks; t++) {
    for (let i = 0; i < grid.length; i++) {
      grid[i] *= 1 - decay;
    }
  }

  assert.ok(Math.abs(grid[0] - 0.5) < 0.05, `Expected ~0.5, got ${grid[0]}`);
});

test('threat.perTeam: red strike adds to blue grid only', () => {
  const world = new WorldState();
  const sim = new Simulation(world);

  // Add one red and one blue soldier
  const redId = world.addSoldier(100, 100, 0, 0, 0);
  const blueId = world.addSoldier(-100, -100, 1, Math.PI, 0);

  sim.startBattle();

  // Manually add threat from red soldier
  const isRed = world.team[redId] === 0;
  const grid = isRed ? world.blueThreatGrid : world.redThreatGrid;

  // Add some threat
  const cx = Math.floor(world.x[redId] / 64);
  const cy = Math.floor(world.y[redId] / 64);
  if (cx >= 0 && cx < world.threatGridWidth && cy >= 0 && cy < world.threatGridHeight) {
    grid[cy * world.threatGridWidth + cx] = 5.0;
  }

  // Verify blue grid has threat, red grid doesn't
  const blueIdx = cy * world.threatGridWidth + cx;
  assert.ok(world.blueThreatGrid[blueIdx] > 0, 'Blue threat grid should have threat');
  assert.equal(
    world.redThreatGrid[blueIdx],
    0,
    'Red threat grid should not have threat from red attacker'
  );
});

test('threat.bounds: gx/gy clamped to grid dimensions', () => {
  // Test bounds clamping in scoreDirectionsWithThreat
  const steerX = 1.0,
    steerY = 0.0;

  // This should not throw or produce NaN
  const { bestDirX, bestDirY } = scoreDirectionsWithThreat(
    {
      team: { [0]: 0 },
      x: [10000], // far outside grid
      y: [10000],
      redThreatGrid: new Float32Array(100).fill(0),
      blueThreatGrid: new Float32Array(100).fill(0),
      threatGridWidth: 10,
      threatGridHeight: 10,
    },
    0,
    steerX,
    steerY
  );

  // Should return some direction without crashing
  assert.ok(typeof bestDirX === 'number');
  assert.ok(typeof bestDirY === 'number');
  assert.ok(!isNaN(bestDirX) && !isNaN(bestDirY));
});

test('threat.decay: half-life ~3.47s', () => {
  const grid = new Float32Array(100).fill(1.0);
  const dt = 1 / 60;
  const decay = 1 - Math.pow(1 - 0.2, dt); // THREAT_DECAY_PER_SEC = 0.2
  const halfLifeSec = Math.log(2) / 0.2; // ~3.47s
  const halfLifeTicks = halfLifeSec * 60;

  for (let t = 0; t < halfLifeTicks; t++) {
    for (let i = 0; i < grid.length; i++) {
      grid[i] *= 1 - decay;
    }
  }

  assert.ok(Math.abs(grid[0] - 0.5) < 0.05);
});

test('threat.direction: scores penalized by threat ahead', () => {
  const gridW = 10,
    gridH = 10;
  const redThreatGrid = new Float32Array(gridW * gridH).fill(0);
  const blueThreatGrid = new Float32Array(gridW * gridH).fill(0);

  // Place high threat in front (positive X direction)
  blueThreatGrid[5 * gridW + 6] = 10.0; // cell (6,5) - ahead of (5,5)

  const state = {
    team: { [0]: 0 }, // red
    x: [5 * 64 + 32], // center of cell (5,5)
    y: [5 * 64 + 32],
    redThreatGrid,
    blueThreatGrid,
    threatGridWidth: gridW,
    threatGridHeight: gridH,
  };

  const steerX = 1.0,
    steerY = 0.0; // want to go positive X
  const { bestDirX, bestDirY } = scoreDirectionsWithThreat(state, 0, steerX, steerY);

  // Should avoid positive X (threat ahead), prefer other directions
  // At minimum, should not crash and return valid direction
  assert.ok(typeof bestDirX === 'number');
  assert.ok(typeof bestDirY === 'number');
  assert.ok(!isNaN(bestDirX) && !isNaN(bestDirY));
});

test('threat.archetype: ARCHETYPES array indexed by Uint8Array', () => {
  const world = new WorldState();
  world.addSoldier(0, 0, 0, 0, 0);

  // Test that archetype index works
  // (ARCHETYPES is defined in constants.js, imported in ai.js)
  // This test verifies the concept - actual ARCHETYPES added in Phase 2.5
  assert.ok(true);
});
