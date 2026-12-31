import test from 'node:test';
import assert from 'node:assert/strict';
import { WorldState } from '../../src/sim/state.js';
import {
  updateCompanySectorCoordination,
  clearCompanyReinforcementOrders,
} from '../../src/sim/companySectors.js';
import { applyCompanySteer } from '../../src/sim/companyMovement.js';
import { resolveCompanyObjectives } from '../../src/sim/companyCommands.js';
import { TEAM_RED, TEAM_BLUE, COMPANY_SIZE } from '../../src/sim/constants.js';

function createThreeCompanyBattle() {
  const state = new WorldState(500);
  for (let i = 0; i < 250; i++) {
    const y = i;
    state.addSoldier(-100, y, TEAM_RED, 0);
    state.addSoldier(100, y, TEAM_BLUE, Math.PI);
  }
  state.assignCompanies();
  state.redCompanyObservationValid.fill(1);
  state.blueCompanyObservationValid.fill(1);
  return state;
}

function supportOrders(state, team = TEAM_RED) {
  const orders =
    team === TEAM_RED
      ? state.redCompanySubunitSupportSector
      : state.blueCompanySubunitSupportSector;
  return orders;
}

function offsetCompany(state, team, companyId, dx, dy) {
  for (let soldier = 0; soldier < state.count; soldier++) {
    if (state.team[soldier] !== team || state.companyId[soldier] !== companyId) continue;
    state.x[soldier] += dx;
    state.y[soldier] += dy;
  }
}

function setCompanyAliveCount(state, team, companyId, targetAlive) {
  const members = [];
  for (let soldier = 0; soldier < state.count; soldier++) {
    if (state.team[soldier] === team && state.companyId[soldier] === companyId) {
      members.push(soldier);
    }
  }
  assert.ok(targetAlive >= 0 && targetAlive <= members.length);
  members.sort((left, right) => state.companySlot[left] - state.companySlot[right]);
  const casualties = members.length - targetAlive;
  const pairs = Math.floor(casualties / 2);
  for (let i = 0; i < pairs; i++) {
    state.alive[members[i]] = 0;
    state.alive[members[members.length - 1 - i]] = 0;
  }
  if (casualties % 2 === 1) state.alive[members[Math.floor(members.length / 2)]] = 0;
}

test('single-company teams do not run network isolation or receive recovery flags', () => {
  const state = new WorldState(100);
  for (let i = 0; i < 50; i++) {
    state.addSoldier(-100, i, TEAM_RED, 0);
    state.addSoldier(100, i, TEAM_BLUE, Math.PI);
  }
  state.assignCompanies();
  state.redCompanyObservationValid.fill(1);
  state.blueCompanyObservationValid.fill(1);

  updateCompanySectorCoordination(state, 0.5);
  resolveCompanyObjectives(state);

  assert.equal(state.redCompanyCount, 1);
  assert.equal(state.blueCompanyCount, 1);
  assert.ok(state.redCompanySectorIsolated.every(value => value === 0));
  assert.ok(state.blueCompanySectorIsolated.every(value => value === 0));
});

test('sector coordination requests the minimum useful support from an adjacent secure company', () => {
  const state = createThreeCompanyBattle();
  state.redCompanyVisibleEnemyCount[1] = 40;

  updateCompanySectorCoordination(state, 0.5);
  resolveCompanyObjectives(state);

  assert.equal(state.redCompanySectorNeed[1], 10);
  assert.equal(state.redCompanySubunitSupportSector[8], 1);
  assert.equal(state.redCompanySubunitSupportSector[9], -1);
  assert.equal(state.redCompanySectorAliveCount[0], 100);
  assert.equal(state.redCompanySectorAliveCount[1], 100);
  assert.equal(state.redCompanySectorAliveCount[2], 50);

  const activeOrders = Array.from(supportOrders(state).slice(0, 30)).filter(target => target === 1);
  assert.equal(activeOrders.length, 1, 'one ten-slot cohort meets the assessed need');
});

