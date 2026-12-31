/**
 * Company command AI.
 *
 * Evaluates each company's current leader at a lower cadence than the
 * individual soldier AI. This phase records an intent and objective only;
 * later company-movement work will let living members act on these orders.
 *
 * @module sim/companyAI
 */
import {
  TEAM_RED,
  TEAM_BLUE,
  INTELLECT_MID,
  INTELLECT_HIGH,
  COMPANY_COMMAND_NONE,
  COMPANY_COMMAND_CHARGE,
  COMPANY_COMMAND_ADVANCE,
  COMPANY_COMMAND_FLANK,
  COMPANY_COMMAND_UPDATE_INTERVAL,
  COMPANY_FLANK_OFFSET,
  COMPANY_STEER_WEIGHT,
  COMPANY_OBJECTIVE_ARRIVAL_RADIUS,
} from './constants.js';
import { canSee } from './perception.js';

const _nearby = [];

function clearCompanyCommand(intents, objectiveX, objectiveY, timers, commandLeaders, companyId) {
  intents[companyId] = COMPANY_COMMAND_NONE;
  objectiveX[companyId] = 0;
  objectiveY[companyId] = 0;
  timers[companyId] = 0;
  commandLeaders[companyId] = -1;
}

/**
 * Select a deterministic command from only the leader's visible enemies.
 *
 * @param {WorldState} state
 * @param {number} leader
 * @param {number} companyId
 * @param {number} visibleEnemyCount
 * @param {number} enemyCx
 * @param {number} enemyCy
 * @param {number} nearestEnemy
 * @returns {{intent:number,objectiveX:number,objectiveY:number}}
 */
function chooseCommand(
  state,
  leader,
  companyId,
  visibleEnemyCount,
  enemyCx,
  enemyCy,
  nearestEnemy
) {
  if (visibleEnemyCount === 0) {
    return { intent: COMPANY_COMMAND_ADVANCE, objectiveX: 0, objectiveY: 0 };
  }

  const intellect = state.intellect[leader];
  if (intellect < INTELLECT_MID) {
    return {
      intent: COMPANY_COMMAND_CHARGE,
      objectiveX: state.x[nearestEnemy],
      objectiveY: state.y[nearestEnemy],
    };
  }
  if (intellect < INTELLECT_HIGH) {
    return {
      intent: COMPANY_COMMAND_ADVANCE,
      objectiveX: enemyCx,
      objectiveY: enemyCy,
    };
  }

  let directionX = enemyCx - state.x[leader];
  let directionY = enemyCy - state.y[leader];
  let directionLength = Math.hypot(directionX, directionY);
  if (!(directionLength > Number.EPSILON)) {
    directionX = state.team[leader] === TEAM_RED ? 1 : -1;
    directionY = 0;
    directionLength = 1;
  }

  directionX /= directionLength;
  directionY /= directionLength;
  const companySide = companyId % 2 === 0 ? 1 : -1;
  const teamSide = state.team[leader] === TEAM_RED ? 1 : -1;
  const side = companySide * teamSide;
  return {
    intent: COMPANY_COMMAND_FLANK,
    objectiveX: enemyCx - directionY * side * COMPANY_FLANK_OFFSET,
    objectiveY: enemyCy + directionX * side * COMPANY_FLANK_OFFSET,
  };
}

/**
 * Update command state for one team.
 *
 * @param {WorldState} state
 * @param {SpatialHash} spatial
 * @param {number} dt
 * @param {number} team
 * @param {number} companyCount
 * @param {Int32Array} leaders
 * @param {Uint8Array} intents
 * @param {Float32Array} objectiveX
 * @param {Float32Array} objectiveY
 * @param {Float32Array} timers
 * @param {Int32Array} commandLeaders
 */
function updateTeamCommands(
  state,
  spatial,
  dt,
  team,
  companyCount,
  leaders,
  intents,
  objectiveX,
  objectiveY,
  timers,
  commandLeaders
) {
  const limit = Math.min(
    companyCount,
    leaders.length,
    intents.length,
    objectiveX.length,
    objectiveY.length,
    timers.length,
    commandLeaders.length
  );

  for (let companyId = 0; companyId < limit; companyId++) {
    const leader = leaders[companyId];
    if (
      leader < 0 ||
      leader >= state.count ||
      !state.alive[leader] ||
      state.team[leader] !== team ||
      state.companyId[leader] !== companyId
    ) {
      clearCompanyCommand(intents, objectiveX, objectiveY, timers, commandLeaders, companyId);
      continue;
    }

    const timeRemaining = Math.max(0, timers[companyId] - dt);
    timers[companyId] = timeRemaining;
    const leaderChanged = commandLeaders[companyId] !== leader;
    if (!leaderChanged && timeRemaining > 0) continue;

    const range = state.configOf(leader).perceptionRange;
    spatial.queryRadius(state.x[leader], state.y[leader], range, _nearby);

    let visibleEnemyCount = 0;
    let enemyCx = 0;
    let enemyCy = 0;
    let nearestEnemy = -1;
    let nearestDistanceSq = Infinity;

    for (let i = 0; i < _nearby.length; i++) {
      const candidate = _nearby[i];
      if (
        candidate === leader ||
        !state.alive[candidate] ||
        state.team[candidate] === team ||
        !canSee(state, leader, candidate)
      ) {
        continue;
      }

      const dx = state.x[candidate] - state.x[leader];
      const dy = state.y[candidate] - state.y[leader];
      const distanceSq = dx * dx + dy * dy;
      visibleEnemyCount++;
      enemyCx += state.x[candidate];
      enemyCy += state.y[candidate];
      if (
        distanceSq < nearestDistanceSq ||
        (distanceSq === nearestDistanceSq && (nearestEnemy < 0 || candidate < nearestEnemy))
      ) {
        nearestDistanceSq = distanceSq;
        nearestEnemy = candidate;
      }
    }

    if (visibleEnemyCount > 0) {
      enemyCx /= visibleEnemyCount;
      enemyCy /= visibleEnemyCount;
    }

    const command = chooseCommand(
      state,
      leader,
      companyId,
      visibleEnemyCount,
      enemyCx,
      enemyCy,
      nearestEnemy
    );
    intents[companyId] = command.intent;
    objectiveX[companyId] = command.objectiveX;
    objectiveY[companyId] = command.objectiveY;
    timers[companyId] = COMPANY_COMMAND_UPDATE_INTERVAL;
    commandLeaders[companyId] = leader;
  }
}

