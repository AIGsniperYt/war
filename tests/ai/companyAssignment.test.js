import test from 'node:test';
import assert from 'node:assert/strict';
import { WorldState } from '../../src/sim/state.js';
import { Simulation } from '../../src/sim/sim.js';
import {
  COMPANY_SIZE,
  MAX_COMPANIES_PER_TEAM,
  MAX_SOLDIERS,
  TEAM_RED,
  TEAM_BLUE,
} from '../../src/sim/constants.js';

function createDeployment(redCount, blueCount, capacity = redCount + blueCount) {
  const state = new WorldState(capacity);
  for (let i = 0; i < redCount; i++) {
    state.addSoldier(-1000 + (i % 50) * 2, Math.floor(i / 50) * 5, TEAM_RED, 0);
  }
  for (let i = 0; i < blueCount; i++) {
    state.addSoldier(1000 - (i % 50) * 2, Math.floor(i / 50) * 5, TEAM_BLUE, Math.PI);
  }
  return state;
}

function companyGroups(state, team) {
  const count = team === TEAM_RED ? state.redCompanyCount : state.blueCompanyCount;
  const groups = Array.from({ length: count }, () => []);
  for (let i = 0; i < state.count; i++) {
    if (!state.alive[i] || state.team[i] !== team) continue;
    const companyId = state.companyId[i];
    assert.ok(companyId >= 0 && companyId < count, `soldier ${i} has invalid company ${companyId}`);
    groups[companyId].push(i);
  }
  return groups;
}

function assertTeamAssignments(state, team, expectedCompanies) {
  const leaders = team === TEAM_RED ? state.redCompanyLeader : state.blueCompanyLeader;
  const groups = companyGroups(state, team);
  assert.equal(groups.length, expectedCompanies);

  for (let companyId = 0; companyId < groups.length; companyId++) {
    const members = groups[companyId];
    assert.ok(members.length > 0, `company ${companyId} must not be empty`);
    assert.ok(members.length <= COMPANY_SIZE, `company ${companyId} exceeds capacity`);

    const slots = members.map(id => state.companySlot[id]).sort((a, b) => a - b);
    assert.deepEqual(
      slots,
      Array.from({ length: members.length }, (_, index) => index),
      `company ${companyId} must have contiguous, unique slots`
    );

    const leader = leaders[companyId];
    assert.ok(members.includes(leader), `company ${companyId} leader must be one of its members`);
    assert.equal(state.team[leader], team, 'company leader must belong to its own team');
  }

  for (let i = 0; i < state.count; i++) {
    if (!state.alive[i] || state.team[i] !== team) continue;
    assert.ok(state.intellect[i] >= 0 && state.intellect[i] <= 255);
  }

  return groups;
}

test('company assignment: expected company counts and remainders are retained', () => {
  const sizes = [1, 10, 19, 20, 99, 100, 101, 200, 450, 500];

  for (const armySize of sizes) {
    const state = createDeployment(armySize, armySize);
    state.assignCompanies();

    const expectedCompanies = Math.ceil(armySize / COMPANY_SIZE);
    const redGroups = assertTeamAssignments(state, TEAM_RED, expectedCompanies);
    const blueGroups = assertTeamAssignments(state, TEAM_BLUE, expectedCompanies);
    assert.deepEqual(
      redGroups.map(group => group.length),
      blueGroups.map(group => group.length),
      `red and blue group sizes should match for ${armySize} soldiers`
    );
    assert.equal(
      redGroups.reduce((total, group) => total + group.length, 0),
      armySize
    );
    assert.equal(
      blueGroups.reduce((total, group) => total + group.length, 0),
      armySize
    );
  }
});

test('company assignment: every non-empty remainder below 20 is assigned', () => {
  for (const remainder of [1, 2, 19]) {
    const state = createDeployment(COMPANY_SIZE + remainder, 0);
    state.assignCompanies();

    assert.equal(state.redCompanyCount, 2);
    const groups = assertTeamAssignments(state, TEAM_RED, 2);
    assert.deepEqual(
      groups.map(group => group.length),
      [COMPANY_SIZE, remainder]
    );
  }
});