test('an understrength sector requests support when normal perception reports opposition', () => {
  const state = createThreeCompanyBattle();
  setCompanyAliveCount(state, TEAM_RED, 1, 75);
  state.redCompanyVisibleEnemyCount[1] = 20;

  updateCompanySectorCoordination(state, 0.5);
  resolveCompanyObjectives(state);

  assert.equal(state.redCompanySectorAliveCount[1], 75);
  assert.equal(state.redCompanySectorAssignedCount[1], 100);
  assert.equal(state.redCompanySectorNeed[1], 10);
  assert.equal(
    state.redCompanySubunitSupportSector[8],
    1,
    'the existing donor gate dispatches one reserve cohort to the understrength sector'
  );
});

test('a company just above the understrength threshold does not request support from that signal', () => {
  const state = createThreeCompanyBattle();
  setCompanyAliveCount(state, TEAM_RED, 1, 76);
  state.redCompanyVisibleEnemyCount[1] = 20;

  updateCompanySectorCoordination(state, 0.5);
  resolveCompanyObjectives(state);

  assert.equal(state.redCompanySectorNeed[1], 0);
  assert.ok(
    Array.from(supportOrders(state)).every(target => target === -1),
    'no support is dispatched solely because a company is slightly below full strength'
  );
});

test('understrength alone does not request support without visible opposition', () => {
  const state = createThreeCompanyBattle();
  setCompanyAliveCount(state, TEAM_RED, 1, 70);
  state.redCompanyVisibleEnemyCount[1] = 0;

  updateCompanySectorCoordination(state, 0.5);
  resolveCompanyObjectives(state);

  assert.equal(state.redCompanySectorNeed[1], 0);
  assert.ok(Array.from(supportOrders(state)).every(target => target === -1));
});

test('an isolated sector receives a friendly-network recovery objective', () => {
  const state = createThreeCompanyBattle();
  offsetCompany(state, TEAM_RED, 2, 0, 400);

  updateCompanySectorCoordination(state, 0.5);
  resolveCompanyObjectives(state);

  assert.equal(state.redCompanySectorIsolated[0], 0);
  assert.equal(state.redCompanySectorIsolated[1], 0);
  assert.equal(state.redCompanySectorIsolated[2], 1);
  assert.ok(
    state.blueCompanySectorIsolated.every(value => value === 0),
    'network isolation is team-local'
  );
  assert.equal(state.redCompanyObjectiveX[2], state.redCompanySectorLiveCenterX[1]);
  assert.equal(state.redCompanyObjectiveY[2], state.redCompanySectorLiveCenterY[1]);

  const soldier = Array.from({ length: state.count }, (_, index) => index).find(
    index =>
      state.alive[index] &&
      state.team[index] === TEAM_RED &&
      state.companyId[index] === 2 &&
      state.companySlot[index] < 80
  );
  assert.notEqual(soldier, undefined);
  const dx = state.redCompanyObjectiveX[2] - state.x[soldier];
  const dy = state.redCompanyObjectiveY[2] - state.y[soldier];
  const result = applyCompanySteer(state, soldier, 0, 0, true);
  assert.ok(
    result.steerX * dx + result.steerY * dy > 0,
    'target-free members receive a steering influence toward the network anchor'
  );
});

test('network recovery uses a smaller reconnect radius to prevent status oscillation', () => {
  const state = createThreeCompanyBattle();
  offsetCompany(state, TEAM_RED, 2, 0, 400);
  updateCompanySectorCoordination(state, 0.5);
  resolveCompanyObjectives(state);
  assert.equal(state.redCompanySectorIsolated[2], 1);

  // The sector is now within the normal link distance (220) but outside the
  // recovery distance (180), so it must remain isolated for this interval.
  offsetCompany(state, TEAM_RED, 2, 0, -275);
  updateCompanySectorCoordination(state, 0.5);
  resolveCompanyObjectives(state);
  assert.equal(state.redCompanySectorIsolated[2], 1);

  // At 175 units from the anchor it reconnects and its isolation state clears.
  offsetCompany(state, TEAM_RED, 2, 0, -25);
  updateCompanySectorCoordination(state, 0.5);
  resolveCompanyObjectives(state);
  assert.equal(state.redCompanySectorIsolated[2], 0);
});

