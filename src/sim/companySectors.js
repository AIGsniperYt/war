/**
 * Deterministic company-sector lifecycle and reinforcement coordination.
 *
 * Sector geometry is established once during company assignment. This module
 * evaluates sector pressure at the command cadence, validates donor security,
 * assigns stable company-slot cohorts as temporary detachments, and returns
 * them when support is no longer required.
 *
 * Company membership and formation membership are deliberately independent:
 * reinforcement cohorts are derived from stable company slots, never from
 * formationId.
 *
 * @module sim/companySectors
 */
import {
  TEAM_RED,
  TEAM_BLUE,
  COMPANY_SIZE,
  COMPANY_SUBUNIT_SIZE,
  COMPANY_SECTOR_UPDATE_INTERVAL,
  COMPANY_SECTOR_MIN_VISIBLE_ENEMIES,
  COMPANY_SECTOR_UNDERSTRENGTH_RATIO,
  COMPANY_SECTOR_NETWORK_LINK_DISTANCE,
  COMPANY_SECTOR_NETWORK_RECOVERY_DISTANCE,
  COMPANY_SECTOR_OUTNUMBERED_RATIO,
  COMPANY_SECTOR_ENGAGED_RATIO,
  COMPANY_SECTOR_DONOR_ENGAGED_RATIO,
  COMPANY_SECTOR_LOW_MORALE,
  COMPANY_SECTOR_DONOR_MIN_MORALE,
  COMPANY_SECTOR_PROGRESS_EPSILON,
  COMPANY_SECTOR_RETREAT_DISTANCE,
  COMPANY_SECTOR_STAGNANT_INTERVALS,
  COMPANY_SECTOR_STABLE_INTERVALS_TO_RECALL,
  COMPANY_SECTOR_MAX_SUPPORT_TROOPS,
  COMPANY_SECTOR_MIN_DETACHMENT_SIZE,
  COMPANY_SECTOR_DONOR_MIN_REMAINING,
  COMPANY_SECTOR_DONOR_MIN_REMAINING_RATIO,
  COMPANY_SECTOR_DONOR_ENEMY_MULTIPLIER,
  COMPANY_SECTOR_STEER_WEIGHT,
  COMPANY_SECTOR_SUPPORT_STEER_WEIGHT,
  COMPANY_SECTOR_BOUNDARY_MARGIN,
  COMPANY_SECTOR_PATROL_INTERVAL,
  COMPANY_SECTOR_PATROL_LATERAL_FRACTION,
  COMPANY_SECTOR_PATROL_FORWARD_OFFSET,
} from './constants.js';

const SUBUNITS_PER_COMPANY = Math.ceil(COMPANY_SIZE / COMPANY_SUBUNIT_SIZE);
let _companyAlive = new Uint16Array(0);
let _companyEngaged = new Uint16Array(0);
let _companyMorale = new Float64Array(0);
let _companyDepth = new Float64Array(0);
let _companyX = new Float64Array(0);
let _companyY = new Float64Array(0);
let _subunitAlive = new Uint16Array(0);
let _subunitLateral = new Float64Array(0);
let _incoming = new Uint16Array(0);
let _committed = new Uint16Array(0);
let _requestIds = [];
let _networkVisited = new Uint8Array(0);
let _networkQueue = new Int16Array(0);

function ensureScratch(maxCompanies) {
  const companyCapacity = maxCompanies * 2;
  const subunitCapacity = companyCapacity * SUBUNITS_PER_COMPANY;
  if (
    _companyAlive.length >= companyCapacity &&
    _subunitAlive.length >= subunitCapacity &&
    _networkVisited.length >= maxCompanies
  ) {
    return;
  }
  _companyAlive = new Uint16Array(companyCapacity);
  _companyEngaged = new Uint16Array(companyCapacity);
  _companyMorale = new Float64Array(companyCapacity);
  _companyDepth = new Float64Array(companyCapacity);
  _companyX = new Float64Array(companyCapacity);
  _companyY = new Float64Array(companyCapacity);
  _subunitAlive = new Uint16Array(subunitCapacity);
  _subunitLateral = new Float64Array(subunitCapacity);
  _incoming = new Uint16Array(companyCapacity);
  _committed = new Uint16Array(companyCapacity);
  _requestIds = new Array(maxCompanies);
  _networkVisited = new Uint8Array(maxCompanies);
  _networkQueue = new Int16Array(maxCompanies);
}

