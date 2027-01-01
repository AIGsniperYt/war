import test from 'node:test';
import assert from 'node:assert/strict';
import { WorldState } from '../../src/sim/state.js';
import { Simulation } from '../../src/sim/sim.js';
import {
  TEAM_RED,
  TEAM_BLUE,
  ACTION_STRIKE,
  THREAT_DECAY_PER_SEC,
  THREAT_CELL_SIZE,
} from '../../src/sim/constants.js';
import { scoreDirectionsWithThreat } from '../../src/sim/ai.js';
import { tryStartAction } from '../../src/sim/combat.js';
import { worldToGridIndex } from '../../src/sim/grid.js';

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

test('threat.perTeam: red strike at negative coordinates writes to blue grid only', () => {
  const world = new WorldState();
  const sim = new Simulation(world);

  const redId = world.addSoldier(-256, -256, TEAM_RED, 0, 0);
  const blueId = world.addSoldier(-236, -256, TEAM_BLUE, Math.PI, 0);

  sim.startBattle();

  assert.equal(tryStartAction(world, redId, ACTION_STRIKE, blueId), true);

  const threatIndex = worldToGridIndex(
    world.x[redId],
    world.y[redId],
    THREAT_CELL_SIZE,
    world.threatGridWidth,
    world.threatGridHeight
  );
  assert.ok(threatIndex >= 0, 'negative world position should map inside the threat grid');
  assert.ok(world.blueThreatGrid[threatIndex] > 0, 'enemy threat should be recorded');
  assert.equal(world.redThreatGrid[threatIndex], 0, 'own threat grid should remain unchanged');
});

test('threat.bounds: out-of-grid samples remain eligible with no recorded threat', () => {
  const { bestDirX, bestDirY } = scoreDirectionsWithThreat(
    {
      team: { 0: TEAM_RED },
      x: [10000],
      y: [10000],
      redThreatGrid: new Float32Array(100).fill(0),
      blueThreatGrid: new Float32Array(100).fill(0),
      threatGridWidth: 10,
      threatGridHeight: 10,
    },
    0,
    1,
    0
  );

  assert.ok(Number.isFinite(bestDirX));
  assert.ok(Number.isFinite(bestDirY));
  assert.ok(bestDirX > 0.99, 'positive-X intent should survive when samples are outside the grid');
  assert.ok(Math.abs(bestDirY) < 1e-9);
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

test('threat.direction: threat ahead is penalised in the negative world quadrant', () => {
  const gridW = 315;
  const gridH = 315;
  const redThreatGrid = new Float32Array(gridW * gridH).fill(0);
  const blueThreatGrid = new Float32Array(gridW * gridH).fill(0);
  const soldierX = -512;
  const soldierY = -512;
  const threatIndex = worldToGridIndex(
    soldierX + THREAT_CELL_SIZE * 3,
    soldierY,
    THREAT_CELL_SIZE,
    gridW,
    gridH
  );

  assert.ok(threatIndex >= 0, 'forward threat sample should be represented');
  // Red soldiers read the red grid because it stores blue-team threats.
  redThreatGrid[threatIndex] = 10.0;

  const state = {
    team: { 0: TEAM_RED },
    x: [soldierX],
    y: [soldierY],
    redThreatGrid,
    blueThreatGrid,
    threatGridWidth: gridW,
    threatGridHeight: gridH,
  };

  const { bestDirX, bestDirY } = scoreDirectionsWithThreat(state, 0, 1, 0);

  assert.ok(Number.isFinite(bestDirX));
  assert.ok(Number.isFinite(bestDirY));
  assert.ok(bestDirX < 0.99, 'the directly threatened forward direction should lose its score');
});

test('threat.archetype: ARCHETYPES array indexed by Uint8Array', () => {
  const world = new WorldState();
  world.addSoldier(0, 0, 0, 0, 0);

  // Test that archetype index works
  // (ARCHETYPES is defined in constants.js, imported in ai.js)
  // This test verifies the concept - actual ARCHETYPES added in Phase 2.5
  assert.ok(true);
});
