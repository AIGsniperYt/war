import test from 'node:test';
import assert from 'node:assert/strict';
import { WorldState } from '../../src/sim/state.js';
import { Simulation } from '../../src/sim/sim.js';
import {
  TEAM_RED,
  TEAM_BLUE,
  ACTION_STRIKE,
  ACTION_PHASE_ACTIVE,
} from '../../src/sim/constants.js';
import { SpatialHash } from '../../src/sim/spatial.js';
import { updateCombat } from '../../src/sim/combat.js';
import { formationLeaderIndex } from '../../src/sim/formations.js';
import {
  assignFormations,
  reassignLeader,
  formationBias,
  formationSlotOffset,
} from '../../src/sim/ai.js';

test('formationSlotOffset: returns correct offsets for line formation', () => {
  // Slots 0-9 centered at 0
  const offsets = [];
  for (let s = 0; s < 10; s++) {
    offsets.push(formationSlotOffset(s));
  }

  // Slot 0 -> -4.5 * radius
  assert.equal(offsets[0].x, 0);
  assert.equal(offsets[0].y, -4.5 * 14);

  // Slot 4 -> -0.5 * radius
  assert.equal(offsets[4].x, 0);
  assert.equal(offsets[4].y, -0.5 * 14);

  // Slot 5 -> +0.5 * radius
  assert.equal(offsets[5].x, 0);
  assert.equal(offsets[5].y, 0.5 * 14);

  // Slot 9 -> +4.5 * radius
  assert.equal(offsets[9].x, 0);
  assert.equal(offsets[9].y, 4.5 * 14);
});

test('assignFormations: creates formations for both teams', () => {
  const state = new WorldState();

  // Add 20 red soldiers
  for (let i = 0; i < 20; i++) {
    state.addSoldier(-100, i * 10, 0, 0, 0);
  }
  // Add 20 blue soldiers
  for (let i = 0; i < 20; i++) {
    state.addSoldier(100, i * 10, 1, Math.PI, 0);
  }

  assignFormations(state);

  // 20 soldiers / 10 per formation = 2 formations per team
  assert.equal(state.redFormationCount, 2);
  assert.equal(state.blueFormationCount, 2);

  // Check formation IDs assigned
  for (let i = 0; i < 20; i++) {
    assert.ok(state.formationId[i] >= 0 && state.formationId[i] < 2);
    assert.ok(state.formationSlot[i] >= 0 && state.formationSlot[i] < 10);
  }
  for (let i = 20; i < 40; i++) {
    assert.ok(state.formationId[i] >= 0 && state.formationId[i] < 2);
    assert.ok(state.formationSlot[i] >= 0 && state.formationSlot[i] < 10);
  }

  // Leaders should be first soldier of each squad
  assert.equal(state.formationLeader[0], 0); // red squad 0
  assert.equal(state.formationLeader[1], 10); // red squad 1
  assert.equal(state.formationLeader[formationLeaderIndex(TEAM_BLUE, 0)], 20); // blue squad 0
  assert.equal(state.formationLeader[formationLeaderIndex(TEAM_BLUE, 1)], 30); // blue squad 1
});

test('reassignLeader: finds new leader when leader dies', () => {
  const state = new WorldState();

  // Add 10 red soldiers
  for (let i = 0; i < 10; i++) {
    state.addSoldier(-100, i * 10, 0, 0, 0);
  }

  assignFormations(state);

  // Leader should be soldier 0
  assert.equal(state.formationLeader[0], 0);

  // Kill leader
  state.alive[0] = 0;

  // Reassign
  reassignLeader(state, TEAM_RED, 0);

  // New leader should be soldier 1 (next lowest ID)
  assert.equal(state.formationLeader[0], 1);

  // Kill next leader
  state.alive[1] = 0;
  reassignLeader(state, TEAM_RED, 0);

  // New leader should be soldier 2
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
  state.addSoldier(0, 0, 0, 0, 0, 2); // skirmisher
  state.formationId[0] = 0;
  state.formationSlot[0] = 0;
  state.formationLeader[0] = 1; // leader is soldier 1
  state.archetype[0] = 2; // skirmisher
  state.addSoldier(10, 0, 0, 0, 0); // leader
  state.morale[0] = 1.0;

  const result = formationBias(state, 0, 0, 0);

  assert.equal(result.steerX, 0);
  assert.equal(result.steerY, 0);
});

