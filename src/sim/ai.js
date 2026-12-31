/**
 * AI Module - Autonomous soldier decision making for WAR simulation.
 *
 * RESPONSIBILITIES:
 * - Perception: FOV-based visibility checks, spatial queries
 * - Target selection: Utility scoring with hysteresis/commitment
 * - Action selection: Contextual (strike/block/barge/kick) on reaction ticks
 * - Steering: 16-direction evaluation with weighted influences
 * - Formation behavior: Squad assignment, slot bias, leader reassignment
 *
 * ARCHITECTURE:
 * - updateAI() called once per fixed step (60Hz) per soldier
 * - Staggered reaction timers (golden ratio) spread decisions across ticks
 * - Decision phase (reaction tick): perception, targeting, action selection
 * - Continuous phase (every tick): steering, morale scaling, threat avoidance
 * - Deterministic: no Math.random(), golden ratio stagger, contextual decisions
 *
 * @module sim/ai
 */
import {
  ACTION_PHASE_IDLE,
  ACTION_PHASE_WINDUP,
  ACTION_PHASE_ACTIVE,
  ACTION_STRIKE,
  ACTION_BARGE,
  ACTION_KICK,
  ACTION_BLOCK,
  TEAM_RED,
  TEAM_BLUE,
  STRATEGIC_CELL_SIZE,
  STRATEGIC_STEER_WEIGHT,
  STRATEGIC_OBJECTIVE_ARRIVAL_RADIUS,
  MORALE_BASE,
  MORALE_MIN,
  THREAT_CELL_SIZE,
  THREAT_AVOID_WEIGHT,
  ARCHETYPES,
  FORMATION_SLOT_RADIUS,
  FORMATION_BIAS_WEIGHT,
  FORMATION_MAX_DIST,
  COMPANY_LEADER_ARRIVAL_RADIUS,
  COMPANY_LEADER_STEER_WEIGHT,
} from './constants.js';
import { tryStartAction } from './combat.js';
import { angleDiff, clamp } from '../util/math.js';
import { worldToGridCoord, worldToGridIndex } from './grid.js';
import { formationLeaderIndex, reassignFormationLeader } from './formations.js';
import { canSee } from './perception.js';
import { applyCompanySteer } from './companyAI.js';

const DIR_COUNT = 16;
const DIRS = [];
for (let i = 0; i < DIR_COUNT; i++) {
  const a = (i / DIR_COUNT) * Math.PI * 2;
  DIRS.push({ x: Math.cos(a), y: Math.sin(a), a });
}

const _perceive = [];
const _allies = [];
const _enemies = [];
const _companySteering = { steerX: 0, steerY: 0 };

const TWO_PI = Math.PI * 2;
const STRATEGIC_OBJECTIVE_ARRIVAL_RADIUS_SQ =
  STRATEGIC_OBJECTIVE_ARRIVAL_RADIUS * STRATEGIC_OBJECTIVE_ARRIVAL_RADIUS;

function normalizeAngle(a) {
  let r = a % TWO_PI;
  if (r < 0) r += TWO_PI;
  return r;
}

/**
 * Compute normalized gradient toward highest value in 3x3 neighborhood.
 * Used for strategic grid steering.
 *
 * @param {Float32Array} grid - Strategic grid (per team)
 * @param {number} gx - Grid X coordinate
 * @param {number} gy - Grid Y coordinate
 * @param {number} gridW - Grid width
 * @param {number} gridH - Grid height
 * @returns {{dirX: number, dirY: number}} Normalized direction vector (0,0 if flat)
 */
export function strategicGradient(grid, gx, gy, gridW, gridH) {
  let bestVal = 0;
  let bestX = 0;
  let bestY = 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const nx = Math.max(0, Math.min(gridW - 1, gx + dx));
      const ny = Math.max(0, Math.min(gridH - 1, gy + dy));
      const v = grid[ny * gridW + nx];
      if (v > bestVal) {
        bestVal = v;
        bestX = dx;
        bestY = dy;
      }
    }
  }
  if (bestVal === 0) return { dirX: 0, dirY: 0 };
  const mag = Math.hypot(bestX, bestY) || 1;
  return { dirX: bestX / mag, dirY: bestY / mag };
}

/**
 * Apply strategic steering bias toward high-value grid cells.
 * Only applies when soldier has no target.
 *
 * @param {WorldState} state
 * @param {number} i - Soldier index
 * @param {number} steerX - Current steer X
 * @param {number} steerY - Current steer Y
 * @returns {{steerX: number, steerY: number}} Updated steer vector
 */