function teamData(state, team) {
  const red = team === TEAM_RED;
  return {
    team,
    count: red ? state.redCompanyCount : state.blueCompanyCount,
    visible: red ? state.redCompanyVisibleEnemyCount : state.blueCompanyVisibleEnemyCount,
    observationValid: red
      ? state.redCompanyObservationValid
      : state.blueCompanyObservationValid,
    assigned: red ? state.redCompanySectorAssignedCount : state.blueCompanySectorAssignedCount,
    coverage: red ? state.redCompanySectorCoverageCount : state.blueCompanySectorCoverageCount,
    owner: red ? state.redCompanySectorOwner : state.blueCompanySectorOwner,
    min: red ? state.redCompanySectorMin : state.blueCompanySectorMin,
    max: red ? state.redCompanySectorMax : state.blueCompanySectorMax,
    centerX: red ? state.redCompanySectorCenterX : state.blueCompanySectorCenterX,
    centerY: red ? state.redCompanySectorCenterY : state.blueCompanySectorCenterY,
    liveX: red ? state.redCompanySectorLiveCenterX : state.blueCompanySectorLiveCenterX,
    liveY: red ? state.redCompanySectorLiveCenterY : state.blueCompanySectorLiveCenterY,
    lastDepth: red ? state.redCompanySectorLastDepth : state.blueCompanySectorLastDepth,
    depthValid: red ? state.redCompanySectorDepthValid : state.blueCompanySectorDepthValid,
    alive: red ? state.redCompanySectorAliveCount : state.blueCompanySectorAliveCount,
    engaged: red ? state.redCompanySectorEngagedCount : state.blueCompanySectorEngagedCount,
    averageMorale: red ? state.redCompanySectorAverageMorale : state.blueCompanySectorAverageMorale,
    need: red ? state.redCompanySectorNeed : state.blueCompanySectorNeed,
    isolated: red ? state.redCompanySectorIsolated : state.blueCompanySectorIsolated,
    retreating: red ? state.redCompanySectorRetreating : state.blueCompanySectorRetreating,
    stagnant: red ? state.redCompanySectorStagnantTicks : state.blueCompanySectorStagnantTicks,
    stable: red ? state.redCompanySectorStableTicks : state.blueCompanySectorStableTicks,
    abandoned: red ? state.redCompanySectorAbandoned : state.blueCompanySectorAbandoned,
    expanded: red ? state.redCompanySectorExpanded : state.blueCompanySectorExpanded,
    subunitOrders: red
      ? state.redCompanySubunitSupportSector
      : state.blueCompanySubunitSupportSector,
  };
}

function sectorResponsibilityCount(data, companyId) {
  return Math.max(data.assigned[companyId], data.coverage[companyId] || 0);
}

function reserveStartFor(assignedCount) {
  const subunitCount = Math.ceil(assignedCount / COMPANY_SUBUNIT_SIZE);
  if (subunitCount <= 1) return subunitCount;
  const reserveCount = Math.max(1, Math.floor(subunitCount * 0.2));
  return subunitCount - reserveCount;
}

function updateTeamMeasurements(state, data, maxCompanies) {
  const teamOffset = data.team * maxCompanies;
  const subunitOffset = teamOffset * SUBUNITS_PER_COMPANY;
  _companyAlive.fill(0, teamOffset, teamOffset + data.count);
  _companyEngaged.fill(0, teamOffset, teamOffset + data.count);
  _companyMorale.fill(0, teamOffset, teamOffset + data.count);
  _companyDepth.fill(0, teamOffset, teamOffset + data.count);
  _companyX.fill(0, teamOffset, teamOffset + data.count);
  _companyY.fill(0, teamOffset, teamOffset + data.count);
  _subunitAlive.fill(0, subunitOffset, subunitOffset + maxCompanies * SUBUNITS_PER_COMPANY);
  _subunitLateral.fill(0, subunitOffset, subunitOffset + maxCompanies * SUBUNITS_PER_COMPANY);

  const axisX = state.companySectorAxisX[data.team];
  const axisY = state.companySectorAxisY[data.team];
  const forwardX = state.companyForwardAxisX[data.team];
  const forwardY = state.companyForwardAxisY[data.team];

  for (let soldier = 0; soldier < state.count; soldier++) {
    if (!state.alive[soldier] || state.team[soldier] !== data.team) continue;
    const companyId = state.companyId[soldier];
    const slot = state.companySlot[soldier];
    if (companyId < 0 || companyId >= data.count || slot < 0) continue;

    const cKey = teamOffset + companyId;
    const depth = state.x[soldier] * forwardX + state.y[soldier] * forwardY;
    const lateral = state.x[soldier] * axisX + state.y[soldier] * axisY;
    _companyAlive[cKey]++;
    _companyMorale[cKey] += state.morale[soldier];
    _companyDepth[cKey] += depth;
    _companyX[cKey] += state.x[soldier];
    _companyY[cKey] += state.y[soldier];

    const target = state.targetId[soldier];
    if (
      target >= 0 &&
      target < state.count &&
      state.alive[target] &&
      state.team[target] !== data.team
    ) {
      _companyEngaged[cKey]++;
    }

    const subunitId = Math.floor(slot / COMPANY_SUBUNIT_SIZE);
    if (subunitId < SUBUNITS_PER_COMPANY) {
      const sKey = subunitOffset + companyId * SUBUNITS_PER_COMPANY + subunitId;
      _subunitAlive[sKey]++;
      _subunitLateral[sKey] += lateral;
    }
  }

  for (let companyId = 0; companyId < data.count; companyId++) {
    const key = teamOffset + companyId;
    const alive = _companyAlive[key];
    data.alive[companyId] = alive;
    data.engaged[companyId] = _companyEngaged[key];
    if (alive === 0) {
      data.averageMorale[companyId] = 0;
      data.retreating[companyId] = 0;
      data.need[companyId] = 0;
      continue;
    }

    const depth = _companyDepth[key] / alive;
    data.liveX[companyId] = _companyX[key] / alive;
    data.liveY[companyId] = _companyY[key] / alive;
    data.averageMorale[companyId] = _companyMorale[key] / alive;

    const deltaDepth = data.depthValid[companyId] ? depth - data.lastDepth[companyId] : 0;
    data.retreating[companyId] = deltaDepth <= -COMPANY_SECTOR_RETREAT_DISTANCE ? 1 : 0;
    const observationFresh = data.observationValid[companyId] !== 0;
    if (
      observationFresh &&
      data.visible[companyId] > 0 &&
      deltaDepth < COMPANY_SECTOR_PROGRESS_EPSILON
    ) {
      data.stagnant[companyId] = Math.min(
        COMPANY_SECTOR_STAGNANT_INTERVALS,
        data.stagnant[companyId] + 1
      );
    } else if (
      observationFresh &&
      (deltaDepth >= COMPANY_SECTOR_PROGRESS_EPSILON || data.visible[companyId] === 0)
    ) {
      data.stagnant[companyId] = 0;
    }
    data.lastDepth[companyId] = depth;
    data.depthValid[companyId] = 1;

    // An expired observation is unknown, not a fresh zero. Preserve an
    // outstanding request and do not use it to establish safety or stability.
    if (!observationFresh) continue;
    const visibleEnemies = data.visible[companyId];
    const engagedRatio = _companyEngaged[key] / alive;
    const outnumbered = visibleEnemies >= alive * COMPANY_SECTOR_OUTNUMBERED_RATIO;
    const heavilyEngaged = engagedRatio >= COMPANY_SECTOR_ENGAGED_RATIO;
    const moraleLow = data.averageMorale[companyId] <= COMPANY_SECTOR_LOW_MORALE;
    const losingGround =
      data.retreating[companyId] !== 0 ||
      data.stagnant[companyId] >= COMPANY_SECTOR_STAGNANT_INTERVALS;
    const responsibility = sectorResponsibilityCount(data, companyId);
    const understrength =
      responsibility > 0 && alive <= responsibility * COMPANY_SECTOR_UNDERSTRENGTH_RATIO;
    const rawNeed =
      visibleEnemies >= COMPANY_SECTOR_MIN_VISIBLE_ENEMIES &&
      (outnumbered || heavilyEngaged || moraleLow || losingGround || understrength);

    if (rawNeed) {
      const deficit = Math.max(1, visibleEnemies - Math.floor(alive * 0.6));
      data.need[companyId] = Math.min(
        COMPANY_SECTOR_MAX_SUPPORT_TROOPS,
        Math.max(
          COMPANY_SUBUNIT_SIZE,
          Math.ceil(deficit / COMPANY_SUBUNIT_SIZE) * COMPANY_SUBUNIT_SIZE
        )
      );
      data.stable[companyId] = 0;
    } else if (data.need[companyId] > 0) {
      data.stable[companyId]++;
      if (data.stable[companyId] >= COMPANY_SECTOR_STABLE_INTERVALS_TO_RECALL) {
        data.need[companyId] = 0;
        data.stable[companyId] = 0;
      }
    } else {
      data.stable[companyId] = 0;
    }
  }
}

