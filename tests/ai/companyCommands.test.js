import test from 'node:test';
import assert from 'node:assert/strict';
import { WorldState } from '../../src/sim/state.js';
import { SpatialHash } from '../../src/sim/spatial.js';
import { Simulation } from '../../src/sim/sim.js';
import { reassignCompanyLeader } from '../../src/sim/companies.js';
import { updateCompanyCommands } from '../../src/sim/companyAI.js';
import { canSee } from '../../src/sim/perception.js';
import {
  TEAM_RED,
  TEAM_BLUE,
  INTELLECT_MID,
  INTELLECT_HIGH,
  COMPANY_COMMAND_NONE,
  COMPANY_COMMAND_CHARGE,
  COMPANY_COMMAND_ADVANCE,
  COMPANY_COMMAND_FLANK,
  COMPANY_COMMAND_UPDATE_INTERVAL,
  COMPANY_FLANK_OFFSET,
} from '../../src/sim/constants.js';

function createBattle() {
  const state = new WorldState(8);
  state.addSoldier(-80, 0, TEAM_RED, 0);
  state.addSoldier(-100, -10, TEAM_RED, 0);
  state.addSoldier(70, 0, TEAM_BLUE, Math.PI);
  state.addSoldier(80, 20, TEAM_BLUE, Math.PI);
  state.assignCompanies();

  const spatial = new SpatialHash();
  spatial.rebuild(state);
  return { state, spatial };
}

function redCommand(state, field) {
  return state[field][0];
}

test('company perception uses the same normal range and field-of-view rules as soldiers', () => {
  const { state } = createBattle();
  const redLeader = state.redCompanyLeader[0];
  const visibleEnemy = state.blueCompanyLeader[0];

  assert.equal(canSee(state, redLeader, visibleEnemy), true);
  state.facing[redLeader] = Math.PI;
  assert.equal(canSee(state, redLeader, visibleEnemy), false);

  state.facing[redLeader] = 0;
  state.x[visibleEnemy] = state.x[redLeader] + state.configOf(redLeader).perceptionRange + 1;
  assert.equal(canSee(state, redLeader, visibleEnemy), false);
});

test('company command tiers use non-overlapping intellect boundaries', () => {
  const { state, spatial } = createBattle();
  const leader = state.redCompanyLeader[0];
  const cases = [
    { intellect: 0, expected: COMPANY_COMMAND_CHARGE },
    { intellect: 84, expected: COMPANY_COMMAND_CHARGE },
    { intellect: INTELLECT_MID, expected: COMPANY_COMMAND_ADVANCE },
    { intellect: 169, expected: COMPANY_COMMAND_ADVANCE },
    { intellect: INTELLECT_HIGH, expected: COMPANY_COMMAND_FLANK },
    { intellect: 255, expected: COMPANY_COMMAND_FLANK },
  ];

  for (const { intellect, expected } of cases) {
    state.intellect[leader] = intellect;
    state.redCompanyCommandLeader[0] = -1;
    updateCompanyCommands(state, spatial, 1 / 60);
    assert.equal(redCommand(state, 'redCompanyCommandIntent'), expected);
  }
});

test('low-intellect company charges the nearest visible enemy', () => {
  const { state, spatial } = createBattle();
  const leader = state.redCompanyLeader[0];
  state.intellect[leader] = 84;

  updateCompanyCommands(state, spatial, 1 / 60);

  assert.equal(redCommand(state, 'redCompanyCommandIntent'), COMPANY_COMMAND_CHARGE);
  assert.equal(redCommand(state, 'redCompanyObjectiveX'), state.x[state.blueCompanyLeader[0]]);
  assert.equal(redCommand(state, 'redCompanyObjectiveY'), state.y[state.blueCompanyLeader[0]]);
});

test('mid-intellect company advances toward the centroid of visible enemies', () => {
  const { state, spatial } = createBattle();
  const leader = state.redCompanyLeader[0];
  state.intellect[leader] = 85;

  updateCompanyCommands(state, spatial, 1 / 60);

  assert.equal(redCommand(state, 'redCompanyCommandIntent'), COMPANY_COMMAND_ADVANCE);
  assert.equal(redCommand(state, 'redCompanyObjectiveX'), 75);
  assert.equal(redCommand(state, 'redCompanyObjectiveY'), 10);
});