test('isolated sectors under visible pressure request support from a connected safe donor', () => {
  const state = createThreeCompanyBattle();
  offsetCompany(state, TEAM_RED, 2, 0, 400);
  state.redCompanyVisibleEnemyCount[2] = 6;

  updateCompanySectorCoordination(state, 0.5);
  resolveCompanyObjectives(state);

  assert.equal(state.redCompanySectorIsolated[2], 1);
  assert.equal(state.redCompanySectorNeed[2], 10);
  assert.equal(
    state.redCompanySubunitSupportSector[18],
    2,
    'the central connected company dispatches one reserve cohort'
  );
});

test('a company under pressure cannot donate reserves even when it has available headcount', () => {
  const state = createThreeCompanyBattle();
  state.redCompanyVisibleEnemyCount[0] = 60;
  state.redCompanyVisibleEnemyCount[1] = 40;
  state.redCompanyVisibleEnemyCount[2] = 0;

  updateCompanySectorCoordination(state, 0.5);
  resolveCompanyObjectives(state);

  assert.ok(state.redCompanySectorNeed[0] > 0);
  assert.equal(state.redCompanySubunitSupportSector[8], -1);
  assert.equal(state.redCompanySubunitSupportSector[9], -1);
  assert.equal(state.redCompanySubunitSupportSector[24], 1);
});

test('no reinforcement is dispatched when every adjacent company would become insecure', () => {
  const state = createThreeCompanyBattle();
  state.redCompanyVisibleEnemyCount[0] = 60;
  state.redCompanyVisibleEnemyCount[1] = 40;
  state.redCompanyVisibleEnemyCount[2] = 30;

  updateCompanySectorCoordination(state, 0.5);
  resolveCompanyObjectives(state);

  assert.equal(state.redCompanySectorNeed[1], 10);
  assert.ok(
    Array.from(supportOrders(state).slice(0, 30)).every(target => target === -1),
    'an unsafe donor retains its reserves'
  );
});

test('reinforcing cohorts follow the receiving sector and override routine flank routing', () => {
  const state = createThreeCompanyBattle();
  state.redCompanyVisibleEnemyCount[1] = 40;
  updateCompanySectorCoordination(state, 0.5);
  resolveCompanyObjectives(state);

  const donor = Array.from(state.companyId.slice(0, state.count)).findIndex(
    (companyId, soldier) =>
      state.team[soldier] === TEAM_RED &&
      companyId === 0 &&
      state.companySlot[soldier] >= 80 &&
      state.companySlot[soldier] < 90
  );
  assert.ok(donor >= 0);

  state.redCompanyCommandIntent[0] = 3;
  state.redCompanyObjectiveX[0] = -100;
  state.redCompanyObjectiveY[0] = -100;
  state.redCompanyFlankDirY[0] = 1;

  const result = applyCompanySteer(state, donor, 0, 0, true);
  assert.ok(result.steerY > 0, 'the donor cohort is guided toward the receiving sector');
});

test('stable sectors trigger a return order, then restore the cohort to reserve status', () => {
  const state = createThreeCompanyBattle();
  state.redCompanyVisibleEnemyCount[1] = 40;
  updateCompanySectorCoordination(state, 0.5);
  resolveCompanyObjectives(state);
  assert.equal(state.redCompanySubunitSupportSector[8], 1);

  state.redCompanyVisibleEnemyCount[1] = 0;
  updateCompanySectorCoordination(state, 0.5);
  resolveCompanyObjectives(state);
  updateCompanySectorCoordination(state, 0.5);
  resolveCompanyObjectives(state);
  updateCompanySectorCoordination(state, 0.5);
  resolveCompanyObjectives(state);
  assert.equal(state.redCompanySectorNeed[1], 0);
  assert.equal(state.redCompanySubunitSupportSector[8], -2);

  updateCompanySectorCoordination(state, 0.5);
  resolveCompanyObjectives(state);
  assert.equal(state.redCompanySubunitSupportSector[8], -1);
});