function sectorOwnerFor(data, sectorId) {
  const ownerId = data.owner[sectorId];
  return ownerId >= 0 && ownerId < data.count ? ownerId : sectorId;
}

function isEliminatedSector(data, sectorId) {
  if (data.assigned[sectorId] === 0) return false;
  const ownerId = sectorOwnerFor(data, sectorId);
  return data.alive[ownerId] === 0;
}

/**
 * Reassign each contiguous block of eliminated sector responsibility as one
 * deterministic unit. Previously absorbed intervals follow their owner, so
 * eliminating an expanded owner transfers its full region rather than losing
 * the already-inherited coverage.
 *
 * Permanent company membership and assigned headcount remain unchanged.
 *
 * @param {ReturnType<typeof teamData>} data
 */
function absorbEliminatedSectors(data) {
  let blockStart = 0;
  while (blockStart < data.count) {
    if (!isEliminatedSector(data, blockStart)) {
      blockStart++;
      continue;
    }

    let blockEnd = blockStart;
    while (blockEnd + 1 < data.count && isEliminatedSector(data, blockEnd + 1)) {
      blockEnd++;
    }

    // Measure the whole incoming block before considering an owner. Safety
    // must be evaluated against the responsibility the candidate would have
    // after the transfer, not merely its current sector.
    let blockCoverage = 0;
    let weightedCenterX = 0;
    let weightedCenterY = 0;
    let blockMin = Infinity;
    let blockMax = -Infinity;
    for (let sectorId = blockStart; sectorId <= blockEnd; sectorId++) {
      const weight = data.coverage[sectorId];
      if (weight > 0) {
        blockCoverage += weight;
        weightedCenterX += data.centerX[sectorId] * weight;
        weightedCenterY += data.centerY[sectorId] * weight;
      }
      blockMin = Math.min(blockMin, data.min[sectorId]);
      blockMax = Math.max(blockMax, data.max[sectorId]);
    }

    const candidateIds = new Set();
    if (blockStart > 0) {
      candidateIds.add(sectorOwnerFor(data, blockStart - 1));
    }
    if (blockEnd + 1 < data.count) {
      candidateIds.add(sectorOwnerFor(data, blockEnd + 1));
    }

    let bestOwner = -1;
    let bestMargin = -Infinity;
    for (const candidate of candidateIds) {
      if (
        candidate < 0 ||
        candidate >= data.count ||
        (candidate >= blockStart && candidate <= blockEnd) ||
        data.alive[candidate] === 0 ||
        data.abandoned[candidate] ||
        data.owner[candidate] !== candidate ||
        data.need[candidate] > 0 ||
        data.retreating[candidate] ||
        data.averageMorale[candidate] < COMPANY_SECTOR_DONOR_MIN_MORALE ||
        data.observationValid[candidate] === 0
      ) {
        continue;
      }

      const projectedResponsibility = Math.max(
        data.assigned[candidate],
        sectorResponsibilityCount(data, candidate) + blockCoverage
      );
      const margin =
        data.alive[candidate] -
        data.visible[candidate] * COMPANY_SECTOR_DONOR_ENEMY_MULTIPLIER -
        projectedResponsibility * COMPANY_SECTOR_DONOR_MIN_REMAINING_RATIO;

      // A transfer is valid only if the candidate can safely staff its
      // enlarged responsibility. If no boundary company passes, leave the
      // complete block explicitly unowned for a later reassessment.
      if (margin < 0) continue;
      if (
        margin > bestMargin ||
        (margin === bestMargin && (bestOwner < 0 || candidate < bestOwner))
      ) {
        bestMargin = margin;
        bestOwner = candidate;
      }
    }

    if (bestOwner >= 0) {
      const oldCoverage = data.coverage[bestOwner] || data.assigned[bestOwner];
      if (blockCoverage > 0) {
        const mergedCoverage = oldCoverage + blockCoverage;
        data.centerX[bestOwner] =
          (data.centerX[bestOwner] * oldCoverage + weightedCenterX) / mergedCoverage;
        data.centerY[bestOwner] =
          (data.centerY[bestOwner] * oldCoverage + weightedCenterY) / mergedCoverage;
        data.coverage[bestOwner] = mergedCoverage;
      }

      if (bestOwner < blockStart) {
        data.max[bestOwner] = Math.max(data.max[bestOwner], blockMax);
      } else {
        data.min[bestOwner] = Math.min(data.min[bestOwner], blockMin);
      }
      data.expanded[bestOwner] = 1;
      data.abandoned[bestOwner] = 0;
    }

    // Whether absorbed or awaiting a safe owner, the entire eliminated block
    // is marked unavailable as an independent sector and its requests expire.
    for (let sectorId = blockStart; sectorId <= blockEnd; sectorId++) {
      data.abandoned[sectorId] = 1;
      data.owner[sectorId] = bestOwner;
      data.need[sectorId] = 0;
      if (bestOwner >= 0) data.coverage[sectorId] = 0;
    }

    for (let donor = 0; donor < data.count; donor++) {
      for (let subunit = 0; subunit < SUBUNITS_PER_COMPANY; subunit++) {
        const orderIndex = donor * SUBUNITS_PER_COMPANY + subunit;
        const destination = data.subunitOrders[orderIndex];
        if (destination >= blockStart && destination <= blockEnd) {
          data.subunitOrders[orderIndex] = -2;
        }
      }
    }

    blockStart = blockEnd + 1;
  }
}
function updateReturnsAndIncoming(data, maxCompanies) {
  const teamOffset = data.team * maxCompanies;
  const subunitOffset = teamOffset * SUBUNITS_PER_COMPANY;
  _incoming.fill(0, teamOffset, teamOffset + data.count);
  _committed.fill(0, teamOffset, teamOffset + data.count);

  for (let companyId = 0; companyId < data.count; companyId++) {
    for (let subunitId = 0; subunitId < SUBUNITS_PER_COMPANY; subunitId++) {
      const orderIndex = companyId * SUBUNITS_PER_COMPANY + subunitId;
      const status = data.subunitOrders[orderIndex];
      const sKey = subunitOffset + companyId * SUBUNITS_PER_COMPANY + subunitId;
      const unitCount = _subunitAlive[sKey];

      // A fully depleted cohort has no members left to support or return.
      // Release its stale order so it cannot remain counted as incoming support.
      if (unitCount === 0) {
        if (status !== -1) data.subunitOrders[orderIndex] = -1;
        continue;
      }

      if (status >= 0) {
        if (status >= data.count || data.need[status] === 0 || data.abandoned[status]) {
          data.subunitOrders[orderIndex] = -2;
          _committed[teamOffset + companyId] += unitCount;
        } else {
          _incoming[teamOffset + status] += unitCount;
          _committed[teamOffset + companyId] += unitCount;
        }
      } else if (status === -2) {
        _committed[teamOffset + companyId] += unitCount;
        const homeMin = data.min[companyId];
        const homeMax = data.max[companyId];
        const projection = unitCount > 0 ? _subunitLateral[sKey] / unitCount : 0;
        if (unitCount === 0 || (projection >= homeMin && projection <= homeMax)) {
          data.subunitOrders[orderIndex] = -1;
        }
      }
    }
  }
}

