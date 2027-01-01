import test from 'node:test';
import assert from 'node:assert/strict';
import { WorldState } from '../../src/sim/state.js';
import { SpatialHash } from '../../src/sim/spatial.js';
import { Simulation } from '../../src/sim/sim.js';
import { chooseAction, updateAI } from '../../src/sim/ai.js';
import {
  applyCompanyLeaderSteer,
  updateCompanyLeaderAnchors,
} from '../../src/sim/companyLeadership.js';
import { updateCompanyCommands, resolveCompanyObjectives } from '../../src/sim/companyCommands.js';
import { reassignCompanyLeader } from '../../src/sim/companies.js';
import { formationLeaderIndex } from '../../src/sim/formations.js';
import {
  ACTION_BARGE,
  COMPANY_COMMAND_ADVANCE,
  LEADER_OFFSET_DIST,
  TEAM_BLUE,
  TEAM_RED,
} from '../../src/sim/constants.js';

function createCompanyBattle() {
  const state = new WorldState(64);
  const redIds = [];
  for (let column = 0; column < 10; column++) {
    for (let row = 0; row < 3; row++) {
      const y = (column - 4.5) * 10;
      redIds.push(state.addSoldier(-20 - row * 20, y, TEAM_RED, 0));
    }
  }
  const blue = state.addSoldier(150, 0, TEAM_BLUE, Math.PI);
  const sim = new Simulation(state);
  sim.startBattle();
  const spatial = new SpatialHash();
  spatial.rebuild(state);
  const leader = state.redCompanyLeader[0];
  state.intellect[leader] = 85;
  updateCompanyCommands(state, spatial, 1 / 60);
  resolveCompanyObjectives(state);
  updateCompanyLeaderAnchors(state);
  return { state, sim, spatial, redIds, blue, leader };
}

test('Phase 5B: leader station is 20 units behind the live first-ten-slot vanguard centroid', () => {
  const { state, leader } = createCompanyBattle();
  assert.equal(state.redCompanyCommandIntent[0], COMPANY_COMMAND_ADVANCE);
  assert.equal(state.redCompanyLeaderAnchorValid[0], 1);
  let centerX = 0;
  let centerY = 0;
  let count = 0;
  for (let i = 0; i < state.count; i++) {
    if (
      state.alive[i] &&
      state.team[i] === TEAM_RED &&
      state.companyId[i] === 0 &&
      state.companySlot[i] < 10
    ) {
      if (state.formationId[i] === state.formationId[leader]) continue;
      centerX += state.x[i];
      centerY += state.y[i];
      count++;
    }
  }
  centerX /= count;
  centerY /= count;
  const offsetX = centerX - state.redCompanyLeaderAnchorX[0];
  const offsetY = centerY - state.redCompanyLeaderAnchorY[0];
  assert.ok(Math.abs(Math.hypot(offsetX, offsetY) - LEADER_OFFSET_DIST) < 1e-4);
  assert.ok(offsetX > 0, 'red commander station should be behind the eastward vanguard');
  assert.equal(state.redCompanyLeader[0], leader);
  assert.equal(state.companyLeaderStationValid[leader], 1);
  assert.equal(state.companyLeaderStationX[leader], state.redCompanyLeaderAnchorX[0]);
  assert.equal(state.companyLeaderStationY[leader], state.redCompanyLeaderAnchorY[0]);
});

test('Phase 5B: only the current company leader receives the behind-vanguard station', () => {
  const { state, leader, redIds } = createCompanyBattle();
  const commander = applyCompanyLeaderSteer(state, leader, 0, 0);
  const member = applyCompanyLeaderSteer(
    state,
    redIds.find(id => id !== leader),
    0,
    0
  );
  assert.equal(commander.isLeader, true);
  assert.ok(commander.anchorDistance > 0);
  assert.equal(member.isLeader, false);
  assert.equal(state.companyLeaderStationValid[redIds.find(id => id !== leader)], 0);
  assert.equal(member.steerX, 0);
  assert.equal(member.steerY, 0);
});

test('Phase 5B: commander holds its station while retaining target perception and tactical actions', () => {
  const { state, spatial, blue, leader } = createCompanyBattle();
  state.targetId[leader] = blue;
  state.targetCommit[leader] = 0.8;
  state.reactionTimer[leader] = 1;
  spatial.rebuild(state);
  updateCompanyCommands(state, spatial, 1 / 60);
  resolveCompanyObjectives(state);
  updateCompanyLeaderAnchors(state);
  updateAI(state, spatial, 1 / 60);
  assert.equal(state.targetId[leader], blue, 'individual target remains available');
  assert.ok(state.moveX[leader] < 0, 'commander moves toward its station rather than chasing east');
  assert.ok(Math.cos(state.desiredFacing[leader]) > 0, 'commander continues facing the enemy');
  assert.equal(chooseAction(state, leader, blue, 12, 0, []), ACTION_BARGE);
});

test('Phase 5B: company and formation leadership remain independent', () => {
  const { state, spatial, leader, redIds } = createCompanyBattle();
  const formationId = state.formationId[leader];
  const formationIndex = formationLeaderIndex(TEAM_RED, formationId);
  assert.ok(state.formationLeader[formationIndex] >= 0);
  const replacementFormationLeader = redIds.find(
    id => id !== leader && state.formationId[id] === formationId
  );
  assert.ok(replacementFormationLeader >= 0);
  state.formationLeader[formationIndex] = replacementFormationLeader;
  state.targetId[leader] = -1;
  state.reactionTimer[leader] = 1;
  updateCompanyCommands(state, spatial, 1 / 60);
  resolveCompanyObjectives(state);
  updateCompanyLeaderAnchors(state);
  updateAI(state, spatial, 1 / 60);
  assert.equal(state.redCompanyLeader[0], leader, 'company leadership remains independent');
  assert.equal(state.formationLeader[formationIndex], replacementFormationLeader);
  assert.equal(state.formationId[leader], formationId);
});