test('company assignment: unequal armies remain team-local', () => {
  const state = createDeployment(257, 99);
  state.assignCompanies();

  const redGroups = assertTeamAssignments(state, TEAM_RED, 3);
  const blueGroups = assertTeamAssignments(state, TEAM_BLUE, 1);
  assert.deepEqual(
    redGroups.map(group => group.length),
    [100, 100, 57]
  );
  assert.deepEqual(
    blueGroups.map(group => group.length),
    [99]
  );

  for (let companyId = 0; companyId < state.redCompanyCount; companyId++) {
    assert.equal(state.team[state.redCompanyLeader[companyId]], TEAM_RED);
  }
  for (let companyId = 0; companyId < state.blueCompanyCount; companyId++) {
    assert.equal(state.team[state.blueCompanyLeader[companyId]], TEAM_BLUE);
  }
});

test('company assignment: leaders are selected from each company leading edge', () => {
  const state = new WorldState(8);
  const redIds = [0, 10, 20, 30].map(x => state.addSoldier(x, 0, TEAM_RED, 0));
  const blueIds = [100, 90, 80, 70].map(x => state.addSoldier(x, 0, TEAM_BLUE, Math.PI));

  state.assignCompanies();

  assert.equal(state.redCompanyCount, 1);
  assert.equal(state.blueCompanyCount, 1);
  assert.equal(state.redCompanyLeader[0], redIds[3], 'red leader should be furthest toward blue');
  assert.equal(state.blueCompanyLeader[0], blueIds[3], 'blue leader should be furthest toward red');
});

test('company assignment: equal leading projections use the lower soldier index', () => {
  const state = new WorldState(3);
  const firstRed = state.addSoldier(0, -10, TEAM_RED, 0);
  state.addSoldier(0, 10, TEAM_RED, 0);
  state.addSoldier(100, 0, TEAM_BLUE, Math.PI);

  state.assignCompanies();

  assert.equal(state.redCompanyLeader[0], firstRed);
});

test('company assignment: standard frontline companies occupy deterministic lateral sectors', () => {
  const state = new WorldState(1000);
  for (let i = 0; i < 500; i++) {
    const row = Math.floor(i / 50);
    const column = i % 50;
    const y = column * 14 - 343;
    state.addSoldier(-110 - row * 14, y, TEAM_RED, 0);
    state.addSoldier(110 + row * 14, y, TEAM_BLUE, Math.PI);
  }

  state.assignCompanies();
  assert.equal(state.redCompanyCount, 5);
  assert.equal(state.blueCompanyCount, 5);

  for (const team of [TEAM_RED, TEAM_BLUE]) {
    const minimums = team === TEAM_RED ? state.redCompanySectorMin : state.blueCompanySectorMin;
    const maximums = team === TEAM_RED ? state.redCompanySectorMax : state.blueCompanySectorMax;
    const assigned =
      team === TEAM_RED
        ? state.redCompanySectorAssignedCount
        : state.blueCompanySectorAssignedCount;
    const centres =
      team === TEAM_RED ? state.redCompanySectorCenterY : state.blueCompanySectorCenterY;
    const axisX = state.companySectorAxisX[team];
    const axisY = state.companySectorAxisY[team];

    assert.ok(axisY > 0.99, 'the canonical lateral axis should point toward positive Y');
    for (let companyId = 0; companyId < 5; companyId++) {
      assert.equal(assigned[companyId], 100);
      assert.ok(minimums[companyId] <= maximums[companyId]);
      assert.ok(centres[companyId] > (companyId === 0 ? -Infinity : centres[companyId - 1]));
      if (companyId > 0) {
        assert.equal(
          maximums[companyId - 1],
          minimums[companyId],
          'adjacent ownership intervals meet without overlap'
        );
      }
    }

    for (let soldier = 0; soldier < state.count; soldier++) {
      if (!state.alive[soldier] || state.team[soldier] !== team) continue;
      const companyId = state.companyId[soldier];
      const projection = state.x[soldier] * axisX + state.y[soldier] * axisY;
      assert.ok(projection >= minimums[companyId] - 1e-5);
      assert.ok(projection <= maximums[companyId] + 1e-5);
    }
  }
});

test('company and 10-soldier formation membership remain independent', () => {
  const state = new WorldState(103);
  state.addSoldier(-100, 100, TEAM_RED, 0);
  for (let y = 0; y < 100; y++) state.addSoldier(-100, y, TEAM_RED, 0);
  state.addSoldier(100, 0, TEAM_BLUE, Math.PI);

  const sim = new Simulation(state);
  sim.startBattle();
  const formationIds = new Set();
  const companyIds = new Set();
  for (let i = 0; i < state.count; i++) {
    if (state.team[i] !== TEAM_RED || state.formationId[i] !== 0) continue;
    formationIds.add(state.formationId[i]);
    companyIds.add(state.companyId[i]);
  }
  assert.deepEqual(
    Array.from(companyIds).sort((a, b) => a - b),
    [0, 1]
  );
});

