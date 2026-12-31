/**
 * Company command AI.
 *
 * Evaluates company leaders, stores deterministic orders, and derives their
 * behind-vanguard movement stations. Individual soldiers retain their own
 * perception, targeting, actions, formation behaviour, and threat avoidance.
 *
 * @module sim/companyAI
 */
import {
  TEAM_RED,
  TEAM_BLUE,
  ARCHETYPE_SKIRMISHER,
  INTELLECT_MID,
  INTELLECT_HIGH,
  COMPANY_COMMAND_NONE,
  COMPANY_COMMAND_CHARGE,
  COMPANY_COMMAND_ADVANCE,
  COMPANY_COMMAND_FLANK,
  COMPANY_COMMAND_UPDATE_INTERVAL,
  COMPANY_FLANK_OFFSET,
  COMPANY_FLANKER_SLOT_PERIOD,
  COMPANY_FLANKER_SLOT_PHASE,
  COMPANY_FLANKER_ROUTE_OFFSET,
  COMPANY_STEER_WEIGHT,
  COMPANY_OBJECTIVE_ARRIVAL_RADIUS,
  COMPANY_VANGUARD_SIZE,
  COMPANY_LEADER_STEER_WEIGHT,
  COMPANY_LEADER_ARRIVAL_RADIUS,
  LEADER_OFFSET_DIST,
} from './constants.js';
import { canSee } from './perception.js';

const _nearby = [];
const _teams = [TEAM_RED, TEAM_BLUE];
let _vanguardX = new Float64Array(0);
let _vanguardY = new Float64Array(0);
let _vanguardCount = new Uint16Array(0);
let _leaderFormationId = new Int32Array(0);

function ensureVanguardScratch(maxCompaniesPerTeam) {
  const required = maxCompaniesPerTeam * 2;
  if (_vanguardX.length >= required) return;
  _vanguardX = new Float64Array(required);
  _vanguardY = new Float64Array(required);
  _vanguardCount = new Uint16Array(required);
  _leaderFormationId = new Int32Array(required);
}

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
  commandLeaders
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
    state.redCompanyObjectiveX,
    state.redCompanyObjectiveY,
    state.redCompanyFlankDirX,
    state.redCompanyFlankDirY,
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
    state.blueCompanyFlankDirX,
    state.blueCompanyFlankDirY,
    state.blueCompanyCommandTimer,
    state.blueCompanyCommandLeader
  );
}

/**
 * Refresh each company's leader station once per simulation tick.
 *
 * The first COMPANY_VANGUARD_SIZE stable company slots form a deterministic
 * leading cohort. Its live centroid defines a station LEADER_OFFSET_DIST
 * behind the current command objective. Single-member cohorts have no
 * independent vanguard and therefore do not receive a station.
 *
 * @param {WorldState} state
 */