export function applyStrategicSteer(state, i, steerX, steerY) {
  if (state.targetId[i] >= 0) return { steerX, steerY };
  const team = state.team[i];
  const grid = team === TEAM_RED ? state.redStrategicGrid : state.blueStrategicGrid;
  // Grid cells are centred around world origin; reject positions outside coverage.
  const gx = worldToGridCoord(state.x[i], STRATEGIC_CELL_SIZE, state.strategicGridWidth);
  const gy = worldToGridCoord(state.y[i], STRATEGIC_CELL_SIZE, state.strategicGridHeight);
  if (gx < 0 || gx >= state.strategicGridWidth || gy < 0 || gy >= state.strategicGridHeight) {
    return { steerX, steerY };
  }
  const { dirX, dirY } = strategicGradient(
    grid,
    gx,
    gy,
    state.strategicGridWidth,
    state.strategicGridHeight
  );
  steerX += dirX * STRATEGIC_STEER_WEIGHT;
  steerY += dirY * STRATEGIC_STEER_WEIGHT;
  return { steerX, steerY };
}

/**
 * Calculate formation slot offset from leader position.
 * @param {number} slot - Slot index (0-9)
 * @returns {{x: number, y: number}} Offset from leader
 */
export function formationSlotOffset(slot) {
  const offset = slot - 4.5;
  return { x: 0, y: offset * FORMATION_SLOT_RADIUS };
}

/**
 * Assign living soldiers to team-local groups of up to ten.
 *
 * Remainder rule: every non-empty remainder becomes a partial formation,
 * including groups of one or two. No living soldier is left unassigned.
 * The first member in deterministic state order is the initial leader.
 *
 * @param {WorldState} state
 */
export function assignFormations(state) {
  state.clearFormationAssignments();

  for (const team of [TEAM_RED, TEAM_BLUE]) {
    const ids = [];
    for (let i = 0; i < state.count; i++) {
      if (state.alive[i] && state.team[i] === team) ids.push(i);
    }

    let fid = 0;
    for (let i = 0; i < ids.length; i += 10) {
      const squad = ids.slice(i, i + 10);
      squad.forEach((id, si) => {
        state.formationId[id] = fid;
        state.formationSlot[id] = si;
      });

      const leaderIndex = formationLeaderIndex(team, fid);
      if (leaderIndex < 0 || leaderIndex >= state.formationLeader.length) {
        throw new RangeError(`Formation capacity exceeded for team ${team}`);
      }
      state.formationLeader[leaderIndex] = squad[0];
      fid++;
    }

    if (team === TEAM_RED) state.redFormationCount = fid;
    else state.blueFormationCount = fid;
  }
}

/**
 * Replace a formation leader with the first living member of that same
 * team's formation. The team argument is required because formation IDs
 * are local to each team.
 *
 * @param {WorldState} state
 * @param {number} team
 * @param {number} fid
 * @returns {number} Replacement soldier index, or -1 if empty/invalid.
 */
export function reassignLeader(state, team, fid) {
  return reassignFormationLeader(state, team, fid);
}

export function formationBias(state, i, steerX, steerY) {
  const fid = state.formationId[i];
  if (fid < 0) return { steerX, steerY };

  const arch = ARCHETYPES[state.archetype[i]] || ARCHETYPES[0];
  if (arch.formationRole === 'skirmish') return { steerX, steerY };

  if (state.morale[i] < 0.4) return { steerX, steerY };

  const leaderIdx = formationLeaderIndex(state.team[i], fid);
  if (leaderIdx < 0) return { steerX, steerY };
  const leader = state.formationLeader[leaderIdx];
  if (
    leader < 0 ||
    leader >= state.count ||
    !state.alive[leader] ||
    state.team[leader] !== state.team[i] ||
    state.formationId[leader] !== fid
  ) {
    return { steerX, steerY };
  }

  // The leader is the formation's positional anchor, not its own follower.
  if (leader === i) return { steerX, steerY };

  const slot = state.formationSlot[i];
  const { x: slotX, y: slotY } = formationSlotOffset(slot);
  const targetX = state.x[leader] + slotX;
  const targetY = state.y[leader] + slotY;

  const dx = targetX - state.x[i];
  const dy = targetY - state.y[i];
  const dist = Math.hypot(dx, dy);
  if (dist > FORMATION_MAX_DIST || dist < 2) return { steerX, steerY };

  // Gate: no bias if in melee
  const tid = state.targetId[i];
  if (tid >= 0) {
    const td = Math.hypot(state.x[tid] - state.x[i], state.y[tid] - state.y[i]);
    if (td < 25) return { steerX, steerY };
  }

  steerX += (dx / dist) * FORMATION_BIAS_WEIGHT;
  steerY += (dy / dist) * FORMATION_BIAS_WEIGHT;
  return { steerX, steerY };
}

