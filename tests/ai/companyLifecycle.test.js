import test from 'node:test';
import assert from 'node:assert/strict';
import { WorldState } from '../../src/sim/state.js';
import { Simulation } from '../../src/sim/sim.js';
import { SpatialHash } from '../../src/sim/spatial.js';
import { updateCombat } from '../../src/sim/combat.js';
import {
  ACTION_PHASE_ACTIVE,
  ACTION_STRIKE,
  PHASE_DEPLOYMENT,
  PHASE_ENDED,
  PHASE_RUNNING,
  TEAM_RED,
  TEAM_BLUE,
} from '../../src/sim/constants.js';
import { companyLeaderIndex, reassignCompanyLeader } from '../../src/sim/companies.js';

function leadersFor(state, team) {
  return team === TEAM_RED ? state.redCompanyLeader : state.blueCompanyLeader;
}

function strike(state, attacker, target, directionX) {
  state.hp[target] = 1;
  state.actionId[attacker] = ACTION_STRIKE;
  state.actionPhase[attacker] = ACTION_PHASE_ACTIVE;
  state.actionTimer[attacker] = 1;
  state.actionTargetId[attacker] = target;
  state.actionDirX[attacker] = directionX;
  state.actionDirY[attacker] = 0;

  const spatial = new SpatialHash();
  spatial.rebuild(state);
  updateCombat(state, spatial, 1 / 60);
}

test('company leader lookup is team-local and rejects invalid IDs', () => {
  const state = new WorldState(200);
  state.redCompanyCount = 2;
  state.blueCompanyCount = 1;

  assert.equal(companyLeaderIndex(state, TEAM_RED, 0), 0);
  assert.equal(companyLeaderIndex(state, TEAM_RED, 1), 1);
  assert.equal(companyLeaderIndex(state, TEAM_BLUE, 0), 0);
  assert.equal(companyLeaderIndex(state, TEAM_BLUE, 1), -1);
  assert.equal(companyLeaderIndex(state, TEAM_RED, -1), -1);
  assert.equal(companyLeaderIndex(state, TEAM_RED, 0.5), -1);
  assert.equal(companyLeaderIndex(state, 2, 0), -1);
});

test('company leader replacement uses the lowest living slot and preserves membership', () => {
  const state = new WorldState(200);
  const redLeader = state.addSoldier(0, 0, TEAM_RED, 0);
  const redLater = state.addSoldier(1, 0, TEAM_RED, 0);
  const redEarlier = state.addSoldier(2, 0, TEAM_RED, 0);
  const redOtherCompany = state.addSoldier(3, 0, TEAM_RED, 0);
  const blueLeader = state.addSoldier(100, 0, TEAM_BLUE, Math.PI);
  const blueMember = state.addSoldier(101, 0, TEAM_BLUE, Math.PI);

  state.redCompanyCount = 2;
  state.blueCompanyCount = 1;
  state.companyId[redLeader] = 0;
  state.companyId[redLater] = 0;
  state.companyId[redEarlier] = 0;
  state.companyId[redOtherCompany] = 1;
  state.companyId[blueLeader] = 0;
  state.companyId[blueMember] = 0;
  state.companySlot[redLeader] = 0;
  state.companySlot[redLater] = 2;
  state.companySlot[redEarlier] = 1;
  state.companySlot[redOtherCompany] = 0;
  state.companySlot[blueLeader] = 0;
  state.companySlot[blueMember] = 1;
  state.redCompanyLeader[0] = redLeader;
  state.redCompanyLeader[1] = redOtherCompany;
  state.blueCompanyLeader[0] = blueLeader;
  state.alive[redLeader] = 0;

  assert.equal(reassignCompanyLeader(state, TEAM_RED, 0), redEarlier);
  assert.equal(state.redCompanyLeader[0], redEarlier);
  assert.equal(state.redCompanyLeader[1], redOtherCompany);
  assert.equal(state.blueCompanyLeader[0], blueLeader, 'blue company 0 must not be affected');
  assert.equal(state.redCompanyCount, 2, 'company count is stable after a leader promotion');
  assert.equal(state.companyId[redLeader], 0, 'dead membership identity is retained');
  assert.equal(state.companySlot[redLater], 2, 'survivor slots are not compacted');
  assert.equal(state.companySlot[redEarlier], 1, 'replacement keeps its original slot');
});