function trimExcessIncoming(data, maxCompanies) {
  const teamOffset = data.team * maxCompanies;
  const subunitOffset = teamOffset * SUBUNITS_PER_COMPANY;

  for (let targetId = 0; targetId < data.count; targetId++) {
    let excess = _incoming[teamOffset + targetId] - data.need[targetId];
    if (excess <= 0) continue;

    // Keep the closest/lowest-ID donor commitment where possible. Return
    // higher-ID adjacent donors first, and later cohorts before earlier ones.
    for (let donorId = data.count - 1; donorId >= 0 && excess > 0; donorId--) {
      for (let subunitId = SUBUNITS_PER_COMPANY - 1; subunitId >= 0 && excess > 0; subunitId--) {
        const orderIndex = donorId * SUBUNITS_PER_COMPANY + subunitId;
        if (data.subunitOrders[orderIndex] !== targetId) continue;

        const sKey = subunitOffset + donorId * SUBUNITS_PER_COMPANY + subunitId;
        const cohortSize = _subunitAlive[sKey];
        data.subunitOrders[orderIndex] = -2;
        _incoming[teamOffset + targetId] = Math.max(
          0,
          _incoming[teamOffset + targetId] - cohortSize
        );
        excess -= cohortSize;
      }
    }
  }
}

