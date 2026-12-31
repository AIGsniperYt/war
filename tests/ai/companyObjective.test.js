import test from 'node:test';
import assert from 'node:assert/strict';
import { WorldState } from '../../src/sim/state.js';
import { SpatialHash } from '../../src/sim/spatial.js';
import { updateCompanyCommands, resolveCompanyObjectives } from '../../src/sim/companyCommands.js';
import {
  TEAM_RED,
  TEAM_BLUE,
  COMPANY_COMMAND_NONE,
  COMPANY_COMMAND_ADVANCE,
  COMPANY_COMMAND_HOLD,
  COMPANY_COMMAND_REGROUP,
  COMPANY_COMMAND_REPOSITION,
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

test('command and sector producers never share writable objective coordinates', () => {
  const { state, spatial } = createBattle();
  const leader = state.redCompanyLeader[0];
  state.intellect[leader] = 85;
  updateCompanyCommands(state, spatial, 1 / 60);
  resolveCompanyObjectives(state);

  const commandX = state.redCompanyCommandObjectiveX[0];
  const commandY = state.redCompanyCommandObjectiveY[0];
  state.redCompanySectorObjectiveX[0] = 500;
  state.redCompanySectorObjectiveY[0] = -250;
  state.redCompanySectorObjectiveValid[0] = 1;

  assert.equal(state.redCompanyCommandObjectiveX[0], commandX);
  assert.equal(state.redCompanyCommandObjectiveY[0], commandY);
  assert.equal(state.redCompanyObjectiveX[0], commandX);
  assert.equal(state.redCompanyObjectiveY[0], commandY);
});

test('multi-company Advance uses sector patrol/recovery only as its no-visibility fallback', () => {
  const { state, spatial } = createBattle();
  const leader = state.redCompanyLeader[0];
  state.redCompanyCount = 2;
  state.intellect[leader] = 85;

  updateCompanyCommands(state, spatial, 1 / 60);
  resolveCompanyObjectives(state);
  assert.equal(state.redCompanyCommandIntent[0], COMPANY_COMMAND_ADVANCE);
  assert.ok(state.redCompanyVisibleEnemyCount[0] > 0);
  assert.equal(state.redCompanyObjectiveX[0], state.redCompanyCommandObjectiveX[0]);

  state.redCompanySectorObjectiveX[0] = 440;
  state.redCompanySectorObjectiveY[0] = -120;
  state.redCompanySectorObjectiveValid[0] = 1;
  resolveCompanyObjectives(state);
  assert.equal(state.redCompanyObjectiveX[0], state.redCompanyCommandObjectiveX[0]);
  assert.equal(state.redCompanyObjectiveY[0], state.redCompanyCommandObjectiveY[0]);

  state.facing[leader] = Math.PI;
  state.redCompanyCommandTimer[0] = 0;
  spatial.rebuild(state);
  updateCompanyCommands(state, spatial, 1 / 60);
  resolveCompanyObjectives(state);

  assert.equal(state.redCompanyCommandIntent[0], COMPANY_COMMAND_ADVANCE);
  assert.equal(state.redCompanyVisibleEnemyCount[0], 0);
  assert.equal(state.redCompanyCommandObjectiveX[0], 0);
  assert.equal(state.redCompanyCommandObjectiveY[0], 0);
  assert.equal(state.redCompanyObjectiveX[0], 440);
  assert.equal(state.redCompanyObjectiveY[0], -120);
});

test('non-Advance command objectives remain authoritative over sector fallback', () => {
  const { state } = createBattle();
  const leader = state.redCompanyLeader[0];
  state.redCompanyCount = 2;
  state.redCompanyCommandLeader[0] = leader;
  state.redCompanySectorObjectiveX[0] = 400;
  state.redCompanySectorObjectiveY[0] = 300;
  state.redCompanySectorObjectiveValid[0] = 1;
  state.redCompanyVisibleEnemyCount[0] = 0;

  for (const intent of [
    COMPANY_COMMAND_HOLD,
    COMPANY_COMMAND_REGROUP,
    COMPANY_COMMAND_REPOSITION,
  ]) {
    state.redCompanyCommandIntent[0] = intent;
    state.redCompanyCommandObjectiveX[0] = 25 + intent;
    state.redCompanyCommandObjectiveY[0] = -50 - intent;
    resolveCompanyObjectives(state);
    assert.equal(state.redCompanyObjectiveX[0], 25 + intent);
    assert.equal(state.redCompanyObjectiveY[0], -50 - intent);
  }
});

test('sector objective is used when no current command exists and the company is alive', () => {
  const { state } = createBattle();
  const leader = state.redCompanyLeader[0];
  state.redCompanyCommandIntent[0] = COMPANY_COMMAND_NONE;
  state.redCompanyCommandLeader[0] = -1;
  state.redCompanySectorObjectiveX[0] = -275;
  state.redCompanySectorObjectiveY[0] = 95;
  state.redCompanySectorObjectiveValid[0] = 1;

  resolveCompanyObjectives(state);
  assert.equal(state.redCompanyObjectiveX[0], -275);
  assert.equal(state.redCompanyObjectiveY[0], 95);
  assert.equal(state.redCompanyLeader[0], leader);
});

test('empty companies cannot retain a stale sector or command objective', () => {
  const { state } = createBattle();
  const leader = state.redCompanyLeader[0];
  state.alive[leader] = 0;
  state.redCompanyLeader[0] = -1;
  state.redCompanyCommandLeader[0] = leader;
  state.redCompanyCommandIntent[0] = COMPANY_COMMAND_ADVANCE;
  state.redCompanyCommandObjectiveX[0] = 900;
  state.redCompanyCommandObjectiveY[0] = -900;
  state.redCompanySectorObjectiveX[0] = 600;
  state.redCompanySectorObjectiveY[0] = 600;
  state.redCompanySectorObjectiveValid[0] = 1;

  resolveCompanyObjectives(state);
  assert.equal(state.redCompanyObjectiveX[0], 0);
  assert.equal(state.redCompanyObjectiveY[0], 0);
});

test('command and sector objective proposals clear with company assignment lifecycle', () => {
  const { state } = createBattle();
  state.redCompanyCommandObjectiveX[0] = 1;
  state.redCompanyCommandObjectiveY[0] = 2;
  state.blueCompanyCommandObjectiveX[0] = 3;
  state.blueCompanyCommandObjectiveY[0] = 4;
  state.redCompanySectorObjectiveX[0] = 5;
  state.redCompanySectorObjectiveY[0] = 6;
  state.blueCompanySectorObjectiveX[0] = 7;
  state.blueCompanySectorObjectiveY[0] = 8;
  state.redCompanySectorObjectiveValid[0] = 1;
  state.blueCompanySectorObjectiveValid[0] = 1;

  state.clearCompanyAssignments();

  for (const field of [
    'redCompanyCommandObjectiveX',
    'redCompanyCommandObjectiveY',
    'blueCompanyCommandObjectiveX',
    'blueCompanyCommandObjectiveY',
    'redCompanySectorObjectiveX',
    'redCompanySectorObjectiveY',
    'blueCompanySectorObjectiveX',
    'blueCompanySectorObjectiveY',
    'redCompanySectorObjectiveValid',
    'blueCompanySectorObjectiveValid',
  ]) {
    assert.ok(
      state[field].every(value => value === 0),
      field
    );
  }
});
