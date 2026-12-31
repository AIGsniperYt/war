import test from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { WorldState } from '../../src/sim/state.js';
import {
  updateCompanySectorCoordination,
  resolveCompanySectorOrder,
  applyCompanySectorSteer,
} from '../../src/sim/companySectors.js';
import {
  TEAM_RED,
  TEAM_BLUE,
  COMPANY_SIZE,
  COMPANY_SUBUNIT_SIZE,
  COMPANY_SECTOR_DONOR_ENEMY_MULTIPLIER,
  COMPANY_SECTOR_DONOR_MIN_REMAINING_RATIO,
} from '../../src/sim/constants.js';

const SUBUNITS_PER_COMPANY = Math.ceil(COMPANY_SIZE / COMPANY_SUBUNIT_SIZE);
const PROPERTY_RUNS = 45;
const PROPERTY_SEED = 0x5ec70a;

const scenarioArbitrary = fc.record({
  redCount: fc.integer({ min: 101, max: 420 }),
  blueCount: fc.integer({ min: 101, max: 420 }),
  angleDegrees: fc.integer({ min: -180, max: 180 }),
  spacingTenths: fc.integer({ min: 2, max: 18 }),
  casualtyPercent: fc.integer({ min: 0, max: 30 }),
  seed: fc.integer({ min: 0, max: 65535 }),
  timeTenths: fc.integer({ min: 0, max: 1200 }),
});

function teamFields(state, team) {
  const red = team === TEAM_RED;
  return {
    count: red ? state.redCompanyCount : state.blueCompanyCount,
    assigned: red ? state.redCompanySectorAssignedCount : state.blueCompanySectorAssignedCount,
    alive: red ? state.redCompanySectorAliveCount : state.blueCompanySectorAliveCount,
    need: red ? state.redCompanySectorNeed : state.blueCompanySectorNeed,
    visible: red ? state.redCompanyVisibleEnemyCount : state.blueCompanyVisibleEnemyCount,
    observationValid: red ? state.redCompanyObservationValid : state.blueCompanyObservationValid,
    morale: red ? state.redCompanySectorAverageMorale : state.blueCompanySectorAverageMorale,
    min: red ? state.redCompanySectorMin : state.blueCompanySectorMin,
    max: red ? state.redCompanySectorMax : state.blueCompanySectorMax,
    centerX: red ? state.redCompanySectorCenterX : state.blueCompanySectorCenterX,
    centerY: red ? state.redCompanySectorCenterY : state.blueCompanySectorCenterY,
    coverage: red ? state.redCompanySectorCoverageCount : state.blueCompanySectorCoverageCount,
    owner: red ? state.redCompanySectorOwner : state.blueCompanySectorOwner,
    abandoned: red ? state.redCompanySectorAbandoned : state.blueCompanySectorAbandoned,
    isolated: red ? state.redCompanySectorIsolated : state.blueCompanySectorIsolated,
    expanded: red ? state.redCompanySectorExpanded : state.blueCompanySectorExpanded,
    orders: red ? state.redCompanySubunitSupportSector : state.blueCompanySubunitSupportSector,
    objectiveX: red ? state.redCompanySectorObjectiveX : state.blueCompanySectorObjectiveX,
    objectiveY: red ? state.redCompanySectorObjectiveY : state.blueCompanySectorObjectiveY,
    visibleEnemyCount: red ? state.redCompanyVisibleEnemyCount : state.blueCompanyVisibleEnemyCount,
  };
}

