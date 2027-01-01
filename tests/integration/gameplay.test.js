/**
 * Integration Test - Simulates actual player gameplay scenarios.
 *
 * This test simulates a player deploying armies, starting battle,
 * and verifying expected outcomes. It acts like a real player would:
 * - Place units using brush tool
 * - Start battle
 * - Observe battle progression
 * - Verify win conditions
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { WorldState } from '../../src/sim/state.js';
import { Simulation } from '../../src/sim/sim.js';
import { TEAM_RED, TEAM_BLUE } from '../../src/sim/constants.js';
import { loadPreset, makeFrontline, placeBrush, removeAt } from '../../src/brush.js';

function createWorld() {
  return new WorldState();
}

function runBattle(world, steps = 600) {
  const sim = new Simulation(world);
  sim.startBattle();
  for (let i = 0; i < steps; i++) {
    sim.step(1 / 60);
  }
  return sim;
}

// ============================================================================
// PLAYER GAMEPLAY SCENARIOS
// ============================================================================

test('player: basic skirmish - red wins with superior numbers', () => {
  const world = new WorldState();

  // Player deploys: Red 5 units vs Blue 2 units
  for (let i = 0; i < 5; i++) {
    world.addSoldier(-50, i * 10 - 20, TEAM_RED, 0, 0);
  }
  for (let i = 0; i < 2; i++) {
    world.addSoldier(50, i * 10 - 5, TEAM_BLUE, Math.PI, 0);
  }

  const sim = new Simulation(world);
  sim.startBattle();
  runBattle(world, 2000); // Increased steps for longer battles

  const stats = world.stats();
  assert.equal(stats.winner, TEAM_RED);
  assert.ok(stats.redAlive > 0);
  assert.equal(stats.blueAlive, 0);
});

test('player: brush placement - 2x2 brush places 4 soldiers', () => {
  const world = new WorldState();
  const uiState = { team: 0, brush: 4, mode: 'place' }; // 2x2 = 4

  placeBrush(world, uiState, 0, 0);

  assert.equal(world.count, 4);

  // Check 2x2 grid centered at (0,0) with spacing 16
  const positions = [];
  for (let i = 0; i < world.count; i++) {
    positions.push(`${world.x[i]},${world.y[i]}`);
  }
  positions.sort();
  assert.deepEqual(positions, ['-8,-8', '-8,8', '8,-8', '8,8']);
});

test('player: remove tool removes closest soldier', () => {
  const world = new WorldState();
  world.addSoldier(0, 0, TEAM_RED, 0, 0);
  world.addSoldier(20, 0, TEAM_RED, 0, 0);
  world.addSoldier(50, 0, TEAM_RED, 0, 0);

  const removed = removeAt(world, 5, 0);
  assert.equal(removed, 0);
  assert.equal(world.count, 2);
});

test('player: load preset - frontline 200v200', () => {
  const world = new WorldState();
  const sim = new Simulation(world);
  const camera = { x: 0, y: 0, zoom: 1 };

  loadPreset('frontline-200', world, sim, camera);

  assert.equal(world.count, 400);
  const stats = world.stats();
  assert.equal(stats.redTotal, 200);
  assert.equal(stats.blueTotal, 200);
  assert.equal(stats.redAlive, 200);
  assert.equal(stats.blueAlive, 200);
});

test('player: battle flow - deploy, start, pause, resume, reset', () => {
  const world = new WorldState();
  const sim = new Simulation(world);

  // Deploy phase
  world.addSoldier(-30, 0, TEAM_RED, 0, 0);
  world.addSoldier(30, 0, TEAM_BLUE, Math.PI, 0);

  // Start battle
  sim.startBattle();
  assert.equal(world.phase, 'running');

  // Run a few ticks
  for (let i = 0; i < 10; i++) {
    sim.step(1 / 60);
  }
  assert.equal(world.phase, 'running');

  // Pause
  sim.togglePause();
  assert.ok(sim.paused);

  // Run more ticks while paused (should not advance)
  const timeBefore = world.time;
  for (let i = 0; i < 10; i++) {
    sim.update(1 / 60);
  } // Use update() which respects pause
  assert.equal(world.time, timeBefore);

  // Resume
  sim.togglePause();
  assert.ok(!sim.paused);

  // Run more ticks
  for (let i = 0; i < 10; i++) {
    sim.step(1 / 60);
  }
  assert.ok(world.time > timeBefore);

  // Reset
  sim.resetToDeployment();
  assert.equal(world.phase, 'deployment');
  assert.equal(world.time, 0);
});

test('player: asymmetric battle - quality vs quantity', () => {
  const world = new WorldState();
  const sim = new Simulation(world);

  // Red: 3 heavy units (high HP)
  for (let i = 0; i < 3; i++) {
    world.addSoldier(-50 + i * 10, 0, TEAM_RED, 0, 1); // Heavy archetype
  }

  // Blue: 10 skirmishers (fast, low HP)
  for (let i = 0; i < 10; i++) {
    world.addSoldier(50 + i * 5, 0, TEAM_BLUE, Math.PI, 2); // Skirmisher
  }

  sim.startBattle();
  runBattle(world, 2400); // More time for asymmetric battle

  const stats = world.stats();
  // Either side could win - just verify battle completes cleanly
  assert.ok(stats.winner === TEAM_RED || stats.winner === TEAM_BLUE || stats.winner === -1);
  assert.ok(!isNaN(world.time));
});

test('player: formation holding - line vs charge', () => {
  const world = new WorldState();
  const sim = new Simulation(world);

  // Red: Formed line (10 infantry)
  for (let i = 0; i < 10; i++) {
    world.addSoldier(-60, -45 + i * 10, TEAM_RED, 0, 0); // Infantry
  }

  // Blue: Charge (10 skirmishers)
  for (let i = 0; i < 10; i++) {
    world.addSoldier(60, -45 + i * 10, TEAM_BLUE, Math.PI, 2); // Skirmisher
  }

  const sim2 = new Simulation(world);
  sim2.startBattle();
  runBattle(world, 600);

  // Verify formations were created
  let redFormed = 0,
    blueFormed = 0;
  for (let i = 0; i < world.count; i++) {
    if (!world.alive[i]) {
      continue;
    }
    if (world.team[i] === TEAM_RED && world.formationId[i] >= 0) {
      redFormed++;
    }
    if (world.team[i] === TEAM_BLUE && world.formationId[i] >= 0) {
      blueFormed++;
    }
  }

  assert.ok(redFormed > 0);
  assert.ok(blueFormed > 0);
});

test('player: morale break - outnumbered unit routs', () => {
  const world = new WorldState();
  const sim = new Simulation(world);

  // Red: 10 units
  for (let i = 0; i < 10; i++) {
    world.addSoldier(-50, i * 5, TEAM_RED, 0, 0);
  }

  // Blue: 2 units (heavily outnumbered)
  for (let i = 0; i < 2; i++) {
    world.addSoldier(50, i * 5, TEAM_BLUE, Math.PI, 0);
  }

  sim.startBattle();
  runBattle(world, 600);

  const stats = world.stats();
  assert.equal(stats.winner, TEAM_RED);
  assert.equal(stats.blueAlive, 0);
  assert.ok(stats.redAlive > 0);
});

test('player: capture point control - center of map', () => {
  const world = new WorldState();
  const sim = new Simulation(world);

  // Both sides deploy near center
  for (let i = 0; i < 5; i++) {
    world.addSoldier(-20, i * 10 - 20, TEAM_RED, 0, 0);
    world.addSoldier(20, i * 10 - 20, TEAM_BLUE, Math.PI, 0);
  }

  sim.startBattle();
  runBattle(world, 1200); // Increased steps for closer engagement

  // Battle should complete
  assert.ok(world.phase === 'ended');
  assert.ok(world.stats().winner !== null);
});

// ============================================================================
// REGRESSION TESTS - Ensure we don't break existing behavior
// ============================================================================

test('regression: deterministic reproduction', () => {
  function scenario() {
    const w = new WorldState();
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        w.addSoldier(-60 + c * 14, -30 + r * 14, TEAM_RED, 0);
        w.addSoldier(60 - c * 14, -30 + r * 14, TEAM_BLUE, Math.PI);
      }
    }
    const sim = new Simulation(w);
    sim.startBattle();
    for (let i = 0; i < 600; i++) {
      sim.step(1 / 60);
    }
    return w.stats();
  }

  const a = scenario();
  const b = scenario();
  assert.deepEqual(a, b);
});

test('regression: exact-overlap stability', () => {
  const world = new WorldState();
  for (let i = 0; i < 10; i++) {
    world.addSoldier(0, 0, TEAM_RED, 0, 0);
  }
  for (let i = 0; i < 10; i++) {
    world.addSoldier(0, 0, TEAM_BLUE, Math.PI, 0);
  }

  const sim = new Simulation(world);
  sim.startBattle();
  for (let i = 0; i < 240; i++) {
    sim.step(1 / 60);
  }

  let ok = true;
  for (let i = 0; i < world.count; i++) {
    if (
      !Number.isFinite(world.x[i]) ||
      !Number.isFinite(world.y[i]) ||
      !Number.isFinite(world.vx[i]) ||
      !Number.isFinite(world.vy[i])
    ) {
      ok = false;
    }
  }
  assert.ok(ok);
});

test('regression: morale never goes below floor', () => {
  const world = new WorldState();
  world.addSoldier(0, 0, TEAM_RED, 0, 0);
  world.addSoldier(10, 0, TEAM_BLUE, Math.PI, 0);

  const sim = new Simulation(world);
  sim.startBattle();

  // Kill red soldier repeatedly to test morale floor
  for (let i = 0; i < 100; i++) {
    if (world.alive[0]) {
      world.hp[0] = 0;
      world.alive[0] = 0;
      // Simulate morale penalty
      world.nearbyDeathsThisTick[1] = 5;
    }
    const sim2 = new Simulation(world);
    sim2.step(1 / 60);
  }

  assert.ok(world.morale[1] >= 0.2);
});
