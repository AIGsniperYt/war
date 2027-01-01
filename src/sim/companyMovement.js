/**
 * Company objective steering for individual members.
 *
 * The movement influence is additive and remains downstream of individual
 * target selection. Skirmisher flank lanes are applied here without changing
 * company membership or the independent formation assignment.
 *
 * @module sim/companyMovement
 */
import {
  TEAM_RED,
  TEAM_BLUE,
  ARCHETYPE_SKIRMISHER,
  COMPANY_COMMAND_NONE,
  COMPANY_COMMAND_ADVANCE,
  COMPANY_COMMAND_REGROUP,
  COMPANY_COMMAND_REPOSITION,
  COMPANY_REGROUP_COLUMNS,
  COMPANY_REGROUP_SPACING,
  COMPANY_FLANKER_SLOT_PERIOD,
  COMPANY_FLANKER_SLOT_PHASE,
  COMPANY_FLANKER_ROUTE_OFFSET,
  COMPANY_STEER_WEIGHT,
  COMPANY_OBJECTIVE_ARRIVAL_RADIUS,
  COMPANY_SIZE,
  COMPANY_SUBUNIT_SIZE,
  COMPANY_SECTOR_BOUNDARY_MARGIN,
} from './constants.js';
import { applyCompanySectorSteer } from './companySectors.js';

const _sectorOrder = {
  valid: false,
  companyId: -1,
  sectorId: -1,
  status: -1,
  isReserve: false,
};
const _sectorSteering = { steerX: 0, steerY: 0 };

function applySectorInfluence(state, soldier, companyId, status, isReserve, out) {
  _sectorOrder.valid = true;
  _sectorOrder.companyId = companyId;
  _sectorOrder.sectorId = status >= 0 ? status : companyId;
  _sectorOrder.status = status;
  _sectorOrder.isReserve = isReserve;
  const result = applyCompanySectorSteer(
    state,
    soldier,
    _sectorOrder,
    out.steerX,
    out.steerY,
    _sectorSteering
  );
  out.steerX = result.steerX;
  out.steerY = result.steerY;
}

function needsSectorBoundarySteer(state, soldier, team, companyId, isRed) {
  const sectorCount = isRed ? state.redCompanyCount : state.blueCompanyCount;
  if (sectorCount <= 1) return false;
  const expanded = isRed ? state.redCompanySectorExpanded : state.blueCompanySectorExpanded;
  if (expanded[companyId]) return true;
  const minimums = isRed ? state.redCompanySectorMin : state.blueCompanySectorMin;
  const maximums = isRed ? state.redCompanySectorMax : state.blueCompanySectorMax;
  const axisX = state.companySectorAxisX[team];
  const axisY = state.companySectorAxisY[team];
  const projection = state.x[soldier] * axisX + state.y[soldier] * axisY;
  const lower = minimums[companyId];
  const upper = maximums[companyId];
  const margin = Math.min(COMPANY_SECTOR_BOUNDARY_MARGIN, Math.max(0, (upper - lower) * 0.2));
  return projection < lower + margin || projection > upper - margin;
}

/**
 * Add the active company's objective as a steering influence for one member.
 *
 * Call once for a valid, target-free soldier after `updateCompanyCommands()`.
 * That once-per-company pass has already validated the current leader and
 * cleared stale/empty commands, avoiding duplicate leader checks per member.
 * The influence tapers linearly inside the objective arrival radius.
 *
 * @param {WorldState} state
 * @param {number} soldier - Alive soldier index from the current AI pass
 * @param {number} steerX
 * @param {number} steerY
 * @param {boolean} hasNearbyAllies
 * @param {{steerX:number,steerY:number}} [out]
 * @returns {{steerX:number,steerY:number}}
 */
