import test from 'node:test';
import assert from 'node:assert/strict';
import { WorldState } from '../../src/sim/state.js';
import { updateCompanySectorCoordination } from '../../src/sim/companySectors.js';
import { reassignCompanyLeader } from '../../src/sim/companies.js';
import {
  TEAM_RED,
  TEAM_BLUE,
  COMPANY_SIZE,
  COMPANY_SUBUNIT_SIZE,
} from '../../src/sim/constants.js';

const SUBUNITS_PER_COMPANY = Math.ceil(COMPANY_SIZE / COMPANY_SUBUNIT_SIZE);

function createBattle(teamSize = 500) {
  const state = new WorldState(teamSize * 2);
  for (let i = 0; i < teamSize; i++) {
    state.addSoldier(-100, i, TEAM_RED, 0);
    state.addSoldier(100, i, TEAM_BLUE, Math.PI);
  }
  state.assignCompanies();
  state.redCompanyObservationValid.fill(1);
  state.blueCompanyObservationValid.fill(1);
  return state;
}

function companyMembers(state, team, companyId) {
  const members = [];
  for (let soldier = 0; soldier < state.count; soldier++) {
    if (state.team[soldier] === team && state.companyId[soldier] === companyId) {
      members.push(soldier);
    }
  }
  return members;
}

function eliminateCompany(state, team, companyId) {
  for (const soldier of companyMembers(state, team, companyId)) {
    state.alive[soldier] = 0;
  }
  return reassignCompanyLeader(state, team, companyId);
}

function setCompanyMorale(state, companyId, morale) {
  for (const soldier of companyMembers(state, TEAM_RED, companyId)) {
    state.morale[soldier] = morale;
  }
}

function setCompanyAliveCount(state, team, companyId, targetAlive) {
  const members = companyMembers(state, team, companyId).sort(
    (left, right) => state.companySlot[left] - state.companySlot[right]
  );
  assert.ok(targetAlive >= 0 && targetAlive <= members.length);
  for (let i = targetAlive; i < members.length; i++) {
    state.alive[members[i]] = 0;
  }
}

function killCohort(state, companyId, subunitId) {
  for (const soldier of companyMembers(state, TEAM_RED, companyId)) {
    if (Math.floor(state.companySlot[soldier] / COMPANY_SUBUNIT_SIZE) === subunitId) {
      state.alive[soldier] = 0;
    }
  }
}

function setCohortAliveCount(state, companyId, subunitId, targetAlive) {
  const members = companyMembers(state, TEAM_RED, companyId)
    .filter(soldier => Math.floor(state.companySlot[soldier] / COMPANY_SUBUNIT_SIZE) === subunitId)
    .sort((left, right) => state.companySlot[left] - state.companySlot[right]);
  assert.ok(targetAlive >= 0 && targetAlive <= members.length);
  for (let i = targetAlive; i < members.length; i++) {
    state.alive[members[i]] = 0;
  }
}

function moveCohortIntoSector(state, donorId, subunitId, destinationId) {
  const x = state.redCompanySectorCenterX[destinationId];
  const y = state.redCompanySectorCenterY[destinationId];
  for (const soldier of companyMembers(state, TEAM_RED, donorId)) {
    if (Math.floor(state.companySlot[soldier] / COMPANY_SUBUNIT_SIZE) !== subunitId) continue;
    state.x[soldier] = x;
    state.y[soldier] = y;
  }
}

function orderIndex(companyId, subunitId) {
  return companyId * SUBUNITS_PER_COMPANY + subunitId;
}

function activeOrdersFor(state, destinationId) {
  const active = [];
  for (let companyId = 0; companyId < state.redCompanyCount; companyId++) {
    for (let subunitId = 0; subunitId < SUBUNITS_PER_COMPANY; subunitId++) {
      if (
        state.redCompanySubunitSupportSector[orderIndex(companyId, subunitId)] === destinationId
      ) {
        active.push({ companyId, subunitId });
      }
    }
  }
  return active;
}

