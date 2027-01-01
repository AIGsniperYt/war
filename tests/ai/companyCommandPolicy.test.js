import test from 'node:test';
import assert from 'node:assert/strict';
import { WorldState } from '../../src/sim/state.js';
import { SpatialHash } from '../../src/sim/spatial.js';
import { applyCompanySteer } from '../../src/sim/companyMovement.js';
import { updateAI } from '../../src/sim/ai.js';
import { updateCompanyCommands, resolveCompanyObjectives } from '../../src/sim/companyCommands.js';
import {
  updateCompanyLeaderAnchors,
  applyCompanyLeaderSteer,
} from '../../src/sim/companyLeadership.js';
import {
  TEAM_RED,
  TEAM_BLUE,
  ARCHETYPE_HEAVY,
  ARCHETYPE_INFANTRY,
  ARCHETYPE_SKIRMISHER,
  INTELLECT_MID,
  INTELLECT_HIGH,
  COMPANY_COMMAND_NONE,
  COMPANY_COMMAND_ADVANCE,
  COMPANY_COMMAND_HOLD,
  COMPANY_COMMAND_REGROUP,
  COMPANY_COMMAND_REPOSITION,
  COMPANY_ENGAGEMENT_NONE,
  COMPANY_ENGAGEMENT_CHARGE,
  COMPANY_OBSERVATION_MAX_AGE,
  COMPANY_REGROUP_ENTER_DISPERSION,
  COMPANY_REGROUP_EXIT_DISPERSION,
} from '../../src/sim/constants.js';

function createBattle({
  redPositions = [
    [-80, 0],
    [-100, -10],
  ],
  bluePositions = [
    [70, 0],
    [80, 20],
  ],
  redArchetype = ARCHETYPE_INFANTRY,
  blueArchetype = ARCHETYPE_INFANTRY,
} = {}) {
  const state = new WorldState(redPositions.length + bluePositions.length);
  const redMembers = [];
  const blueMembers = [];
  for (const [x, y] of redPositions) {
    redMembers.push(state.addSoldier(x, y, TEAM_RED, 0, 0, redArchetype));
  }
  for (const [x, y] of bluePositions) {
    blueMembers.push(state.addSoldier(x, y, TEAM_BLUE, Math.PI, 0, blueArchetype));
  }
  state.assignCompanies();
  const spatial = new SpatialHash();
  spatial.rebuild(state);
  return { state, spatial, redMembers, blueMembers };
}

function refresh(state, spatial, dt = 1 / 60) {
  spatial.rebuild(state);
  updateCompanyCommands(state, spatial, dt);
  resolveCompanyObjectives(state);
}

function forceRedDecision(state, spatial) {
  state.redCompanyCommandTimer[0] = 0;
  refresh(state, spatial);
}

test('four primary command modes have unique values; Charge is a separate subordinate state', () => {
  const primary = [
    COMPANY_COMMAND_ADVANCE,
    COMPANY_COMMAND_HOLD,
    COMPANY_COMMAND_REGROUP,
    COMPANY_COMMAND_REPOSITION,
  ];
  assert.equal(new Set(primary).size, 4);
  assert.ok(primary.every(value => value !== COMPANY_COMMAND_NONE));
  assert.equal(COMPANY_ENGAGEMENT_NONE, 0);
  assert.equal(COMPANY_ENGAGEMENT_CHARGE, 1);
  assert.notEqual(COMPANY_ENGAGEMENT_NONE, COMPANY_ENGAGEMENT_CHARGE);
});