export function applyCompanySteer(
  state,
  soldier,
  steerX,
  steerY,
  hasNearbyAllies = true,
  out = { steerX: 0, steerY: 0 }
) {
  out.steerX = steerX;
  out.steerY = steerY;
  if (!state.alive[soldier]) return out;

  const team = state.team[soldier];
  const isRed = team === TEAM_RED;
  if (!isRed && team !== TEAM_BLUE) return out;

  const companyId = state.companyId[soldier];
  const companyCount = isRed ? state.redCompanyCount : state.blueCompanyCount;
  if (companyId < 0 || companyId >= companyCount) return out;

  // Permanent company slots make support-order lookup a compact hot-path check.
  const slot = state.companySlot[soldier];
  const subunitId = slot >= 0 ? Math.floor(slot / COMPANY_SUBUNIT_SIZE) : -1;
  const assigned = isRed
    ? state.redCompanySectorAssignedCount
    : state.blueCompanySectorAssignedCount;
  const supportOrders = isRed
    ? state.redCompanySubunitSupportSector
    : state.blueCompanySubunitSupportSector;
  const subunitCount =
    assigned[companyId] > 0 ? Math.ceil(assigned[companyId] / COMPANY_SUBUNIT_SIZE) : 0;
  const reserveCount = subunitCount > 1 ? Math.max(1, Math.floor(subunitCount * 0.2)) : 0;
  const reserveStart = subunitCount - reserveCount;
  const maxSubunits = Math.ceil(COMPANY_SIZE / COMPANY_SUBUNIT_SIZE);
  const supportSector =
    subunitId >= 0 && subunitId < maxSubunits
      ? supportOrders[companyId * maxSubunits + subunitId]
      : -1;
  const isReserve = supportSector === -1 && subunitCount > 1 && subunitId >= reserveStart;
  if (supportSector >= 0 || supportSector === -2 || isReserve) {
    applySectorInfluence(state, soldier, companyId, supportSector, isReserve, out);
    return out;
  }

  const needsBoundarySteer = needsSectorBoundarySteer(state, soldier, team, companyId, isRed);
  const intents = isRed ? state.redCompanyCommandIntent : state.blueCompanyCommandIntent;
  const intent = intents[companyId];
  if (intent === COMPANY_COMMAND_NONE) {
    const visibleEnemyCounts = isRed
      ? state.redCompanyVisibleEnemyCount
      : state.blueCompanyVisibleEnemyCount;
    const companyObjectiveX = isRed ? state.redCompanyObjectiveX : state.blueCompanyObjectiveX;
    const companyObjectiveY = isRed ? state.redCompanyObjectiveY : state.blueCompanyObjectiveY;

    // With no leader-visible opposition, follow the sector patrol waypoint.
    // Reserve cohorts returned above remain held and available for support.
    const observationValid = isRed
      ? state.redCompanyObservationValid
      : state.blueCompanyObservationValid;
    if (
      companyCount > 1 &&
      observationValid[companyId] !== 0 &&
      visibleEnemyCounts[companyId] === 0
    ) {
      const dx = companyObjectiveX[companyId] - state.x[soldier];
      const dy = companyObjectiveY[companyId] - state.y[soldier];
      const distanceSq = dx * dx + dy * dy;
      if (Number.isFinite(distanceSq) && distanceSq > 1e-12) {
        const distance = Math.sqrt(distanceSq);
        const arrivalScale = Math.min(1, distance / COMPANY_OBJECTIVE_ARRIVAL_RADIUS);
        const weight = (COMPANY_STEER_WEIGHT * arrivalScale) / distance;
        out.steerX += dx * weight;
        out.steerY += dy * weight;
      }
    }

    if (needsBoundarySteer) {
      applySectorInfluence(state, soldier, companyId, -1, false, out);
    }
    return out;
  }

  const objectiveX = isRed ? state.redCompanyObjectiveX : state.blueCompanyObjectiveX;
  const objectiveY = isRed ? state.redCompanyObjectiveY : state.blueCompanyObjectiveY;

  // An isolated member already receives the existing Advance-to-centre fallback.
  if (
    intent === COMPANY_COMMAND_ADVANCE &&
    !hasNearbyAllies &&
    objectiveX[companyId] === 0 &&
    objectiveY[companyId] === 0
  ) {
    if (needsBoundarySteer) {
      applySectorInfluence(state, soldier, companyId, -1, false, out);
    }
    return out;
  }

  let steeringObjectiveX = objectiveX[companyId];
  let steeringObjectiveY = objectiveY[companyId];

  // Regroup targets a stable, slot-specific rally region rather than making
  // every member converge on the leader or the same point.
  if (intent === COMPANY_COMMAND_REGROUP && slot >= 0) {
    const columns = Math.max(1, Math.min(COMPANY_REGROUP_COLUMNS, assigned[companyId]));
    const rows = Math.max(1, Math.ceil(assigned[companyId] / columns));
    const column = slot % columns;
    const row = Math.floor(slot / columns);
    const lateralOffset = (column - (columns - 1) * 0.5) * COMPANY_REGROUP_SPACING;
    const forwardOffset = (row - (rows - 1) * 0.5) * COMPANY_REGROUP_SPACING;
    const sectorAxisX = state.companySectorAxisX[team];
    const sectorAxisY = state.companySectorAxisY[team];
    const forwardAxisX = state.companyForwardAxisX[team] || (isRed ? 1 : -1);
    const forwardAxisY = state.companyForwardAxisY[team];
    steeringObjectiveX += sectorAxisX * lateralOffset + forwardAxisX * forwardOffset;
    steeringObjectiveY += sectorAxisY * lateralOffset + forwardAxisY * forwardOffset;
  }

  if (
    intent === COMPANY_COMMAND_REPOSITION &&
    state.archetype[soldier] === ARCHETYPE_SKIRMISHER &&
    slot >= 0 &&
    slot % COMPANY_FLANKER_SLOT_PERIOD === COMPANY_FLANKER_SLOT_PHASE
  ) {
    const flankDirX = isRed ? state.redCompanyFlankDirX : state.blueCompanyFlankDirX;
    const flankDirY = isRed ? state.redCompanyFlankDirY : state.blueCompanyFlankDirY;
    const directionX = flankDirX[companyId];
    const directionY = flankDirY[companyId];
    const directionLengthSq = directionX * directionX + directionY * directionY;
    if (Number.isFinite(directionLengthSq) && directionLengthSq > 1e-12) {
      const laneGroup = Math.floor(slot / COMPANY_FLANKER_SLOT_PERIOD);
      const laneSide = laneGroup % 2 === 0 ? 1 : -1;
      steeringObjectiveX += directionX * laneSide * COMPANY_FLANKER_ROUTE_OFFSET;
      steeringObjectiveY += directionY * laneSide * COMPANY_FLANKER_ROUTE_OFFSET;
    }
  }

  const dx = steeringObjectiveX - state.x[soldier];
  const dy = steeringObjectiveY - state.y[soldier];
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) {
    if (needsBoundarySteer) {
      applySectorInfluence(state, soldier, companyId, -1, false, out);
    }
    return out;
  }

  const distanceSq = dx * dx + dy * dy;
  if (distanceSq <= 1e-12) {
    if (needsBoundarySteer) {
      applySectorInfluence(state, soldier, companyId, -1, false, out);
    }
    return out;
  }

  const distance = Math.sqrt(distanceSq);
  const arrivalScale = Math.min(1, distance / COMPANY_OBJECTIVE_ARRIVAL_RADIUS);
  const weight = (COMPANY_STEER_WEIGHT * arrivalScale) / distance;
  out.steerX += dx * weight;
  out.steerY += dy * weight;
  if (needsBoundarySteer) {
    applySectorInfluence(state, soldier, companyId, -1, false, out);
  }
  return out;
}
