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
  COMPANY_COMMAND_FLANK,
  COMPANY_FLANKER_SLOT_PERIOD,
  COMPANY_FLANKER_SLOT_PHASE,
  COMPANY_FLANKER_ROUTE_OFFSET,
  COMPANY_STEER_WEIGHT,
  COMPANY_OBJECTIVE_ARRIVAL_RADIUS,
} from './constants.js';
import {
  resolveCompanySectorOrder,
  applyCompanySectorSteer,
} from './companySectors.js';

const _sectorOrder = {
  valid: false,
  companyId: -1,
  sectorId: -1,
  status: -1,
  isReserve: false,
};
const _sectorSteering = { steerX: 0, steerY: 0 };

function applySectorInfluence(state, soldier, sectorOrder, out) {
  if (!sectorOrder.valid) return;
  const result = applyCompanySectorSteer(
    state,
    soldier,
    sectorOrder,
    out.steerX,
    out.steerY,
    _sectorSteering
  );
  out.steerX = result.steerX;
  out.steerY = result.steerY;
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

  const sectorOrder = resolveCompanySectorOrder(state, soldier, _sectorOrder);
  if (
    sectorOrder.valid &&
    (sectorOrder.status >= 0 || sectorOrder.status === -2 || sectorOrder.isReserve)
  ) {
    applySectorInfluence(state, soldier, sectorOrder, out);
    return out;
  }

  const intents = isRed ? state.redCompanyCommandIntent : state.blueCompanyCommandIntent;
  const intent = intents[companyId];
  if (intent === COMPANY_COMMAND_NONE) {
    applySectorInfluence(state, soldier, sectorOrder, out);
    return out;
  }

  const objectiveX = isRed ? state.redCompanyObjectiveX : state.blueCompanyObjectiveX;
  const objectiveY = isRed ? state.redCompanyObjectiveY : state.blueCompanyObjectiveY;

  // An isolated member already receives the existing Advance-to-centre fallback.
  if (!hasNearbyAllies && objectiveX[companyId] === 0 && objectiveY[companyId] === 0) {
    applySectorInfluence(state, soldier, sectorOrder, out);
    return out;
  }

  let steeringObjectiveX = objectiveX[companyId];
  let steeringObjectiveY = objectiveY[companyId];
  const slot = state.companySlot[soldier];
  if (
    intent === COMPANY_COMMAND_FLANK &&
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
    applySectorInfluence(state, soldier, sectorOrder, out);
    return out;
  }

  const distanceSq = dx * dx + dy * dy;
  if (distanceSq <= 1e-12) {
    applySectorInfluence(state, soldier, sectorOrder, out);
    return out;
  }

  const distance = Math.sqrt(distanceSq);
  const arrivalScale = Math.min(1, distance / COMPANY_OBJECTIVE_ARRIVAL_RADIUS);
  const weight = (COMPANY_STEER_WEIGHT * arrivalScale) / distance;
  out.steerX += dx * weight;
  out.steerY += dy * weight;
  applySectorInfluence(state, soldier, sectorOrder, out);
  return out;
}