test('company leader replacement: an empty company keeps its ID and resolves to -1', () => {
  const state = new WorldState(3);
  const first = state.addSoldier(0, 0, TEAM_BLUE, Math.PI);
  const second = state.addSoldier(1, 0, TEAM_BLUE, Math.PI);

  state.blueCompanyCount = 1;
  state.companyId[first] = 0;
  state.companyId[second] = 0;
  state.companySlot[first] = 0;
  state.companySlot[second] = 1;
  state.blueCompanyLeader[0] = first;
  state.alive[first] = 0;
  state.alive[second] = 0;

  assert.equal(reassignCompanyLeader(state, TEAM_BLUE, 0), -1);
  assert.equal(state.blueCompanyLeader[0], -1);
  assert.equal(state.blueCompanyCount, 1, 'empty company identity is not compacted away');
  assert.equal(state.companyId[first], 0);
  assert.equal(state.companyId[second], 0);
});

test('combat: death replaces the correct red or blue company leader', () => {
  for (const victimTeam of [TEAM_RED, TEAM_BLUE]) {
    const state = new WorldState(200);
    const attackerTeam = victimTeam === TEAM_RED ? TEAM_BLUE : TEAM_RED;
    const attackerX = victimTeam === TEAM_RED ? 20 : -20;
    const attackDirectionX = victimTeam === TEAM_RED ? -1 : 1;

    const attacker = state.addSoldier(
      attackerX,
      0,
      attackerTeam,
      victimTeam === TEAM_RED ? Math.PI : 0
    );
    const victimLeader = state.addSoldier(0, 0, victimTeam, 0);
    const successor = state.addSoldier(0, 20, victimTeam, 0);
    const follower = state.addSoldier(0, -10, victimTeam, 0);
    const otherCompanyLeader = state.addSoldier(500, 500, victimTeam, 0);

    state.companyId[attacker] = 0;
    state.companySlot[attacker] = 0;
    state.companyId[victimLeader] = 0;
    state.companyId[successor] = 0;
    state.companyId[follower] = 0;
    state.companyId[otherCompanyLeader] = 1;
    state.companySlot[victimLeader] = 0;
    state.companySlot[successor] = 1;
    state.companySlot[follower] = 2;
    state.companySlot[otherCompanyLeader] = 0;
    state.intellect[victimLeader] = 17;
    state.intellect[successor] = 84;

    if (victimTeam === TEAM_RED) {
      state.redCompanyCount = 2;
      state.blueCompanyCount = 1;
      state.redCompanyLeader[0] = victimLeader;
      state.redCompanyLeader[1] = otherCompanyLeader;
      state.blueCompanyLeader[0] = attacker;
    } else {
      state.redCompanyCount = 1;
      state.blueCompanyCount = 2;
      state.redCompanyLeader[0] = attacker;
      state.blueCompanyLeader[0] = victimLeader;
      state.blueCompanyLeader[1] = otherCompanyLeader;
    }

    strike(state, attacker, victimLeader, attackDirectionX);

    const victimLeaders = leadersFor(state, victimTeam);
    const attackerLeaders = leadersFor(state, attackerTeam);
    assert.equal(state.alive[victimLeader], 0);
    assert.equal(state.alive[successor], 1);
    assert.equal(victimLeaders[0], successor);
    assert.equal(victimLeaders[1], otherCompanyLeader, 'other company must remain unchanged');
    assert.equal(
      attackerLeaders[0],
      attacker,
      'opposing company with the same local ID is independent'
    );
    assert.equal(state.companyId[victimLeader], 0);
    assert.equal(state.companySlot[victimLeader], 0);
    assert.equal(state.intellect[victimLeader], 17);
    assert.equal(state.companySlot[successor], 1);
    assert.equal(state.intellect[successor], 84, 'promotion does not overwrite soldier intellect');
    assert.equal(victimTeam === TEAM_RED ? state.redCompanyCount : state.blueCompanyCount, 2);
  }
});

test('combat: death of a non-leader does not change the company leader', () => {
  const state = new WorldState(3);
  const attacker = state.addSoldier(-20, 0, TEAM_RED, 0);
  const leader = state.addSoldier(0, 100, TEAM_BLUE, Math.PI);
  const follower = state.addSoldier(0, 0, TEAM_BLUE, Math.PI);

  state.redCompanyCount = 1;
  state.blueCompanyCount = 1;
  state.companyId[attacker] = 0;
  state.companyId[leader] = 0;
  state.companyId[follower] = 0;
  state.companySlot[attacker] = 0;
  state.companySlot[leader] = 0;
  state.companySlot[follower] = 1;
  state.redCompanyLeader[0] = attacker;
  state.blueCompanyLeader[0] = leader;

  strike(state, attacker, follower, 1);

  assert.equal(state.alive[follower], 0);
  assert.equal(state.blueCompanyLeader[0], leader);
  assert.equal(state.redCompanyLeader[0], attacker);
});