function createScenario(input) {
  const state = new WorldState(input.redCount + input.blueCount);
  const angle = (input.angleDegrees * Math.PI) / 180;
  const forwardX = Math.cos(angle);
  const forwardY = Math.sin(angle);
  const lateralX = -forwardY;
  const lateralY = forwardX;
  const spacing = input.spacingTenths / 10;

  for (const team of [TEAM_RED, TEAM_BLUE]) {
    const count = team === TEAM_RED ? input.redCount : input.blueCount;
    const side = team === TEAM_RED ? -1 : 1;
    const centerX = forwardX * side * 170;
    const centerY = forwardY * side * 170;
    const facing = team === TEAM_RED ? angle : angle + Math.PI;
    for (let i = 0; i < count; i++) {
      const lateral = (i - (count - 1) / 2) * spacing;
      const forwardJitter = (((i * 37 + input.seed + team * 11) % 7) - 3) * 0.25;
      state.addSoldier(
        centerX + lateralX * lateral + forwardX * forwardJitter,
        centerY + lateralY * lateral + forwardY * forwardJitter,
        team,
        facing
      );
    }
  }

  state.assignCompanies();
  state.redCompanyObservationValid.fill(1);
  state.blueCompanyObservationValid.fill(1);
  state.time = input.timeTenths / 10;

  // Apply deterministic casualties without completely eliminating a company.
  for (let soldier = 0; soldier < state.count; soldier++) {
    const companyId = state.companyId[soldier];
    const slot = state.companySlot[soldier];
    const lossRoll = (slot * 31 + companyId * 17 + state.team[soldier] * 23 + input.seed * 3) % 100;
    if (slot > 0 && lossRoll < input.casualtyPercent) {
      state.alive[soldier] = 0;
    }
  }

  for (const team of [TEAM_RED, TEAM_BLUE]) {
    const fields = teamFields(state, team);
    for (let companyId = 0; companyId < fields.count; companyId++) {
      let alive = 0;
      for (let soldier = 0; soldier < state.count; soldier++) {
        if (
          state.alive[soldier] &&
          state.team[soldier] === team &&
          state.companyId[soldier] === companyId
        ) {
          alive++;
        }
      }
      if (fields.count > 1 && alive > 0 && (input.seed + companyId * 7 + team * 13) % 4 === 0) {
        fields.visibleEnemyCount[companyId] = Math.max(6, Math.ceil(alive * 0.4));
        fields.observationValid[companyId] = 1;
      }
    }
  }
  return state;
}

function eliminateCompany(state, team, companyId) {
  for (let soldier = 0; soldier < state.count; soldier++) {
    if (state.team[soldier] === team && state.companyId[soldier] === companyId) {
      state.alive[soldier] = 0;
    }
  }
}