test('simultaneous adjacent eliminations remain unowned when no company can safely inherit the full block', () => {
  const state = createBattle();
  const oldMax = state.redCompanySectorMax[0];
  const membership = Array.from(state.companyId.slice(0, state.count));
  const slots = Array.from(state.companySlot.slice(0, state.count));

  eliminateCompany(state, TEAM_RED, 1);
  eliminateCompany(state, TEAM_RED, 2);
  updateCompanySectorCoordination(state, 0.5);

  assert.equal(state.redCompanySectorAbandoned[1], 1);
  assert.equal(state.redCompanySectorAbandoned[2], 1);
  assert.equal(state.redCompanySectorExpanded[0], 0);
  assert.equal(state.redCompanySectorExpanded[3], 0);
  assert.equal(state.redCompanySectorOwner[1], -1);
  assert.equal(state.redCompanySectorOwner[2], -1);
  assert.equal(state.redCompanySectorCoverageCount[0], COMPANY_SIZE);
  assert.equal(state.redCompanySectorCoverageCount[1], COMPANY_SIZE);
  assert.equal(state.redCompanySectorCoverageCount[2], COMPANY_SIZE);
  assert.equal(state.redCompanySectorCoverageCount[3], COMPANY_SIZE);
  assert.equal(state.redCompanySectorMax[0], oldMax);
  assert.equal(state.redCompanySectorAssignedCount[0], COMPANY_SIZE);
  assert.equal(state.redCompanyLeader[1], -1);
  assert.equal(state.redCompanyLeader[2], -1);
  assert.equal(state.redCompanyCount, 5);
  assert.deepEqual(Array.from(state.companyId.slice(0, state.count)), membership);
  assert.deepEqual(Array.from(state.companySlot.slice(0, state.count)), slots);
});

test('simultaneous edge eliminations remain unowned when the sole boundary owner cannot staff the full block', () => {
  const state = createBattle();
  const oldMin = state.redCompanySectorMin[2];

  eliminateCompany(state, TEAM_RED, 0);
  eliminateCompany(state, TEAM_RED, 1);
  updateCompanySectorCoordination(state, 0.5);

  assert.equal(state.redCompanySectorAbandoned[0], 1);
  assert.equal(state.redCompanySectorAbandoned[1], 1);
  assert.equal(state.redCompanySectorOwner[0], -1);
  assert.equal(state.redCompanySectorOwner[1], -1);
  assert.equal(state.redCompanySectorExpanded[2], 0);
  assert.equal(state.redCompanySectorCoverageCount[0], COMPANY_SIZE);
  assert.equal(state.redCompanySectorCoverageCount[1], COMPANY_SIZE);
  assert.equal(state.redCompanySectorCoverageCount[2], COMPANY_SIZE);
  assert.equal(state.redCompanySectorMin[2], oldMin);
});

test('an eliminated block remains explicitly unowned when neither boundary company is safe', () => {
  const state = createBattle();
  setCompanyMorale(state, 0, 0.2);
  setCompanyMorale(state, 3, 0.2);
  eliminateCompany(state, TEAM_RED, 1);
  eliminateCompany(state, TEAM_RED, 2);

  updateCompanySectorCoordination(state, 0.5);

  assert.equal(state.redCompanySectorAbandoned[1], 1);
  assert.equal(state.redCompanySectorAbandoned[2], 1);
  assert.equal(state.redCompanySectorOwner[1], -1);
  assert.equal(state.redCompanySectorOwner[2], -1);
  assert.equal(state.redCompanySectorExpanded[0], 0);
  assert.equal(state.redCompanySectorExpanded[3], 0);
});

test('a later elimination leaves previously inherited coverage unowned when no successor can safely cover it', () => {
  const state = createBattle();
  const oldMin = state.redCompanySectorMin[2];

  eliminateCompany(state, TEAM_RED, 1);
  updateCompanySectorCoordination(state, 0.5);
  assert.equal(state.redCompanySectorOwner[1], 0);
  assert.equal(state.redCompanySectorCoverageCount[0], 200);

  eliminateCompany(state, TEAM_RED, 0);
  updateCompanySectorCoordination(state, 0.5);

  assert.equal(state.redCompanySectorOwner[0], -1);
  assert.equal(state.redCompanySectorOwner[1], -1);
  assert.equal(state.redCompanySectorAbandoned[0], 1);
  assert.equal(state.redCompanySectorAbandoned[1], 1);
  assert.equal(state.redCompanySectorCoverageCount[0], 200);
  assert.equal(state.redCompanySectorCoverageCount[1], 0);
  assert.equal(state.redCompanySectorCoverageCount[2], COMPANY_SIZE);
  assert.equal(state.redCompanySectorExpanded[2], 0);
  assert.equal(state.redCompanySectorMin[2], oldMin);
});

