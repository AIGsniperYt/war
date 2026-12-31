import test from 'node:test';
import assert from 'node:assert/strict';
import { getCompanyIdentity } from '../../src/ui/companyIdentity.js';
import { TEAM_RED, TEAM_BLUE } from '../../src/sim/constants.js';

function createState() {
  return {
    count: 3,
    team: new Uint8Array([TEAM_RED, TEAM_RED, TEAM_BLUE]),
    alive: new Uint8Array([1, 1, 1]),
    companyId: new Int16Array([0, 0, 0]),
    redCompanyCount: 1,
    blueCompanyCount: 1,
    redCompanyLeader: new Int32Array([0]),
    blueCompanyLeader: new Int32Array([2]),
  };
}

test('company identity distinguishes team-local company zero and names the leader', () => {
  const state = createState();

  assert.deepEqual(getCompanyIdentity(state, 1), {
    teamLabel: 'Red',
    companyLabel: 'Company 0',
    roleLabel: 'Member',
    leaderLabel: 'Soldier #0',
  });
  assert.deepEqual(getCompanyIdentity(state, 2), {
    teamLabel: 'Blue',
    companyLabel: 'Company 0',
    roleLabel: 'Leader',
    leaderLabel: 'Soldier #2',
  });
});

test('company identity resolves leader replacement from current state on every read', () => {
  const state = createState();
  state.redCompanyLeader[0] = 1;

  assert.deepEqual(getCompanyIdentity(state, 1), {
    teamLabel: 'Red',
    companyLabel: 'Company 0',
    roleLabel: 'Leader',
    leaderLabel: 'Soldier #1',
  });
  assert.deepEqual(getCompanyIdentity(state, 0), {
    teamLabel: 'Red',
    companyLabel: 'Company 0',
    roleLabel: 'Member',
    leaderLabel: 'Soldier #1',
  });
});

test('invalid or dead leader references are shown as vacant', () => {
  const state = createState();
  state.alive[0] = 0;

  assert.deepEqual(getCompanyIdentity(state, 1), {
    teamLabel: 'Red',
    companyLabel: 'Company 0',
    roleLabel: 'Member',
    leaderLabel: 'Vacant',
  });

  state.alive[0] = 1;
  state.companyId[0] = 1;
  assert.equal(getCompanyIdentity(state, 1).leaderLabel, 'Vacant');
});

test('deployment soldiers without company assignment are labelled unassigned', () => {
  const state = createState();
  state.companyId[1] = -1;

  assert.deepEqual(getCompanyIdentity(state, 1), {
    teamLabel: 'Red',
    companyLabel: 'Unassigned',
    roleLabel: '—',
    leaderLabel: '—',
  });
});

test('invalid soldier indices return no identity and state is not mutated', () => {
  const state = createState();
  const before = {
    companyId: [...state.companyId],
    redCompanyLeader: [...state.redCompanyLeader],
    blueCompanyLeader: [...state.blueCompanyLeader],
  };

  assert.equal(getCompanyIdentity(state, -1), null);
  assert.equal(getCompanyIdentity(state, state.count), null);
  assert.deepEqual([...state.companyId], before.companyId);
  assert.deepEqual([...state.redCompanyLeader], before.redCompanyLeader);
  assert.deepEqual([...state.blueCompanyLeader], before.blueCompanyLeader);
});