test('all four primary modes remain selectable at every intellect boundary', () => {
  const intellects = [0, 84, INTELLECT_MID, 169, INTELLECT_HIGH, 255];
  for (const intellect of intellects) {
    const scenarios = [
      {
        expected: COMPANY_COMMAND_ADVANCE,
        options: {},
      },
      {
        expected: COMPANY_COMMAND_HOLD,
        options: {
          bluePositions: [
            [-30, 0],
            [-20, 10],
          ],
          redArchetype: ARCHETYPE_HEAVY,
        },
      },
      {
        expected: COMPANY_COMMAND_REGROUP,
        options: {
          redPositions: [
            [-160, 0],
            [-20, -10],
          ],
        },
      },
      {
        expected: COMPANY_COMMAND_REPOSITION,
        options: {
          bluePositions: [
            [-65, 10],
            [-60, 0],
          ],
        },
      },
    ];
    for (const scenario of scenarios) {
      const { state, spatial } = createBattle(scenario.options);
      state.intellect[state.redCompanyLeader[0]] = intellect;
      refresh(state, spatial);
      assert.equal(
        state.redCompanyCommandIntent[0],
        scenario.expected,
        `mode ${scenario.expected} remains available at intellect ${intellect}`
      );
    }
  }
});

test('leader intellect alone controls evaluation depth; non-leader ratings do not change the result', () => {
  function decide(nonLeaderIntellect, leaderIntellect) {
    const { state, spatial, redMembers } = createBattle({
      redPositions: [
        [-80, 0],
        [-100, -10],
        [-110, 10],
      ],
      bluePositions: [
        [40, 0],
        [50, 20],
      ],
    });
    const leader = state.redCompanyLeader[0];
    state.intellect[leader] = leaderIntellect;
    for (const soldier of redMembers) {
      if (soldier !== leader) state.intellect[soldier] = nonLeaderIntellect;
    }
    state.redCompanySectorStagnantTicks[0] = 3;
    refresh(state, spatial);
    return state.redCompanyCommandIntent[0];
  }

  assert.equal(decide(0, 84), COMPANY_COMMAND_ADVANCE);
  assert.equal(decide(255, 84), COMPANY_COMMAND_ADVANCE);
  assert.equal(decide(0, INTELLECT_MID), COMPANY_COMMAND_REPOSITION);
  assert.equal(decide(255, INTELLECT_MID), COMPANY_COMMAND_REPOSITION);
});

test('high intellect evaluates isolation context without making intellect a command selector', () => {
  function decide(intellect) {
    const { state, spatial } = createBattle({
      redPositions: [
        [-80, 0],
        [-100, -10],
      ],
      bluePositions: [
        [-40, 0],
        [-50, 10],
      ],
    });
    const leader = state.redCompanyLeader[0];
    state.intellect[leader] = intellect;
    state.redCompanySectorIsolated[0] = 1;
    refresh(state, spatial);
    return state.redCompanyCommandIntent[0];
  }

  assert.equal(decide(INTELLECT_HIGH - 1), COMPANY_COMMAND_ADVANCE);
  assert.equal(decide(INTELLECT_HIGH), COMPANY_COMMAND_REPOSITION);
});

test('RMS company dispersion enters Regroup and uses separate exit hysteresis', () => {
  const { state, spatial, redMembers } = createBattle();
  const [first, second] = redMembers;

  state.x[first] = -160;
  state.x[second] = -20;
  forceRedDecision(state, spatial);
  assert.ok(state.redCompanyCohesionDispersion[0] >= COMPANY_REGROUP_ENTER_DISPERSION);
  assert.equal(state.redCompanyCommandIntent[0], COMPANY_COMMAND_REGROUP);

  state.x[first] = -130;
  state.x[second] = -50;
  forceRedDecision(state, spatial);
  assert.ok(
    state.redCompanyCohesionDispersion[0] > COMPANY_REGROUP_EXIT_DISPERSION &&
      state.redCompanyCohesionDispersion[0] < COMPANY_REGROUP_ENTER_DISPERSION
  );
  assert.equal(state.redCompanyCommandIntent[0], COMPANY_COMMAND_REGROUP);

  state.x[first] = -115;
  state.x[second] = -65;
  forceRedDecision(state, spatial);
  assert.ok(state.redCompanyCohesionDispersion[0] < COMPANY_REGROUP_EXIT_DISPERSION);
  assert.equal(state.redCompanyCommandIntent[0], COMPANY_COMMAND_ADVANCE);
});