function assertOwnershipAndCoverage(state, team) {
  const fields = teamFields(state, team);
  let assignedTotal = 0;
  let coverageTotal = 0;
  const memberSlots = Array.from({ length: fields.count }, () => new Set());

  for (let companyId = 0; companyId < fields.count; companyId++) {
    const assigned = fields.assigned[companyId];
    assignedTotal += assigned;
    coverageTotal += fields.coverage[companyId];

    assert.ok(assigned > 0 && assigned <= COMPANY_SIZE);
    assert.ok(Number.isFinite(fields.min[companyId]));
    assert.ok(Number.isFinite(fields.max[companyId]));
    assert.ok(fields.min[companyId] <= fields.max[companyId]);
    assert.ok(Number.isFinite(fields.centerX[companyId]));
    assert.ok(Number.isFinite(fields.centerY[companyId]));

    const ownerId = fields.owner[companyId];
    assert.ok(ownerId >= -1 && ownerId < fields.count);
    if (fields.alive[companyId] > 0) {
      assert.equal(fields.abandoned[companyId], 0);
      assert.equal(ownerId, companyId, 'a living company owns its original sector');
    } else {
      assert.equal(fields.abandoned[companyId], 1);
      if (ownerId >= 0) {
        assert.notEqual(ownerId, companyId);
        assert.ok(fields.alive[ownerId] > 0, 'inherited responsibility must have a living owner');
        assert.equal(fields.owner[ownerId], ownerId, 'ownership must resolve to a primary owner');
        assert.equal(fields.abandoned[ownerId], 0);
        const required = Math.max(
          Math.max(fields.assigned[ownerId], fields.coverage[ownerId]) *
            COMPANY_SECTOR_DONOR_MIN_REMAINING_RATIO,
          fields.visible[ownerId] * COMPANY_SECTOR_DONOR_ENEMY_MULTIPLIER
        );
        assert.ok(
          fields.alive[ownerId] >= required,
          'a sector must not be transferred to a negative-margin owner'
        );
        assert.equal(fields.coverage[companyId], 0);
      }
    }
  }

  // A safe-owner failure leaves a whole contiguous abandoned block unowned.
  // Coverage may be concentrated on the former owner sector after a prior
  // absorption, so assert conservation per block rather than per sector.
  let blockStart = 0;
  while (blockStart < fields.count) {
    if (fields.alive[blockStart] > 0 || fields.owner[blockStart] !== -1) {
      blockStart++;
      continue;
    }
    let blockEnd = blockStart;
    let blockCoverage = fields.coverage[blockStart];
    while (
      blockEnd + 1 < fields.count &&
      fields.alive[blockEnd + 1] === 0 &&
      fields.owner[blockEnd + 1] === -1
    ) {
      blockEnd++;
      blockCoverage += fields.coverage[blockEnd];
    }
    assert.ok(blockCoverage > 0, 'unowned abandoned block must retain its coverage');
    blockStart = blockEnd + 1;
  }

  for (let soldier = 0; soldier < state.count; soldier++) {
    if (state.team[soldier] !== team) continue;
    const companyId = state.companyId[soldier];
    const slot = state.companySlot[soldier];
    assert.ok(companyId >= 0 && companyId < fields.count);
    assert.ok(slot >= 0 && slot < fields.assigned[companyId]);
    assert.ok(!memberSlots[companyId].has(slot), 'stable company slots must be unique');
    memberSlots[companyId].add(slot);
  }

  assert.equal(
    coverageTotal,
    assignedTotal,
    'coverage must neither disappear nor be counted twice'
  );
}

function assertReinforcementOrders(state, team) {
  const fields = teamFields(state, team);
  const aliveByCohort = Array.from(
    { length: fields.count },
    (_, companyId) => new Uint16Array(SUBUNITS_PER_COMPANY)
  );
  const incomingBySector = new Uint16Array(fields.count);

  for (let soldier = 0; soldier < state.count; soldier++) {
    if (!state.alive[soldier] || state.team[soldier] !== team) continue;
    const companyId = state.companyId[soldier];
    const cohortId = Math.floor(state.companySlot[soldier] / COMPANY_SUBUNIT_SIZE);
    aliveByCohort[companyId][cohortId]++;
  }

  for (let companyId = 0; companyId < fields.count; companyId++) {
    const cohortCount = Math.ceil(fields.assigned[companyId] / COMPANY_SUBUNIT_SIZE);
    const reserveCount = cohortCount <= 1 ? 0 : Math.max(1, Math.floor(cohortCount * 0.2));
    const reserveStart = cohortCount - reserveCount;

    for (let cohortId = 0; cohortId < SUBUNITS_PER_COMPANY; cohortId++) {
      const status = fields.orders[companyId * SUBUNITS_PER_COMPANY + cohortId];
      assert.ok(status === -1 || status === -2 || (status >= 0 && status < fields.count));
      if (cohortId >= cohortCount) {
        assert.equal(status, -1, 'unused cohort slots must remain unassigned');
        continue;
      }
      if (status < 0) continue;

      assert.notEqual(status, companyId, 'a company cannot reinforce itself');
      assert.equal(Math.abs(status - companyId), 1, 'only a neighbouring company may donate');
      assert.ok(fields.need[status] > 0, 'active support needs a current request');
      assert.equal(fields.abandoned[status], 0, 'support cannot target an abandoned sector');
      assert.ok(cohortId >= reserveStart, 'only reserve cohorts may be dispatched');
      assert.ok(aliveByCohort[companyId][cohortId] > 0, 'empty cohorts cannot remain dispatched');
      incomingBySector[status] += aliveByCohort[companyId][cohortId];
    }
  }

  for (let sectorId = 0; sectorId < fields.count; sectorId++) {
    assert.ok(
      incomingBySector[sectorId] <= fields.need[sectorId],
      'incoming reinforcements must not exceed the current assessed need'
    );
  }
}