/**
 * Compute normalized gradient toward highest threat value in 3x3 neighborhood.
 * Used for threat map steering.
 *
 * @param {WorldState} state
 * @param {number} i - Soldier index
 * @param {number} steerX - Current steer X
 * @param {number} steerY - Current steer Y
 * @returns {{bestDirX: number, bestDirY: number}} Best direction vector
 */
export function scoreDirectionsWithThreat(state, i, steerX, steerY) {
  const isRed = state.team[i] === 0;
  const grid = isRed ? state.redThreatGrid : state.blueThreatGrid;
  const gridW = state.threatGridWidth;
  const gridH = state.threatGridHeight;

  let bestDirX = 0,
    bestDirY = 0,
    bestScore = -Infinity;
  for (let d = 0; d < 16; d++) {
    const dir = DIRS[d];
    const baseScore = dir.x * steerX + dir.y * steerY;
    const sampleX = state.x[i] + dir.x * THREAT_CELL_SIZE * 3;
    const sampleY = state.y[i] + dir.y * THREAT_CELL_SIZE * 3;
    // Outside the represented world area there is no recorded threat; keep the
    // candidate direction eligible rather than forcing a zero direction.
    const threatIndex = worldToGridIndex(sampleX, sampleY, THREAT_CELL_SIZE, gridW, gridH);
    const threat = threatIndex >= 0 ? grid[threatIndex] : 0;
    const score = baseScore - threat * THREAT_AVOID_WEIGHT;
    if (score > bestScore) {
      bestScore = score;
      bestDirX = dir.x;
      bestDirY = dir.y;
    }
  }
  return { bestDirX, bestDirY };
}

/**
 * Contextual action selection (deterministic, runs on reaction ticks only).
 * Uses archetype-specific action sets and preferred ranges.
 *
 * PRIORITY ORDER:
 * 1. BLOCK - if incoming attack detected and can defend
 * 2. KICK - if target winding up OR crowded (>=3 allies within 20)
 * 3. BARGE - if lane behind target open (<=1 ally behind)
 * 4. STRIKE - default when in range and facing
 *
 * @param {WorldState} state
 * @param {number} i - Actor index
 * @param {number} targetId - Target index
 * @param {number} targetDist - Distance to target
 * @param {number} targetAngDiff - Absolute angle difference to target
 * @param {number[]} neighbors - Local neighbor indices
 * @returns {number} Action ID (0 = none)
 */
