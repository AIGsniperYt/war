/**
 * Deterministic company-level command policy.
 *
 * The current leader supplies the intellect rating and the only perception
 * sample used for enemy observations. Company dispersion and average member
 * archetype aggression are measured independently: intellect controls decision
 * evaluation depth, aggression controls the subordinate Charge style, and
 * morale remains an individual reliability signal.
 *
 * This module writes command-owned proposals only. The objective resolver
 * combines them with sector proposals after both producer passes have run.
 *
 * @module sim/companyCommands
 */
import {
  TEAM_RED,
  TEAM_BLUE,
  ARCHETYPES,
  ARCHETYPE_INFANTRY,
  INTELLECT_MID,
  INTELLECT_HIGH,
  COMPANY_COMMAND_NONE,
  COMPANY_COMMAND_ADVANCE,
  COMPANY_COMMAND_HOLD,
  COMPANY_COMMAND_REGROUP,
  COMPANY_COMMAND_REPOSITION,
  COMPANY_ENGAGEMENT_NONE,
  COMPANY_ENGAGEMENT_CHARGE,
  COMPANY_COMMAND_UPDATE_INTERVAL,
  COMPANY_OBSERVATION_MAX_AGE,
  COMPANY_CHARGE_AGGRESSION_THRESHOLD,
  COMPANY_HOLD_MAX_VISIBLE_ENEMIES,
  COMPANY_HOLD_MAX_AGGRESSION,
  COMPANY_REGROUP_ENTER_DISPERSION,
  COMPANY_REGROUP_EXIT_DISPERSION,
  COMPANY_REPOSITION_NEAR_DISTANCE,
  COMPANY_REPOSITION_ARRIVAL_RADIUS,
  COMPANY_FLANK_OFFSET,
} from './constants.js';
import { canSee } from './perception.js';

const _nearby = [];
const _due = new Uint8Array(0);
let due = _due;
let _memberCount = new Uint16Array(0);
let _sumX = new Float64Array(0);
let _sumY = new Float64Array(0);
let _sumAggression = new Float64Array(0);
let _sumSquaredDistance = new Float64Array(0);
let _centerX = new Float64Array(0);
let _centerY = new Float64Array(0);

function ensureScratch(maxCompanies) {
  const required = maxCompanies * 2;
  if (due.length >= required) return;
  due = new Uint8Array(required);
  _memberCount = new Uint16Array(required);
  _sumX = new Float64Array(required);
  _sumY = new Float64Array(required);
  _sumAggression = new Float64Array(required);
  _sumSquaredDistance = new Float64Array(required);
  _centerX = new Float64Array(required);
  _centerY = new Float64Array(required);
}