test('high-intellect company selects a deterministic lateral flank objective', () => {
  const { state, spatial } = createBattle();
  const leader = state.redCompanyLeader[0];
  state.intellect[leader] = 170;

  updateCompanyCommands(state, spatial, 1 / 60);

  assert.equal(redCommand(state, 'redCompanyCommandIntent'), COMPANY_COMMAND_FLANK);
  const dx = 75 - state.x[leader];
  const dy = 10 - state.y[leader];
  const length = Math.hypot(dx, dy);
  const expectedX = 75 - (dy / length) * COMPANY_FLANK_OFFSET;
  const expectedY = 10 + (dx / length) * COMPANY_FLANK_OFFSET;
  assert.ok(Math.abs(redCommand(state, 'redCompanyObjectiveX') - expectedX) < 1e-4);
  assert.ok(Math.abs(redCommand(state, 'redCompanyObjectiveY') - expectedY) < 1e-4);
});

test('red and blue companies keep independent commands for the same local company ID', () => {
  const { state, spatial } = createBattle();
  const redLeader = state.redCompanyLeader[0];
  const blueLeader = state.blueCompanyLeader[0];
  state.intellect[redLeader] = 0;
  state.intellect[blueLeader] = 85;

  updateCompanyCommands(state, spatial, 1 / 60);

  assert.equal(state.redCompanyCommandIntent[0], COMPANY_COMMAND_CHARGE);
  assert.equal(state.blueCompanyCommandIntent[0], COMPANY_COMMAND_ADVANCE);
  assert.equal(state.blueCompanyObjectiveX[0], -90);
  assert.equal(state.blueCompanyObjectiveY[0], -5);
  assert.equal(state.redCompanyCommandLeader[0], redLeader);
  assert.equal(state.blueCompanyCommandLeader[0], blueLeader);
});

test('company objectives refresh when their command timer expires', () => {
  const { state, spatial } = createBattle();
  const leader = state.redCompanyLeader[0];
  state.intellect[leader] = 85;

  updateCompanyCommands(state, spatial, 1 / 60);
  assert.equal(state.redCompanyObjectiveX[0], 75);
  assert.equal(state.redCompanyObjectiveY[0], 10);

  state.x[state.blueCompanyLeader[0]] = 90;
  state.x[state.blueCompanyLeader[0] === 2 ? 3 : 2] = 95;
  spatial.rebuild(state);

  updateCompanyCommands(state, spatial, 0.2);
  assert.equal(state.redCompanyObjectiveX[0], 75, 'order remains stable before its timer expires');
  assert.ok(Math.abs(state.redCompanyCommandTimer[0] - 0.3) < 1e-6);

  updateCompanyCommands(state, spatial, 0.31);
  assert.equal(state.redCompanyObjectiveX[0], 92.5);
  assert.equal(state.redCompanyObjectiveY[0], 10);
});

test('companies without a visible enemy use the central objective fallback', () => {
  const { state, spatial } = createBattle();
  const leader = state.redCompanyLeader[0];
  state.facing[leader] = Math.PI;
  state.intellect[leader] = 255;

  updateCompanyCommands(state, spatial, 1 / 60);

  assert.equal(redCommand(state, 'redCompanyCommandIntent'), COMPANY_COMMAND_ADVANCE);
  assert.equal(redCommand(state, 'redCompanyObjectiveX'), 0);
  assert.equal(redCommand(state, 'redCompanyObjectiveY'), 0);
});