/**
 * Return the team's central active company as its abstract network anchor.
 * If that sector is no longer active, choose the closest surviving company ID.
 *
 * @param {ReturnType<typeof teamData>} data
 * @returns {number}
 */
function findNetworkAnchor(data) {
  const preferred = Math.floor((data.count - 1) / 2);
  let bestId = -1;
  let bestOffset = Infinity;
  for (let companyId = 0; companyId < data.count; companyId++) {
    if (
      data.alive[companyId] === 0 ||
      data.assigned[companyId] === 0 ||
      data.abandoned[companyId]
    ) {
      continue;
    }
    const offset = Math.abs(companyId - preferred);
    if (offset < bestOffset || (offset === bestOffset && companyId < bestId)) {
      bestOffset = offset;
      bestId = companyId;
    }
  }
  return bestId;
}

/**
 * A network edge is an abstract friendly-sector connection. It uses only
 * living friendly company centres; no opposing-unit coordinates are read.
 *
 * @param {ReturnType<typeof teamData>} data
 * @param {number} first
 * @param {number} second
 * @returns {boolean}
 */
function hasNetworkLink(data, first, second) {
  if (
    first === second ||
    data.alive[first] === 0 ||
    data.alive[second] === 0 ||
    data.abandoned[first] ||
    data.abandoned[second]
  ) {
    return false;
  }
  const dx = data.liveX[first] - data.liveX[second];
  const dy = data.liveY[first] - data.liveY[second];
  const reconnecting = data.isolated[first] || data.isolated[second];
  const maxDistance = reconnecting
    ? COMPANY_SECTOR_NETWORK_RECOVERY_DISTANCE
    : COMPANY_SECTOR_NETWORK_LINK_DISTANCE;
  return dx * dx + dy * dy <= maxDistance * maxDistance;
}

/**
 * Mark living sectors that cannot reach the central active sector through
 * friendly-centre links. The smaller reconnect radius provides hysteresis.
 *
 * @param {ReturnType<typeof teamData>} data
 * @returns {number} Team-local network anchor, or -1 when no sector is active.
 */
function updateSectorNetworkIsolation(data) {
  const anchor = findNetworkAnchor(data);
  _networkVisited.fill(0, 0, data.count);
  if (anchor < 0) {
    data.isolated.fill(0, 0, data.count);
    return -1;
  }

  let head = 0;
  let tail = 0;
  _networkQueue[tail++] = anchor;
  _networkVisited[anchor] = 1;

  while (head < tail) {
    const current = _networkQueue[head++];
    for (let candidate = 0; candidate < data.count; candidate++) {
      if (_networkVisited[candidate]) continue;
      if (!hasNetworkLink(data, current, candidate)) continue;
      _networkVisited[candidate] = 1;
      _networkQueue[tail++] = candidate;
    }
  }

  for (let companyId = 0; companyId < data.count; companyId++) {
    const active =
      data.alive[companyId] > 0 && data.assigned[companyId] > 0 && !data.abandoned[companyId];
    data.isolated[companyId] = active && !_networkVisited[companyId] ? 1 : 0;
  }
  return anchor;
}

/**
 * An isolated sector with a fresh leader observation of visible opposition
 * requests one useful cohort at minimum. With no visible opposition, recovery
 * is a high-level objective toward the team's network anchor. Unknown or
 * expired observations cannot create a recovery objective or donor-safety claim.
 *
 * @param {ReturnType<typeof teamData>} data
 */
function updateIsolationSupportNeed(data) {
  for (let companyId = 0; companyId < data.count; companyId++) {
    if (
      !data.isolated[companyId] ||
      data.alive[companyId] === 0 ||
      data.abandoned[companyId] ||
      data.visible[companyId] < COMPANY_SECTOR_MIN_VISIBLE_ENEMIES ||
      data.observationValid[companyId] === 0
    ) {
      continue;
    }
    const minimumNeed = Math.min(COMPANY_SUBUNIT_SIZE, data.assigned[companyId]);
    const requested = Math.min(COMPANY_SECTOR_MAX_SUPPORT_TROOPS, minimumNeed);
    data.need[companyId] = Math.max(data.need[companyId], requested);
    data.stable[companyId] = 0;
  }
}

/**
 * Set isolated sectors' non-combat recovery objective toward the network
 * anchor only when the current leader observation is fresh and reports no
 * visible opposition. No enemy position or route information is involved.
 *
 * @param {WorldState} state
 * @param {ReturnType<typeof teamData>} data
 * @param {number} anchor
 */