test('eliminated sectors are absorbed by a secure neighbour without changing company membership', () => {
  const state = createThreeCompanyBattle();
  const oldMax = state.redCompanySectorMax[1];
  for (let soldier = 0; soldier < state.count; soldier++) {
    if (state.team[soldier] === TEAM_RED && state.companyId[soldier] === 1) {
      state.alive[soldier] = 0;
    }
  }

  updateCompanySectorCoordination(state, 0.5);
  resolveCompanyObjectives(state);

  assert.equal(state.redCompanySectorAbandoned[1], 1);
  assert.equal(state.redCompanySectorExpanded[0], 1);
  assert.equal(state.redCompanySectorMax[0], oldMax);
  assert.equal(state.redCompanySectorAssignedCount[0], COMPANY_SIZE);
  assert.equal(state.redCompanySectorAliveCount[1], 0);
});

test('sector coordination is team-local and leaves the opposing team unchanged', () => {
  const state = createThreeCompanyBattle();
  state.redCompanyVisibleEnemyCount[1] = 40;

  updateCompanySectorCoordination(state, 0.5);
  resolveCompanyObjectives(state);

  assert.equal(state.redCompanySectorNeed[1], 10);
  assert.ok(Array.from(state.blueCompanySubunitSupportSector).every(target => target === -1));
  assert.ok(state.blueCompanySectorNeed.every(need => need === 0));
});

test('sector coordination resets with company assignments', () => {
  const state = createThreeCompanyBattle();
  state.redCompanyVisibleEnemyCount[1] = 40;
  updateCompanySectorCoordination(state, 0.5);
  resolveCompanyObjectives(state);
  assert.equal(state.redCompanySubunitSupportSector[8], 1);

  state.clearCompanyAssignments();

  assert.ok(state.redCompanySubunitSupportSector.every(target => target === -1));
  assert.ok(state.blueCompanySubunitSupportSector.every(target => target === -1));
  assert.ok(state.redCompanySectorNeed.every(need => need === 0));
  assert.ok(state.redCompanySectorIsolated.every(value => value === 0));
  assert.ok(state.blueCompanySectorIsolated.every(value => value === 0));
  assert.equal(state.companySectorCoordinationTimer, 0);
});

test('battle-end cleanup clears temporary orders but preserves sector geometry', () => {
  const state = createThreeCompanyBattle();
  state.redCompanyVisibleEnemyCount[1] = 40;
  updateCompanySectorCoordination(state, 0.5);
  resolveCompanyObjectives(state);
  assert.notEqual(state.redCompanySubunitSupportSector[8], -1);
  const originalSectorMin = state.redCompanySectorMin[0];

  clearCompanyReinforcementOrders(state);

  assert.ok(state.redCompanySubunitSupportSector.every(target => target === -1));
  assert.ok(state.blueCompanySubunitSupportSector.every(target => target === -1));
  assert.ok(state.redCompanySectorNeed.every(need => need === 0));
  assert.ok(state.blueCompanySectorNeed.every(need => need === 0));
  assert.equal(state.redCompanySectorMin[0], originalSectorMin);
});

test('target-free members follow sector patrol waypoints when no command is active', () => {
  const state = createThreeCompanyBattle();
  state.redCompanyCommandIntent.fill(0);
  state.redCompanyObjectiveX.fill(0);
  state.redCompanyObjectiveY.fill(0);

  updateCompanySectorCoordination(state, 0.5);
  resolveCompanyObjectives(state);

  const companyId = 1;
  const soldier = Array.from({ length: state.count }, (_, index) => index).find(
    index =>
      state.alive[index] && state.team[index] === TEAM_RED && state.companyId[index] === companyId
  );
  assert.notEqual(soldier, undefined);

  const objectiveX = state.redCompanyObjectiveX[companyId];
  const objectiveY = state.redCompanyObjectiveY[companyId];
  const dx = objectiveX - state.x[soldier];
  const dy = objectiveY - state.y[soldier];
  const result = applyCompanySteer(state, soldier, 0, 0, true);

  assert.ok(result.steerX * dx + result.steerY * dy > 0);
});

