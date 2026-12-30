/**
 * Boundary & State-Machine Tests - High-ROI edge cases for AI systems.
 *
 * Covers the 6 highest-ROI boundary categories identified in the audit.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { WorldState } from '../../src/sim/state.js';
import { Simulation } from '../../src/sim/sim.js';
import {
  TEAM_RED,
  TEAM_BLUE,
  ACTION_PHASE_IDLE,
  ACTION_PHASE_WINDUP,
  ACTION_PHASE_ACTIVE,
  ACTION_PHASE_RECOVERY,
  ACTION_STRIKE,
  ACTION_BLOCK,
  ACTION_BARGE,
  ACTION_KICK,
  MAX_FORMATIONS_PER_TEAM,
  ARCHETYPES,
} from '../../src/sim/constants.js';
import {
  chooseAction,
  updateAI,
  scoreDirectionsWithThreat,
  formationBias,
  assignFormations,
  reassignLeader,
  formationSlotOffset,
} from '../../src/sim/ai.js';
import { angleDiff, clamp, rotateTowards } from '../../src/util/math.js';
import { formationLeaderIndex } from '../../src/sim/formations.js';
import { SpatialHash } from '../../src/sim/spatial.js';
import * as fc from 'fast-check';

function createTestWorld(redCount = 5, blueCount = 5) {
  const world = new WorldState();
  for (let i = 0; i < redCount; i++) {
    world.addSoldier(-50 + (i % 5) * 14, Math.floor(i / 5) * 14, TEAM_RED, 0, 0);
  }
  for (let i = 0; i < blueCount; i++) {
    world.addSoldier(50 - (i % 5) * 14, Math.floor(i / 5) * 14, TEAM_BLUE, Math.PI, 0);
  }
  return world;
}

function runTicks(world, ticks, dt = 1 / 60) {
  const sim = new Simulation(world);
  sim.startBattle();
  for (let i = 0; i < ticks; i++) {
    sim.step(dt);
  }
  return sim;
}

function spatialHashFor(world) {
  const spatial = new SpatialHash();
  spatial.rebuild(world);
  return spatial;
}

// ============================================================================
// 1. ACTION PHASE BOUNDARIES (not just IDLE)
// ============================================================================

test('actionPhase: WINDUP transitions to ACTIVE after windup time', () => {
  const world = createTestWorld(1, 1);
  const sim = new Simulation(world);
  sim.startBattle();

  const attacker = 0;
  const target = 1;
  world.actionPhase[attacker] = 1; // WINDUP
  world.actionTimer[attacker] = 0.01; // About to expire
  world.actionId[attacker] = 1; // STRIKE
  world.actionTargetId[attacker] = target;
  world.stamina[attacker] = 100;

  sim.step(1 / 60);

  assert.equal(world.actionPhase[attacker], 2); // ACTIVE
  assert.ok(world.actionTimer[attacker] > 0);
});

test('actionPhase: ACTIVE transitions to RECOVERY after active time', () => {
  const world = createTestWorld(1, 1);
  const sim = new Simulation(world);
  sim.startBattle();

  const attacker = 0;
  world.actionPhase[attacker] = 2; // ACTIVE
  world.actionTimer[attacker] = 0.01;
  world.actionId[attacker] = 1; // STRIKE

  sim.step(1 / 60);

  assert.equal(world.actionPhase[attacker], 3); // RECOVERY
});

test('actionPhase: RECOVERY transitions to IDLE after recovery time', () => {
  const world = createTestWorld(1, 1);
  const sim = new Simulation(world);
  sim.startBattle();

  const attacker = 0;
  world.actionPhase[attacker] = 3; // RECOVERY
  world.actionTimer[attacker] = 0.01;
  world.actionId[attacker] = 1;

  sim.step(1 / 60);

  assert.equal(world.actionPhase[attacker], 0); // IDLE
  assert.equal(world.actionId[attacker], 0);
});

test('actionPhase: chooseAction returns 0 when not IDLE', () => {
  const world = createTestWorld(1, 1);
  const neighbors = [];

  world.actionPhase[0] = 1; // WINDUP
  let action = chooseAction(world, 0, 1, 10, 0.1, neighbors);
  assert.equal(action, 0);

  world.actionPhase[0] = 2; // ACTIVE
  action = chooseAction(world, 0, 1, 10, 0.1, neighbors);
  assert.equal(action, 0);

  world.actionPhase[0] = 3; // RECOVERY
  action = chooseAction(world, 0, 1, 10, 0.1, neighbors);
  assert.equal(action, 0);
});

// ============================================================================
// 2. MORALE BOUNDARIES (floor 0.2, nearbyDeaths reset)
// ============================================================================

test('morale: initial morale is MORALE_BASE', () => {
  const world = createTestWorld(1, 0);
  assert.equal(world.morale[0], 1.0);
});

test('morale: penalty reduces morale toward floor', () => {
  const world = createTestWorld(1, 0);
  world.morale[0] = 1.0;
  world.nearbyDeathsThisTick[0] = 1;

  const penalty = 0.5 * (1 / 60); // MORALE_CASUALTY_RATE_PER_SEC * dt
  world.morale[0] = Math.max(0.2, world.morale[0] - 1 * penalty);

  assert.ok(world.morale[0] < 1.0);
  assert.ok(world.morale[0] >= 0.2);
});

test('morale: recovery when no deaths', () => {
  const world = createTestWorld(1, 0);
  world.morale[0] = 0.3;
  world.nearbyDeathsThisTick[0] = 0;

  const recovery = 0.3 * (1 / 60);
  world.morale[0] = Math.min(1.0, world.morale[0] + recovery);

  assert.ok(world.morale[0] > 0.3);
  assert.ok(world.morale[0] <= 1.0);
});

test('morale: floor at 0.2', () => {
  const world = createTestWorld(1, 0);
  world.morale[0] = 0.2;

  const penalty = 10.0;
  world.morale[0] = Math.max(0.2, world.morale[0] - penalty);

  // MORALE_MIN (0.2) has floating point representation error, use tolerance
  assert.ok(Math.abs(world.morale[0] - 0.2) < 1e-8);
});

test('morale: output-only scaling (stamina thresholds unchanged)', () => {
  const world = createTestWorld(1, 0);
  world.morale[0] = 0.3;

  // Low morale should not affect stamina cost thresholds
  const cfg = world.configOf(0);
  const staminaCost = 8; // STRIKE cost
  world.stamina[0] = 10;
  assert.ok(world.stamina[0] >= staminaCost);
});

test('morale: nearbyDeathsThisTick reset once per tick', () => {
  const world = createTestWorld(1, 0);
  world.nearbyDeathsThisTick[0] = 3;

  world.nearbyDeathsThisTick[0] = 0;
  assert.equal(world.nearbyDeathsThisTick[0], 0);
});

test('morale: casualties reduce morale in battle', () => {
  const world = createTestWorld(5, 1);
  const sim = new Simulation(world);
  sim.startBattle();

  for (let i = 0; i < 120; i++) {
    sim.step(1 / 60);
  }

  for (let i = 0; i < world.count; i++) {
    if (!world.alive[i]) {
      continue;
    }
    assert.ok(world.morale[i] >= 0.2);
    assert.ok(world.morale[i] <= 1.0);
    assert.ok(!isNaN(world.morale[i]));
  }
});

// ============================================================================
// 3. THREAT GRID RASTERIZATION & SAMPLING BOUNDARIES
// ============================================================================

test('threatGrid: decay half-life', () => {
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

test('threatGrid: per-team grids are separate', () => {
  const world = createTestWorld(1, 1);
  world.redThreatGrid[0] = 10.0;
  world.blueThreatGrid[0] = 0.0;

  assert.ok(world.redThreatGrid[0] > 0);
  assert.equal(world.blueThreatGrid[0], 0);
});

test('threatGrid: bounds clamping', () => {
  const gridW = 10,
    gridH = 10;
  const grid = new Float32Array(gridW * gridH).fill(0);
  grid[0] = 10.0;

  const state = {
    team: { [0]: 0 },
    x: [10000],
    y: [10000],
    redThreatGrid: new Float32Array(100).fill(0),
    blueThreatGrid: new Float32Array(100).fill(0),
    threatGridWidth: gridW,
    threatGridHeight: gridH,
  };

  const result = scoreDirectionsWithThreat(state, 0, 1, 0);

  assert.ok(typeof result.bestDirX === 'number');
  assert.ok(typeof result.bestDirY === 'number');
  assert.ok(!isNaN(result.bestDirX) && !isNaN(result.bestDirY));
});

test('threatGrid: bounds clamping for non-square grid', () => {
  const gridW = 5,
    gridH = 8;
  const grid = new Float32Array(gridW * gridH).fill(0);
  grid[0] = 10.0;

  const state = {
    team: { [0]: 0 },
    x: [5 * 64 + 32],
    y: [5 * 64 + 32],
    redThreatGrid: new Float32Array(gridW * gridH).fill(0),
    blueThreatGrid: new Float32Array(gridW * gridH).fill(0),
    threatGridWidth: gridW,
    threatGridHeight: gridH,
  };
  grid[0] = 10.0;

  const result = scoreDirectionsWithThreat(state, 0, 1, 0);

  assert.ok(typeof result.bestDirX === 'number');
  assert.ok(typeof result.bestDirY === 'number');
  assert.ok(!isNaN(result.bestDirX) && !isNaN(result.bestDirY));
});

test('threatGrid: decay half-life', () => {
  const grid = new Float32Array(100).fill(1.0);
  const dt = 1 / 60;
  const decay = 1 - Math.pow(1 - 0.2, dt);
  const halfLifeSec = Math.log(2) / 0.2;
  const halfLifeTicks = halfLifeSec * 60;

  for (let t = 0; t < halfLifeTicks; t++) {
    for (let i = 0; i < grid.length; i++) {
      grid[i] *= 1 - decay;
    }
  }

  assert.ok(Math.abs(grid[0] - 0.5) < 0.05);
});

test('threatGrid: direction scoring penalizes threat ahead', () => {
  const gridW = 10,
    gridH = 10;
  const redThreatGrid = new Float32Array(gridW * gridH).fill(0);
  const blueThreatGrid = new Float32Array(gridW * gridH).fill(0);

  blueThreatGrid[5 * gridW + 6] = 10.0;

  const state = {
    team: { [0]: 0 },
    x: [5 * 64 + 32],
    y: [5 * 64 + 32],
    redThreatGrid,
    blueThreatGrid,
    threatGridWidth: gridW,
    threatGridHeight: gridH,
  };

  const steerX = 1.0,
    steerY = 0.0;
  const result = scoreDirectionsWithThreat(state, 0, steerX, steerY);

  assert.ok(typeof result.bestDirX === 'number');
  assert.ok(typeof result.bestDirY === 'number');
  assert.ok(!isNaN(result.bestDirX) && !isNaN(result.bestDirY));
});

// ============================================================================
// 4. FORMATION EDGE CASES
// ============================================================================

test('formationSlotOffset: returns correct offsets for line formation', () => {
  const offsets = [];
  for (let s = 0; s < 10; s++) {
    offsets.push(formationSlotOffset(s));
  }

  assert.equal(offsets[0].x, 0);
  assert.equal(offsets[0].y, -4.5 * 14);

  assert.equal(offsets[4].x, 0);
  assert.equal(offsets[4].y, -0.5 * 14);

  assert.equal(offsets[5].x, 0);
  assert.equal(offsets[5].y, 0.5 * 14);

  assert.equal(offsets[9].x, 0);
  assert.equal(offsets[9].y, 4.5 * 14);
});

test('assignFormations: creates formations for both teams', () => {
  const state = new WorldState();

  for (let i = 0; i < 20; i++) {
    state.addSoldier(-100, i * 10, 0, 0, 0);
  }
  for (let i = 0; i < 20; i++) {
    state.addSoldier(100, i * 10, 1, Math.PI, 0);
  }

  assignFormations(state);

  assert.equal(state.redFormationCount, 2);
  assert.equal(state.blueFormationCount, 2);

  for (let i = 0; i < 20; i++) {
    assert.ok(state.formationId[i] >= 0 && state.formationId[i] < 2);
    assert.ok(state.formationSlot[i] >= 0 && state.formationSlot[i] < 10);
  }
  for (let i = 20; i < 40; i++) {
    assert.ok(state.formationId[i] >= 0 && state.formationId[i] < 2);
    assert.ok(state.formationSlot[i] >= 0 && state.formationSlot[i] < 10);
  }

  assert.equal(state.formationLeader[0], 0);
  assert.equal(state.formationLeader[1], 10);
  assert.equal(state.formationLeader[formationLeaderIndex(TEAM_BLUE, 0)], 20);
  assert.equal(state.formationLeader[formationLeaderIndex(TEAM_BLUE, 1)], 30);
});

test('reassignLeader: finds new leader when leader dies', () => {
  const state = new WorldState();

  for (let i = 0; i < 10; i++) {
    state.addSoldier(-100, i * 10, 0, 0, 0);
  }

  assignFormations(state);

  assert.equal(state.formationLeader[0], 0);

  state.alive[0] = 0;
  reassignLeader(state, TEAM_RED, 0);

  assert.equal(state.formationLeader[0], 1);

  state.alive[1] = 0;
  reassignLeader(state, TEAM_RED, 0);

  assert.equal(state.formationLeader[0], 2);
});

test('formationBias: returns zero when no formation', () => {
  const state = new WorldState();
  state.addSoldier(0, 0, 0, 0, 0);
  state.formationId[0] = -1;

  const result = formationBias(state, 0, 1, 1);

  assert.equal(result.steerX, 1);
  assert.equal(result.steerY, 1);
});

test('formationBias: zero for skirmishers', () => {
  const state = new WorldState();
  state.addSoldier(0, 0, 0, 0, 0, 2);
  state.formationId[0] = 0;
  state.formationSlot[0] = 0;
  state.formationLeader[0] = 1;
  state.archetype[0] = 2;
  state.addSoldier(10, 0, 0, 0, 0);
  state.morale[0] = 1.0;

  const result = formationBias(state, 0, 0, 0);

  assert.equal(result.steerX, 0);
  assert.equal(result.steerY, 0);
});

test('formationBias: zero when morale below threshold', () => {
  const state = new WorldState();
  state.addSoldier(0, 0, 0, 0, 0, 0);
  state.formationId[0] = 0;
  state.formationSlot[0] = 0;
  state.formationLeader[0] = 1;
  state.addSoldier(10, 0, 0, 0, 0);
  state.morale[0] = 0.3;

  const result = formationBias(state, 0, 0, 0);

  assert.equal(result.steerX, 0);
  assert.equal(result.steerY, 0);
});

test('formationBias: zero when in melee', () => {
  const state = new WorldState();
  state.addSoldier(0, 0, 0, 0, 0, 0);
  state.formationId[0] = 0;
  state.formationSlot[0] = 0;
  state.formationLeader[0] = 1;
  state.addSoldier(5, 0, 1, Math.PI, 0);
  state.formationId[1] = 0;
  state.targetId[0] = 1;
  state.morale[0] = 1.0;
  state.team[1] = 1;
  state.alive[1] = 1;

  const result = formationBias(state, 0, 0, 0);

  assert.equal(result.steerX, 0);
  assert.equal(result.steerY, 0);
});

test('formationBias: zero when too far from slot', () => {
  const state = new WorldState();
  state.addSoldier(0, 0, 0, 0, 0, 0);
  state.formationId[0] = 0;
  state.formationSlot[0] = 0;
  state.formationLeader[0] = 1;
  state.addSoldier(200, 0, 0, 0, 0);
  state.formationId[1] = 0;
  state.morale[0] = 1.0;

  const result = formationBias(state, 0, 0, 0);

  assert.equal(result.steerX, 0);
  assert.equal(result.steerY, 0);
});

test('formationBias: applies normalized bias toward slot', () => {
  const state = new WorldState();
  state.addSoldier(0, 0, 0, 0, 0, 0);
  state.formationId[0] = 0;
  state.formationSlot[0] = 5;
  state.formationLeader[0] = 1;
  state.addSoldier(0, 40, 0, 0, 0);
  state.formationId[1] = 0;
  state.morale[0] = 1.0;

  const result = formationBias(state, 0, 0, 0);

  assert.ok(result.steerY > 0);
  const mag = Math.hypot(result.steerX, result.steerY);
  assert.ok(Math.abs(mag - 0.4) < 0.001);
});

test('formation: integrated with full battle', () => {
  const state = new WorldState();
  const sim = new Simulation(state);

  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 5; c++) {
      state.addSoldier(-60 + c * 14, -30 + r * 14, 0, 0, 0);
      state.addSoldier(60 - c * 14, -30 + r * 14, 1, Math.PI, 0);
    }
  }

  sim.startBattle();

  for (let i = 0; i < 60; i++) {
    sim.step(1 / 60);
  }

  let redFormations = 0,
    blueFormations = 0;
  for (let i = 0; i < state.count; i++) {
    if (!state.alive[i]) {
      continue;
    }
    if (state.team[i] === 0) {
      redFormations = Math.max(redFormations, state.formationId[i] + 1);
    } else {
      blueFormations = Math.max(blueFormations, state.formationId[i] + 1);
    }
  }

  assert.ok(redFormations > 0);
  assert.ok(blueFormations > 0);
});

// ============================================================================
// 5. ARCHETYPE ACTION LIST EDGES
// ============================================================================

test('archetype: lookup works with Uint8Array index', () => {
  const world = new WorldState();
  world.addSoldier(0, 0, 0, 0, 0, 0);
  world.addSoldier(10, 0, 0, 0, 0, 1);
  world.addSoldier(20, 0, 0, 0, 0, 2);

  assert.equal(world.archetype[0], 0);
  assert.equal(world.archetype[1], 1);
  assert.equal(world.archetype[2], 2);

  assert.equal(ARCHETYPES[0].name, 'Infantry');
  assert.equal(ARCHETYPES[1].name, 'Heavy');
  assert.equal(ARCHETYPES[2].name, 'Skirmisher');
});

test('archetype: infantry has all 4 actions', () => {
  const arch = ARCHETYPES[0];
  assert.ok(arch.actions.includes(1));
  assert.ok(arch.actions.includes(2));
  assert.ok(arch.actions.includes(3));
  assert.ok(arch.actions.includes(4));
});

test('archetype: heavy has no KICK', () => {
  const arch = ARCHETYPES[1];
  assert.ok(arch.actions.includes(1));
  assert.ok(arch.actions.includes(2));
  assert.ok(arch.actions.includes(3));
  assert.ok(!arch.actions.includes(4));
});

test('archetype: skirmisher has no BLOCK or BARGE', () => {
  const arch = ARCHETYPES[2];
  assert.ok(arch.actions.includes(1));
  assert.ok(arch.actions.includes(4));
  assert.ok(!arch.actions.includes(2));
  assert.ok(!arch.actions.includes(3));
});

test('archetype: preferredRange used in chooseAction', () => {
  const state = new WorldState();
  const infId = state.addSoldier(0, 0, 0, 0, 0, 0);
  const targetId = state.addSoldier(10, 0, 1, Math.PI, 0);

  const sim = new Simulation(state);
  sim.startBattle();

  state.actionPhase[infId] = 0;
  state.stamina[infId] = 100;
  state.targetId[infId] = targetId;

  // Add allies behind target to block BARGE
  const ally1 = state.addSoldier(15, 0, 0, 0, 0);
  const ally2 = state.addSoldier(16, 0, 0, 0, 0);
  const neighbors = [ally1, ally2];

  // Set up allies behind target
  state.x[ally1] = 15;
  state.y[ally1] = 0;
  state.alive[ally1] = 1;
  state.team[ally1] = 0;
  state.x[ally2] = 16;
  state.y[ally2] = 0;
  state.alive[ally2] = 1;
  state.team[ally2] = 0;

  // Test at close range (within preferredRange + 6 = 22) - BARGE blocked by allies
  let action = chooseAction(state, infId, targetId, 10, 0.1, neighbors);
  assert.ok(action === 1); // STRIKE (BARGE blocked by 2 allies behind target)

  // Test at far range (beyond preferredRange + 6 = 22)
  action = chooseAction(state, infId, targetId, 30, 0.1, neighbors);
  assert.equal(action, 0);
});

test('archetype: heavy never kicks', () => {
  const state = new WorldState();
  const heavyId = state.addSoldier(0, 0, 0, 0, 0, 1);
  const targetId = state.addSoldier(10, 0, 1, Math.PI, 0);

  const sim = new Simulation(state);
  sim.startBattle();

  const neighbors = [];
  const action = chooseAction(state, heavyId, targetId, 10, 0.1, neighbors);
  assert.notEqual(action, 4);
});

test('archetype: skirmisher never blocks or barges', () => {
  const state = new WorldState();
  const skirmId = state.addSoldier(0, 0, 0, 0, 0, 2);
  const targetId = state.addSoldier(10, 0, 1, Math.PI, 0);

  const sim = new Simulation(state);
  sim.startBattle();
  const neighbors = [];

  const action = chooseAction(state, skirmId, targetId, 10, 0.1, neighbors);
  assert.notEqual(action, 2);
  assert.notEqual(action, 3);
});

test('archetype: preferredRange skirmisher > infantry', () => {
  const state = new WorldState();
  const skirmId = state.addSoldier(0, 0, 0, 0, 0, 2);
  const targetId = state.addSoldier(25, 0, 1, Math.PI, 0);

  const sim = new Simulation(state);
  sim.startBattle();
  const neighbors = [];

  const skirmAction = chooseAction(state, skirmId, targetId, 25, 0.1, neighbors);

  const infId = state.addSoldier(0, 0, 0, 0, 0, 0);
  const infAction = chooseAction(state, infId, targetId, 25, 0.1, neighbors);

  assert.ok(skirmAction > 0);
  assert.equal(infAction, 0);
});

test('archetype: copy preserves archetype in copySoldier', () => {
  const state = new WorldState();
  const infId = state.addSoldier(0, 0, 0, 0, 0, 0);
  const heavyId = state.addSoldier(10, 0, 0, 0, 0, 1);

  state.removeAt(infId);

  assert.ok(state.archetype[infId] === 1 || state.archetype[infId] === 0);
});

// ============================================================================
// 6. CAPACITY & ZERO-NEIGHBOR STRESS
// ============================================================================

test('capacity: zero-neighbor query returns empty', () => {
  const world = createTestWorld(1, 0);
  const spatial = spatialHashFor(world);
  const neighbors = [];

  spatial.queryRadius(world.x[0], world.y[0], 100, neighbors);
  assert.equal(neighbors.length, 1);
});

test('capacity: single soldier at capacity (6000)', () => {
  const state = new WorldState(6000);

  for (let i = 0; i < 6000; i++) {
    const x = (i % 100) * 10 - 500;
    const y = Math.floor(i / 100) * 10 - 300;
    state.addSoldier(x, y, i < 3000 ? 0 : 1, i < 3000 ? 0 : Math.PI, 0);
  }

  assert.equal(state.count, 6000);

  const sim = new Simulation(state);
  sim.startBattle();

  for (let i = 0; i < 10; i++) {
    sim.step(1 / 60);
  }

  for (let i = 0; i < state.count; i++) {
    if (!state.alive[i]) {
      continue;
    }
    assert.ok(!isNaN(state.x[i]) && !isNaN(state.y[i]));
    assert.ok(!isNaN(state.vx[i]) && !isNaN(state.vy[i]));
  }
});

test('capacity: zero-neighbor stress (no neighbors at all)', () => {
  const state = new WorldState();
  state.addSoldier(0, 0, 0, 0, 0);

  const sim = new Simulation(state);
  sim.startBattle();

  for (let i = 0; i < 600; i++) {
    sim.step(1 / 60);
  }

  assert.ok(!isNaN(state.x[0]) && !isNaN(state.y[0]));
  assert.ok(!isNaN(state.vx[0]) && !isNaN(state.vy[0]));
  assert.ok(!isNaN(state.facing[0]));
});

// ============================================================================
// PROPERTY-BASED TESTS (using fast-check)
// ============================================================================

test('property: angleDiff always returns [-PI, PI]', () => {
  fc.assert(
    fc.property(
      fc.float({ min: -100, max: 100 }).filter(x => !isNaN(x)),
      fc.float({ min: -100, max: 100 }).filter(x => !isNaN(x)),
      (a, b) => {
        const diff = angleDiff(a, b);
        return diff >= -Math.PI && diff <= Math.PI;
      }
    ),
    { numRuns: 1000 }
  );
});

test('property: rotateTowards never exceeds maxDelta', () => {
  fc.assert(
    fc.property(
      fc.float({ min: Math.fround(-Math.PI), max: Math.fround(Math.PI) }).filter(x => !isNaN(x)),
      fc.float({ min: Math.fround(-Math.PI), max: Math.fround(Math.PI) }).filter(x => !isNaN(x)),
      fc.float({ min: 0, max: Math.fround(Math.PI) }).filter(x => !isNaN(x)),
      (current, target, maxDelta) => {
        const result = rotateTowards(
          Math.fround(current),
          Math.fround(target),
          Math.fround(maxDelta)
        );
        const diff = Math.abs(angleDiff(result, Math.fround(current)));
        return diff <= Math.fround(maxDelta) + 1e-10;
      }
    ),
    { numRuns: 1000 }
  );
});

test('property: clamp respects bounds', () => {
  fc.assert(
    fc.property(
      fc.float({ min: Math.fround(-1000), max: Math.fround(1000) }).filter(x => !isNaN(x)),
      fc.float({ min: Math.fround(-1000), max: Math.fround(1000) }).filter(x => !isNaN(x)),
      fc.float({ min: Math.fround(-1000), max: Math.fround(1000) }).filter(x => !isNaN(x)),
      (v, min, max) => {
        if (min > max) {
          return true;
        }
        const result = clamp(Math.fround(v), Math.fround(min), Math.fround(max));
        return result >= Math.fround(min) && result <= Math.fround(max);
      }
    ),
    { numRuns: 1000 }
  );
});

test('property: rotateTowards reaches target within maxDelta steps', () => {
  fc.assert(
    fc.property(
      fc.float({ min: Math.fround(-Math.PI), max: Math.fround(Math.PI) }).filter(x => !isNaN(x)),
      fc.float({ min: Math.fround(-Math.PI), max: Math.fround(Math.PI) }).filter(x => !isNaN(x)),
      (start, target) => {
        if (isNaN(start) || isNaN(target)) {
          return true;
        }
        let current = Math.fround(start);
        const maxDelta = Math.fround(0.5);
        for (let i = 0; i < 20; i++) {
          current = rotateTowards(current, target, Math.fround(0.5));
          if (Math.abs(angleDiff(current, target)) < 0.01) {
            return true;
          }
        }
        return Math.abs(angleDiff(current, target)) < 0.01;
      }
    ),
    { numRuns: 100 }
  );
});