function updateIsolationRecoveryObjectives(state, data, anchor) {
  if (anchor < 0) return;
  const objectiveX =
    data.team === TEAM_RED ? state.redCompanySectorObjectiveX : state.blueCompanySectorObjectiveX;
  const objectiveY =
    data.team === TEAM_RED ? state.redCompanySectorObjectiveY : state.blueCompanySectorObjectiveY;
  const objectiveValid =
    data.team === TEAM_RED
      ? state.redCompanySectorObjectiveValid
      : state.blueCompanySectorObjectiveValid;
  const targetX = data.liveX[anchor];
  const targetY = data.liveY[anchor];
  if (!Number.isFinite(targetX) || !Number.isFinite(targetY)) return;

  for (let companyId = 0; companyId < data.count; companyId++) {
    if (
      !data.isolated[companyId] ||
      data.alive[companyId] === 0 ||
      data.observationValid[companyId] === 0 ||
      data.visible[companyId] > 0
    ) {
      continue;
    }
    objectiveX[companyId] = targetX;
    objectiveY[companyId] = targetY;
    objectiveValid[companyId] = 1;
  }
}

function canDonate(data, donorId, cohortSize, committed) {
  const alive = data.alive[donorId];
  if (
    alive === 0 ||
    data.isolated[donorId] ||
    data.need[donorId] > 0 ||
    data.retreating[donorId] ||
    data.stagnant[donorId] >= COMPANY_SECTOR_STAGNANT_INTERVALS ||
    data.averageMorale[donorId] < COMPANY_SECTOR_DONOR_MIN_MORALE ||
    data.observationValid[donorId] === 0 ||
    data.engaged[donorId] / alive >= COMPANY_SECTOR_DONOR_ENGAGED_RATIO
  ) {
    return false;
  }

  const remaining = alive - committed - cohortSize;
  const required = Math.max(
    COMPANY_SECTOR_DONOR_MIN_REMAINING,
    sectorResponsibilityCount(data, donorId) * COMPANY_SECTOR_DONOR_MIN_REMAINING_RATIO,
    data.visible[donorId] * COMPANY_SECTOR_DONOR_ENEMY_MULTIPLIER
  );
  // A donor is safe only when its own sector remains adequately staffed after
  // this cohort leaves; uncommitted headcount alone is never an eligibility test.
  return remaining >= required;
}

/**
 * Resolve a member's sector-level order into a reusable result object.
 *
 * @param {WorldState} state
 * @param {number} soldier
 * @param {{valid:boolean,companyId:number,sectorId:number,status:number,isReserve:boolean}} [out]
 */
export function resolveCompanySectorOrder(
  state,
  soldier,
  out = { valid: false, companyId: -1, sectorId: -1, status: -1, isReserve: false }
) {
  out.valid = false;
  out.companyId = -1;
  out.sectorId = -1;
  out.status = -1;
  out.isReserve = false;
  if (!state.alive[soldier]) return out;

  const team = state.team[soldier];
  if (team !== TEAM_RED && team !== TEAM_BLUE) return out;
  const companyId = state.companyId[soldier];
  const companyCount = team === TEAM_RED ? state.redCompanyCount : state.blueCompanyCount;
  const assigned =
    team === TEAM_RED ? state.redCompanySectorAssignedCount : state.blueCompanySectorAssignedCount;
  if (companyId < 0 || companyId >= companyCount || assigned[companyId] === 0) return out;

  const slot = state.companySlot[soldier];
  if (slot < 0) return out;
  const subunitId = Math.floor(slot / COMPANY_SUBUNIT_SIZE);
  if (subunitId >= SUBUNITS_PER_COMPANY) return out;
  const orders =
    team === TEAM_RED
      ? state.redCompanySubunitSupportSector
      : state.blueCompanySubunitSupportSector;
  const order = orders[companyId * SUBUNITS_PER_COMPANY + subunitId];
  const subunitCount = Math.ceil(assigned[companyId] / COMPANY_SUBUNIT_SIZE);
  const reserveStart = reserveStartFor(assigned[companyId]);

  out.valid = true;
  out.companyId = companyId;
  out.status = order;
  out.sectorId = order >= 0 ? order : companyId;
  out.isReserve = order === -1 && subunitCount > 1 && subunitId >= reserveStart;
  return out;
}

/**
 * Add soft steering toward the assigned support sector and gently keep the
 * member within that sector's lateral responsibility interval.
 *
 * @param {WorldState} state
 * @param {number} soldier
 * @param {{valid:boolean,companyId:number,sectorId:number,status:number,isReserve:boolean}} order
 * @param {number} steerX
 * @param {number} steerY
 * @param {{steerX:number,steerY:number}} [out]
 */