function commandData(state, team) {
  const red = team === TEAM_RED;
  return {
    team,
    count: red ? state.redCompanyCount : state.blueCompanyCount,
    leaders: red ? state.redCompanyLeader : state.blueCompanyLeader,
    intent: red ? state.redCompanyCommandIntent : state.blueCompanyCommandIntent,
    commandLeader: red ? state.redCompanyCommandLeader : state.blueCompanyCommandLeader,
    commandX: red ? state.redCompanyCommandObjectiveX : state.blueCompanyCommandObjectiveX,
    commandY: red ? state.redCompanyCommandObjectiveY : state.blueCompanyCommandObjectiveY,
    objectiveX: red ? state.redCompanyObjectiveX : state.blueCompanyObjectiveX,
    objectiveY: red ? state.redCompanyObjectiveY : state.blueCompanyObjectiveY,
    flankX: red ? state.redCompanyFlankDirX : state.blueCompanyFlankDirX,
    flankY: red ? state.redCompanyFlankDirY : state.blueCompanyFlankDirY,
    timer: red ? state.redCompanyCommandTimer : state.blueCompanyCommandTimer,
    visible: red ? state.redCompanyVisibleEnemyCount : state.blueCompanyVisibleEnemyCount,
    observationAge: red ? state.redCompanyObservationAge : state.blueCompanyObservationAge,
    observationValid: red ? state.redCompanyObservationValid : state.blueCompanyObservationValid,
    dispersion: red ? state.redCompanyCohesionDispersion : state.blueCompanyCohesionDispersion,
    aggression: red ? state.redCompanyAverageAggression : state.blueCompanyAverageAggression,
    charge: red ? state.redCompanyChargeActive : state.blueCompanyChargeActive,
    sectorCenterX: red ? state.redCompanySectorCenterX : state.blueCompanySectorCenterX,
    sectorCenterY: red ? state.redCompanySectorCenterY : state.blueCompanySectorCenterY,
    sectorAssigned: red
      ? state.redCompanySectorAssignedCount
      : state.blueCompanySectorAssignedCount,
    sectorNeed: red ? state.redCompanySectorNeed : state.blueCompanySectorNeed,
    sectorStagnant: red
      ? state.redCompanySectorStagnantTicks
      : state.blueCompanySectorStagnantTicks,
    sectorIsolated: red ? state.redCompanySectorIsolated : state.blueCompanySectorIsolated,
    sectorObjectiveX: red ? state.redCompanySectorObjectiveX : state.blueCompanySectorObjectiveX,
    sectorObjectiveY: red ? state.redCompanySectorObjectiveY : state.blueCompanySectorObjectiveY,
    sectorObjectiveValid: red
      ? state.redCompanySectorObjectiveValid
      : state.blueCompanySectorObjectiveValid,
  };
}

function clearCompanyCommand(state, data, companyId) {
  data.intent[companyId] = COMPANY_COMMAND_NONE;
  data.commandX[companyId] = 0;
  data.commandY[companyId] = 0;
  data.flankX[companyId] = 0;
  data.flankY[companyId] = 0;
  data.timer[companyId] = 0;
  data.commandLeader[companyId] = -1;
  data.visible[companyId] = 0;
  data.observationAge[companyId] = 0;
  data.observationValid[companyId] = 0;
  data.dispersion[companyId] = 0;
  data.aggression[companyId] = 0;
  data.charge[companyId] = COMPANY_ENGAGEMENT_NONE;
  data.objectiveX[companyId] = 0;
  data.objectiveY[companyId] = 0;
  void state;
}

/**
 * Prepare the due-company bitmap and advance each cached observation's age.
 * An expired observation is explicitly unknown; it is not a fresh report of
 * zero visible opponents and must not be used to establish donor safety.
 *
 * @param {WorldState} state
 * @param {ReturnType<typeof commandData>} data
 * @param {number} dt
 * @param {number} maxCompanies
 */
function prepareTeamUpdates(state, data, dt, maxCompanies) {
  const teamOffset = data.team * maxCompanies;
  for (let companyId = 0; companyId < data.count; companyId++) {
    const leader = data.leaders[companyId];
    if (
      leader < 0 ||
      leader >= state.count ||
      !state.alive[leader] ||
      state.team[leader] !== data.team ||
      state.companyId[leader] !== companyId
    ) {
      clearCompanyCommand(state, data, companyId);
      continue;
    }

    const leaderChanged = data.commandLeader[companyId] !== leader;
    if (leaderChanged) {
      // A replacement leader must not inherit the previous leader's mode,
      // observation, or transition hysteresis.
      clearCompanyCommand(state, data, companyId);
    } else {
      data.timer[companyId] = Math.max(0, data.timer[companyId] - dt);
      if (data.observationValid[companyId]) {
        data.observationAge[companyId] += dt;
        if (data.observationAge[companyId] > COMPANY_OBSERVATION_MAX_AGE) {
          data.observationValid[companyId] = 0;
          data.visible[companyId] = 0;
          const enemyDerivedOrder =
            data.intent[companyId] === COMPANY_COMMAND_REPOSITION ||
            (data.intent[companyId] === COMPANY_COMMAND_ADVANCE &&
              data.charge[companyId] === COMPANY_ENGAGEMENT_CHARGE);
          if (enemyDerivedOrder) {
            data.intent[companyId] = COMPANY_COMMAND_ADVANCE;
            data.commandX[companyId] = 0;
            data.commandY[companyId] = 0;
            data.flankX[companyId] = 0;
            data.flankY[companyId] = 0;
            data.charge[companyId] = COMPANY_ENGAGEMENT_NONE;
          }
          data.timer[companyId] = 0;
        }
      }
    }

    if (leaderChanged || data.timer[companyId] <= 0) {
      due[teamOffset + companyId] = 1;
      const key = teamOffset + companyId;
      _memberCount[key] = 0;
      _sumX[key] = 0;
      _sumY[key] = 0;
      _sumAggression[key] = 0;
      _sumSquaredDistance[key] = 0;
      _centerX[key] = 0;
      _centerY[key] = 0;
    }
  }
}