test('low morale alone is not interpreted as physical dispersion', () => {
  const { state, spatial, redMembers } = createBattle();
  for (const soldier of redMembers) state.morale[soldier] = 0.2;

  refresh(state, spatial);

  assert.ok(state.redCompanyCohesionDispersion[0] < COMPANY_REGROUP_ENTER_DISPERSION);
  assert.equal(state.redCompanyCommandIntent[0], COMPANY_COMMAND_ADVANCE);
});

test('Hold uses a fixed company area and does not drift with the enemy centroid', () => {
  const { state, spatial, redMembers, blueMembers } = createBattle({
    bluePositions: [
      [-30, 0],
      [-20, 10],
    ],
    redArchetype: ARCHETYPE_HEAVY,
  });
  const expectedX = state.redCompanySectorCenterX[0];
  const expectedY = state.redCompanySectorCenterY[0];

  refresh(state, spatial);

  assert.equal(state.redCompanyCommandIntent[0], COMPANY_COMMAND_HOLD);
  assert.equal(state.redCompanyCommandObjectiveX[0], expectedX);
  assert.equal(state.redCompanyCommandObjectiveY[0], expectedY);

  state.x[blueMembers[0]] = -10;
  state.y[blueMembers[0]] = 20;
  state.x[blueMembers[1]] = 0;
  state.y[blueMembers[1]] = 30;
  forceRedDecision(state, spatial);

  assert.equal(state.redCompanyCommandIntent[0], COMPANY_COMMAND_HOLD);
  assert.equal(state.redCompanyCommandObjectiveX[0], expectedX);
  assert.equal(state.redCompanyCommandObjectiveY[0], expectedY);
  assert.ok(redMembers.every(soldier => state.companyId[soldier] === 0));
});

test('Hold does not disable individual target selection or self-defence', () => {
  const { state, spatial, redMembers, blueMembers } = createBattle({
    bluePositions: [
      [-30, 0],
      [-20, 10],
    ],
    redArchetype: ARCHETYPE_HEAVY,
  });
  refresh(state, spatial);
  assert.equal(state.redCompanyCommandIntent[0], COMPANY_COMMAND_HOLD);

  const soldier = redMembers[0];
  const target = blueMembers[0];
  state.targetId[soldier] = target;
  state.reactionTimer[soldier] = 1;
  updateAI(state, spatial, 1 / 60);

  assert.equal(state.targetId[soldier], target);
});

test('Regroup gives stable slot-specific rally offsets instead of a single convergence point', () => {
  const { state, redMembers } = createBattle();
  state.redCompanySectorAssignedCount[0] = 10;
  state.companySlot[redMembers[1]] = 9;
  state.redCompanyCommandIntent[0] = COMPANY_COMMAND_REGROUP;
  state.redCompanyObjectiveX[0] = 0;
  state.redCompanyObjectiveY[0] = 0;
  state.companySectorAxisX[TEAM_RED] = 0;
  state.companySectorAxisY[TEAM_RED] = 1;
  state.companyForwardAxisX[TEAM_RED] = 1;
  state.companyForwardAxisY[TEAM_RED] = 0;
  for (const soldier of redMembers) {
    state.x[soldier] = 0;
    state.y[soldier] = 0;
  }

  const first = applyCompanySteer(state, redMembers[0], 0, 0, true);
  const second = applyCompanySteer(state, redMembers[1], 0, 0, true);
  assert.ok(first.steerY * second.steerY < 0);
  assert.notDeepEqual(first, second);
});

test('a fresh low-aggression observation can Hold while Charge remains disabled', () => {
  const { state, spatial } = createBattle({ redArchetype: ARCHETYPE_HEAVY });
  refresh(state, spatial);
  assert.equal(state.redCompanyCommandIntent[0], COMPANY_COMMAND_HOLD);
  assert.equal(state.redCompanyChargeActive[0], COMPANY_ENGAGEMENT_NONE);
});