export function chooseAction(state, i, targetId, targetDist, targetAngDiff, neighbors) {
  if (state.actionPhase[i] !== ACTION_PHASE_IDLE) return 0;
  const cfg = state.configOf(i);
  const arch = ARCHETYPES[state.archetype[i]] || ARCHETYPES[0];
  const stamina = state.stamina[i];

  // BLOCK: if a relevant incoming attack is detected and can defend against it.
  // Only if archetype has BLOCK action
  if (arch.actions.includes(ACTION_BLOCK) && stamina >= 6) {
    for (let n = 0; n < neighbors.length; n++) {
      const j = neighbors[n];
      if (j === i || !state.alive[j] || state.team[j] === state.team[i]) continue;
      const phase = state.actionPhase[j];
      if (phase !== ACTION_PHASE_WINDUP) continue;
      const ax = state.x[i] - state.x[j];
      const ay = state.y[i] - state.y[j];
      const d2 = ax * ax + ay * ay;
      if (d2 > 30 * 30) continue;
      const attackDir = Math.atan2(state.actionDirY[j], state.actionDirX[j]);
      const toMe = Math.atan2(ay, ax);
      if (Math.abs(angleDiff(attackDir, toMe)) > Math.PI * 0.45) continue;
      const toAttacker = Math.atan2(-ay, -ax);
      if (
        Math.abs(angleDiff(state.facing[i], toAttacker)) <= Math.PI * 0.55 &&
        state.actionTimer[j] > 0.08
      ) {
        return ACTION_BLOCK;
      }
    }
  }

  if (targetId < 0) return 0;
  // Use archetype preferred range instead of hardcoded 22
  if (targetDist > arch.preferredRange + 6 || targetAngDiff > 0.7) return 0;

  // KICK: create separation or interrupt opponent
  if (arch.actions.includes(ACTION_KICK) && stamina >= 12 && targetDist < 16) {
    const tPhase = state.actionPhase[targetId];
    if (tPhase === ACTION_PHASE_WINDUP) return ACTION_KICK;
    let closeAllies = 0;
    for (let n = 0; n < neighbors.length; n++) {
      const j = neighbors[n];
      if (j === i || !state.alive[j] || state.team[j] !== state.team[i]) continue;
      const dx = state.x[j] - state.x[i];
      const dy = state.y[j] - state.y[i];
      if (dx * dx + dy * dy < 20 * 20) closeAllies++;
    }
    if (closeAllies >= 3 && stamina >= 14) return ACTION_KICK;
  }

  // BARGE: displacement and forward penetration useful when lane behind target is open-ish.
  if (arch.actions.includes(ACTION_BARGE) && stamina >= 14 && targetDist < 18) {
    const tdx = state.x[targetId] - state.x[i];
    const tdy = state.y[targetId] - state.y[i];
    const td = Math.sqrt(tdx * tdx + tdy * tdy) || 1;
    const nx = tdx / td,
      ny = tdy / td;
    let blockedBehind = 0;
    for (let n = 0; n < neighbors.length; n++) {
      const j = neighbors[n];
      if (j === i || j === targetId || !state.alive[j]) continue;
      const ox = state.x[j] - state.x[targetId];
      const oy = state.y[j] - state.y[targetId];
      const od2 = ox * ox + oy * oy;
      if (od2 > 28 * 28) continue;
      const forward = ox * nx + oy * ny;
      if (forward > 0) blockedBehind++;
    }
    if (blockedBehind <= 1) return ACTION_BARGE;
  }

  // Strike when an appropriate attack opportunity exists.
  if (arch.actions.includes(ACTION_STRIKE) && stamina >= 8) return ACTION_STRIKE;
  return 0;
}

/**
 * Classify neighbors into allies and visible enemies.
 * @param {WorldState} state
 * @param {number} i - Soldier index
 * @param {number[]} perceive - Perceived soldier indices
 * @returns {{allies: number[], enemies: number[]}} Classified neighbors
 */
function classifyNeighbors(state, i, perceive) {
  const allies = [];
  const enemies = [];
  for (let n = 0; n < perceive.length; n++) {
    const j = perceive[n];
    if (j === i || !state.alive[j]) continue;
    const dx = state.x[j] - state.x[i];
    const dy = state.y[j] - state.y[i];
    const d2 = dx * dx + dy * dy;
    if (state.team[j] === state.team[i]) {
      allies.push(j, dx, dy, d2);
    } else if (canSee(state, i, j)) {
      enemies.push(j, dx, dy, d2);
    }
  }
  return { allies, enemies };
}

/**
 * Select the best target from visible enemies.
 * @param {WorldState} state
 * @param {number} i - Soldier index
 * @param {number[]} enemies - [id, dx, dy, d2, ...]
 * @param {number[]} allies - [id, dx, dy, d2, ...]
 * @returns {{bestId: number, bestScore: number, currentScore: number, currentValid: boolean}}
 */
function selectBestTarget(state, i, enemies, allies) {
  let bestId = -1,
    bestScore = -Infinity;
  let currentScore = -Infinity,
    currentValid = false;
  const cfg = state.configOf(i);
  const perceptionRange = cfg.perceptionRange || 180;

  for (let e = 0; e < enemies.length; e += 4) {
    const j = enemies[e];
    const dx = enemies[e + 1];
    const dy = enemies[e + 2];
    const d = Math.sqrt(enemies[e + 3]) + 1e-6;
    const bearing = Math.atan2(dy, dx);
    const bearingDiff = Math.abs(angleDiff(state.facing[i], bearing));
    const proximity = 1 - clamp(d / perceptionRange, 0, 1);
    const bearingScore = 1 - bearingDiff / Math.PI;
    let blocked = 0;
    for (let a = 0; a < allies.length; a += 4) {
      const k = allies[a];
      if (k === j) continue;
      const kx = allies[a + 1];
      const ky = allies[a + 2];
      const kd = Math.sqrt(allies[a + 3]);
      if (kd < 8 || kd > d) continue;
      const proj = (kx * dx + ky * dy) / (d * kd);
      if (proj > 0.92) {
        const perp = Math.abs(kx * dy - ky * dx) / d;
        if (perp < 10) {
          blocked++;
          break;
        }
      }
    }
    const accessibility = blocked > 0 ? 0.75 : 1.0;
    const score = proximity * 1.8 + bearingScore * 0.5 + accessibility * 0.4;
    if (j === state.targetId[i]) {
      currentValid = true;
      currentScore = score;
    }
    if (score > bestScore) {
      bestScore = score;
      bestId = j;
    }
  }
  return { bestId, bestScore, currentScore, currentValid };
}