test('separate eliminated blocks recheck post-transfer safety before reusing an expanded owner', () => {
  const state = createBattle();
  setCompanyMorale(state, 0, 0.2);
  setCompanyMorale(state, 4, 0.2);
  const expectedCenterY = (state.redCompanySectorCenterY[1] + state.redCompanySectorCenterY[2]) / 2;

  eliminateCompany(state, TEAM_RED, 1);
  eliminateCompany(state, TEAM_RED, 3);
  updateCompanySectorCoordination(state, 0.5);

  assert.equal(state.redCompanySectorOwner[1], 2);
  assert.equal(state.redCompanySectorOwner[3], -1);
  assert.equal(state.redCompanySectorCoverageCount[2], 200);
  assert.equal(state.redCompanySectorCoverageCount[3], COMPANY_SIZE);
  assert.ok(Math.abs(state.redCompanySectorCenterY[2] - expectedCenterY) < 0.001);
  assert.equal(state.redCompanySectorExpanded[2], 1);
});

test('simultaneous requests sharing one donor receive distinct cohorts deterministically', () => {
  const state = createBattle();
  setCompanyMorale(state, 0, 0.2);
  setCompanyMorale(state, 4, 0.2);
  state.redCompanyVisibleEnemyCount[1] = 40;
  state.redCompanyVisibleEnemyCount[3] = 40;

  updateCompanySectorCoordination(state, 0.5);

  assert.equal(state.redCompanySectorNeed[1], 10);
  assert.equal(state.redCompanySectorNeed[3], 10);
  assert.equal(state.redCompanySubunitSupportSector[orderIndex(2, 8)], 1);
  assert.equal(state.redCompanySubunitSupportSector[orderIndex(2, 9)], 3);
  assert.equal(activeOrdersFor(state, 1).length, 1);
  assert.equal(activeOrdersFor(state, 3).length, 1);
});

test('one request can be filled by two distinct adjacent donors', () => {
  const state = createBattle();
  state.redCompanyVisibleEnemyCount[2] = 80;

  updateCompanySectorCoordination(state, 0.5);

  assert.equal(state.redCompanySectorNeed[2], 20);
  assert.equal(state.redCompanySubunitSupportSector[orderIndex(1, 8)], 2);
  assert.equal(state.redCompanySubunitSupportSector[orderIndex(3, 8)], 2);
  assert.deepEqual(
    activeOrdersFor(state, 2)
      .map(order => order.companyId)
      .sort((a, b) => a - b),
    [1, 3]
  );
});

test('partially depleted cohorts cannot overfill the remaining support need', () => {
  const state = createBattle(250);
  setCohortAliveCount(state, 0, 8, 8);
  setCohortAliveCount(state, 0, 9, 8);
  setCompanyMorale(state, 2, 0.2);
  state.redCompanyVisibleEnemyCount[1] = 40;

  updateCompanySectorCoordination(state, 0.5);

  assert.equal(state.redCompanySectorNeed[1], 10);
  assert.equal(state.redCompanySubunitSupportSector[orderIndex(0, 8)], 1);
  assert.equal(
    state.redCompanySubunitSupportSector[orderIndex(0, 9)],
    -1,
    'the second eight-member cohort cannot be added to a request with only two members remaining'
  );
  const incoming = activeOrdersFor(state, 1).reduce((sum, order) => {
    const cohortMembers = companyMembers(state, TEAM_RED, order.companyId).filter(
      soldier =>
        state.alive[soldier] &&
        Math.floor(state.companySlot[soldier] / COMPANY_SUBUNIT_SIZE) === order.subunitId
    );
    return sum + cohortMembers.length;
  }, 0);
  assert.equal(incoming, 8);
  assert.ok(incoming <= state.redCompanySectorNeed[1]);
});