export function applyCompanySectorSteer(
  state,
  soldier,
  order,
  steerX,
  steerY,
  out = { steerX: 0, steerY: 0 }
) {
  out.steerX = steerX;
  out.steerY = steerY;
  if (!order.valid) return out;

  const team = state.team[soldier];
  const red = team === TEAM_RED;
  const min = red ? state.redCompanySectorMin : state.blueCompanySectorMin;
  const max = red ? state.redCompanySectorMax : state.blueCompanySectorMax;
  const centerX = red ? state.redCompanySectorCenterX : state.blueCompanySectorCenterX;
  const centerY = red ? state.redCompanySectorCenterY : state.blueCompanySectorCenterY;
  const liveX = red ? state.redCompanySectorLiveCenterX : state.blueCompanySectorLiveCenterX;
  const liveY = red ? state.redCompanySectorLiveCenterY : state.blueCompanySectorLiveCenterY;
  const alive = red ? state.redCompanySectorAliveCount : state.blueCompanySectorAliveCount;
  const expanded = red ? state.redCompanySectorExpanded : state.blueCompanySectorExpanded;
  const axisX = state.companySectorAxisX[team];
  const axisY = state.companySectorAxisY[team];
  const sectorCount = red ? state.redCompanyCount : state.blueCompanyCount;
  const sectorId = order.sectorId;
  if (sectorId < 0 || sectorId >= min.length) return out;

  if (order.status >= 0) {
    const targetX = alive[sectorId] > 0 ? liveX[sectorId] : centerX[sectorId];
    const targetY = alive[sectorId] > 0 ? liveY[sectorId] : centerY[sectorId];
    const dx = targetX - state.x[soldier];
    const dy = targetY - state.y[soldier];
    const distance = Math.hypot(dx, dy);
    if (distance > 1e-6) {
      const taper = Math.min(1, distance / 40);
      const weight = (COMPANY_SECTOR_SUPPORT_STEER_WEIGHT * taper) / distance;
      out.steerX += dx * weight;
      out.steerY += dy * weight;
    }
  } else if (expanded[sectorId] && !order.isReserve && order.status !== -2) {
    const dx = centerX[sectorId] - state.x[soldier];
    const dy = centerY[sectorId] - state.y[soldier];
    const distance = Math.hypot(dx, dy);
    if (distance > 1e-6) {
      const taper = Math.min(1, distance / 80);
      const weight = (COMPANY_SECTOR_STEER_WEIGHT * 0.5 * taper) / distance;
      out.steerX += dx * weight;
      out.steerY += dy * weight;
    }
  }

  // A single company has no neighbouring sector boundary to maintain.
  // Its members must retain the normal central-objective fallback.
  if (sectorCount > 1) {
    const projection = state.x[soldier] * axisX + state.y[soldier] * axisY;
    const lower = min[sectorId];
    const upper = max[sectorId];
    const margin = Math.min(COMPANY_SECTOR_BOUNDARY_MARGIN, Math.max(0, (upper - lower) * 0.2));
    const innerLower = lower + margin;
    const innerUpper = upper - margin;
    let correction = 0;
    if (projection < innerLower) correction = innerLower - projection;
    else if (projection > innerUpper) correction = innerUpper - projection;
    if (correction !== 0) {
      const weight =
        COMPANY_SECTOR_STEER_WEIGHT *
        Math.min(1, Math.abs(correction) / COMPANY_SECTOR_BOUNDARY_MARGIN);
      out.steerX += axisX * Math.sign(correction) * weight;
      out.steerY += axisY * Math.sign(correction) * weight;
    }
  }
  return out;
}

function updatePatrolObjectives(state, data) {
  // A single-company team keeps the existing central fallback. With multiple
  // sectors, companies patrol distinct deterministic waypoints inside their
  // own responsibility band instead of converging on the map centre.
  if (data.count <= 1) return;

  const objectiveX =
    data.team === TEAM_RED ? state.redCompanySectorObjectiveX : state.blueCompanySectorObjectiveX;
  const objectiveY =
    data.team === TEAM_RED ? state.redCompanySectorObjectiveY : state.blueCompanySectorObjectiveY;
  const objectiveValid =
    data.team === TEAM_RED
      ? state.redCompanySectorObjectiveValid
      : state.blueCompanySectorObjectiveValid;
  const axisX = state.companySectorAxisX[data.team];
  const axisY = state.companySectorAxisY[data.team];
  const forwardX = state.companyForwardAxisX[data.team];
  const forwardY = state.companyForwardAxisY[data.team];

  for (let companyId = 0; companyId < data.count; companyId++) {
    if (
      data.alive[companyId] === 0 ||
      data.assigned[companyId] === 0 ||
      data.abandoned[companyId] ||
      data.isolated[companyId] ||
      data.observationValid[companyId] === 0 ||
      data.visible[companyId] > 0 ||
      data.need[companyId] > 0
    ) {
      continue;
    }

    const phase =
      Math.floor(
        (state.time + companyId * (COMPANY_SECTOR_PATROL_INTERVAL / 4)) /
          COMPANY_SECTOR_PATROL_INTERVAL
      ) % 4;
    const lateralSide = phase === 0 || phase === 3 ? -1 : 1;
    const forwardSide = phase < 2 ? -1 : 1;
    const lower = data.min[companyId];
    const upper = data.max[companyId];
    const centreProjection = data.centerX[companyId] * axisX + data.centerY[companyId] * axisY;
    const lateralOffset =
      (lower + upper) * 0.5 -
      centreProjection +
      (upper - lower) * COMPANY_SECTOR_PATROL_LATERAL_FRACTION * lateralSide;
    const forwardOffset = COMPANY_SECTOR_PATROL_FORWARD_OFFSET * forwardSide;

    objectiveX[companyId] =
      data.centerX[companyId] + axisX * lateralOffset + forwardX * forwardOffset;
    objectiveY[companyId] =
      data.centerY[companyId] + axisY * lateralOffset + forwardY * forwardOffset;
    objectiveValid[companyId] = 1;
  }
}

/**
 * Clear temporary reinforcement assignments when a battle has ended.
 * Keep sector geometry and ownership available for post-battle inspection.
 *
 * @param {WorldState} state
 */