test('battle end: clears live target and action-target references to dead soldiers', () => {
  const state = new WorldState(4);
  const attacker = state.addSoldier(-20, 0, TEAM_RED, 0);
  const victim = state.addSoldier(0, 0, TEAM_BLUE, Math.PI);
  const redObserver = state.addSoldier(-30, 20, TEAM_RED, 0);
  const redActionObserver = state.addSoldier(-40, 20, TEAM_RED, 0);
  const sim = new Simulation(state);

  state.targetId[redObserver] = victim;
  state.targetCommit[redObserver] = 0.8;
  state.actionTargetId[redActionObserver] = victim;
  state.phase = PHASE_RUNNING;

  strike(state, attacker, victim, 1);
  assert.equal(state.alive[victim], 0);
  assert.equal(
    state.targetId[redObserver],
    -1,
    'casualty handling clears live target references immediately'
  );
  assert.equal(state.targetCommit[redObserver], 0);
  assert.equal(
    state.actionTargetId[redActionObserver],
    -1,
    'casualty handling clears action-target references immediately'
  );

  sim.checkWinner();
  assert.equal(state.phase, PHASE_ENDED);
  assert.equal(state.targetId[redObserver], -1);
  assert.equal(state.targetCommit[redObserver], 0);
  assert.equal(state.actionTargetId[redActionObserver], -1);
});

test('deployment removal: swap-remove clears index-based group and target references', () => {
  const state = new WorldState(4);
  state.addSoldier(0, 0, TEAM_RED, 0);
  state.addSoldier(10, 0, TEAM_RED, 0);
  state.addSoldier(100, 0, TEAM_BLUE, Math.PI);
  const moved = state.addSoldier(110, 0, TEAM_BLUE, Math.PI);
  state.assignCompanies();

  state.formationId[0] = 0;
  state.formationSlot[0] = 0;
  state.formationLeader[0] = moved;
  state.redFormationCount = 1;
  state.targetId[0] = moved;
  state.targetId[2] = 1;
  state.actionTargetId[0] = 1;
  state.actionTargetId[2] = moved;

  assert.equal(state.removeAt(1), true);
  assert.equal(state.count, 3);
  assert.equal(state.team[1], TEAM_BLUE, 'last soldier is moved into the removed array slot');
  assert.equal(
    state.companyId.slice(0, state.count).every(value => value === -1),
    true
  );
  assert.equal(
    state.companySlot.slice(0, state.count).every(value => value === -1),
    true
  );
  assert.equal(
    state.intellect.slice(0, state.count).every(value => value === 0),
    true
  );
  assert.equal(state.redCompanyCount, 0);
  assert.equal(state.blueCompanyCount, 0);
  assert.ok(state.redCompanyLeader.every(value => value === -1));
  assert.ok(state.blueCompanyLeader.every(value => value === -1));
  assert.ok(state.formationId.slice(0, state.count).every(value => value === -1));
  assert.ok(state.formationSlot.slice(0, state.count).every(value => value === -1));
  assert.ok(state.formationLeader.every(value => value === -1));
  assert.equal(state.redFormationCount, 0);
  assert.equal(state.blueFormationCount, 0);
  assert.ok(state.targetId.slice(0, state.count).every(value => value === -1));
  assert.ok(state.actionTargetId.slice(0, state.count).every(value => value === -1));

  assert.equal(state.removeAt(state.count - 1), true, 'removing the last slot should also succeed');
  assert.equal(state.count, 2);
});

test('deployment removal rejects invalid indices and non-deployment phases', () => {
  const state = new WorldState(2);
  state.addSoldier(0, 0, TEAM_RED, 0);
  state.addSoldier(100, 0, TEAM_BLUE, Math.PI);
  state.assignCompanies();
  const leaderSnapshot = Array.from(state.redCompanyLeader);

  state.phase = PHASE_RUNNING;
  assert.equal(state.removeAt(0), false);
  assert.equal(state.count, 2);
  assert.deepEqual(Array.from(state.redCompanyLeader), leaderSnapshot);

  state.phase = PHASE_ENDED;
  assert.equal(state.removeAt(0), false);
  assert.equal(state.count, 2);

  state.phase = PHASE_DEPLOYMENT;
  assert.equal(state.removeAt(-1), false);
  assert.equal(state.removeAt(1.5), false);
  assert.equal(state.removeAt(2), false);
  assert.equal(state.count, 2);
});

