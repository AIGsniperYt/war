import test from 'node:test';
import assert from 'node:assert/strict';
import { WorldState } from '../../src/sim/state.js';
import { Simulation } from '../../src/sim/sim.js';
import { TEAM_RED, TEAM_BLUE, STRATEGIC_CELL_SIZE } from '../../src/sim/constants.js';
import { worldToGridCoord } from '../../src/sim/grid.js';

test('movement.fallback: isolated soldiers progress toward the central objective', () => {
  const world = new WorldState();
  const redId = world.addSoldier(-1000, 0, TEAM_RED, 0, 0);
  const blueId = world.addSoldier(1000, 0, TEAM_BLUE, Math.PI, 0);
  const sim = new Simulation(world);

  sim.startBattle();
  for (let step = 0; step < 120; step++) {
    sim.step(1 / 60);
  }

  assert.equal(world.targetId[redId], -1);
  assert.equal(world.targetId[blueId], -1);
  assert.ok(world.x[redId] > -990, 'isolated red soldier should move toward the centre');
  assert.ok(world.x[blueId] < 990, 'isolated blue soldier should move toward the centre');
  assert.ok(Number.isFinite(world.x[redId]) && Number.isFinite(world.x[blueId]));
});

test('movement.fallback: soldiers at the central objective do not drift on a zero vector', () => {
  const world = new WorldState();
  const redId = world.addSoldier(0, 0, TEAM_RED, 0, 0);
  const blueId = world.addSoldier(1000, 0, TEAM_BLUE, Math.PI, 0);
  const sim = new Simulation(world);

  sim.startBattle();
  for (let step = 0; step < 5; step++) {
    sim.step(1 / 60);
  }

  assert.equal(world.moveX[redId], 0);
  assert.equal(world.moveY[redId], 0);
  assert.ok(Math.abs(world.x[redId]) < 1e-6);
  assert.ok(Math.abs(world.y[redId]) < 1e-6);
  assert.equal(world.targetId[redId], -1);
  assert.equal(world.targetId[blueId], -1);
});

test('movement.fallback: an approaching soldier settles inside the objective radius', () => {
  const world = new WorldState();
  const redId = world.addSoldier(-52, 0, TEAM_RED, 0, 0);
  world.addSoldier(2000, 1000, TEAM_BLUE, Math.PI, 0);
  const sim = new Simulation(world);

  sim.startBattle();
  // Give the isolated soldier real incoming momentum just outside the radius.
  world.vx[redId] = 42;
  for (let step = 0; step < 180; step++) {
    sim.step(1 / 60);
  }

  assert.equal(world.targetId[redId], -1);
  assert.equal(world.moveX[redId], 0);
  assert.equal(world.moveY[redId], 0);
  assert.ok(
    Math.hypot(world.x[redId], world.y[redId]) < 50,
    'soldier should settle within the objective arrival radius'
  );
  assert.ok(Math.abs(world.vx[redId]) < 0.5, 'residual momentum should decay after arrival');
});

test('movement.fallback: nearby enemy avoidance remains active', () => {
  const world = new WorldState();
  // Each soldier faces away from the other, so neither acquires a target.
  const redId = world.addSoldier(300, 0, TEAM_RED, 0, 0);
  const blueId = world.addSoldier(298.5, 0, TEAM_BLUE, Math.PI, 0);
  const sim = new Simulation(world);

  sim.startBattle();
  world.reactionTimer[redId] = 10;
  world.reactionTimer[blueId] = 10;
  sim.step(1 / 60);

  assert.equal(world.targetId[redId], -1);
  assert.equal(world.targetId[blueId], -1);
  assert.ok(world.moveX[redId] > 0, 'red should steer away from the nearby blue soldier');
  assert.ok(world.moveX[blueId] < 0, 'blue should steer away from the nearby red soldier');
  assert.ok(world.x[redId] > 300);
  assert.ok(world.x[blueId] < 298.5);
});

test('movement.fallback: close-range avoidance works inside the arrival radius', () => {
  const world = new WorldState();
  const redId = world.addSoldier(20, 0, TEAM_RED, 0, 0);
  const blueId = world.addSoldier(18.5, 0, TEAM_BLUE, Math.PI, 0);
  const sim = new Simulation(world);

  sim.startBattle();
  world.reactionTimer[redId] = 10;
  world.reactionTimer[blueId] = 10;
  sim.step(1 / 60);

  assert.equal(world.targetId[redId], -1);
  assert.equal(world.targetId[blueId], -1);
  assert.ok(world.moveX[redId] > 0, 'red should be able to avoid blue near the objective');
  assert.ok(world.moveX[blueId] < 0, 'blue should be able to avoid red near the objective');
});

test('movement.fallback: a populated strategic gradient remains authoritative', () => {
  const world = new WorldState();
  const redId = world.addSoldier(-250, 0, TEAM_RED, Math.PI, 0);
  world.addSoldier(1000, 500, TEAM_BLUE, Math.PI, 0);
  const sim = new Simulation(world);

  sim.startBattle();

  const gx = worldToGridCoord(world.x[redId], STRATEGIC_CELL_SIZE, world.strategicGridWidth);
  const gy = worldToGridCoord(world.y[redId], STRATEGIC_CELL_SIZE, world.strategicGridHeight);
  // Create a strategic objective one cell further west, away from the centre.
  world.redStrategicGrid[gy * world.strategicGridWidth + gx - 1] = 10;

  sim.step(1 / 60);

  assert.equal(world.targetId[redId], -1);
  assert.ok(world.moveX[redId] < 0, 'soldier should follow the strategic grid gradient');
  assert.ok(world.x[redId] < -250);
});