export function updateCompanyLeaderAnchors(state) {
  const maxCompanies = state.maxCompaniesPerTeam;
  const scratchLength = maxCompanies * 2;
  ensureVanguardScratch(maxCompanies);
  _vanguardX.fill(0, 0, scratchLength);
  _vanguardY.fill(0, 0, scratchLength);
  _vanguardCount.fill(0, 0, scratchLength);
  _leaderFormationId.fill(-2, 0, scratchLength);

  // Resolve each active commander’s formation before collecting the vanguard.
  for (const team of _teams) {
    const isRed = team === TEAM_RED;
    const companyCount = isRed ? state.redCompanyCount : state.blueCompanyCount;
    const leaders = isRed ? state.redCompanyLeader : state.blueCompanyLeader;
    const commandLeaders = isRed ? state.redCompanyCommandLeader : state.blueCompanyCommandLeader;
    const intents = isRed ? state.redCompanyCommandIntent : state.blueCompanyCommandIntent;
    const teamOffset = isRed ? 0 : maxCompanies;
    const limit = Math.min(companyCount, leaders.length, commandLeaders.length, intents.length);
    for (let companyId = 0; companyId < limit; companyId++) {
      const leader = leaders[companyId];
      if (
        intents[companyId] !== COMPANY_COMMAND_NONE &&
        leader >= 0 &&
        leader < state.count &&
        state.alive[leader] &&
        state.team[leader] === team &&
        state.companyId[leader] === companyId &&
        commandLeaders[companyId] === leader
      ) {
        _leaderFormationId[teamOffset + companyId] = state.formationId[leader];
      }
    }
  }

  state.redCompanyLeaderAnchorX.fill(0);
  state.blueCompanyLeaderAnchorX.fill(0);
  state.redCompanyLeaderAnchorY.fill(0);
  state.blueCompanyLeaderAnchorY.fill(0);
  state.redCompanyLeaderAnchorValid.fill(0);
  state.blueCompanyLeaderAnchorValid.fill(0);
  state.companyLeaderStationValid.fill(0);

  // One O(N) pass accumulates the live first-rank cohort for each company.
  for (let i = 0; i < state.count; i++) {
    if (!state.alive[i]) continue;
    const team = state.team[i];
    if (team !== TEAM_RED && team !== TEAM_BLUE) continue;

    const companyId = state.companyId[i];
    const slot = state.companySlot[i];
    const companyCount = team === TEAM_RED ? state.redCompanyCount : state.blueCompanyCount;
    if (companyId < 0 || companyId >= companyCount || slot < 0 || slot >= COMPANY_VANGUARD_SIZE) {
      continue;
    }

    const key = (team === TEAM_BLUE ? maxCompanies : 0) + companyId;
    const leaderFormationId = _leaderFormationId[key];
    const companyLeaders = team === TEAM_RED ? state.redCompanyLeader : state.blueCompanyLeader;
    if (leaderFormationId === -2 || i === companyLeaders[companyId]) {
      continue;
    }
    if (leaderFormationId >= 0 && state.formationId[i] === leaderFormationId) continue;
    _vanguardX[key] += state.x[i];
    _vanguardY[key] += state.y[i];
    _vanguardCount[key]++;
  }

  for (const team of _teams) {
    const isRed = team === TEAM_RED;
    const companyCount = isRed ? state.redCompanyCount : state.blueCompanyCount;
    const leaders = isRed ? state.redCompanyLeader : state.blueCompanyLeader;
    const commandLeaders = isRed ? state.redCompanyCommandLeader : state.blueCompanyCommandLeader;
    const intents = isRed ? state.redCompanyCommandIntent : state.blueCompanyCommandIntent;
    const objectiveX = isRed ? state.redCompanyObjectiveX : state.blueCompanyObjectiveX;
    const objectiveY = isRed ? state.redCompanyObjectiveY : state.blueCompanyObjectiveY;
    const anchorX = isRed ? state.redCompanyLeaderAnchorX : state.blueCompanyLeaderAnchorX;
    const anchorY = isRed ? state.redCompanyLeaderAnchorY : state.blueCompanyLeaderAnchorY;
    const anchorValid = isRed
      ? state.redCompanyLeaderAnchorValid
      : state.blueCompanyLeaderAnchorValid;
    const teamOffset = isRed ? 0 : maxCompanies;
    const limit = Math.min(
      companyCount,
      leaders.length,
      commandLeaders.length,
      intents.length,
      anchorX.length,
      anchorY.length,
      anchorValid.length
    );

    for (let companyId = 0; companyId < limit; companyId++) {
      const leader = leaders[companyId];
      if (
        intents[companyId] === COMPANY_COMMAND_NONE ||
        leader < 0 ||
        leader >= state.count ||
        !state.alive[leader] ||
        state.team[leader] !== team ||
        state.companyId[leader] !== companyId ||
        commandLeaders[companyId] !== leader
      ) {
        continue;
      }

      const key = teamOffset + companyId;
      const memberCount = _vanguardCount[key];
      if (memberCount < 2) continue;

      const centerX = _vanguardX[key] / memberCount;
      const centerY = _vanguardY[key] / memberCount;
      let directionX = objectiveX[companyId] - centerX;
      let directionY = objectiveY[companyId] - centerY;
      let directionLength = Math.hypot(directionX, directionY);

      // A coincident objective has no bearing; use deterministic team-forward.
      if (!(directionLength > Number.EPSILON)) {
        directionX = isRed ? 1 : -1;
        directionY = 0;
        directionLength = 1;
      }

      directionX /= directionLength;
      directionY /= directionLength;
      anchorX[companyId] = centerX - directionX * LEADER_OFFSET_DIST;
      anchorY[companyId] = centerY - directionY * LEADER_OFFSET_DIST;
      anchorValid[companyId] = 1;
      state.companyLeaderStationX[leader] = anchorX[companyId];
      state.companyLeaderStationY[leader] = anchorY[companyId];
      state.companyLeaderStationValid[leader] = 1;
    }
  }
}

/**
 * @typedef {Object} CompanyLeaderSteering
 * @property {boolean} isLeader
 * @property {number} steerX
 * @property {number} steerY
 * @property {number} anchorDx
 * @property {number} anchorDy
 * @property {number} anchorDistance
 * @property {number} facingDx
 * @property {number} facingDy
 */