/**
 * Update target commitment with hysteresis.
 * @param {WorldState} state
 * @param {number} i
 * @param {number} bestId
 * @param {number} bestScore
 * @param {number} currentScore
 * @param {boolean} currentValid
 * @param {number} dt
 */
function updateTargetCommitment(state, i, bestId, bestScore, currentScore, currentValid, dt) {
  const prev = state.targetId[i];
  if (
    prev >= 0 &&
    (prev >= state.count || !state.alive[prev] || state.team[prev] === state.team[i])
  ) {
    state.targetId[i] = -1;
    state.targetCommit[i] = 0;
  }
  if (currentValid) {
    if (bestId !== prev && bestScore > currentScore + 0.25) {
      state.targetId[i] = bestId;
      state.targetCommit[i] = 0.9;
    } else {
      state.targetId[i] = prev;
      state.targetCommit[i] = Math.max(state.targetCommit[i], 0.45);
    }
  } else {
    state.targetId[i] = bestId;
    state.targetCommit[i] = bestId >= 0 ? 0.8 : 0;
  }
}

/**
 * Decay target commitment when not on a decision tick.
 * @param {WorldState} state
 * @param {number} i
 * @param {number} dt
 */
function decayTargetCommitment(state, i, dt) {
  state.targetCommit[i] = Math.max(0, state.targetCommit[i] - dt);
  const tid0 = state.targetId[i];
  if (
    tid0 >= 0 &&
    (tid0 >= state.count || !state.alive[tid0] || state.team[tid0] === state.team[i])
  ) {
    state.targetId[i] = -1;
  }
}

/**
 * Get target info for steering.
 * @param {WorldState} state
 * @param {number} i
 * @returns {{hasTarget: boolean, tx: number, ty: number, tdist: number}}
 */
function getTargetInfo(state, i) {
  const tid = state.targetId[i];
  const hasTarget =
    tid >= 0 && tid < state.count && state.alive[tid] && state.team[tid] !== state.team[i];
  let tx = 0,
    ty = 0,
    tdist = Infinity;
  if (hasTarget) {
    tx = state.x[tid] - state.x[i];
    ty = state.y[tid] - state.y[i];
    tdist = Math.sqrt(tx * tx + ty * ty);
  }
  return { hasTarget: Boolean(hasTarget), tx, ty, tdist };
}

/**
 * Compute steering influences and evaluate 16 directions.
 * @param {WorldState} state
 * @param {number} i
 * @param {Object} input
 */