test('company assignment: empty opposing teams use deterministic team-forward direction', () => {
  const redOnly = new WorldState(3);
  redOnly.addSoldier(-10, 0, TEAM_RED, 0);
  redOnly.addSoldier(2, 0, TEAM_RED, 0);
  redOnly.addSoldier(10, 0, TEAM_RED, 0);
  redOnly.assignCompanies();
  assert.equal(redOnly.x[redOnly.redCompanyLeader[0]], 10);

  const blueOnly = new WorldState(3);
  blueOnly.addSoldier(10, 0, TEAM_BLUE, Math.PI);
  blueOnly.addSoldier(2, 0, TEAM_BLUE, Math.PI);
  blueOnly.addSoldier(-10, 0, TEAM_BLUE, Math.PI);
  blueOnly.assignCompanies();
  assert.equal(blueOnly.x[blueOnly.blueCompanyLeader[0]], -10);
});

test('company assignment: repeated identical deployments produce identical membership, leaders and intellect', () => {
  const first = createDeployment(250, 173);
  const second = createDeployment(250, 173);
  first.assignCompanies();
  second.assignCompanies();

  const snapshot = state => ({
    companyId: Array.from(state.companyId.slice(0, state.count)),
    companySlot: Array.from(state.companySlot.slice(0, state.count)),
    intellect: Array.from(state.intellect.slice(0, state.count)),
    redLeaders: Array.from(state.redCompanyLeader.slice(0, state.redCompanyCount)),
    blueLeaders: Array.from(state.blueCompanyLeader.slice(0, state.blueCompanyCount)),
    redCount: state.redCompanyCount,
    blueCount: state.blueCompanyCount,
  });
  assert.deepEqual(snapshot(first), snapshot(second));

  const beforeRepeat = snapshot(first);
  first.assignCompanies();
  assert.deepEqual(
    snapshot(first),
    beforeRepeat,
    'rebuilding an unchanged deployment must be idempotent'
  );
});

test('company assignment: all 6000 soldiers fit when one team uses the full world capacity', () => {
  const state = new WorldState(MAX_SOLDIERS);
  for (let i = 0; i < MAX_SOLDIERS; i++) {
    state.addSoldier(i, 0, TEAM_RED, 0);
  }

  state.assignCompanies();

  assert.equal(MAX_COMPANIES_PER_TEAM, 60);
  assert.equal(state.maxCompaniesPerTeam, MAX_COMPANIES_PER_TEAM);
  assert.equal(state.redCompanyLeader.length, MAX_COMPANIES_PER_TEAM);
  assert.equal(state.blueCompanyLeader.length, MAX_COMPANIES_PER_TEAM);
  const groups = assertTeamAssignments(state, TEAM_RED, MAX_COMPANIES_PER_TEAM);
  assert.ok(groups.every(group => group.length === COMPANY_SIZE));
  assert.equal(state.blueCompanyCount, 0);
});

test('company assignment: dead and invalid-team slots are not assigned', () => {
  const state = new WorldState(4);
  const red = state.addSoldier(0, 0, TEAM_RED, 0);
  const blue = state.addSoldier(100, 0, TEAM_BLUE, Math.PI);
  const dead = state.addSoldier(10, 0, TEAM_RED, 0);
  const invalidTeam = state.addSoldier(20, 0, 2, 0);
  state.alive[dead] = 0;

  state.assignCompanies();

  assert.equal(state.redCompanyCount, 1);
  assert.equal(state.blueCompanyCount, 1);
  assert.equal(state.companyId[red], 0);
  assert.equal(state.companyId[blue], 0);
  assert.equal(state.companyId[dead], -1);
  assert.equal(state.companySlot[dead], -1);
  assert.equal(state.intellect[dead], 0);
  assert.equal(state.companyId[invalidTeam], -1);
  assert.equal(state.companySlot[invalidTeam], -1);
});