test('formationBias: zero when morale below threshold', () => {
  const state = new WorldState();
  state.addSoldier(0, 0, 0, 0, 0, 0); // infantry
  state.formationId[0] = 0;
  state.formationSlot[0] = 0;
  state.formationLeader[0] = 1;
  state.addSoldier(10, 0, 0, 0, 0); // leader
  state.morale[0] = 0.3; // below 0.4 threshold

  const result = formationBias(state, 0, 0, 0);

  assert.equal(result.steerX, 0);
  assert.equal(result.steerY, 0);
});

test('formationBias: zero when in melee', () => {
  const state = new WorldState();
  state.addSoldier(0, 0, 0, 0, 0, 0); // infantry
  state.formationId[0] = 0;
  state.formationSlot[0] = 0;
  state.formationLeader[0] = 1;
  state.addSoldier(5, 0, 1, Math.PI, 0); // enemy target at distance 5
  state.targetId[0] = 1;
  state.morale[0] = 1.0;
  state.team[1] = 1; // enemy
  state.alive[1] = 1;

  const result = formationBias(state, 0, 0, 0);

  // Should be zero because in melee (target distance < 25)
  assert.equal(result.steerX, 0);
  assert.equal(result.steerY, 0);
});

test('formationBias: zero when too far from slot', () => {
  const state = new WorldState();
  state.addSoldier(0, 0, 0, 0, 0, 0); // infantry
  state.formationId[0] = 0;
  state.formationSlot[0] = 0;
  state.formationLeader[0] = 1;
  state.addSoldier(200, 0, 0, 0, 0); // leader far away
  state.formationId[1] = 0;
  state.morale[0] = 1.0;

  const result = formationBias(state, 0, 0, 0);

  // Should be zero because distance > FORMATION_MAX_DIST (60)
  assert.equal(result.steerX, 0);
  assert.equal(result.steerY, 0);
});

test('formationBias: applies normalized bias toward slot', () => {
  const state = new WorldState();
  state.addSoldier(0, 0, 0, 0, 0, 0); // infantry at (0,0)
  state.formationId[0] = 0;
  state.formationSlot[0] = 5; // slot 5 is at +0.5 * 14 = +7 from leader
  state.formationLeader[0] = 1;
  state.addSoldier(0, 40, 0, 0, 0); // leader at (0, 40) - within 60 units
  state.formationId[1] = 0;
  state.morale[0] = 1.0;

  const result = formationBias(state, 0, 0, 0);

  // Slot 5 offset = (5 - 4.5) * 14 = 7, so slot is at leader + (0, 7) = (0, 47)
  // Soldier at (0,0) should steer toward positive Y (toward y=47)
  assert.ok(result.steerY > 0);
  // Magnitude should be FORMATION_BIAS_WEIGHT (0.4)
  const mag = Math.hypot(result.steerX, result.steerY);
  assert.ok(Math.abs(mag - 0.4) < 0.001);
});

test('assignFormations: retains one- and two-member remainders', () => {
  const state = new WorldState();

  for (let i = 0; i < 11; i++) state.addSoldier(-100, i * 10, TEAM_RED, 0, 0);
  for (let i = 0; i < 12; i++) state.addSoldier(100, i * 10, TEAM_BLUE, Math.PI, 0);

  assignFormations(state);

  assert.equal(state.redFormationCount, 2);
  assert.equal(state.blueFormationCount, 2);

  // The eleventh red soldier forms a valid singleton formation.
  assert.equal(state.formationId[10], 1);
  assert.equal(state.formationSlot[10], 0);
  assert.equal(state.formationLeader[formationLeaderIndex(TEAM_RED, 1)], 10);

  // The final two blue soldiers form a partial formation, not unassigned units.
  assert.equal(state.formationId[21], 1);
  assert.equal(state.formationSlot[21], 0);
  assert.equal(state.formationId[22], 1);
  assert.equal(state.formationSlot[22], 1);
  assert.equal(state.formationLeader[formationLeaderIndex(TEAM_BLUE, 1)], 21);
});

test('formationBias: blue follower uses its own team leader', () => {
  const state = new WorldState();
  const follower = state.addSoldier(0, 0, TEAM_BLUE, Math.PI, 0);
  const blueLeader = state.addSoldier(0, 40, TEAM_BLUE, Math.PI, 0);
  const redLeader = state.addSoldier(0, -40, TEAM_RED, 0, 0);

  state.formationId[follower] = 0;
  state.formationSlot[follower] = 5;
  state.formationId[blueLeader] = 0;
  state.formationId[redLeader] = 0;
  state.formationLeader[formationLeaderIndex(TEAM_BLUE, 0)] = blueLeader;
  state.formationLeader[formationLeaderIndex(TEAM_RED, 0)] = redLeader;

  const result = formationBias(state, follower, 0, 0);

  // The blue leader is north (+Y); the red leader is south (-Y).
  assert.ok(result.steerY > 0, `Expected blue follower to steer toward +Y, got ${result.steerY}`);
});