/**
 * Resolve and apply the current company leader's behind-vanguard station.
 * Target perception/actions remain independent from this movement influence.
 *
 * @param {WorldState} state
 * @param {number} soldier
 * @param {number} steerX
 * @param {number} steerY
 * @param {CompanyLeaderSteering} [out]
 * @returns {CompanyLeaderSteering}
 */
export function applyCompanyLeaderSteer(
  state,
  soldier,
  steerX,
  steerY,
  out = {
    isLeader: false,
    steerX: 0,
    steerY: 0,
    anchorDx: 0,
    anchorDy: 0,
    anchorDistance: Infinity,
    facingDx: 0,
    facingDy: 0,
  }
) {
  out.isLeader = false;
  out.steerX = steerX;
  out.steerY = steerY;
  out.anchorDx = 0;
  out.anchorDy = 0;
  out.anchorDistance = Infinity;
  out.facingDx = 0;
  out.facingDy = 0;

  if (!state.alive[soldier]) return out;
  const team = state.team[soldier];
  const isRed = team === TEAM_RED;
  if (!isRed && team !== TEAM_BLUE) return out;

  const companyId = state.companyId[soldier];
  const companyCount = isRed ? state.redCompanyCount : state.blueCompanyCount;
  if (companyId < 0 || companyId >= companyCount) return out;

  const leaders = isRed ? state.redCompanyLeader : state.blueCompanyLeader;
  const commandLeaders = isRed ? state.redCompanyCommandLeader : state.blueCompanyCommandLeader;
  const anchorX = isRed ? state.redCompanyLeaderAnchorX : state.blueCompanyLeaderAnchorX;
  const anchorY = isRed ? state.redCompanyLeaderAnchorY : state.blueCompanyLeaderAnchorY;
  const anchorValid = isRed
    ? state.redCompanyLeaderAnchorValid
    : state.blueCompanyLeaderAnchorValid;
  const objectiveX = isRed ? state.redCompanyObjectiveX : state.blueCompanyObjectiveX;
  const objectiveY = isRed ? state.redCompanyObjectiveY : state.blueCompanyObjectiveY;

  // The issuing-leader check prevents reuse of an anchor after a late-tick promotion.
  if (
    leaders[companyId] !== soldier ||
    commandLeaders[companyId] !== soldier ||
    !anchorValid[companyId]
  ) {
    return out;
  }

  const dx = anchorX[companyId] - state.x[soldier];
  const dy = anchorY[companyId] - state.y[soldier];
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return out;

  const distance = Math.hypot(dx, dy);
  out.isLeader = true;
  out.anchorDx = dx;
  out.anchorDy = dy;
  out.anchorDistance = distance;
  out.facingDx = objectiveX[companyId] - state.x[soldier];
  out.facingDy = objectiveY[companyId] - state.y[soldier];
  if (Math.hypot(out.facingDx, out.facingDy) <= 1e-6) {
    out.facingDx = isRed ? 1 : -1;
    out.facingDy = 0;
  }

  if (distance > 1e-6) {
    const taper = Math.min(1, distance / COMPANY_LEADER_ARRIVAL_RADIUS);
    const weight = (COMPANY_LEADER_STEER_WEIGHT * taper) / distance;
    out.steerX += dx * weight;
    out.steerY += dy * weight;
  }
  return out;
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

  const intents = isRed ? state.redCompanyCommandIntent : state.blueCompanyCommandIntent;
  const intent = intents[companyId];
  if (intent === COMPANY_COMMAND_NONE) return out;

  const objectiveX = isRed ? state.redCompanyObjectiveX : state.blueCompanyObjectiveX;
  const objectiveY = isRed ? state.redCompanyObjectiveY : state.blueCompanyObjectiveY;

  // An isolated member already receives the existing Advance-to-centre fallback.
  if (!hasNearbyAllies && objectiveX[companyId] === 0 && objectiveY[companyId] === 0) {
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
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return out;

  const distanceSq = dx * dx + dy * dy;
  if (distanceSq <= 1e-12) return out;

  const distance = Math.sqrt(distanceSq);
  const arrivalScale = Math.min(1, distance / COMPANY_OBJECTIVE_ARRIVAL_RADIUS);
  const weight = (COMPANY_STEER_WEIGHT * arrivalScale) / distance;
  out.steerX += dx * weight;
  out.steerY += dy * weight;
  return out;
}