test('company commands update on a timer and immediately when the leader changes', () => {
  const { state, spatial } = createBattle();
  const oldLeader = state.redCompanyLeader[0];
  state.intellect[oldLeader] = 0;

  updateCompanyCommands(state, spatial, 1 / 60);
  assert.equal(state.redCompanyCommandLeader[0], oldLeader);
  assert.equal(state.redCompanyCommandTimer[0], COMPANY_COMMAND_UPDATE_INTERVAL);

  const nextLeader = state.companyId.findIndex(
    (companyId, index) =>
      index < state.count &&
      state.team[index] === TEAM_RED &&
      companyId === 0 &&
      index !== oldLeader
  );
  assert.ok(nextLeader >= 0);
  state.alive[oldLeader] = 0;
  state.intellect[nextLeader] = 200;
  assert.equal(reassignCompanyLeader(state, TEAM_RED, 0), nextLeader);

  spatial.rebuild(state);
  updateCompanyCommands(state, spatial, 1 / 60);

  assert.equal(state.redCompanyCommandLeader[0], nextLeader);
  assert.equal(state.redCompanyCommandIntent[0], COMPANY_COMMAND_FLANK);
});

test('empty companies clear their previous command and objective', () => {
  const { state, spatial } = createBattle();
  for (let i = 0; i < state.count; i++) {
    if (state.team[i] === TEAM_RED && state.companyId[i] === 0) state.alive[i] = 0;
  }
  assert.equal(reassignCompanyLeader(state, TEAM_RED, 0), -1);

  spatial.rebuild(state);
  updateCompanyCommands(state, spatial, 1 / 60);

  assert.equal(state.redCompanyCommandIntent[0], COMPANY_COMMAND_NONE);
  assert.equal(state.redCompanyObjectiveX[0], 0);
  assert.equal(state.redCompanyObjectiveY[0], 0);
  assert.equal(state.redCompanyCommandTimer[0], 0);
  assert.equal(state.redCompanyCommandLeader[0], -1);
});

test('company command state resets and rebuilds across battle lifecycle transitions', () => {
  const state = new WorldState(8);
  state.addSoldier(-80, 0, TEAM_RED, 0);
  state.addSoldier(-100, -10, TEAM_RED, 0);
  state.addSoldier(70, 0, TEAM_BLUE, Math.PI);
  state.addSoldier(80, 20, TEAM_BLUE, Math.PI);
  const sim = new Simulation(state);

  sim.startBattle();
  sim.step(1 / 60);
  assert.notEqual(state.redCompanyCommandIntent[0], COMPANY_COMMAND_NONE);

  sim.resetToDeployment();
  assert.equal(state.redCompanyCommandIntent[0], COMPANY_COMMAND_NONE);
  assert.equal(state.redCompanyCommandLeader[0], -1);
  assert.equal(state.redCompanyCommandTimer[0], 0);

  sim.startBattle();
  sim.step(1 / 60);
  assert.notEqual(state.redCompanyCommandIntent[0], COMPANY_COMMAND_NONE);

  sim.clearAll();
  assert.equal(state.redCompanyCommandIntent[0], COMPANY_COMMAND_NONE);
  assert.equal(state.redCompanyCommandLeader[0], -1);
});

test('company command decisions are deterministic and do not directly modify soldier movement', () => {
  function snapshot() {
    const { state, spatial } = createBattle();
    const leader = state.redCompanyLeader[0];
    state.intellect[leader] = 200;
    state.moveX.fill(0.25, 0, state.count);
    state.moveY.fill(-0.5, 0, state.count);
    const beforeX = Array.from(state.moveX.slice(0, state.count));
    const beforeY = Array.from(state.moveY.slice(0, state.count));

    updateCompanyCommands(state, spatial, 1 / 60);

    return {
      intent: state.redCompanyCommandIntent[0],
      x: state.redCompanyObjectiveX[0],
      y: state.redCompanyObjectiveY[0],
      leader: state.redCompanyCommandLeader[0],
      moveX: Array.from(state.moveX.slice(0, state.count)),
      moveY: Array.from(state.moveY.slice(0, state.count)),
      beforeX,
      beforeY,
    };
  }

  const first = snapshot();
  const second = snapshot();
  assert.deepEqual(first, second);
  assert.deepEqual(first.moveX, first.beforeX);
  assert.deepEqual(first.moveY, first.beforeY);
});