function computeSteering(state, i, input) {
  const {
    hasTarget,
    tx,
    ty,
    tdist,
    allyCount,
    allyCx,
    allyCy,
    allyVx,
    allyVy,
    nearestAllyDist,
    nearestAllyDx,
    nearestAllyDy,
    neighbors,
    decide,
    dt,
  } = input;
  const state_i = state; // alias for closure

  let isCompanyLeader = false;
  let leaderAnchorDistance = Infinity;
  let leaderSteerX = 0;
  let leaderSteerY = 0;
  let leaderFacingX = 0;
  let leaderFacingY = 0;
  const companyIndex = state.companyId[i];
  if (companyIndex >= 0 && companyIndex < state.maxCompaniesPerTeam) {
    const isRedTeam = state.team[i] === TEAM_RED;
    const companyLeaders = isRedTeam ? state.redCompanyLeader : state.blueCompanyLeader;
    if (companyLeaders[companyIndex] === i) {
      const commandLeaders = isRedTeam
        ? state.redCompanyCommandLeader
        : state.blueCompanyCommandLeader;
      const anchorValid = isRedTeam
        ? state.redCompanyLeaderAnchorValid
        : state.blueCompanyLeaderAnchorValid;
      if (commandLeaders[companyIndex] === i && anchorValid[companyIndex]) {
        const anchorX = isRedTeam
          ? state.redCompanyLeaderAnchorX[companyIndex]
          : state.blueCompanyLeaderAnchorX[companyIndex];
        const anchorY = isRedTeam
          ? state.redCompanyLeaderAnchorY[companyIndex]
          : state.blueCompanyLeaderAnchorY[companyIndex];
        const dx = anchorX - state.x[i];
        const dy = anchorY - state.y[i];
        if (Number.isFinite(dx) && Number.isFinite(dy)) {
          leaderAnchorDistance = Math.hypot(dx, dy);
          isCompanyLeader = true;
          if (leaderAnchorDistance > 1e-6) {
            const taper = Math.min(1, leaderAnchorDistance / COMPANY_LEADER_ARRIVAL_RADIUS);
            const weight = (COMPANY_LEADER_STEER_WEIGHT * taper) / leaderAnchorDistance;
            leaderSteerX = dx * weight;
            leaderSteerY = dy * weight;
          }
          if (!hasTarget) {
            const objectiveX = isRedTeam
              ? state.redCompanyObjectiveX[companyIndex]
              : state.blueCompanyObjectiveX[companyIndex];
            const objectiveY = isRedTeam
              ? state.redCompanyObjectiveY[companyIndex]
              : state.blueCompanyObjectiveY[companyIndex];
            leaderFacingX = objectiveX - state.x[i];
            leaderFacingY = objectiveY - state.y[i];
            if (leaderFacingX * leaderFacingX + leaderFacingY * leaderFacingY <= 1e-12) {
              leaderFacingX = isRedTeam ? 1 : -1;
              leaderFacingY = 0;
            }
          }
        }
      }
    }
  }

  let steerX = 0,
    steerY = 0;
  let centerObjectiveDistanceSq = -1;
  let hasStrategicGradient = false;
  let hasCloseEnemy = false;
  const curSpeed = Math.hypot(state.vx[i], state.vy[i]);
  const curDirX = curSpeed > 1e-6 ? state.vx[i] / curSpeed : Math.cos(state.facing[i]);
  const curDirY = curSpeed > 1e-6 ? state.vy[i] / curSpeed : Math.sin(state.facing[i]);

  if (isCompanyLeader) {
    // Hold a station behind the vanguard instead of chasing a distant enemy.
    // The target remains available for normal perception and tactical actions.
    steerX = leaderSteerX;
    steerY = leaderSteerY;
  } else if (hasTarget) {
    const toTargetN = tdist > 1e-6 ? { x: tx / tdist, y: ty / tdist } : { x: 0, y: 0 };
    const desiredDist = 16;
    const distFactor =
      tdist > 16 ? 1 : tdist > 8 ? (tdist - 8) / 8 : tdist > 4 ? ((tdist - 4) / 4) * 0.5 : 0;
    steerX += toTargetN.x * 1.8 * distFactor;
    steerY += toTargetN.y * 1.8 * distFactor;
    steerX += Math.cos(state.facing[i]) * 0.08;
    steerY += Math.sin(state.facing[i]) * 0.08;
  } else if (allyCount > 0) {
    const acd = Math.hypot(allyCx, allyCy) + 1e-6;
    steerX += (allyCx / acd) * 0.9;
    steerY += (allyCy / acd) * 0.9;
    const avd = Math.hypot(allyVx, allyVy);
    if (avd > 2) {
      steerX += (allyVx / avd) * 0.45;
      steerY += (allyVy / avd) * 0.45;
    }
  } else {
    const { steerX: sx, steerY: sy } = applyStrategicSteer(state, i, steerX, steerY);
    steerX = sx;
    steerY = sy;
    hasStrategicGradient = steerX * steerX + steerY * steerY >= 1e-12;

    // A flat strategic grid gives an isolated soldier no direction. In that
    // case, use the central capture point as a deterministic fallback.
    if (steerX * steerX + steerY * steerY < 1e-12) {
      centerObjectiveDistanceSq = state.x[i] * state.x[i] + state.y[i] * state.y[i];
      if (centerObjectiveDistanceSq > STRATEGIC_OBJECTIVE_ARRIVAL_RADIUS_SQ) {
        const invDistance = 1 / Math.sqrt(centerObjectiveDistanceSq);
        steerX -= state.x[i] * invDistance * STRATEGIC_STEER_WEIGHT;
        steerY -= state.y[i] * invDistance * STRATEGIC_STEER_WEIGHT;
      }
    }
  }

  const insideCenterObjective =
    centerObjectiveDistanceSq >= 0 &&
    centerObjectiveDistanceSq <= STRATEGIC_OBJECTIVE_ARRIVAL_RADIUS_SQ;
  const insideCompanyLeaderAnchor =
    isCompanyLeader && leaderAnchorDistance <= COMPANY_LEADER_ARRIVAL_RADIUS;
  if (curSpeed > 1 && !insideCenterObjective && !insideCompanyLeaderAnchor) {
    steerX += curDirX * 0.25;
    steerY += curDirY * 0.25;
  }

  let congestion = 0;
  for (let n = 0; n < neighbors.length; n++) {
    const j = neighbors[n];
    if (j === i || !state.alive[j]) continue;
    const ox = state.x[j] - state.x[i];
    const oy = state.y[j] - state.y[i];
    const od2 = ox * ox + oy * oy;
    if (od2 > 90 * 90) continue;
    const od = Math.sqrt(od2) + 1e-6;
    const onx = ox / od,
      ony = oy / od;

    if (state.team[j] === state.team[i]) {
      if (od < 18) {
        const w = (18 - od) / 18;
        congestion += w;
        steerX -= onx * 1.2 * w;
        steerY -= ony * 1.2 * w;
      } else if (od < 28) {
        const w = (28 - od) / 10;
        steerX -= onx * 0.25 * w;
        steerY -= ony * 0.25 * w;
      }
      if (od > 30 && od < 85) {
        const cohesionW = hasTarget ? 0.08 : 0.22;
        const w = clamp((od - 30) / 55, 0, 1);
        steerX += onx * cohesionW * w;
        steerY += ony * cohesionW * w;
      }
      const av = Math.hypot(state.vx[j], state.vy[j]);
      if (av > 2) {
        const alignW = hasTarget ? 0.08 : 0.16;
        steerX += (state.vx[j] / av) * alignW;
        steerY += (state.vy[j] / av) * alignW;
      }
    } else if (j !== state.targetId[i]) {
      if (od < 20) {
        hasCloseEnemy = true;
        const w = (20 - od) / 20;
        steerX -= onx * 0.35 * w;
        steerY -= ony * 0.35 * w;
      }
    }
  }
  if (congestion > 0) {
    const shrink = 1 / (1 + congestion * 0.4);
    steerX *= shrink;
    steerY *= shrink;
  }
  if (allyCount > 0 && nearestAllyDist > 55 && !hasTarget) {
    const nad = nearestAllyDist + 1e-6;
    steerX += (nearestAllyDx / nad) * 0.7;
    steerY += (nearestAllyDy / nad) * 0.7;
  }

  // Preserve explicit strategic gradients and urgent local enemy avoidance.
  // The central Advance fallback is already represented by the existing
  // isolated-soldier objective, so it is not added a second time.
  if (!isCompanyLeader && !hasTarget && !hasStrategicGradient && !hasCloseEnemy) {
    const companySteering = applyCompanySteer(
      state,
      i,
      steerX,
      steerY,
      allyCount > 0,
      _companySteering
    );
    steerX = companySteering.steerX;
    steerY = companySteering.steerY;
  }

  // Apply morale on reaction tick
  if (decide) {
    const m = state.morale[i];
    steerX *= m;
    steerY *= m;
    state.targetCommit[i] *= m;
  }

  // Apply formation bias
  const { steerX: fx, steerY: fy } = formationBias(state, i, steerX, steerY);
  steerX = fx;
  steerY = fy;

  // Threat avoidance
  const { bestDirX, bestDirY } = scoreDirectionsWithThreat(state, i, steerX, steerY);

  // Movement magnitude / facing
  let moveMag = 1;
  if (isCompanyLeader) {
    // Scale commander movement by remaining station correction. At the station,
    // local separation and any applicable formation bias can still influence it.
    moveMag = Math.min(1, Math.hypot(steerX, steerY));
    if (hasTarget) {
      state.desiredFacing[i] = Math.atan2(ty, tx);
    } else if (leaderFacingX !== 0 || leaderFacingY !== 0) {
      state.desiredFacing[i] = Math.atan2(leaderFacingY, leaderFacingX);
    } else {
      state.desiredFacing[i] = state.facing[i];
    }
  } else if (hasTarget) {
    if (tdist < 14) moveMag = 0.15;
    else if (tdist < 20) moveMag = 0.45;
    else moveMag = 1;
    state.desiredFacing[i] = Math.atan2(ty, tx);
  } else if (allyCount > 0) {
    const acd = Math.hypot(allyCx, allyCy);
    if (acd > 28) moveMag = 0.85;
    else if (acd > 14) moveMag = 0.35;
    else moveMag = 0.1;
    if (bestDirX !== 0 || bestDirY !== 0) state.desiredFacing[i] = Math.atan2(bestDirY, bestDirX);
  } else {
    const steeringMagnitudeSq = steerX * steerX + steerY * steerY;
    if (steeringMagnitudeSq < 1e-12) {
      // Do not let the threat scorer's tie-break direction create movement
      // when there is no actual steering objective or local influence.
      moveMag = 0;
    }
    if (moveMag > 0 && (bestDirX !== 0 || bestDirY !== 0)) {
      state.desiredFacing[i] = Math.atan2(bestDirY, bestDirX);
    } else {
      state.desiredFacing[i] = state.facing[i];
    }
  }

  state.moveX[i] = bestDirX * moveMag;
  state.moveY[i] = bestDirY * moveMag;
}