export function clearCompanyReinforcementOrders(state) {
  state.redCompanySubunitSupportSector.fill(-1);
  state.blueCompanySubunitSupportSector.fill(-1);
  state.redCompanySectorNeed.fill(0);
  state.blueCompanySectorNeed.fill(0);
  state.redCompanySectorStableTicks.fill(0);
  state.blueCompanySectorStableTicks.fill(0);
  state.companySectorCoordinationTimer = 0;
}

/**
 * Reassess sector pressure, donor eligibility, reserve dispatch and return
 * orders once per coordination interval. Unknown observations preserve
 * outstanding pressure but cannot establish a fresh safe/empty sector. This is
 * one O(N) aggregate pass plus bounded work over companies and stable cohorts.
 *
 * @param {WorldState} state
 * @param {number} dt
 */
export function updateCompanySectorCoordination(state, dt) {
  state.companySectorCoordinationTimer = Math.max(0, state.companySectorCoordinationTimer - dt);
  if (state.companySectorCoordinationTimer > 0) return;
  state.companySectorCoordinationTimer = COMPANY_SECTOR_UPDATE_INTERVAL;

  state.redCompanySectorObjectiveX.fill(0);
  state.blueCompanySectorObjectiveX.fill(0);
  state.redCompanySectorObjectiveY.fill(0);
  state.blueCompanySectorObjectiveY.fill(0);
  state.redCompanySectorObjectiveValid.fill(0);
  state.blueCompanySectorObjectiveValid.fill(0);

  const maxCompanies = state.maxCompaniesPerTeam;
  ensureScratch(maxCompanies);
  for (const team of [TEAM_RED, TEAM_BLUE]) {
    const data = teamData(state, team);
    if (data.count === 0) continue;
    updateTeamMeasurements(state, data, maxCompanies);
    absorbEliminatedSectors(data);
    let networkAnchor = -1;
    if (data.count > 1) {
      networkAnchor = updateSectorNetworkIsolation(data);
      updateIsolationSupportNeed(data);
    } else {
      // A single company cannot lose connectivity to another company.
      data.isolated.fill(0, 0, data.count);
    }
    updateReturnsAndIncoming(data, maxCompanies);
    trimExcessIncoming(data, maxCompanies);
    updateIsolationRecoveryObjectives(state, data, networkAnchor);

    let requestCount = 0;
    for (let companyId = 0; companyId < data.count; companyId++) {
      if (data.need[companyId] > 0 && !data.abandoned[companyId]) {
        _requestIds[requestCount++] = companyId;
      }
    }
    _requestIds.length = requestCount;
    _requestIds.sort((a, b) => data.need[b] - data.need[a] || a - b);

    const teamOffset = team * maxCompanies;
    const subunitOffset = teamOffset * SUBUNITS_PER_COMPANY;
    for (const requestId of _requestIds) {
      while (_incoming[teamOffset + requestId] < data.need[requestId]) {
        let bestDonor = -1;
        let bestSubunit = -1;
        let bestMargin = -Infinity;
        let bestSize = 0;

        for (const donorId of [requestId - 1, requestId + 1]) {
          if (donorId < 0 || donorId >= data.count) continue;
          const donorAlive = data.alive[donorId];
          if (
            donorAlive === 0 ||
            data.observationValid[donorId] === 0 ||
            data.isolated[donorId] ||
            data.need[donorId] > 0 ||
            data.abandoned[donorId]
          ) {
            continue;
          }

          const reserveStart = reserveStartFor(data.assigned[donorId]);
          const donorKey = teamOffset + donorId;
          for (let subunitId = reserveStart; subunitId < SUBUNITS_PER_COMPANY; subunitId++) {
            const orderIndex = donorId * SUBUNITS_PER_COMPANY + subunitId;
            if (data.subunitOrders[orderIndex] !== -1) continue;
            const sKey = subunitOffset + donorId * SUBUNITS_PER_COMPANY + subunitId;
            const cohortSize = _subunitAlive[sKey];
            const remainingNeed = data.need[requestId] - _incoming[teamOffset + requestId];
            if (cohortSize < COMPANY_SECTOR_MIN_DETACHMENT_SIZE || cohortSize > remainingNeed) {
              continue;
            }
            if (!canDonate(data, donorId, cohortSize, _committed[donorKey])) continue;

            const remaining = donorAlive - _committed[donorKey] - cohortSize;
            const required = Math.max(
              COMPANY_SECTOR_DONOR_MIN_REMAINING,
              sectorResponsibilityCount(data, donorId) * COMPANY_SECTOR_DONOR_MIN_REMAINING_RATIO,
              data.visible[donorId] * COMPANY_SECTOR_DONOR_ENEMY_MULTIPLIER
            );
            const margin = remaining - required;
            if (
              margin > bestMargin ||
              (margin === bestMargin &&
                (bestDonor < 0 ||
                  donorId < bestDonor ||
                  (donorId === bestDonor && subunitId < bestSubunit)))
            ) {
              bestDonor = donorId;
              bestSubunit = subunitId;
              bestMargin = margin;
              bestSize = cohortSize;
            }
          }
        }

        if (bestDonor < 0) break;
        const orderIndex = bestDonor * SUBUNITS_PER_COMPANY + bestSubunit;
        data.subunitOrders[orderIndex] = requestId;
        _incoming[teamOffset + requestId] += bestSize;
        _committed[teamOffset + bestDonor] += bestSize;
      }
    }

    updatePatrolObjectives(state, data);
  }
}