/**
 * Evaluate each non-empty company once per command interval.
 * This pass runs after spatial rebuild and before individual soldier AI.
 * It writes command metadata only; it does not change movement, targets or actions.
 *
 * @param {WorldState} state
 * @param {SpatialHash} spatial
 * @param {number} dt
 */
export function updateCompanyCommands(state, spatial, dt) {
  updateTeamCommands(
    state,
    spatial,
    dt,
    TEAM_RED,
    state.redCompanyCount,
    state.redCompanyLeader,
    state.redCompanyCommandIntent,
    state.redCompanyObjectiveX,
    state.redCompanyObjectiveY,
    state.redCompanyCommandTimer,
    state.redCompanyCommandLeader
  );
  updateTeamCommands(
    state,
    spatial,
    dt,
    TEAM_BLUE,
    state.blueCompanyCount,
    state.blueCompanyLeader,
    state.blueCompanyCommandIntent,
    state.blueCompanyObjectiveX,
    state.blueCompanyObjectiveY,
    state.blueCompanyCommandTimer,
    state.blueCompanyCommandLeader
  );
}

/**
 * Add the active company's objective as a steering influence for a member.
 *
 * Callers must only apply this when the soldier has no valid individual
 * target. Team-local arrays and the issuing leader are checked so stale,
 * empty, or invalid company commands cannot influence movement.
 *
 * The influence tapers linearly inside the objective arrival radius to avoid
 * a hard steering discontinuity at the destination.
 *
 * @param {WorldState} state
 * @param {number} soldier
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
  if (
    !Number.isInteger(soldier) ||
    soldier < 0 ||
    soldier >= state.count ||
    !state.alive[soldier]
  ) {
    return out;
  }

  const team = state.team[soldier];
  if (team !== TEAM_RED && team !== TEAM_BLUE) return out;

  const isRed = team === TEAM_RED;
  const companyId = state.companyId[soldier];
  const companyCount = isRed ? state.redCompanyCount : state.blueCompanyCount;
  const leaders = isRed ? state.redCompanyLeader : state.blueCompanyLeader;
  const intents = isRed ? state.redCompanyCommandIntent : state.blueCompanyCommandIntent;
  const objectiveX = isRed ? state.redCompanyObjectiveX : state.blueCompanyObjectiveX;
  const objectiveY = isRed ? state.redCompanyObjectiveY : state.blueCompanyObjectiveY;
  const commandLeaders = isRed ? state.redCompanyCommandLeader : state.blueCompanyCommandLeader;

  if (
    !Number.isInteger(companyId) ||
    companyId < 0 ||
    companyId >= companyCount ||
    companyId >= leaders.length ||
    companyId >= intents.length ||
    companyId >= objectiveX.length ||
    companyId >= objectiveY.length ||
    companyId >= commandLeaders.length
  ) {
    return out;
  }

  const leader = leaders[companyId];
  if (
    leader < 0 ||
    leader >= state.count ||
    !state.alive[leader] ||
    state.team[leader] !== team ||
    state.companyId[leader] !== companyId ||
    commandLeaders[companyId] !== leader
  ) {
    return out;
  }

  const intent = intents[companyId];
  if (
    intent !== COMPANY_COMMAND_CHARGE &&
    intent !== COMPANY_COMMAND_ADVANCE &&
    intent !== COMPANY_COMMAND_FLANK
  ) {
    return out;
  }

  // If an isolated member has the ordinary Advance-to-centre command, the
  // established strategic fallback already handles it (including arrival).
  if (!hasNearbyAllies && objectiveX[companyId] === 0 && objectiveY[companyId] === 0) {
    return out;
  }

  const dx = objectiveX[companyId] - state.x[soldier];
  const dy = objectiveY[companyId] - state.y[soldier];
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return out;

  const distance = Math.hypot(dx, dy);
  if (!(distance > 1e-6)) return out;

  const arrivalScale = Math.min(1, distance / COMPANY_OBJECTIVE_ARRIVAL_RADIUS);
  const weight = COMPANY_STEER_WEIGHT * arrivalScale;
  out.steerX += (dx / distance) * weight;
  out.steerY += (dy / distance) * weight;
  return out;
}
