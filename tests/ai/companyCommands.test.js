import test from 'node:test';
import assert from 'node:assert/strict';
import { WorldState } from '../../src/sim/state.js';
import { SpatialHash } from '../../src/sim/spatial.js';
import { Simulation } from '../../src/sim/sim.js';
import { reassignCompanyLeader } from '../../src/sim/companies.js';
import { applyCompanySteer } from '../../src/sim/companyMovement.js';
import { updateCompanyCommands, resolveCompanyObjectives } from '../../src/sim/companyCommands.js';
import { updateAI } from '../../src/sim/ai.js';
import { canSee } from '../../src/sim/perception.js';
import {
  TEAM_RED,
  TEAM_BLUE,
  ARCHETYPE_SKIRMISHER,
  ARCHETYPE_INFANTRY,
  INTELLECT_MID,
  INTELLECT_HIGH,
  COMPANY_COMMAND_NONE,
  COMPANY_COMMAND_REPOSITION,
  COMPANY_COMMAND_ADVANCE,
  COMPANY_COMMAND_FLANK,
  COMPANY_COMMAND_UPDATE_INTERVAL,
  COMPANY_FLANK_OFFSET,
  COMPANY_FLANKER_SLOT_PERIOD,
  COMPANY_FLANKER_SLOT_PHASE,
  COMPANY_FLANKER_ROUTE_OFFSET,
  COMPANY_STEER_WEIGHT,
  COMPANY_OBJECTIVE_ARRIVAL_RADIUS,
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

test('intellect bands do not hard-wire a primary company command', () => {
  const { state, spatial } = createBattle();
  const leader = state.redCompanyLeader[0];
  const cases = [0, 84, INTELLECT_MID, 169, INTELLECT_HIGH, 255];

  for (const intellect of cases) {
    state.intellect[leader] = intellect;
    state.redCompanyCommandLeader[0] = -1;
    updateCompanyCommands(state, spatial, 1 / 60);
    assert.equal(
      state.redCompanyCommandIntent[0],
      COMPANY_COMMAND_ADVANCE,
      `far-observation baseline remains Advance at intellect ${intellect}`
    );
  }
});

test('Charge is an Advance engagement style driven by member aggression, not intellect', () => {
  const { state, spatial } = createBattle();
  const leader = state.redCompanyLeader[0];
  state.archetype[0] = ARCHETYPE_SKIRMISHER;
  state.archetype[1] = ARCHETYPE_SKIRMISHER;
  state.intellect[leader] = 0;

  updateCompanyCommands(state, spatial, 1 / 60);
  resolveCompanyObjectives(state);

  assert.equal(redCommand(state, 'redCompanyCommandIntent'), COMPANY_COMMAND_ADVANCE);
  assert.equal(state.redCompanyChargeActive[0], 1);
  assert.equal(redCommand(state, 'redCompanyObjectiveX'), state.x[state.blueCompanyLeader[0]]);
  assert.equal(redCommand(state, 'redCompanyObjectiveY'), state.y[state.blueCompanyLeader[0]]);
});

test('mid-intellect company advances toward the centroid of visible enemies', () => {
  const { state, spatial } = createBattle();
  const leader = state.redCompanyLeader[0];
  state.intellect[leader] = 85;

  updateCompanyCommands(state, spatial, 1 / 60);
  resolveCompanyObjectives(state);

  assert.equal(redCommand(state, 'redCompanyCommandIntent'), COMPANY_COMMAND_ADVANCE);
  assert.equal(redCommand(state, 'redCompanyObjectiveX'), 75);
  assert.equal(redCommand(state, 'redCompanyObjectiveY'), 10);
});

test('nearby observations select a deterministic lateral Reposition objective', () => {
  const { state, spatial } = createBattle();
  const leader = state.redCompanyLeader[0];
  state.x[2] = -65;
  state.y[2] = 10;
  state.x[3] = -60;
  state.y[3] = 0;
  state.intellect[leader] = 170;
  spatial.rebuild(state);

  updateCompanyCommands(state, spatial, 1 / 60);
  resolveCompanyObjectives(state);

  assert.equal(redCommand(state, 'redCompanyCommandIntent'), COMPANY_COMMAND_REPOSITION);
  const centreX = (state.x[0] + state.x[1]) / 2;
  const centreY = (state.y[0] + state.y[1]) / 2;
  const enemyX = (state.x[2] + state.x[3]) / 2;
  const enemyY = (state.y[2] + state.y[3]) / 2;
  const dx = enemyX - centreX;
  const dy = enemyY - centreY;
  const length = Math.hypot(dx, dy);
  const side = 1;
  const flankX = (-dy / length) * side;
  const flankY = (dx / length) * side;
  assert.ok(
    Math.abs(redCommand(state, 'redCompanyObjectiveX') - (enemyX + flankX * COMPANY_FLANK_OFFSET)) <
      1e-4
  );
  assert.ok(
    Math.abs(redCommand(state, 'redCompanyObjectiveY') - (enemyY + flankY * COMPANY_FLANK_OFFSET)) <
      1e-4
  );
});

test('red and blue companies keep independent commands for the same local company ID', () => {
  const { state, spatial } = createBattle();
  const redLeader = state.redCompanyLeader[0];
  const blueLeader = state.blueCompanyLeader[0];
  state.intellect[redLeader] = 0;
  state.intellect[blueLeader] = 85;

  updateCompanyCommands(state, spatial, 1 / 60);
  resolveCompanyObjectives(state);

  assert.equal(state.redCompanyCommandIntent[0], COMPANY_COMMAND_ADVANCE);
  assert.equal(state.blueCompanyCommandIntent[0], COMPANY_COMMAND_ADVANCE);
  assert.equal(state.redCompanyObjectiveX[0], 75);
  assert.equal(state.redCompanyObjectiveY[0], 10);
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
  resolveCompanyObjectives(state);
  assert.equal(state.redCompanyObjectiveX[0], 75);
  assert.equal(state.redCompanyObjectiveY[0], 10);

  state.x[state.blueCompanyLeader[0]] = 90;
  state.x[state.blueCompanyLeader[0] === 2 ? 3 : 2] = 95;
  spatial.rebuild(state);

  updateCompanyCommands(state, spatial, 0.2);
  resolveCompanyObjectives(state);
  assert.equal(state.redCompanyObjectiveX[0], 75, 'order remains stable before its timer expires');
  assert.ok(Math.abs(state.redCompanyCommandTimer[0] - 0.3) < 1e-6);

  updateCompanyCommands(state, spatial, 0.31);
  resolveCompanyObjectives(state);
  assert.equal(state.redCompanyObjectiveX[0], 92.5);
  assert.equal(state.redCompanyObjectiveY[0], 10);
});

test('companies without a visible enemy use the central objective fallback', () => {
  const { state, spatial } = createBattle();
  const leader = state.redCompanyLeader[0];
  state.facing[leader] = Math.PI;
  state.intellect[leader] = 255;

  updateCompanyCommands(state, spatial, 1 / 60);
  resolveCompanyObjectives(state);

  assert.equal(redCommand(state, 'redCompanyCommandIntent'), COMPANY_COMMAND_ADVANCE);
  assert.equal(redCommand(state, 'redCompanyObjectiveX'), 0);
  assert.equal(redCommand(state, 'redCompanyObjectiveY'), 0);
});

test('company commands update on a timer and immediately when the leader changes', () => {
  const { state, spatial } = createBattle();
  const oldLeader = state.redCompanyLeader[0];
  state.intellect[oldLeader] = 0;

  updateCompanyCommands(state, spatial, 1 / 60);
  resolveCompanyObjectives(state);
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
  resolveCompanyObjectives(state);

  assert.equal(state.redCompanyCommandLeader[0], nextLeader);
  assert.equal(state.redCompanyCommandIntent[0], COMPANY_COMMAND_ADVANCE);
});

test('empty companies clear their previous command and objective', () => {
  const { state, spatial } = createBattle();
  for (let i = 0; i < state.count; i++) {
    if (state.team[i] === TEAM_RED && state.companyId[i] === 0) state.alive[i] = 0;
  }
  assert.equal(reassignCompanyLeader(state, TEAM_RED, 0), -1);

  spatial.rebuild(state);
  updateCompanyCommands(state, spatial, 1 / 60);
  resolveCompanyObjectives(state);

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

test('Phase 5C: only the selected skirmisher slot receives a perpendicular flank waypoint', () => {
  const state = new WorldState(8);
  const leader = state.addSoldier(0, 0, TEAM_RED, 0);
  const selected = state.addSoldier(0, 20, TEAM_RED, 0, 0, ARCHETYPE_SKIRMISHER);
  const unselected = state.addSoldier(0, 20, TEAM_RED, 0, 0, ARCHETYPE_SKIRMISHER);
  const infantry = state.addSoldier(0, 20, TEAM_RED, 0, 0, ARCHETYPE_INFANTRY);
  state.redCompanyCount = 1;
  for (const [soldier, slot] of [
    [leader, 0],
    [selected, 2],
    [unselected, 3],
    [infantry, 6],
  ]) {
    state.companyId[soldier] = 0;
    state.companySlot[soldier] = slot;
  }
  state.redCompanyLeader[0] = leader;
  state.redCompanyCommandLeader[0] = leader;
  state.redCompanyCommandIntent[0] = COMPANY_COMMAND_FLANK;
  state.redCompanyObjectiveX[0] = 100;
  state.redCompanyFlankDirY[0] = 1;
  const routed = applyCompanySteer(state, selected, 0, 0, true);
  const regularSkirmisher = applyCompanySteer(state, unselected, 0, 0, true);
  const regularInfantry = applyCompanySteer(state, infantry, 0, 0, true);
  assert.equal(COMPANY_FLANKER_SLOT_PERIOD, 4);
  assert.equal(COMPANY_FLANKER_SLOT_PHASE, 2);
  assert.ok(routed.steerX > 0);
  assert.ok(routed.steerY > 0, 'selected skirmisher takes the upper perpendicular lane');
  assert.ok(
    regularSkirmisher.steerY < 0,
    'unselected skirmisher follows the base company objective'
  );
  assert.ok(regularInfantry.steerY < 0, 'infantry is not assigned a skirmisher route');
  assert.ok(Math.abs(routed.steerY) > Math.abs(regularSkirmisher.steerY));
  assert.equal(COMPANY_FLANKER_ROUTE_OFFSET, 48);
});

test('Phase 5C: selected skirmisher slots alternate between perpendicular lanes deterministically', () => {
  const state = new WorldState(8);
  const leader = state.addSoldier(0, 0, TEAM_RED, 0);
  const upperLane = state.addSoldier(0, 20, TEAM_RED, 0, 0, ARCHETYPE_SKIRMISHER);
  const lowerLane = state.addSoldier(0, 20, TEAM_RED, 0, 0, ARCHETYPE_SKIRMISHER);
  state.redCompanyCount = 1;
  state.companyId[leader] = 0;
  state.companySlot[leader] = 0;
  state.companyId[upperLane] = 0;
  state.companySlot[upperLane] = 2;
  state.companyId[lowerLane] = 0;
  state.companySlot[lowerLane] = 6;
  state.redCompanyLeader[0] = leader;
  state.redCompanyCommandLeader[0] = leader;
  state.redCompanyCommandIntent[0] = COMPANY_COMMAND_FLANK;
  state.redCompanyObjectiveX[0] = 100;
  state.redCompanyFlankDirY[0] = 1;
  const first = applyCompanySteer(state, upperLane, 0, 0, true);
  const second = applyCompanySteer(state, lowerLane, 0, 0, true);
  assert.ok(first.steerY > 0);
  assert.ok(second.steerY < 0);
});

test('Phase 5C: red and blue skirmisher routes are team-local and mirrored', () => {
  const state = new WorldState(8);
  const redLeader = state.addSoldier(0, 0, TEAM_RED, 0);
  const redSkirmisher = state.addSoldier(0, 20, TEAM_RED, 0, 0, ARCHETYPE_SKIRMISHER);
  const blueLeader = state.addSoldier(0, 0, TEAM_BLUE, Math.PI);
  const blueSkirmisher = state.addSoldier(0, 20, TEAM_BLUE, Math.PI, 0, ARCHETYPE_SKIRMISHER);
  state.redCompanyCount = 1;
  state.blueCompanyCount = 1;
  for (const [soldier, slot] of [
    [redLeader, 0],
    [redSkirmisher, 2],
    [blueLeader, 0],
    [blueSkirmisher, 2],
  ]) {
    state.companyId[soldier] = 0;
    state.companySlot[soldier] = slot;
  }
  state.redCompanyLeader[0] = redLeader;
  state.blueCompanyLeader[0] = blueLeader;
  state.redCompanyCommandLeader[0] = redLeader;
  state.blueCompanyCommandLeader[0] = blueLeader;
  state.redCompanyCommandIntent[0] = COMPANY_COMMAND_FLANK;
  state.blueCompanyCommandIntent[0] = COMPANY_COMMAND_FLANK;
  state.redCompanyObjectiveX[0] = 100;
  state.blueCompanyObjectiveX[0] = -100;
  state.redCompanyFlankDirY[0] = 1;
  state.blueCompanyFlankDirY[0] = 1;
  const redRoute = applyCompanySteer(state, redSkirmisher, 0, 0, true);
  const blueRoute = applyCompanySteer(state, blueSkirmisher, 0, 0, true);
  assert.ok(redRoute.steerX > 0);
  assert.ok(blueRoute.steerX < 0);
  assert.ok(Math.abs(redRoute.steerY - blueRoute.steerY) < 1e-6);
});

test('Phase 5C: non-Flank commands never activate skirmisher routes', () => {
  const state = new WorldState(4);
  const leader = state.addSoldier(0, 0, TEAM_RED, 0);
  const skirmisher = state.addSoldier(0, 20, TEAM_RED, 0, 0, ARCHETYPE_SKIRMISHER);
  state.redCompanyCount = 1;
  state.companyId[leader] = 0;
  state.companySlot[leader] = 0;
  state.companyId[skirmisher] = 0;
  state.companySlot[skirmisher] = 2;
  state.redCompanyLeader[0] = leader;
  state.redCompanyCommandLeader[0] = leader;
  state.redCompanyCommandIntent[0] = COMPANY_COMMAND_ADVANCE;
  state.redCompanyObjectiveX[0] = 100;
  state.redCompanyFlankDirY[0] = 1;
  const result = applyCompanySteer(state, skirmisher, 0, 0, true);
  assert.ok(result.steerY < 0, 'skirmisher follows the Advance objective directly');
});

test('Phase 5C: flank direction is persisted by command decisions and cleared on reset', () => {
  const state = new WorldState(8);
  state.addSoldier(-80, 0, TEAM_RED, 0);
  state.addSoldier(-100, -10, TEAM_RED, 0);
  state.addSoldier(70, 0, TEAM_BLUE, Math.PI);
  state.addSoldier(80, 20, TEAM_BLUE, Math.PI);
  const sim = new Simulation(state);
  sim.startBattle();
  state.x[2] = -65;
  state.y[2] = 10;
  state.x[3] = -60;
  state.y[3] = 0;
  const leader = state.redCompanyLeader[0];
  state.intellect[leader] = 200;
  sim.spatial.rebuild(state);
  updateCompanyCommands(state, sim.spatial, 1 / 60);
  resolveCompanyObjectives(state);
  const flankDirX = state.redCompanyFlankDirX[0];
  const flankDirY = state.redCompanyFlankDirY[0];
  assert.equal(state.redCompanyCommandIntent[0], COMPANY_COMMAND_REPOSITION);
  assert.ok(Math.abs(Math.hypot(flankDirX, flankDirY) - 1) < 1e-6);
  const enemyCentreX = (state.x[2] + state.x[3]) / 2;
  const enemyCentreY = (state.y[2] + state.y[3]) / 2;
  assert.ok(
    Math.abs(
      state.redCompanyObjectiveX[0] - (enemyCentreX + flankDirX * COMPANY_FLANK_OFFSET)
    ) < 1e-4
  );
  assert.ok(
    Math.abs(
      state.redCompanyObjectiveY[0] - (enemyCentreY + flankDirY * COMPANY_FLANK_OFFSET)
    ) < 1e-4
  );
  sim.resetToDeployment();
  assert.equal(state.redCompanyFlankDirX[0], 0);
  assert.equal(state.redCompanyFlankDirY[0], 0);
  assert.equal(state.blueCompanyFlankDirX[0], 0);
  assert.equal(state.blueCompanyFlankDirY[0], 0);
});
test('Phase 5A: target-free members follow company objectives even with nearby allies', () => {
  const state = new WorldState(8);
  const redA = state.addSoldier(-200, -10, TEAM_RED, 0);
  const redB = state.addSoldier(-200, 10, TEAM_RED, 0);
  state.addSoldier(1000, 1000, TEAM_BLUE, Math.PI);
  const sim = new Simulation(state);

  sim.startBattle();
  state.reactionTimer[redA] = 1;
  state.reactionTimer[redB] = 1;
  sim.spatial.rebuild(state);
  updateCompanyCommands(state, sim.spatial, 1 / 60);
  resolveCompanyObjectives(state);

  assert.equal(state.redCompanyCommandIntent[0], COMPANY_COMMAND_ADVANCE);
  assert.equal(state.redCompanyObjectiveX[0], 0);
  assert.equal(state.redCompanyObjectiveY[0], 0);

  // Both soldiers are within the normal local-neighbour radius of an ally.
  updateAI(state, sim.spatial, 1 / 60);

  assert.ok(state.moveX[redA] > 0, 'first member should receive the company objective');
  assert.ok(state.moveX[redB] > 0, 'second member should receive the company objective');
  assert.equal(state.targetId[redA], -1);
  assert.equal(state.targetId[redB], -1);
});

test('Phase 5A: a valid individual target takes priority over the company objective', () => {
  const state = new WorldState(8);
  const redA = state.addSoldier(-200, 0, TEAM_RED, 0);
  const redB = state.addSoldier(-200, 20, TEAM_RED, 0);
  const blueTarget = state.addSoldier(-300, 0, TEAM_BLUE, Math.PI);
  const sim = new Simulation(state);

  sim.startBattle();
  // Use a forward-facing leader that cannot see the enemy behind the company.
  state.redCompanyLeader[0] = redB;
  state.targetId[redA] = blueTarget;
  state.reactionTimer[redA] = 1;
  state.reactionTimer[redB] = 1;
  sim.spatial.rebuild(state);
  updateCompanyCommands(state, sim.spatial, 1 / 60);
  resolveCompanyObjectives(state);

  assert.equal(state.redCompanyCommandIntent[0], COMPANY_COMMAND_ADVANCE);
  assert.equal(state.redCompanyObjectiveX[0], 0);
  assert.ok(state.redCompanyObjectiveX[0] > state.x[redA], 'company order points east');

  updateAI(state, sim.spatial, 1 / 60);

  assert.equal(state.targetId[redA], blueTarget);
  assert.ok(state.moveX[redA] < 0, 'individual target pursuit should remain westward');
});

test('Phase 5A: company steering uses independent red and blue company objectives', () => {
  const state = new WorldState(4);
  const red = state.addSoldier(-100, 0, TEAM_RED, 0);
  const blue = state.addSoldier(100, 0, TEAM_BLUE, Math.PI);

  state.redCompanyCount = 1;
  state.blueCompanyCount = 1;
  state.companyId[red] = 0;
  state.companyId[blue] = 0;
  state.redCompanyLeader[0] = red;
  state.blueCompanyLeader[0] = blue;
  state.redCompanyCommandLeader[0] = red;
  state.blueCompanyCommandLeader[0] = blue;
  state.redCompanyCommandIntent[0] = COMPANY_COMMAND_ADVANCE;
  state.blueCompanyCommandIntent[0] = COMPANY_COMMAND_FLANK;
  state.redCompanyObjectiveX[0] = 100;
  state.blueCompanyObjectiveX[0] = -100;

  const redResult = applyCompanySteer(state, red, 0, 0);
  const blueResult = applyCompanySteer(state, blue, 0, 0);

  assert.ok(redResult.steerX > 0);
  assert.ok(blueResult.steerX < 0);
  assert.ok(Math.abs(redResult.steerX - COMPANY_STEER_WEIGHT) < 1e-6);
  assert.ok(Math.abs(blueResult.steerX + COMPANY_STEER_WEIGHT) < 1e-6);
});

test('Phase 5A: company steering tapers near the objective and is zero at arrival', () => {
  const state = new WorldState(2);
  const red = state.addSoldier(0, 0, TEAM_RED, 0);
  state.redCompanyCount = 1;
  state.companyId[red] = 0;
  state.redCompanyLeader[0] = red;
  state.redCompanyCommandLeader[0] = red;
  state.redCompanyCommandIntent[0] = COMPANY_COMMAND_ADVANCE;
  state.redCompanyObjectiveX[0] = COMPANY_OBJECTIVE_ARRIVAL_RADIUS / 2;

  const halfway = applyCompanySteer(state, red, 0, 0, true);
  assert.ok(Math.abs(halfway.steerX - COMPANY_STEER_WEIGHT / 2) < 1e-6);

  state.x[red] = state.redCompanyObjectiveX[0];
  const arrived = applyCompanySteer(state, red, 0.2, -0.1, true);
  assert.ok(Math.abs(arrived.steerX - 0.2) < 1e-6);
  assert.ok(Math.abs(arrived.steerY + 0.1) < 1e-6);
});

test('Phase 5A: stale leaders and empty companies cannot steer members', () => {
  const state = new WorldState(3);
  const red = state.addSoldier(-100, 0, TEAM_RED, 0);
  const successor = state.addSoldier(-90, 0, TEAM_RED, 0);
  state.redCompanyCount = 1;
  state.companyId[red] = 0;
  state.companyId[successor] = 0;
  state.redCompanyLeader[0] = successor;
  state.redCompanyCommandLeader[0] = red;
  state.redCompanyCommandIntent[0] = COMPANY_COMMAND_ADVANCE;
  state.redCompanyObjectiveX[0] = 100;

  const spatial = new SpatialHash();
  spatial.rebuild(state);
  state.redCompanyLeader[0] = -1;
  updateCompanyCommands(state, spatial, 1 / 60);
  resolveCompanyObjectives(state);
  assert.equal(state.redCompanyCommandIntent[0], COMPANY_COMMAND_NONE);

  const empty = applyCompanySteer(state, successor, 0.1, 0.2, true);
  assert.deepEqual(empty, { steerX: 0.1, steerY: 0.2 });
});

test('Phase 5A: isolated Advance-to-centre reuses the established fallback', () => {
  const state = new WorldState(2);
  const red = state.addSoldier(-100, 0, TEAM_RED, 0);
  state.redCompanyCount = 1;
  state.companyId[red] = 0;
  state.redCompanyLeader[0] = red;
  state.redCompanyCommandLeader[0] = red;
  state.redCompanyCommandIntent[0] = COMPANY_COMMAND_ADVANCE;
  state.redCompanyObjectiveX[0] = 0;
  state.redCompanyObjectiveY[0] = 0;

  const result = applyCompanySteer(state, red, 0.1, -0.2, false);
  assert.deepEqual(result, { steerX: 0.1, steerY: -0.2 });
});

test('Phase 5A: mirrored companies choose mirrored Reposition objectives', () => {
  const state = new WorldState(2);
  const red = state.addSoldier(-10, 0, TEAM_RED, 0);
  const blue = state.addSoldier(10, 0, TEAM_BLUE, Math.PI);
  state.assignCompanies();
  state.intellect[red] = 200;
  state.intellect[blue] = 200;

  const spatial = new SpatialHash();
  spatial.rebuild(state);
  updateCompanyCommands(state, spatial, 1 / 60);
  resolveCompanyObjectives(state);

  assert.equal(state.redCompanyCommandIntent[0], COMPANY_COMMAND_REPOSITION);
  assert.equal(state.blueCompanyCommandIntent[0], COMPANY_COMMAND_REPOSITION);
  assert.ok(Math.abs(state.redCompanyObjectiveX[0] + state.blueCompanyObjectiveX[0]) < 1e-4);
  assert.ok(Math.abs(state.redCompanyObjectiveY[0] - state.blueCompanyObjectiveY[0]) < 1e-4);
});