test('Charge is selected from member archetype aggression independently of leader intellect', () => {
  const { state, spatial, redMembers } = createBattle({ redArchetype: ARCHETYPE_SKIRMISHER });
  const leader = state.redCompanyLeader[0];
  state.intellect[leader] = 255;
  refresh(state, spatial);

  assert.equal(state.redCompanyCommandIntent[0], COMPANY_COMMAND_ADVANCE);
  assert.ok(Math.abs(state.redCompanyAverageAggression[0] - 0.6) < 1e-6);
  assert.equal(state.redCompanyChargeActive[0], COMPANY_ENGAGEMENT_CHARGE);

  state.intellect[leader] = 0;
  forceRedDecision(state, spatial);
  assert.equal(state.redCompanyCommandIntent[0], COMPANY_COMMAND_ADVANCE);
  assert.equal(state.redCompanyChargeActive[0], COMPANY_ENGAGEMENT_CHARGE);
});

test('a Hold leader faces the fixed team-forward axis, not a changing objective centroid', () => {
  const { state, redMembers } = createBattle({
    redPositions: [
      [-80, 0],
      [-100, -10],
      [-110, 10],
    ],
  });
  const leader = state.redCompanyLeader[0];
  state.redCompanyCommandLeader[0] = leader;
  state.redCompanyCommandIntent[0] = COMPANY_COMMAND_HOLD;
  state.redCompanyObjectiveX[0] = 900;
  state.redCompanyObjectiveY[0] = -700;

  updateCompanyLeaderAnchors(state);
  const result = applyCompanyLeaderSteer(state, leader, 0, 0);

  assert.equal(result.isLeader, true);
  assert.equal(result.facingDx, state.companyForwardAxisX[TEAM_RED]);
  assert.equal(result.facingDy, state.companyForwardAxisY[TEAM_RED]);
  assert.ok(redMembers.length >= 3);
});

test('an expired enemy observation cannot preserve an enemy-derived Reposition destination', () => {
  const { state, spatial, blueMembers } = createBattle({
    bluePositions: [
      [-65, 10],
      [-60, 0],
    ],
  });
  refresh(state, spatial);
  assert.equal(state.redCompanyCommandIntent[0], COMPANY_COMMAND_REPOSITION);
  assert.equal(state.redCompanyObservationValid[0], 1);

  for (const soldier of blueMembers) {
    state.x[soldier] = 1000;
    state.y[soldier] = 1000;
  }
  state.redCompanyObservationAge[0] = COMPANY_OBSERVATION_MAX_AGE - 0.01;
  state.redCompanyCommandTimer[0] = 0.2;
  refresh(state, spatial, 0.02);

  assert.equal(
    state.redCompanyObservationValid[0],
    1,
    'the expired cache is replaced by a fresh sample'
  );
  assert.equal(state.redCompanyVisibleEnemyCount[0], 0);
  assert.equal(state.redCompanyCommandIntent[0], COMPANY_COMMAND_ADVANCE);
  assert.equal(state.redCompanyFlankDirX[0], 0);
  assert.equal(state.redCompanyFlankDirY[0], 0);
  assert.equal(state.redCompanyCommandObjectiveX[0], 0);
  assert.equal(state.redCompanyCommandObjectiveY[0], 0);
});

test('observation ages are cleared with the company lifecycle', () => {
  const { state } = createBattle();
  state.redCompanyObservationAge[0] = 0.7;
  state.blueCompanyObservationAge[0] = 0.6;
  state.redCompanyObservationValid[0] = 1;
  state.blueCompanyObservationValid[0] = 1;
  state.redCompanyCohesionDispersion[0] = 90;
  state.blueCompanyCohesionDispersion[0] = 80;
  state.redCompanyAverageAggression[0] = 0.6;
  state.blueCompanyAverageAggression[0] = 0.4;
  state.redCompanyChargeActive[0] = COMPANY_ENGAGEMENT_CHARGE;

  state.clearCompanyAssignments();

  for (const field of [
    'redCompanyObservationAge',
    'blueCompanyObservationAge',
    'redCompanyObservationValid',
    'blueCompanyObservationValid',
    'redCompanyCohesionDispersion',
    'blueCompanyCohesionDispersion',
    'redCompanyAverageAggression',
    'blueCompanyAverageAggression',
    'redCompanyChargeActive',
    'blueCompanyChargeActive',
  ]) {
    assert.ok(
      state[field].every(value => value === 0),
      field
    );
  }
});