/**
 * Measure only companies whose command timer is due. The two linear passes
 * produce live centroids, RMS radial dispersion and average living-member
 * archetype aggression without coupling any of those values to intellect.
 *
 * @param {WorldState} state
 * @param {number} maxCompanies
 */
function measureDueCompanies(state, maxCompanies) {
  for (let soldier = 0; soldier < state.count; soldier++) {
    if (!state.alive[soldier]) continue;
    const team = state.team[soldier];
    if (team !== TEAM_RED && team !== TEAM_BLUE) continue;
    const companyId = state.companyId[soldier];
    if (
      companyId < 0 ||
      companyId >= (team === TEAM_RED ? state.redCompanyCount : state.blueCompanyCount)
    ) {
      continue;
    }
    const key = team * maxCompanies + companyId;
    if (!due[key]) continue;
    const archetype = ARCHETYPES[state.archetype[soldier]] || ARCHETYPES[ARCHETYPE_INFANTRY];
    _memberCount[key]++;
    _sumX[key] += state.x[soldier];
    _sumY[key] += state.y[soldier];
    _sumAggression[key] += Number.isFinite(archetype.aggression) ? archetype.aggression : 0.5;
  }

  const required = maxCompanies * 2;
  for (let key = 0; key < required; key++) {
    if (!due[key] || _memberCount[key] === 0) continue;
    _centerX[key] = _sumX[key] / _memberCount[key];
    _centerY[key] = _sumY[key] / _memberCount[key];
  }

  for (let soldier = 0; soldier < state.count; soldier++) {
    if (!state.alive[soldier]) continue;
    const team = state.team[soldier];
    if (team !== TEAM_RED && team !== TEAM_BLUE) continue;
    const companyId = state.companyId[soldier];
    if (
      companyId < 0 ||
      companyId >= (team === TEAM_RED ? state.redCompanyCount : state.blueCompanyCount)
    ) {
      continue;
    }
    const key = team * maxCompanies + companyId;
    if (!due[key] || _memberCount[key] === 0) continue;
    const dx = state.x[soldier] - _centerX[key];
    const dy = state.y[soldier] - _centerY[key];
    _sumSquaredDistance[key] += dx * dx + dy * dy;
  }

  for (const team of [TEAM_RED, TEAM_BLUE]) {
    const data = commandData(state, team);
    const teamOffset = team * maxCompanies;
    for (let companyId = 0; companyId < data.count; companyId++) {
      const key = teamOffset + companyId;
      if (!due[key]) continue;
      const count = _memberCount[key];
      data.dispersion[companyId] = count > 0 ? Math.sqrt(_sumSquaredDistance[key] / count) : 0;
      data.aggression[companyId] = count > 0 ? _sumAggression[key] / count : 0;
    }
  }
}

/**
 * Sample only opponents visible to the current leader.
 *
 * @param {WorldState} state
 * @param {SpatialHash} spatial
 * @param {number} leader
 * @param {number} team
 * @returns {{count:number,centroidX:number,centroidY:number,nearest:number}}
 */