test('a fully depleted dispatched cohort is released and cannot remain stale incoming support', () => {
  const state = createBattle(250);
  state.redCompanyVisibleEnemyCount[1] = 40;
  updateCompanySectorCoordination(state, 0.5);
  assert.equal(state.redCompanySubunitSupportSector[orderIndex(0, 8)], 1);

  killCohort(state, 0, 8);
  updateCompanySectorCoordination(state, 0.5);

  assert.equal(state.redCompanySubunitSupportSector[orderIndex(0, 8)], -1);
  assert.equal(state.redCompanySubunitSupportSector[orderIndex(0, 9)], 1);
  assert.equal(activeOrdersFor(state, 1).length, 1);
});

test('a leader can be replaced without disturbing its active reinforcement cohort', () => {
  const state = createBattle(250);
  state.redCompanyVisibleEnemyCount[1] = 40;
  updateCompanySectorCoordination(state, 0.5);
  const originalLeader = state.redCompanyLeader[0];
  assert.equal(state.redCompanySubunitSupportSector[orderIndex(0, 8)], 1);

  state.alive[originalLeader] = 0;
  const replacement = reassignCompanyLeader(state, TEAM_RED, 0);
  assert.notEqual(replacement, -1);
  assert.equal(state.companyId[replacement], 0);
  assert.notEqual(replacement, originalLeader);

  updateCompanySectorCoordination(state, 0.5);

  assert.equal(state.redCompanyLeader[0], replacement);
  assert.equal(state.redCompanySubunitSupportSector[orderIndex(0, 8)], 1);
  assert.equal(activeOrdersFor(state, 1).length, 1);
});

test('simultaneous destination eliminations cancel in-flight cohorts and reorganise the whole block', () => {
  const state = createBattle();
  state.redCompanyVisibleEnemyCount[1] = 40;
  state.redCompanyVisibleEnemyCount[2] = 40;
  updateCompanySectorCoordination(state, 0.5);

  assert.equal(state.redCompanySubunitSupportSector[orderIndex(0, 8)], 1);
  assert.equal(state.redCompanySubunitSupportSector[orderIndex(3, 8)], 2);
  moveCohortIntoSector(state, 0, 8, 1);
  moveCohortIntoSector(state, 3, 8, 2);

  eliminateCompany(state, TEAM_RED, 1);
  eliminateCompany(state, TEAM_RED, 2);
  updateCompanySectorCoordination(state, 0.5);

  assert.equal(state.redCompanySectorOwner[1], -1);
  assert.equal(state.redCompanySectorOwner[2], -1);
  assert.equal(state.redCompanySubunitSupportSector[orderIndex(0, 8)], -2);
  assert.equal(state.redCompanySubunitSupportSector[orderIndex(3, 8)], -2);
  assert.ok(
    !activeOrdersFor(state, 1).length && !activeOrdersFor(state, 2).length,
    'no cohort remains committed to either eliminated destination'
  );
});

test('eliminating a donor clears all orders owned by its now-empty cohorts', () => {
  const state = createBattle(250);
  state.redCompanyVisibleEnemyCount[1] = 40;
  updateCompanySectorCoordination(state, 0.5);
  moveCohortIntoSector(state, 0, 8, 1);
  assert.equal(state.redCompanySubunitSupportSector[orderIndex(0, 8)], 1);

  eliminateCompany(state, TEAM_RED, 0);
  updateCompanySectorCoordination(state, 0.5);

  assert.equal(state.redCompanyLeader[0], -1);
  assert.equal(state.redCompanySubunitSupportSector[orderIndex(0, 8)], -1);
  assert.equal(state.redCompanySubunitSupportSector[orderIndex(0, 9)], -1);
  assert.equal(activeOrdersFor(state, 1).length, 1);
  assert.equal(activeOrdersFor(state, 1)[0].companyId, 2);
});