test('reassignLeader: uses team and local formation ID', () => {
  const state = new WorldState();
  for (let i = 0; i < 2; i++) state.addSoldier(-100, i * 10, TEAM_RED, 0, 0);
  for (let i = 0; i < 2; i++) state.addSoldier(100, i * 10, TEAM_BLUE, Math.PI, 0);

  assignFormations(state);
  const redLeaderIndex = formationLeaderIndex(TEAM_RED, 0);
  const blueLeaderIndex = formationLeaderIndex(TEAM_BLUE, 0);

  assert.equal(state.formationLeader[redLeaderIndex], 0);
  assert.equal(state.formationLeader[blueLeaderIndex], 2);

  state.alive[2] = 0;
  assert.equal(reassignLeader(state, TEAM_BLUE, 0), 3);
  assert.equal(state.formationLeader[blueLeaderIndex], 3);
  assert.equal(state.formationLeader[redLeaderIndex], 0);

  state.alive[3] = 0;
  assert.equal(reassignLeader(state, TEAM_BLUE, 0), -1);
  assert.equal(state.formationLeader[blueLeaderIndex], -1);
  assert.equal(state.formationLeader[redLeaderIndex], 0);
});

test('combat: death replaces the correct red or blue formation leader', () => {
  for (const victimTeam of [TEAM_RED, TEAM_BLUE]) {
    const state = new WorldState();
    const attackerTeam = victimTeam === TEAM_RED ? TEAM_BLUE : TEAM_RED;
    const attackerX = victimTeam === TEAM_RED ? 20 : -20;
    const attackDirectionX = victimTeam === TEAM_RED ? -1 : 1;

    const attacker = state.addSoldier(
      attackerX,
      0,
      attackerTeam,
      victimTeam === TEAM_RED ? Math.PI : 0,
      0
    );
    const victimLeader = state.addSoldier(0, 0, victimTeam, 0, 0);
    const successor = state.addSoldier(0, 20, victimTeam, 0, 0);
    const follower = state.addSoldier(0, -10, victimTeam, 0, 0);

    state.formationId[victimLeader] = 0;
    state.formationSlot[victimLeader] = 0;
    state.formationId[successor] = 0;
    state.formationSlot[successor] = 1;
    state.formationId[follower] = 0;
    state.formationSlot[follower] = 2;
    const leaderIndex = formationLeaderIndex(victimTeam, 0);
    state.formationLeader[leaderIndex] = victimLeader;

    state.hp[victimLeader] = 1;
    state.actionId[attacker] = ACTION_STRIKE;
    state.actionPhase[attacker] = ACTION_PHASE_ACTIVE;
    state.actionTimer[attacker] = 1;
    state.actionTargetId[attacker] = victimLeader;
    state.actionDirX[attacker] = attackDirectionX;
    state.actionDirY[attacker] = 0;

    const spatial = new SpatialHash();
    spatial.rebuild(state);
    updateCombat(state, spatial, 1 / 60);

    assert.equal(state.alive[victimLeader], 0);
    assert.equal(state.alive[successor], 1);
    assert.equal(state.alive[follower], 1);
    assert.equal(state.formationLeader[leaderIndex], successor);
    assert.equal(state.formationSlot[successor], 0, 'promoted leader becomes the anchor slot');
    assert.equal(state.formationSlot[follower], 1, 'remaining members receive compact slots');

    const leaderSteering = formationBias(state, successor, 0, 0);
    assert.deepEqual(
      leaderSteering,
      { steerX: 0, steerY: 0 },
      'leader must not steer toward its own slot'
    );
    const followerSteering = formationBias(state, follower, 0, 0);
    assert.ok(followerSteering.steerY < 0, 'follower should steer toward its reindexed slot');
  }
});

test('formation: integrated with full battle', () => {
  const state = new WorldState();
  const sim = new Simulation(state);

  // Create two lines facing each other
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 5; c++) {
      state.addSoldier(-60 + c * 14, -30 + r * 14, 0, 0, 0);
      state.addSoldier(60 - c * 14, -30 + r * 14, 1, Math.PI, 0);
    }
  }

  sim.startBattle();

  // Run for a bit to let formations form
  for (let i = 0; i < 60; i++) {
    sim.step(1 / 60);
  }

  // Check formations were assigned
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