function sampleLeaderObservation(state, spatial, leader, team) {
  const range = state.configOf(leader).perceptionRange;
  spatial.queryRadius(state.x[leader], state.y[leader], range, _nearby);
  let count = 0;
  let centroidX = 0;
  let centroidY = 0;
  let nearest = -1;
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
    count++;
    centroidX += state.x[candidate];
    centroidY += state.y[candidate];
    if (
      distanceSq < nearestDistanceSq ||
      (distanceSq === nearestDistanceSq && (nearest < 0 || candidate < nearest))
    ) {
      nearestDistanceSq = distanceSq;
      nearest = candidate;
    }
  }
  if (count > 0) {
    centroidX /= count;
    centroidY /= count;
  }
  return { count, centroidX, centroidY, nearest };
}

/**
 * Choose a primary mode from company state. Intellect selects how much context
 * is evaluated; it never maps directly to a particular command. Regroup uses
 * separate entry/exit thresholds, Hold has an explicit stable area, and
 * Reposition persists until its route has been reached.
 *
 * @param {WorldState} state
 * @param {ReturnType<typeof commandData>} data
 * @param {number} companyId
 * @param {number} leader
 * @param {{count:number,centroidX:number,centroidY:number,nearest:number}} observation
 * @param {number} key
 * @returns {{intent:number,x:number,y:number,flankX:number,flankY:number,charge:number}}
 */