function assertFiniteSectorSteeringAndPatrol(state, team) {
  const fields = teamFields(state, team);
  const axisX = state.companySectorAxisX[team];
  const axisY = state.companySectorAxisY[team];
  assert.ok(Number.isFinite(axisX) && Number.isFinite(axisY));

  for (let companyId = 0; companyId < fields.count; companyId++) {
    if (
      fields.count > 1 &&
      fields.alive[companyId] > 0 &&
      !fields.abandoned[companyId] &&
      !fields.isolated[companyId] &&
      fields.observationValid[companyId] !== 0 &&
      fields.visibleEnemyCount[companyId] === 0 &&
      fields.need[companyId] === 0
    ) {
      const objectiveX = fields.objectiveX[companyId];
      const objectiveY = fields.objectiveY[companyId];
      assert.ok(Number.isFinite(objectiveX) && Number.isFinite(objectiveY));
      const projection = objectiveX * axisX + objectiveY * axisY;
      assert.ok(projection >= fields.min[companyId] - 1e-3);
      assert.ok(projection <= fields.max[companyId] + 1e-3);
    }
  }

  for (let soldier = 0; soldier < state.count; soldier++) {
    if (!state.alive[soldier] || state.team[soldier] !== team) continue;
    const order = resolveCompanySectorOrder(state, soldier);
    const steer = applyCompanySectorSteer(state, soldier, order, 0, 0);
    assert.ok(Number.isFinite(steer.steerX) && Number.isFinite(steer.steerY));
  }
}

function assertAllSectorInvariants(state) {
  for (const team of [TEAM_RED, TEAM_BLUE]) {
    assertOwnershipAndCoverage(state, team);
    assertReinforcementOrders(state, team);
    assertFiniteSectorSteeringAndPatrol(state, team);
  }
}

test('property: randomized sector ownership conserves coverage through simultaneous losses', async () => {
  await fc.assert(
    fc.property(scenarioArbitrary, input => {
      const state = createScenario(input);
      for (const team of [TEAM_RED, TEAM_BLUE]) {
        const count = team === TEAM_RED ? state.redCompanyCount : state.blueCompanyCount;
        if (count > 2) {
          const start = input.seed % (count - 1);
          eliminateCompany(state, team, start);
          eliminateCompany(state, team, start + 1);
        }
      }
      updateCompanySectorCoordination(state, 0.5);
      assertAllSectorInvariants(state);
    }),
    { numRuns: PROPERTY_RUNS, seed: PROPERTY_SEED, endOnFailure: true }
  );
});

test('property: randomized pressure and casualty traces keep reinforcement orders valid', async () => {
  await fc.assert(
    fc.property(scenarioArbitrary, input => {
      const state = createScenario(input);
      for (let interval = 0; interval < 6; interval++) {
        for (const team of [TEAM_RED, TEAM_BLUE]) {
          const fields = teamFields(state, team);
          for (let companyId = 0; companyId < fields.count; companyId++) {
            let alive = fields.alive[companyId];
            const pressure =
              fields.count > 1 &&
              alive > 0 &&
              (input.seed + interval * 19 + companyId * 11 + team * 23) % 5 < 2;
            fields.visibleEnemyCount[companyId] = pressure
              ? Math.max(6, Math.ceil(alive * 0.4))
              : 0;
            fields.observationValid[companyId] = 1;
          }
        }
        state.time += 0.75;
        updateCompanySectorCoordination(state, 0.5);
        assertAllSectorInvariants(state);
      }
    }),
    { numRuns: PROPERTY_RUNS, seed: PROPERTY_SEED + 1, endOnFailure: true }
  );
});