test('companies without visible opposition patrol distinct waypoints inside their sectors', () => {
  const state = createThreeCompanyBattle();
  state.redCompanyObjectiveX.fill(0);
  state.redCompanyObjectiveY.fill(0);
  state.blueCompanyObjectiveX.fill(0);
  state.blueCompanyObjectiveY.fill(0);

  updateCompanySectorCoordination(state, 0.5);
  resolveCompanyObjectives(state);

  for (let companyId = 0; companyId < state.redCompanyCount; companyId++) {
    const x = state.redCompanyObjectiveX[companyId];
    const y = state.redCompanyObjectiveY[companyId];
    const axisX = state.companySectorAxisX[TEAM_RED];
    const axisY = state.companySectorAxisY[TEAM_RED];
    const projection = x * axisX + y * axisY;
    assert.ok(projection >= state.redCompanySectorMin[companyId]);
    assert.ok(projection <= state.redCompanySectorMax[companyId]);
    assert.ok(Number.isFinite(x) && Number.isFinite(y));
  }

  assert.notDeepEqual(
    Array.from(state.redCompanyObjectiveY.slice(0, state.redCompanyCount)),
    [0, 0, 0],
    'companies should receive sector-local patrol destinations'
  );
  for (let companyId = 0; companyId < state.redCompanyCount; companyId++) {
    assert.ok(
      Math.abs(state.redCompanyObjectiveX[companyId] + state.blueCompanyObjectiveX[companyId]) <
        1e-4,
      'mirrored teams should receive mirrored forward patrol waypoints'
    );
  }
});

test('reinforcement strength is reduced when sector need drops before disappearing', () => {
  const state = createThreeCompanyBattle();
  state.redCompanyVisibleEnemyCount[1] = 80;
  updateCompanySectorCoordination(state, 0.5);
  resolveCompanyObjectives(state);
  assert.equal(state.redCompanySectorNeed[1], 20);

  const activeBefore = Array.from(state.redCompanySubunitSupportSector).filter(
    target => target === 1
  ).length;
  assert.equal(activeBefore, 2);

  state.redCompanyVisibleEnemyCount[1] = 70;
  updateCompanySectorCoordination(state, 0.5);
  resolveCompanyObjectives(state);

  assert.equal(state.redCompanySectorNeed[1], 10);
  assert.equal(
    Array.from(state.redCompanySubunitSupportSector).filter(target => target === 1).length,
    1,
    'one cohort remains assigned to match the reduced need'
  );
  assert.equal(
    Array.from(state.redCompanySubunitSupportSector).filter(target => target === -2).length,
    1,
    'the excess cohort is ordered home'
  );
});

test('unknown observations cannot trigger sector patrol or be treated as a safe donor', () => {
  const state = createThreeCompanyBattle();
  state.redCompanyObservationValid.fill(0);
  state.redCompanyVisibleEnemyCount[1] = 40;

  updateCompanySectorCoordination(state, 0.5);

  assert.equal(state.redCompanySectorNeed[1], 0);
  assert.equal(state.redCompanySubunitSupportSector[8], -1);
  assert.equal(state.redCompanySubunitSupportSector[9], -1);
  assert.equal(state.redCompanySectorObjectiveValid[0], 0);
  assert.equal(state.redCompanySectorObjectiveValid[1], 0);
  assert.equal(state.redCompanySectorObjectiveValid[2], 0);
});

test('a fresh request cannot dispatch a cohort from a donor with an expired observation', () => {
  const state = createThreeCompanyBattle();
  state.redCompanyObservationValid[0] = 0;
  state.redCompanyVisibleEnemyCount[1] = 40;

  updateCompanySectorCoordination(state, 0.5);

  assert.equal(state.redCompanySectorNeed[1], 10);
  assert.equal(state.redCompanySubunitSupportSector[8], -1);
  assert.equal(state.redCompanySubunitSupportSector[9], -1);
});