function chooseCommand(state, data, companyId, leader, observation, key) {
  const intellect = state.intellect[leader];
  const dispersion = data.dispersion[companyId];
  const aggression = data.aggression[companyId];
  const centerX = _centerX[key];
  const centerY = _centerY[key];
  const sectorCenterX = data.sectorCenterX[companyId];
  const sectorCenterY = data.sectorCenterY[companyId];
  const previous = data.intent[companyId];
  const hasPrevious = data.commandLeader[companyId] === leader;
  const visibleCount = observation.count;

  const validSectorCenter =
    Number.isFinite(sectorCenterX) &&
    Number.isFinite(sectorCenterY) &&
    data.sectorAssigned[companyId] > 0;
  const holdX = validSectorCenter ? sectorCenterX : centerX;
  const holdY = validSectorCenter ? sectorCenterY : centerY;

  // Regroup has the strongest non-emergency transition. Once entered, it
  // remains active until dispersion falls below the lower exit threshold.
  if (
    (hasPrevious &&
      previous === COMPANY_COMMAND_REGROUP &&
      dispersion > COMPANY_REGROUP_EXIT_DISPERSION) ||
    dispersion >= COMPANY_REGROUP_ENTER_DISPERSION
  ) {
    return {
      intent: COMPANY_COMMAND_REGROUP,
      x: centerX * 0.75 + holdX * 0.25,
      y: centerY * 0.75 + holdY * 0.25,
      flankX: 0,
      flankY: 0,
      charge: COMPANY_ENGAGEMENT_NONE,
    };
  }

  // Hold is sticky while the observed pressure remains modest. Its anchor is
  // deployment/sector geometry, never a moving enemy centroid.
  if (
    hasPrevious &&
    previous === COMPANY_COMMAND_HOLD &&
    visibleCount <= COMPANY_HOLD_MAX_VISIBLE_ENEMIES
  ) {
    return {
      intent: COMPANY_COMMAND_HOLD,
      x: holdX,
      y: holdY,
      flankX: 0,
      flankY: 0,
      charge: COMPANY_ENGAGEMENT_NONE,
    };
  }

  if (
    visibleCount > 0 &&
    visibleCount <= COMPANY_HOLD_MAX_VISIBLE_ENEMIES &&
    aggression <= COMPANY_HOLD_MAX_AGGRESSION
  ) {
    return {
      intent: COMPANY_COMMAND_HOLD,
      x: holdX,
      y: holdY,
      flankX: 0,
      flankY: 0,
      charge: COMPANY_ENGAGEMENT_NONE,
    };
  }

  // A Reposition order is not re-planned every half-second. It is retained
  // until the company reaches the destination or its observation disappears.
  if (
    hasPrevious &&
    previous === COMPANY_COMMAND_REPOSITION &&
    visibleCount > 0 &&
    Math.hypot(data.commandX[companyId] - centerX, data.commandY[companyId] - centerY) >
      COMPANY_REPOSITION_ARRIVAL_RADIUS
  ) {
    return {
      intent: COMPANY_COMMAND_REPOSITION,
      x: data.commandX[companyId],
      y: data.commandY[companyId],
      flankX: data.flankX[companyId],
      flankY: data.flankY[companyId],
      charge: COMPANY_ENGAGEMENT_NONE,
    };
  }

  if (visibleCount > 0) {
    const distanceToObservation = Math.hypot(
      observation.centroidX - centerX,
      observation.centroidY - centerY
    );
    const forwardX = state.companyForwardAxisX[data.team];
    const forwardY = state.companyForwardAxisY[data.team];
    const observedForward =
      (observation.centroidX - centerX) * forwardX + (observation.centroidY - centerY) * forwardY;
    const stagnantTicks = data.sectorStagnant[companyId];
    const isolated = data.sectorIsolated[companyId] !== 0;
    const midEvaluation = intellect >= INTELLECT_MID && stagnantTicks >= 3;
    const highEvaluation =
      intellect >= INTELLECT_HIGH &&
      isolated &&
      distanceToObservation < 2 * COMPANY_REPOSITION_NEAR_DISTANCE;
    const needsReposition =
      distanceToObservation <= COMPANY_REPOSITION_NEAR_DISTANCE ||
      observedForward < -COMPANY_REPOSITION_NEAR_DISTANCE ||
      midEvaluation ||
      highEvaluation;

    if (needsReposition) {
      let directionX = observation.centroidX - centerX;
      let directionY = observation.centroidY - centerY;
      let length = Math.hypot(directionX, directionY);
      if (!(length > Number.EPSILON)) {
        directionX = forwardX || (data.team === TEAM_RED ? 1 : -1);
        directionY = forwardY;
        length = Math.hypot(directionX, directionY) || 1;
      }
      directionX /= length;
      directionY /= length;
      const side = (companyId % 2 === 0 ? 1 : -1) * (data.team === TEAM_RED ? 1 : -1);
      const flankX = -directionY * side;
      const flankY = directionX * side;
      return {
        intent: COMPANY_COMMAND_REPOSITION,
        x: observation.centroidX + flankX * COMPANY_FLANK_OFFSET,
        y: observation.centroidY + flankY * COMPANY_FLANK_OFFSET,
        flankX,
        flankY,
        charge: COMPANY_ENGAGEMENT_NONE,
      };
    }

    // Charge is a subordinate Advance engagement style. The company-wide
    // aggression value is the mean archetype aggression of living members;
    // it is intentionally independent of the leader's intellect and morale.
    const charge =
      aggression >= COMPANY_CHARGE_AGGRESSION_THRESHOLD
        ? COMPANY_ENGAGEMENT_CHARGE
        : COMPANY_ENGAGEMENT_NONE;
    const nearest = observation.nearest;
    return {
      intent: COMPANY_COMMAND_ADVANCE,
      x:
        charge === COMPANY_ENGAGEMENT_CHARGE && nearest >= 0
          ? state.x[nearest]
          : observation.centroidX,
      y:
        charge === COMPANY_ENGAGEMENT_CHARGE && nearest >= 0
          ? state.y[nearest]
          : observation.centroidY,
      flankX: 0,
      flankY: 0,
      charge,
    };
  }

  // At high intellect, an outstanding sector request is evaluated as a reason
  // to maintain the assigned area instead of issuing a blind Advance.
  if (intellect >= INTELLECT_HIGH && data.sectorNeed[companyId] > 0) {
    return {
      intent: COMPANY_COMMAND_HOLD,
      x: holdX,
      y: holdY,
      flankX: 0,
      flankY: 0,
      charge: COMPANY_ENGAGEMENT_NONE,
    };
  }

  return {
    intent: COMPANY_COMMAND_ADVANCE,
    x: 0,
    y: 0,
    flankX: 0,
    flankY: 0,
    charge: COMPANY_ENGAGEMENT_NONE,
  };
}