test('request, casualty, partial relief, recall and redeployment form one stable lifecycle trace', () => {
  const state = createBattle(250);
  const membership = Array.from(state.companyId.slice(0, state.count));
  const slots = Array.from(state.companySlot.slice(0, state.count));
  state.redCompanyVisibleEnemyCount[1] = 80;

  updateCompanySectorCoordination(state, 0.5);
  assert.equal(state.redCompanySectorNeed[1], 20);
  assert.equal(state.redCompanySubunitSupportSector[orderIndex(0, 8)], 1);
  assert.equal(state.redCompanySubunitSupportSector[orderIndex(0, 9)], 1);

  const casualty = companyMembers(state, TEAM_RED, 0).find(
    soldier => state.companySlot[soldier] === 50
  );
  assert.notEqual(casualty, undefined);
  state.alive[casualty] = 0;
  state.redCompanyVisibleEnemyCount[1] = 40;
  updateCompanySectorCoordination(state, 0.5);

  assert.equal(state.redCompanySectorNeed[1], 10);
  assert.equal(state.redCompanySubunitSupportSector[orderIndex(0, 8)], 1);
  assert.equal(state.redCompanySubunitSupportSector[orderIndex(0, 9)], -2);

  updateCompanySectorCoordination(state, 0.5);
  assert.equal(state.redCompanySubunitSupportSector[orderIndex(0, 9)], -1);

  state.redCompanyVisibleEnemyCount[1] = 0;
  updateCompanySectorCoordination(state, 0.5);
  updateCompanySectorCoordination(state, 0.5);
  updateCompanySectorCoordination(state, 0.5);
  assert.equal(state.redCompanySectorNeed[1], 0);
  updateCompanySectorCoordination(state, 0.5);
  assert.equal(state.redCompanySubunitSupportSector[orderIndex(0, 8)], -1);

  state.redCompanyVisibleEnemyCount[1] = 40;
  updateCompanySectorCoordination(state, 0.5);
  assert.equal(state.redCompanySectorNeed[1], 10);
  assert.equal(state.redCompanySubunitSupportSector[orderIndex(0, 8)], 1);
  assert.equal(state.alive[casualty], 0);
  assert.deepEqual(Array.from(state.companyId.slice(0, state.count)), membership);
  assert.deepEqual(Array.from(state.companySlot.slice(0, state.count)), slots);
});

test('company assignment clear resets sector owner and coverage metadata', () => {
  const state = createBattle();
  eliminateCompany(state, TEAM_RED, 1);
  updateCompanySectorCoordination(state, 0.5);
  assert.equal(state.redCompanySectorOwner[1], 0);

  state.clearCompanyAssignments();

  assert.ok(state.redCompanySectorOwner.every(owner => owner === -1));
  assert.ok(state.blueCompanySectorOwner.every(owner => owner === -1));
  assert.ok(state.redCompanySectorCoverageCount.every(count => count === 0));
  assert.ok(state.blueCompanySectorCoverageCount.every(count => count === 0));
});

test('an expanded sector cannot donate based only on its original company size', () => {
  const state = createBattle();
  eliminateCompany(state, TEAM_RED, 0);
  updateCompanySectorCoordination(state, 0.5);

  assert.equal(state.redCompanySectorOwner[0], 1);
  assert.equal(state.redCompanySectorCoverageCount[1], 200);
  assert.equal(state.redCompanySectorAssignedCount[1], 100);

  setCompanyMorale(state, 3, 0.2);
  state.redCompanyVisibleEnemyCount[2] = 40;
  updateCompanySectorCoordination(state, 0.5);

  assert.equal(state.redCompanySectorNeed[2], 10);
  assert.equal(
    state.redCompanySubunitSupportSector[orderIndex(1, 8)],
    -1,
    'the expanded owner keeps its reserves because the post-departure strength would not cover 200 responsibility units'
  );
  assert.equal(state.redCompanySubunitSupportSector[orderIndex(1, 9)], -1);
});

test('reorganisation does not transfer an eliminated block to a negative-margin boundary owner', () => {
  const state = createBattle();

  setCompanyAliveCount(state, TEAM_RED, 0, 40);
  setCompanyAliveCount(state, TEAM_RED, 3, 40);
  eliminateCompany(state, TEAM_RED, 1);
  eliminateCompany(state, TEAM_RED, 2);
  updateCompanySectorCoordination(state, 0.5);

  assert.equal(state.redCompanySectorAliveCount[0], 40);
  assert.equal(state.redCompanySectorAliveCount[3], 40);
  assert.equal(state.redCompanySectorOwner[1], -1);
  assert.equal(state.redCompanySectorOwner[2], -1);
  assert.equal(state.redCompanySectorAbandoned[1], 1);
  assert.equal(state.redCompanySectorAbandoned[2], 1);
  assert.equal(state.redCompanySectorExpanded[0], 0);
  assert.equal(state.redCompanySectorExpanded[3], 0);
  assert.equal(state.redCompanySectorCoverageCount[1], 100);
  assert.equal(state.redCompanySectorCoverageCount[2], 100);
});