test('lifecycle: deployment restore and clear reset both company and formation leaders', () => {
  const state = new WorldState(4);
  state.addSoldier(-100, 0, TEAM_RED, 0);
  state.addSoldier(-90, 0, TEAM_RED, 0);
  state.addSoldier(100, 0, TEAM_BLUE, Math.PI);
  state.addSoldier(90, 0, TEAM_BLUE, Math.PI);
  const sim = new Simulation(state);

  sim.startBattle();
  const originalRedLeader = state.redCompanyLeader[0];
  const originalBlueLeader = state.blueCompanyLeader[0];
  assert.ok(originalRedLeader >= 0);
  assert.ok(originalBlueLeader >= 0);

  state.alive[originalRedLeader] = 0;
  assert.notEqual(reassignCompanyLeader(state, TEAM_RED, 0), originalRedLeader);

  sim.resetToDeployment();
  assert.equal(state.redCompanyCount, 0);
  assert.equal(state.blueCompanyCount, 0);
  assert.ok(state.redCompanyLeader.every(value => value === -1));
  assert.ok(state.blueCompanyLeader.every(value => value === -1));
  assert.equal(state.redFormationCount, 0);
  assert.equal(state.blueFormationCount, 0);
  assert.ok(state.formationId.slice(0, state.count).every(value => value === -1));
  assert.ok(state.formationSlot.slice(0, state.count).every(value => value === -1));
  assert.ok(state.formationLeader.every(value => value === -1));

  sim.startBattle();
  assert.equal(state.redCompanyLeader[0], originalRedLeader);
  assert.equal(state.blueCompanyLeader[0], originalBlueLeader);

  sim.clearAll();
  assert.equal(state.redCompanyCount, 0);
  assert.equal(state.blueCompanyCount, 0);
  assert.equal(state.redFormationCount, 0);
  assert.equal(state.blueFormationCount, 0);
  assert.ok(state.redCompanyLeader.every(value => value === -1));
  assert.ok(state.blueCompanyLeader.every(value => value === -1));
  assert.ok(state.formationLeader.every(value => value === -1));
});


test('4C-S: clearing company assignments resets derived identity and inspection state idempotently', () => {
  const state = new WorldState(4);
  const red = state.addSoldier(-10, 0, TEAM_RED, 0);
  const blue = state.addSoldier(10, 0, TEAM_BLUE, Math.PI);

  state.redCompanyCount = 1;
  state.blueCompanyCount = 1;
  state.companyId[red] = 0;
  state.companyId[blue] = 0;
  state.companySlot[red] = 0;
  state.companySlot[blue] = 0;
  state.redCompanyLeader[0] = red;
  state.blueCompanyLeader[0] = blue;
  state.redCompanyCommandIntent[0] = 2;
  state.blueCompanyCommandIntent[0] = 1;
  state.redCompanyCommandLeader[0] = red;
  state.blueCompanyCommandLeader[0] = blue;
  state.redCompanyObservationAge[0] = 0.5;
  state.blueCompanyObservationValid[0] = 1;
  state.redCompanySectorOwner[0] = 0;
  state.blueCompanySectorOwner[0] = 0;
  state.redCompanySectorNeed[0] = 10;
  state.blueCompanySubunitSupportSector[0] = 0;
  state.redCompanyCommandObjectiveX[0] = 40;
  state.blueCompanySectorObjectiveValid[0] = 1;
  state.redCompanyLeaderAnchorValid[0] = 1;
  state.companyLeaderStationValid[0] = 1;
  state.companySectorCoordinationTimer = 0.5;

  state.clearCompanyAssignments();
  state.clearCompanyAssignments();

  assert.equal(state.redCompanyCount, 0);
  assert.equal(state.blueCompanyCount, 0);
  assert.equal(state.companyId[red], -1);
  assert.equal(state.companyId[blue], -1);
  assert.equal(state.companySlot[red], -1);
  assert.equal(state.companySlot[blue], -1);
  assert.equal(state.redCompanyLeader[0], -1);
  assert.equal(state.blueCompanyLeader[0], -1);
  assert.equal(state.redCompanyCommandIntent[0], 0);
  assert.equal(state.blueCompanyCommandIntent[0], 0);
  assert.equal(state.redCompanyCommandLeader[0], -1);
  assert.equal(state.blueCompanyCommandLeader[0], -1);
  assert.equal(state.redCompanyObservationAge[0], 0);
  assert.equal(state.blueCompanyObservationValid[0], 0);
  assert.equal(state.redCompanySectorOwner[0], -1);
  assert.equal(state.blueCompanySectorOwner[0], -1);
  assert.equal(state.redCompanySectorNeed[0], 0);
  assert.equal(state.blueCompanySubunitSupportSector[0], -1);
  assert.equal(state.redCompanyCommandObjectiveX[0], 0);
  assert.equal(state.blueCompanySectorObjectiveValid[0], 0);
  assert.equal(state.redCompanyLeaderAnchorValid[0], 0);
  assert.equal(state.companyLeaderStationValid[0], 0);
  assert.equal(state.companySectorCoordinationTimer, 0);
});
