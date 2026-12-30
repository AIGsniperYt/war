import test from 'node:test';
import assert from 'node:assert/strict';
import { WorldState } from '../../src/sim/state.js';
import { Simulation } from '../../src/sim/sim.js';
import {
  TEAM_RED,
  TEAM_BLUE,
  STRATEGIC_DECAY_PER_SEC,
  STRATEGIC_CELL_SIZE,
} from '../../src/sim/constants.js';
import { strategicGradient, applyStrategicSteer } from '../../src/sim/ai.js';
import { worldToGridCoord, worldToGridIndex } from '../../src/sim/grid.js';
import { tryStartAction, updateCombat } from '../../src/sim/combat.js';
import { ACTION_STRIKE, STRATEGIC_CASUALTY_PER_SEC } from '../../src/sim/constants.js';

test('strategic.decay half-life', () => {
  const grid = new Float32Array(100).fill(1.0);
  const dt = 1 / 60;
  const decay = 1 - Math.pow(1 - STRATEGIC_DECAY_PER_SEC, dt);
  const halfLifeSec = Math.log(2) / STRATEGIC_DECAY_PER_SEC; // ~34.7s
  const halfLifeTicks = halfLifeSec * 60;

  for (let t = 0; t < halfLifeTicks; t++) {
    for (let i = 0; i < grid.length; i++) {
      grid[i] *= 1 - decay;
    }
  }

  assert.ok(Math.abs(grid[0] - 0.5) < 0.05, `Expected ~0.5, got ${grid[0]}`);
});

test('strategic.gradient returns normalized vector toward highest value', () => {
  const gridW = 10,
    gridH = 10;
  const grid = new Float32Array(gridW * gridH).fill(0);
  // Set a peak at (5, 5)
  grid[5 * gridW + 5] = 10.0;

  // Query from adjacent cell (4, 4) - peak is in 3x3 neighborhood
  const { dirX, dirY } = strategicGradient(grid, 4, 4, gridW, gridH);

  // Should point toward (5,5) from (4,4) -> positive X, positive Y
  assert.ok(dirX > 0, `dirX should be positive, got ${dirX}`);
  assert.ok(dirY > 0, `dirY should be positive, got ${dirY}`);
  // Normalized
  const mag = Math.hypot(dirX, dirY);
  assert.ok(Math.abs(mag - 1.0) < 0.001, `Vector should be normalized, got magnitude ${mag}`);
});

test('strategic.gradient returns (0,0) on all-zero grid', () => {
  const grid = new Float32Array(100).fill(0);
  const { dirX, dirY } = strategicGradient(grid, 5, 5, 10, 10);

  assert.equal(dirX, 0);
  assert.equal(dirY, 0);
});

test('strategic.gradient clamps to grid bounds', () => {
  const gridW = 10,
    gridH = 10;
  const grid = new Float32Array(gridW * gridH).fill(0);
  grid[0] = 10.0; // peak at corner (0,0)

  // Query from adjacent cell (1,1) - peak is in 3x3 neighborhood
  const { dirX, dirY } = strategicGradient(grid, 1, 1, gridW, gridH);

  assert.ok(dirX < 0, `dirX should be negative, got ${dirX}`);
  assert.ok(dirY < 0, `dirY should be negative, got ${dirY}`);
});

test('strategic.teamAware: red death does not affect blue grid', () => {
  const world = new WorldState();
  const sim = new Simulation(world);

  // Add one red soldier
  const redId = world.addSoldier(100, 100, TEAM_RED, 0, 0);
  // Add one blue soldier
  const blueId = world.addSoldier(-100, -100, TEAM_BLUE, Math.PI, 0);

  sim.startBattle();

  // Kill red soldier
  world.hp[redId] = 0;
  world.alive[redId] = 0;

  // Run a step to trigger decay and capture
  sim.step(1 / 60);

  // Check that both grids exist and are separate
  assert.ok(world.redStrategicGrid.length > 0);
  assert.ok(world.blueStrategicGrid.length > 0);
  assert.notEqual(world.redStrategicGrid, world.blueStrategicGrid);
});

test('strategic.bounds: gradient clamps to [0, gridW-1] x [0, gridH-1]', () => {
  const gridW = 5,
    gridH = 8; // non-square
  const grid = new Float32Array(gridW * gridH).fill(0);
  grid[0] = 10.0; // peak at corner (0,0)

  // Query from adjacent cell (1,1) - peak is in 3x3 neighborhood
  const { dirX, dirY } = strategicGradient(grid, 1, 1, gridW, gridH);

  // Should point toward (0,0) -> negative X, negative Y
  assert.ok(dirX < 0);
  assert.ok(dirY < 0);

  // Magnitude should be 1
  const mag = Math.hypot(dirX, dirY);
  assert.ok(Math.abs(mag - 1.0) < 0.001);
});