test('company assignment: intellect and membership are copied with soldier state', () => {
  const state = createDeployment(4, 2);
  state.assignCompanies();
  const last = state.count - 1;
  const expected = {
    team: state.team[last],
    companyId: state.companyId[last],
    companySlot: state.companySlot[last],
    intellect: state.intellect[last],
  };

  state.copySoldier(last, 0);

  assert.equal(state.team[0], expected.team);
  assert.equal(state.companyId[0], expected.companyId);
  assert.equal(state.companySlot[0], expected.companySlot);
  assert.equal(state.intellect[0], expected.intellect);
});

test('company assignment: battle startup assigns companies and deployment reset clears them', () => {
  const state = createDeployment(101, 25);
  const sim = new Simulation(state);

  sim.startBattle();
  assert.equal(state.redCompanyCount, 2);
  assert.equal(state.blueCompanyCount, 1);
  assertTeamAssignments(state, TEAM_RED, 2);
  assertTeamAssignments(state, TEAM_BLUE, 1);

  const firstLeader = state.redCompanyLeader[0];
  const firstCompanies = Array.from(state.companyId.slice(0, state.count));
  const firstSlots = Array.from(state.companySlot.slice(0, state.count));
  const firstIntellect = Array.from(state.intellect.slice(0, state.count));
  const firstRedLeaders = Array.from(state.redCompanyLeader.slice(0, state.redCompanyCount));
  const firstBlueLeaders = Array.from(state.blueCompanyLeader.slice(0, state.blueCompanyCount));

  for (let step = 0; step < 10; step++) sim.step(1 / 60);
  assert.deepEqual(Array.from(state.companyId.slice(0, state.count)), firstCompanies);
  assert.deepEqual(Array.from(state.companySlot.slice(0, state.count)), firstSlots);
  assert.deepEqual(Array.from(state.intellect.slice(0, state.count)), firstIntellect);
  assert.deepEqual(
    Array.from(state.redCompanyLeader.slice(0, state.redCompanyCount)),
    firstRedLeaders
  );
  assert.deepEqual(
    Array.from(state.blueCompanyLeader.slice(0, state.blueCompanyCount)),
    firstBlueLeaders
  );

  sim.resetToDeployment();

  assert.equal(state.redCompanyCount, 0);
  assert.equal(state.blueCompanyCount, 0);
  assert.ok(state.companyId.slice(0, state.count).every(value => value === -1));
  assert.ok(state.companySlot.slice(0, state.count).every(value => value === -1));
  assert.ok(state.intellect.slice(0, state.count).every(value => value === 0));
  assert.ok(state.redCompanyLeader.every(value => value === -1));
  assert.ok(state.blueCompanyLeader.every(value => value === -1));

  sim.startBattle();
  assert.equal(state.redCompanyLeader[0], firstLeader);
  assert.deepEqual(Array.from(state.intellect.slice(0, state.count)), firstIntellect);

  sim.clearAll();
  assert.equal(state.redCompanyCount, 0);
  assert.equal(state.blueCompanyCount, 0);
  assert.ok(state.redCompanyLeader.every(value => value === -1));
  assert.ok(state.blueCompanyLeader.every(value => value === -1));
});

test('company assignment: mirrored team-local roles receive matching intellect', () => {
  const state = new WorldState(10);
  const coords = [
    [-60, -20],
    [-60, 0],
    [-60, 20],
    [-40, -10],
    [-40, 10],
  ];
  for (const [x, y] of coords) state.addSoldier(x, y, TEAM_RED, 0);
  for (const [x, y] of coords) state.addSoldier(-x, y, TEAM_BLUE, Math.PI);

  state.assignCompanies();
  assert.equal(state.redCompanyCount, state.blueCompanyCount);

  const blueByRole = new Map();
  for (let i = 0; i < state.count; i++) {
    if (state.team[i] !== TEAM_BLUE) continue;
    blueByRole.set(`${state.companyId[i]}:${state.companySlot[i]}`, state.intellect[i]);
  }
  for (let i = 0; i < state.count; i++) {
    if (state.team[i] !== TEAM_RED) continue;
    const role = `${state.companyId[i]}:${state.companySlot[i]}`;
    assert.equal(state.intellect[i], blueByRole.get(role), `mirrored role ${role} should match`);
  }

  const redLeader = state.redCompanyLeader[0];
  const blueLeader = state.blueCompanyLeader[0];
  assert.equal(state.intellect[redLeader], state.intellect[blueLeader]);
});