/**
 * Main AI update - called once per fixed step per soldier.
 * Orchestrates perception, targeting, action selection, and steering.
 *
 * @param {WorldState} state
 * @param {SpatialHash} spatial
 * @param {number} dt - Fixed timestep
 */
export function updateAI(state, spatial, dt) {
  const count = state.count;
  const neighbors = [];

  for (let i = 0; i < count; i++) {
    if (!state.alive[i]) continue;
    const cfg = state.configOf(i);

    // Reaction timer
    state.reactionTimer[i] -= dt;
    const decide = state.reactionTimer[i] <= 0;
    if (decide) {
      state.reactionTimer[i] += cfg.reactionInterval;
      if (state.reactionTimer[i] < 0) state.reactionTimer[i] = cfg.reactionInterval;
    }

    // Local neighbor query for steering (smaller radius for perf)
    neighbors.length = 0;
    spatial.queryRadius(state.x[i], state.y[i], 100, neighbors);

    // Compute ally stats for steering
    let allyCx = 0,
      allyCy = 0,
      allyVx = 0,
      allyVy = 0,
      allyCount = 0;
    let nearestAllyDist = Infinity,
      nearestAllyDx = 0,
      nearestAllyDy = 0;
    for (let n = 0; n < neighbors.length; n++) {
      const j = neighbors[n];
      if (j === i || !state.alive[j] || state.team[j] !== state.team[i]) continue;
      const dx = state.x[j] - state.x[i];
      const dy = state.y[j] - state.y[i];
      const od = Math.sqrt(dx * dx + dy * dy);
      if (od <= 140) {
        allyCount++;
        allyCx += dx;
        allyCy += dy;
        allyVx += state.vx[j];
        allyVy += state.vy[j];
        if (od < nearestAllyDist) {
          nearestAllyDist = od;
          nearestAllyDx = dx;
          nearestAllyDy = dy;
        }
      }
    }
    if (allyCount > 0) {
      allyCx /= allyCount;
      allyCy /= allyCount;
      allyVx /= allyCount;
      allyVy /= allyCount;
    }

    // Target selection on reaction ticks
    if (decide) {
      _perceive.length = 0;
      const perceptionRange = cfg.perceptionRange || 180;
      spatial.queryRadius(state.x[i], state.y[i], perceptionRange, _perceive);
      const { allies, enemies } = classifyNeighbors(state, i, _perceive);

      const { bestId, bestScore, currentScore, currentValid } = selectBestTarget(
        state,
        i,
        enemies,
        allies
      );
      updateTargetCommitment(state, i, bestId, bestScore, currentScore, currentValid, dt);
    } else {
      decayTargetCommitment(state, i, dt);
    }

    // Get target info for steering and action selection
    const targetInfo = getTargetInfo(state, i);
    const hasTarget = targetInfo.hasTarget;
    const tx = targetInfo.tx,
      ty = targetInfo.ty,
      tdist = targetInfo.tdist;

    // Tactical action selection on reaction ticks
    if (decide && hasTarget) {
      const tAng = Math.atan2(ty, tx);
      const targetAngDiff = Math.abs(angleDiff(state.facing[i], tAng));
      const tid = state.targetId[i];

      const action = chooseAction(state, i, tid, tdist, targetAngDiff, neighbors);
      if (action) tryStartAction(state, i, action, tid);
    }

    // Steering
    computeSteering(state, i, {
      hasTarget,
      tx,
      ty,
      tdist,
      allyCount,
      allyCx,
      allyCy,
      allyVx,
      allyVy,
      nearestAllyDist,
      nearestAllyDx,
      nearestAllyDy,
      neighbors,
      decide,
      dt,
    });
  }
}