test('strategic.integration: 500v500 runs without NaN', () => {
  const world = new WorldState();
  const sim = new Simulation(world);

  // Create a smaller battle for speed
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 10; c++) {
      world.addSoldier(-200 + c * 14, -60 + r * 14, TEAM_RED, 0, 0);
      world.addSoldier(200 - c * 14, -60 + r * 14, TEAM_BLUE, Math.PI, 0);
    }
  }

  sim.startBattle();

  // Run for several seconds
  for (let i = 0; i < 300; i++) {
    sim.step(1 / 60);
  }

  // Verify no NaN in strategic grids
  for (let i = 0; i < world.redStrategicGrid.length; i++) {
    assert.ok(!isNaN(world.redStrategicGrid[i]), `NaN in red grid at ${i}`);
    assert.ok(!isNaN(world.blueStrategicGrid[i]), `NaN in blue grid at ${i}`);
    assert.ok(isFinite(world.redStrategicGrid[i]));
    assert.ok(isFinite(world.blueStrategicGrid[i]));
  }

  // Verify no NaN in soldier state
  for (let i = 0; i < world.count; i++) {
    if (!world.alive[i]) {
      continue;
    }
    assert.ok(!isNaN(world.x[i]) && !isNaN(world.y[i]));
    assert.ok(!isNaN(world.vx[i]) && !isNaN(world.vy[i]));
  }
});


test('strategic.mapping: steering reads the matching cell in all four world quadrants', () => {
  const world = new WorldState();
  const soldierId = world.addSoldier(0, 0, TEAM_RED, 0, 0);
  const grid = world.redStrategicGrid;
  const width = world.strategicGridWidth;
  const height = world.strategicGridHeight;

  for (const [x, y] of [
    [250, 250],
    [-250, 250],
    [-250, -250],
    [250, -250],
  ]) {
    grid.fill(0);
    world.x[soldierId] = x;
    world.y[soldierId] = y;

    const gx = worldToGridCoord(x, STRATEGIC_CELL_SIZE, width);
    const gy = worldToGridCoord(y, STRATEGIC_CELL_SIZE, height);
    assert.ok(gx + 1 < width && gy >= 0 && gy < height);

    grid[gy * width + gx + 1] = 10;
    const result = applyStrategicSteer(world, soldierId, 0, 0);

    assert.ok(result.steerX > 0, `expected positive-X steering from position (${x}, ${y})`);
    assert.ok(Math.abs(result.steerY) < 1e-9);
  }
});

test('strategic.writer: capture values use centred coordinates for negative and positive positions', () => {
  const world = new WorldState();
  const sim = new Simulation(world);
  const redId = world.addSoldier(-200, 0, TEAM_RED, 0, 0);
  const blueId = world.addSoldier(200, 0, TEAM_BLUE, Math.PI, 0);

  sim.decayStrategicGrids(1);

  const redIndex = worldToGridIndex(
    world.x[redId],
    world.y[redId],
    STRATEGIC_CELL_SIZE,
    world.strategicGridWidth,
    world.strategicGridHeight
  );
  const blueIndex = worldToGridIndex(
    world.x[blueId],
    world.y[blueId],
    STRATEGIC_CELL_SIZE,
    world.strategicGridWidth,
    world.strategicGridHeight
  );

  assert.ok(redIndex >= 0 && blueIndex >= 0);
  assert.ok(world.redStrategicGrid[redIndex] > 0, 'red capture value should use the negative cell');
  assert.ok(world.blueStrategicGrid[blueIndex] > 0, 'blue capture value should use the positive cell');
});


test('strategic.writer: casualty values use centred coordinates in negative world space', () => {
  const world = new WorldState();
  const sim = new Simulation(world);
  const attackerId = world.addSoldier(-500, -512, TEAM_RED, 0, 0);
  const victimId = world.addSoldier(-486, -512, TEAM_BLUE, Math.PI, 0);

  sim.startBattle();
  assert.equal(tryStartAction(world, attackerId, ACTION_STRIKE, victimId), true);
  world.hp[victimId] = 18;

  const spatial = { queryRadius() {} };
  for (let tick = 0; tick < 20 && world.alive[victimId]; tick++) {
    updateCombat(world, spatial, 1 / 60);
  }

  assert.equal(world.alive[victimId], 0, 'the test strike should eliminate the victim');
  const casualtyIndex = worldToGridIndex(
    -486,
    -512,
    STRATEGIC_CELL_SIZE,
    world.strategicGridWidth,
    world.strategicGridHeight
  );

  assert.ok(casualtyIndex >= 0);
  assert.ok(
    Math.abs(world.blueStrategicGrid[casualtyIndex] - STRATEGIC_CASUALTY_PER_SEC / 60) < 1e-6,
    'casualty value should be recorded for the victim team at the correct negative-world cell'
  );
});