/**
 * Resolve the objective shared by company-member movement and leader positioning.
 *
 * Advance may use a fresh sector patrol/recovery proposal when the leader has
 * just reported no visible opponents. Hold, Regroup and Reposition are explicit
 * orders and are never silently replaced by a sector objective.
 *
 * @param {WorldState} state
 */
export function resolveCompanyObjectives(state) {
  for (const team of [TEAM_RED, TEAM_BLUE]) {
    const data = commandData(state, team);
    const limit = Math.min(
      data.count,
      data.leaders.length,
      data.intent.length,
      data.commandLeader.length,
      data.visible.length,
      data.observationValid.length,
      data.commandX.length,
      data.commandY.length,
      data.sectorObjectiveX.length,
      data.sectorObjectiveY.length,
      data.sectorObjectiveValid.length,
      data.objectiveX.length,
      data.objectiveY.length
    );

    for (let companyId = 0; companyId < limit; companyId++) {
      const leader = data.leaders[companyId];
      if (
        leader < 0 ||
        leader >= state.count ||
        !state.alive[leader] ||
        state.team[leader] !== team ||
        state.companyId[leader] !== companyId
      ) {
        data.objectiveX[companyId] = 0;
        data.objectiveY[companyId] = 0;
        continue;
      }

      const hasCurrentCommand =
        data.intent[companyId] !== COMPANY_COMMAND_NONE && data.commandLeader[companyId] === leader;
      const sectorFallback =
        data.sectorObjectiveValid[companyId] !== 0 &&
        (!hasCurrentCommand ||
          (data.intent[companyId] === COMPANY_COMMAND_ADVANCE &&
            data.observationValid[companyId] !== 0 &&
            data.visible[companyId] === 0 &&
            data.count > 1));

      const x = sectorFallback ? data.sectorObjectiveX[companyId] : data.commandX[companyId];
      const y = sectorFallback ? data.sectorObjectiveY[companyId] : data.commandY[companyId];
      data.objectiveX[companyId] = Number.isFinite(x) ? x : 0;
      data.objectiveY[companyId] = Number.isFinite(y) ? y : 0;
    }
  }
}

/**
 * Update command state for both teams. Timers and observation ages advance
 * each fixed step, but expensive company measurement and perception run only
 * when at least one company decision is due.
 *
 * @param {WorldState} state
 * @param {SpatialHash} spatial
 * @param {number} dt
 */
export function updateCompanyCommands(state, spatial, dt) {
  const maxCompanies = state.maxCompaniesPerTeam;
  ensureScratch(maxCompanies);
  due.fill(0);

  const red = commandData(state, TEAM_RED);
  const blue = commandData(state, TEAM_BLUE);
  prepareTeamUpdates(state, red, dt, maxCompanies);
  prepareTeamUpdates(state, blue, dt, maxCompanies);

  let hasDueCompany = false;
  for (let i = 0; i < maxCompanies * 2; i++) {
    if (due[i]) {
      hasDueCompany = true;
      break;
    }
  }
  if (!hasDueCompany) return;

  measureDueCompanies(state, maxCompanies);

  for (const data of [red, blue]) {
    const teamOffset = data.team * maxCompanies;
    for (let companyId = 0; companyId < data.count; companyId++) {
      const key = teamOffset + companyId;
      if (!due[key]) continue;
      const leader = data.leaders[companyId];
      const observation = sampleLeaderObservation(state, spatial, leader, data.team);
      const command = chooseCommand(state, data, companyId, leader, observation, key);
      data.visible[companyId] = observation.count;
      data.observationAge[companyId] = 0;
      data.observationValid[companyId] = 1;
      data.intent[companyId] = command.intent;
      data.commandX[companyId] = command.x;
      data.commandY[companyId] = command.y;
      data.flankX[companyId] = command.flankX;
      data.flankY[companyId] = command.flankY;
      data.charge[companyId] = command.charge;
      data.timer[companyId] = COMPANY_COMMAND_UPDATE_INTERVAL;
      data.commandLeader[companyId] = leader;
    }
  }
}