test('Phase 5B: replacement commander receives a refreshed station after leader death', () => {
  const { state, spatial, leader } = createCompanyBattle();
  let replacement = -1;
  let bestSlot = Infinity;
  for (let index = 0; index < state.count; index++) {
    if (
      !state.alive[index] ||
      state.team[index] !== TEAM_RED ||
      state.companyId[index] !== 0 ||
      index === leader
    ) {
      continue;
    }
    if (state.companySlot[index] < bestSlot) {
      bestSlot = state.companySlot[index];
      replacement = index;
    }
  }
  assert.ok(replacement >= 0);
  state.alive[leader] = 0;
  assert.equal(reassignCompanyLeader(state, TEAM_RED, 0), replacement);
  spatial.rebuild(state);
  updateCompanyCommands(state, spatial, 1 / 60);
  resolveCompanyObjectives(state);
  updateCompanyLeaderAnchors(state);
  assert.equal(state.redCompanyLeader[0], replacement);
  assert.equal(state.redCompanyCommandLeader[0], replacement);
  assert.equal(state.redCompanyLeaderAnchorValid[0], 1);
  assert.equal(applyCompanyLeaderSteer(state, replacement, 0, 0).isLeader, true);
});

test('Phase 5B: a single formation is not mistaken for an independent vanguard', () => {
  const state = new WorldState(12);
  for (let i = 0; i < 5; i++) {
    state.addSoldier(-20, i * 10 - 20, TEAM_RED, 0);
    state.addSoldier(20, i * 10 - 20, TEAM_BLUE, Math.PI);
  }
  const sim = new Simulation(state);
  sim.startBattle();
  const spatial = new SpatialHash();
  spatial.rebuild(state);
  updateCompanyCommands(state, spatial, 1 / 60);
  resolveCompanyObjectives(state);
  updateCompanyLeaderAnchors(state);
  assert.equal(state.redCompanyLeaderAnchorValid[0], 0);
  assert.equal(state.blueCompanyLeaderAnchorValid[0], 0);
});

test('Phase 5B: singleton companies do not create a self-following leader station', () => {
  const state = new WorldState(2);
  const red = state.addSoldier(-50, 0, TEAM_RED, 0);
  state.addSoldier(100, 0, TEAM_BLUE, Math.PI);
  const sim = new Simulation(state);
  sim.startBattle();
  const spatial = new SpatialHash();
  spatial.rebuild(state);
  state.intellect[red] = 85;
  updateCompanyCommands(state, spatial, 1 / 60);
  resolveCompanyObjectives(state);
  updateCompanyLeaderAnchors(state);
  assert.equal(state.redCompanyLeaderAnchorValid[0], 0);
  assert.equal(applyCompanyLeaderSteer(state, red, 0, 0).isLeader, false);
});

test('Phase 5B: red and blue commander stations are mirrored and team-local', () => {
  const state = new WorldState(64);
  for (let column = 0; column < 10; column++) {
    for (let row = 0; row < 3; row++) {
      const y = (column - 4.5) * 10;
      state.addSoldier(-20 - row * 20, y, TEAM_RED, 0);
    }
  }
  for (let column = 0; column < 10; column++) {
    for (let row = 0; row < 3; row++) {
      const y = (column - 4.5) * 10;
      state.addSoldier(20 + row * 20, y, TEAM_BLUE, Math.PI);
    }
  }
  const sim = new Simulation(state);
  sim.startBattle();
  const spatial = new SpatialHash();
  spatial.rebuild(state);
  state.intellect[state.redCompanyLeader[0]] = 85;
  state.intellect[state.blueCompanyLeader[0]] = 85;
  updateCompanyCommands(state, spatial, 1 / 60);
  resolveCompanyObjectives(state);
  updateCompanyLeaderAnchors(state);
  assert.equal(state.redCompanyLeaderAnchorValid[0], 1);
  assert.equal(state.blueCompanyLeaderAnchorValid[0], 1);
  assert.ok(Math.abs(state.redCompanyLeaderAnchorX[0] + state.blueCompanyLeaderAnchorX[0]) < 1e-4);
  assert.ok(Math.abs(state.redCompanyLeaderAnchorY[0] - state.blueCompanyLeaderAnchorY[0]) < 1e-4);
});

test('Phase 5B: anchor state clears on deployment reset and deterministic runs match', () => {
  function snapshot() {
    const { state, sim } = createCompanyBattle();
    const initial = {
      x: Array.from(state.redCompanyLeaderAnchorX.slice(0, state.redCompanyCount)),
      y: Array.from(state.redCompanyLeaderAnchorY.slice(0, state.redCompanyCount)),
      valid: Array.from(state.redCompanyLeaderAnchorValid.slice(0, state.redCompanyCount)),
    };
    sim.resetToDeployment();
    return {
      initial,
      cleared: {
        x: Array.from(state.redCompanyLeaderAnchorX),
        y: Array.from(state.redCompanyLeaderAnchorY),
        valid: Array.from(state.redCompanyLeaderAnchorValid),
      },
    };
  }
  const first = snapshot();
  const second = snapshot();
  assert.deepEqual(first, second);
  assert.equal(first.initial.valid[0], 1);
  assert.ok(first.cleared.valid.every(value => value === 0));
  assert.ok(first.cleared.x.every(value => value === 0));
  assert.ok(first.cleared.y.every(value => value === 0));
});
