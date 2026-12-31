/**
 * Company-level tactical command decisions.
 *
 * This module reads only each leader's normal perception and writes the
 * team's deterministic company command state. Member movement and commander
 * positioning live in separate modules.
 *
 * @module sim/companyCommands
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
} from './constants.js';
import { canSee } from './perception.js';

const _nearby = [];

function clearCompanyCommand(
  intents,
  objectiveX,
  objectiveY,
  flankDirX,
  flankDirY,
  timers,
  commandLeaders,
  companyId
) {
  intents[companyId] = COMPANY_COMMAND_NONE;
  objectiveX[companyId] = 0;
  objectiveY[companyId] = 0;
  flankDirX[companyId] = 0;
  flankDirY[companyId] = 0;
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
 * @returns {{intent:number,objectiveX:number,objectiveY:number,flankDirX:number,flankDirY:number}}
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
    return {
      intent: COMPANY_COMMAND_ADVANCE,
      objectiveX: 0,
      objectiveY: 0,
      flankDirX: 0,
      flankDirY: 0,
    };
  }

  const intellect = state.intellect[leader];
  if (intellect < INTELLECT_MID) {
    return {
      intent: COMPANY_COMMAND_CHARGE,
      objectiveX: state.x[nearestEnemy],
      objectiveY: state.y[nearestEnemy],
      flankDirX: 0,
      flankDirY: 0,
    };
  }
  if (intellect < INTELLECT_HIGH) {
    return {
      intent: COMPANY_COMMAND_ADVANCE,
      objectiveX: enemyCx,
      objectiveY: enemyCy,
      flankDirX: 0,
      flankDirY: 0,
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
  const flankDirX = -directionY * side;
  const flankDirY = directionX * side;
  return {
    intent: COMPANY_COMMAND_FLANK,
    objectiveX: enemyCx + flankDirX * COMPANY_FLANK_OFFSET,
    objectiveY: enemyCy + flankDirY * COMPANY_FLANK_OFFSET,
    flankDirX,
    flankDirY,
  };
}

/**
 * Resolve the objective shared by company-member movement and leader positioning.
 *
 * Explicit command objectives win. Sector patrol/recovery is used when no command
 * is active, or as the no-visible-enemy Advance fallback for multi-company teams.
 * Reinforcement / return / reserve orders remain resolved separately in
 * companyMovement.js and retain their existing priority.
 *
 * @param {WorldState} state
 */
export function resolveCompanyObjectives(state) {
  for (const team of [TEAM_RED, TEAM_BLUE]) {
    const isRed = team === TEAM_RED;
    const companyCount = isRed ? state.redCompanyCount : state.blueCompanyCount;
    const leaders = isRed ? state.redCompanyLeader : state.blueCompanyLeader;
    const intents = isRed ? state.redCompanyCommandIntent : state.blueCompanyCommandIntent;
    const commandLeaders = isRed
      ? state.redCompanyCommandLeader
      : state.blueCompanyCommandLeader;
    const visibleEnemyCounts = isRed
      ? state.redCompanyVisibleEnemyCount
      : state.blueCompanyVisibleEnemyCount;
    const commandObjectiveX = isRed
      ? state.redCompanyCommandObjectiveX
      : state.blueCompanyCommandObjectiveX;
    const commandObjectiveY = isRed
      ? state.redCompanyCommandObjectiveY
      : state.blueCompanyCommandObjectiveY;
    const sectorObjectiveX = isRed
      ? state.redCompanySectorObjectiveX
      : state.blueCompanySectorObjectiveX;
    const sectorObjectiveY = isRed
      ? state.redCompanySectorObjectiveY
      : state.blueCompanySectorObjectiveY;
    const sectorObjectiveValid = isRed
      ? state.redCompanySectorObjectiveValid
      : state.blueCompanySectorObjectiveValid;
    const objectiveX = isRed ? state.redCompanyObjectiveX : state.blueCompanyObjectiveX;
    const objectiveY = isRed ? state.redCompanyObjectiveY : state.blueCompanyObjectiveY;

    const limit = Math.min(
      companyCount,
      leaders.length,
      intents.length,
      commandLeaders.length,
      visibleEnemyCounts.length,
      commandObjectiveX.length,
      commandObjectiveY.length,
      sectorObjectiveX.length,
      sectorObjectiveY.length,
      sectorObjectiveValid.length,
      objectiveX.length,
      objectiveY.length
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
        objectiveX[companyId] = 0;
        objectiveY[companyId] = 0;
        continue;
      }

      const hasCurrentCommand =
        intents[companyId] !== COMPANY_COMMAND_NONE && commandLeaders[companyId] === leader;
      const isUnobservedMultiCompanyAdvance =
        intents[companyId] === COMPANY_COMMAND_ADVANCE &&
        visibleEnemyCounts[companyId] === 0 &&
        companyCount > 1;
      const useSectorFallback =
        sectorObjectiveValid[companyId] !== 0 &&
        (!hasCurrentCommand || isUnobservedMultiCompanyAdvance);

      if (useSectorFallback) {
        objectiveX[companyId] = sectorObjectiveX[companyId];
        objectiveY[companyId] = sectorObjectiveY[companyId];
      } else if (hasCurrentCommand) {
        objectiveX[companyId] = commandObjectiveX[companyId];
        objectiveY[companyId] = commandObjectiveY[companyId];
      } else {
        objectiveX[companyId] = 0;
        objectiveY[companyId] = 0;
      }
    }
  }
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
 * @param {Float32Array} flankDirX
 * @param {Float32Array} flankDirY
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
  flankDirX,
  flankDirY,
  timers,
  commandLeaders,
  visibleEnemyCounts
) {
  const limit = Math.min(
    companyCount,
    leaders.length,
    intents.length,
    objectiveX.length,
    objectiveY.length,
    flankDirX.length,
    flankDirY.length,
    timers.length,
    commandLeaders.length,
    visibleEnemyCounts.length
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
      clearCompanyCommand(
        intents,
        objectiveX,
        objectiveY,
        flankDirX,
        flankDirY,
        timers,
        commandLeaders,
        companyId
      );
      visibleEnemyCounts[companyId] = 0;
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
    visibleEnemyCounts[companyId] = visibleEnemyCount;
    intents[companyId] = command.intent;
    objectiveX[companyId] = command.objectiveX;
    objectiveY[companyId] = command.objectiveY;
    flankDirX[companyId] = command.flankDirX;
    flankDirY[companyId] = command.flankDirY;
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
    state.redCompanyCommandObjectiveX,
    state.redCompanyCommandObjectiveY,
    state.redCompanyFlankDirX,
    state.redCompanyFlankDirY,
    state.redCompanyCommandTimer,
    state.redCompanyCommandLeader,
    state.redCompanyVisibleEnemyCount
  );
  updateTeamCommands(
    state,
    spatial,
    dt,
    TEAM_BLUE,
    state.blueCompanyCount,
    state.blueCompanyLeader,
    state.blueCompanyCommandIntent,
    state.blueCompanyCommandObjectiveX,
    state.blueCompanyCommandObjectiveY,
    state.blueCompanyFlankDirX,
    state.blueCompanyFlankDirY,
    state.blueCompanyCommandTimer,
    state.blueCompanyCommandLeader,
    state.blueCompanyVisibleEnemyCount
  );
}
