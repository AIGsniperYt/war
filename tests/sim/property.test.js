import test from 'node:test';
import assert from 'node:assert/strict';
import { WorldState } from '../../src/sim/state.js';
import { Simulation } from '../../src/sim/sim.js';
import { TEAM_RED, TEAM_BLUE } from '../../src/sim/constants.js';
import {
  assertFinite,
  assertDeterministic,
  createTestWorld,
  runTicks,
  snapshot,
  assertSnapshotEqual,
} from '../helpers.js';

test('property: simulation state remains finite after many ticks', () => {
  const world = createTestWorld({ redCount: 20, blueCount: 20 });
  const sim = runTicks(world, 600); // 10 seconds

  assertFinite(world);
});

test('property: deterministic reproduction across multiple runs', () => {
  function createScenario() {
    const world = new WorldState();
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        world.addSoldier(-60 + c * 14, -30 + r * 14, TEAM_RED, 0);
        world.addSoldier(60 - c * 14, -30 + r * 14, TEAM_BLUE, Math.PI);
      }
    }
    return world;
  }

  const world1 = createScenario();
  const world2 = createScenario();

  const sim1 = runTicks(world1, 600);
  const sim2 = runTicks(world2, 600);

  assertDeterministic(world1, world2);
});

test('property: snapshot is identical for same scenario', () => {
  function createScenario() {
    const world = new WorldState();
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        world.addSoldier(-60 + c * 14, -30 + r * 14, TEAM_RED, 0);
        world.addSoldier(60 - c * 14, -30 + r * 14, TEAM_BLUE, Math.PI);
      }
    }
    return world;
  }

  const world1 = createScenario();
  const world2 = createScenario();

  const sim1 = runTicks(world1, 600);
  const sim2 = runTicks(world2, 600);

  const snap1 = snapshot(world1);
  const snap2 = snapshot(world2);

  assertSnapshotEqual(snap1, snap2);
});

test('property: soldier positions stay within reasonable bounds', () => {
  const world = createTestWorld({ redCount: 50, blueCount: 50 });
  const sim = runTicks(world, 1200); // 20 seconds

  for (let i = 0; i < world.count; i++) {
    if (!world.alive[i]) {
      continue;
    }
    // Soldiers shouldn't wander infinitely far
    assert.ok(Math.abs(world.x[i]) < 10000, `Soldier ${i} x out of bounds: ${world.x[i]}`);
    assert.ok(Math.abs(world.y[i]) < 10000, `Soldier ${i} y out of bounds: ${world.y[i]}`);
  }
});

test('property: HP and stamina stay within valid ranges', () => {
  const world = createTestWorld({ redCount: 10, blueCount: 10 });
  const sim = runTicks(world, 600);

  for (let i = 0; i < world.count; i++) {
    const cfg = world.configOf(i);
    assert.ok(world.hp[i] >= 0, `Soldier ${i} HP negative: ${world.hp[i]}`);
    assert.ok(world.hp[i] <= cfg.hp, `Soldier ${i} HP exceeds max: ${world.hp[i]} > ${cfg.hp}`);
    assert.ok(world.stamina[i] >= 0, `Soldier ${i} stamina negative: ${world.stamina[i]}`);
    assert.ok(
      world.stamina[i] <= cfg.stamina,
      `Soldier ${i} stamina exceeds max: ${world.stamina[i]} > ${cfg.stamina}`
    );
  }
});

test('property: alive soldiers have valid team', () => {
  const world = createTestWorld({ redCount: 20, blueCount: 20 });
  const sim = runTicks(world, 600);

  for (let i = 0; i < world.count; i++) {
    if (world.alive[i]) {
      assert.ok(
        world.team[i] === TEAM_RED || world.team[i] === TEAM_BLUE,
        `Invalid team: ${world.team[i]}`
      );
    }
  }
});

test('property: dead soldiers stay dead', () => {
  const world = createTestWorld({ redCount: 10, blueCount: 10 });
  const sim = runTicks(world, 600);

  // Track who dies
  const deadAt = new Map();
  for (let tick = 0; tick < 600; tick++) {
    for (let i = 0; i < world.count; i++) {
      if (!world.alive[i] && !deadAt.has(i)) {
        deadAt.set(i, tick);
      }
    }
    sim.step(1 / 60);
  }

  // Verify they stay dead
  for (const [id, tick] of deadAt) {
    assert.equal(world.alive[id], 0, `Soldier ${id} revived after death at tick ${tick}`);
  }
});

test('property: winner is determined correctly', () => {
  const world = createTestWorld({ redCount: 10, blueCount: 1 });
  const sim = runTicks(world, 1200);

  const stats = world.stats();
  // Red should win (or draw if both wiped out)
  assert.ok(stats.winner === TEAM_RED || stats.winner === -1, `Unexpected winner: ${stats.winner}`);
});

test('property: kill counts match dead soldiers', () => {
  const world = createTestWorld({ redCount: 10, blueCount: 10 });
  const sim = runTicks(world, 600);

  const stats = world.stats();
  let redDead = 0,
    blueDead = 0;
  for (let i = 0; i < world.count; i++) {
    if (!world.alive[i]) {
      if (world.team[i] === TEAM_RED) {
        redDead++;
      } else {
        blueDead++;
      }
    }
  }

  // Kills by red = blue dead, kills by blue = red dead
  assert.equal(stats.redKills, blueDead);
  assert.equal(stats.blueKills, redDead);
});

test('property: action phase transitions are valid', () => {
  const world = createTestWorld({ redCount: 5, blueCount: 5 });
  const sim = runTicks(world, 300);

  for (let i = 0; i < world.count; i++) {
    if (!world.alive[i]) {
      continue;
    }
    const phase = world.actionPhase[i];
    // Valid phases: 0=idle, 1=windup, 2=active, 3=recovery
    assert.ok(phase >= 0 && phase <= 3, `Invalid action phase: ${phase}`);

    if (phase === 0) {
      assert.equal(world.actionId[i], 0, `Idle soldier has action: ${world.actionId[i]}`);
    }
  }
});

test('property: target IDs are valid or -1', () => {
  const world = createTestWorld({ redCount: 20, blueCount: 20 });
  const sim = runTicks(world, 300);

  for (let i = 0; i < world.count; i++) {
    if (!world.alive[i]) {
      continue;
    }
    const targetId = world.targetId[i];
    if (targetId >= 0) {
      assert.ok(targetId < world.count, `Target ID out of range: ${targetId}`);
      assert.ok(world.alive[targetId], `Target ${targetId} is dead`);
      assert.notEqual(world.team[targetId], world.team[i], `Target is same team`);
    }
  }
});
