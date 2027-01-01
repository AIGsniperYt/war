import test from 'node:test';
import assert from 'node:assert/strict';
import { getCompanyIntegritySummary, getCompanySummary } from '../../src/ui/companyStatus.js';
import { TEAM_RED, TEAM_BLUE } from '../../src/sim/constants.js';

function createState() {
  return {
    count: 4,
    team: new Uint8Array([TEAM_RED, TEAM_RED, TEAM_BLUE, TEAM_RED]),
    alive: new Uint8Array([1, 0, 1, 1]),
    companyId: new Int16Array([0, 0, 0, -1]),
    companySlot: new Int16Array([0, 1, 0, -1]),
    redCompanyCount: 1,
    blueCompanyCount: 1,
    redCompanyLeader: new Int32Array([0]),
    blueCompanyLeader: new Int32Array([2]),
  };
}

test('selected company summary distinguishes assigned and living members', () => {
  const state = createState();

  assert.deepEqual(getCompanySummary(state, 0), {
    assignedCount: 2,
    aliveCount: 1,
    leaderStatus: 'Present',
  });
});

test('selected company summary reports a vacant leader without changing membership', () => {
  const state = createState();
  state.redCompanyLeader[0] = -1;

  assert.deepEqual(getCompanySummary(state, 0), {
    assignedCount: 2,
    aliveCount: 1,
    leaderStatus: 'Vacant',
  });
  assert.equal(state.companyId[0], 0);
  assert.equal(state.companyId[1], 0);
});

test('unassigned soldiers and invalid indices have no company summary', () => {
  const state = createState();

  assert.equal(getCompanySummary(state, 3), null);
  assert.equal(getCompanySummary(state, -1), null);
  assert.equal(getCompanySummary(state, state.count), null);
});

test('aggregate company diagnostics report healthy membership and leader references', () => {
  const summary = getCompanyIntegritySummary(createState());

  assert.deepEqual(summary, {
    companyRecords: 2,
    assignedMembers: 3,
    unassignedMembers: 1,
    membershipIssues: 0,
    leaderReferencesValid: 2,
    leaderReferencesVacant: 0,
    leaderReferencesInvalid: 0,
  });
});

test('aggregate diagnostics distinguish a valid empty-company vacancy', () => {
  const state = createState();
  state.alive[0] = 0;
  state.alive[1] = 0;
  state.redCompanyLeader[0] = -1;

  const summary = getCompanyIntegritySummary(state);
  assert.equal(summary.leaderReferencesVacant, 1);
  assert.equal(summary.leaderReferencesInvalid, 0);
});

test('aggregate diagnostics identify duplicate member slots and invalid leaders', () => {
  const state = createState();
  state.companySlot[1] = 0;
  state.redCompanyLeader[0] = -1;

  const summary = getCompanyIntegritySummary(state);
  assert.equal(summary.membershipIssues, 1);
  assert.equal(summary.leaderReferencesInvalid, 1);
});

test('summary helpers are read-only and do not require spatial state', () => {
  const state = createState();
  const before = {
    companyId: Array.from(state.companyId),
    companySlot: Array.from(state.companySlot),
    alive: Array.from(state.alive),
    redLeaders: Array.from(state.redCompanyLeader),
    blueLeaders: Array.from(state.blueCompanyLeader),
  };

  getCompanySummary(state, 0);
  getCompanyIntegritySummary(state);

  assert.deepEqual(Array.from(state.companyId), before.companyId);
  assert.deepEqual(Array.from(state.companySlot), before.companySlot);
  assert.deepEqual(Array.from(state.alive), before.alive);
  assert.deepEqual(Array.from(state.redCompanyLeader), before.redLeaders);
  assert.deepEqual(Array.from(state.blueCompanyLeader), before.blueLeaders);
});

test('aggregate diagnostics flag invalid company IDs and slots', () => {
  const state = createState();
  state.companyId[3] = 2;
  state.companySlot[3] = 0;

  const summary = getCompanyIntegritySummary(state);
  assert.equal(summary.unassignedMembers, 0);
  assert.equal(summary.membershipIssues, 1);
});
