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
 * DATA FLOW PER SOLDIER PER TICK:
 * 1. Reaction timer countdown
 * 2. Local neighbor query (100 radius) for steering
 * 3. Ally stats computation (center of mass, velocity, nearest)
 * 4. ON REACTION TICK: Perception query → Target selection → Action selection
 * 5. OFF REACTION TICK: Target commitment decay
 * 6. Target info extraction (position, distance)
 * 7. ON REACTION TICK: Tactical action selection
 * 8. Steering: accumulate weighted influence vectors
 * 9. Morale scaling (on reaction tick)
 * 10. Formation bias (gated)
 * 11. Threat avoidance (16-direction scoring)
 * 12. Direction evaluation (16 discrete directions)
 * 13. Movement magnitude & facing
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
  MORALE_BASE,
  MORALE_MIN,
  THREAT_CELL_SIZE,
  THREAT_AVOID_WEIGHT,
  ARCHETYPES,
  FORMATION_SLOT_RADIUS,
  FORMATION_BIAS_WEIGHT,
  FORMATION_MAX_DIST,
  MAX_FORMATIONS_PER_TEAM,
} from './constants.js';
import { tryStartAction } from './combat.js';
import { angleDiff, clamp } from '../util/math.js';

/**
 * 16 discrete directions for steering evaluation.
 * Precomputed at module load for performance.
 */
const DIR_COUNT = 16;
const DIRS = [];
for (let i = 0; i < DIR_COUNT; i++) {
  const a = (i / DIR_COUNT) * Math.PI * 2;
  DIRS.push({ x: Math.cos(a), y: Math.sin(a), a });
}

// Reusable arrays to avoid per-tick allocations
const _perceive = [];
const _allies = [];
const _enemies = [];

const TWO_PI = Math.PI * 2;

/**
 * Check if soldier i can see soldier j.
 * Uses distance + FOV cone (no omniscience).
 *
 * @param {WorldState} state
 * @param {number} i - Observer index
 * @param {number} j - Target index
 * @returns {boolean}
 */
function canSee(state, i, j) {
  const cfg = state.configOf(i);
  const dx = state.x[j] - state.x[i];
  const dy = state.y[j] - state.y[i];
  const d2 = dx * dx + dy * dy;
  const r = cfg.perceptionRange;
  if (d2 > r * r) {
    return false;
  }
  const ang = Math.atan2(dy, dx);
  return Math.abs(angleDiff(state.facing[i], ang)) <= cfg.fov * 0.5;
}

function normalizeAngle(a) {
  let r = a % TWO_PI;
  if (r < 0) {
    r += TWO_PI;
  }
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
      // Clamp to grid bounds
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
  // Flat grid → no directional bias
  if (bestVal === 0) {
    return { dirX: 0, dirY: 0 };
  }
  const mag = Math.hypot(bestX, bestY) || 1;
  return { dirX: bestX / mag, dirY: bestY / mag };
}

/**
 * Apply strategic steering bias toward high-value grid cells.
 * Only applies when soldier has no target AND no nearby allies.
 *
 * @param {WorldState} state
 * @param {number} i - Soldier index
 * @param {number} steerX - Current steer X (mutated)
 * @param {number} steerY - Current steer Y (mutated)
 * @returns {{steerX: number, steerY: number}} Updated steer vector
 */
export function applyStrategicSteer(state, i, steerX, steerY) {
  if (state.targetId[i] >= 0) {
    return { steerX, steerY };
  }
  const team = state.team[i];
  const grid = team === TEAM_RED ? state.redStrategicGrid : state.blueStrategicGrid;
  const gx = Math.floor(state.x[i] / STRATEGIC_CELL_SIZE);
  const gy = Math.floor(state.y[i] / STRATEGIC_CELL_SIZE);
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
 * Formation slot offset relative to leader.
 * Line formation: 10 slots centered on leader (slot 0 = -4.5 radius, slot 9 = +4.5 radius).
 *
 * @param {number} slot - Slot index (0-9)
 * @returns {{x: number, y: number}} Offset from leader position
 */
export function formationSlotOffset(slot) {
  const offset = slot - 4.5;
  return { x: 0, y: offset * FORMATION_SLOT_RADIUS };
}

/**
 * Assign formations once per battle (after deployment).
 * - Creates squads of 10 soldiers per team
 * - Assigns formation IDs and slot positions (0-9)
 * - Sets lowest-ID soldier as formation leader
 * - Per-team leader arrays (red/blue) sized to MAX_FORMATIONS_PER_TEAM
 *
 * @param {WorldState} state
 */
export function assignFormations(state) {
  for (const team of [0, 1]) {
    const ids = [];
    for (let i = 0; i < state.count; i++) {
      if (state.alive[i] && state.team[i] === team && state.formationId[i] < 0) {
        ids.push(i);
      }
    }
    let fid = 0;
    for (let i = 0; i < ids.length; i += 10) {
      const squad = ids.slice(i, i + 10);
      if (squad.length < 3) {
        break;
      }
      squad.forEach((id, si) => {
        state.formationId[id] = fid;
        state.formationSlot[id] = si;
      });
      if (team === 0) {
        state.formationLeader[fid] = squad[0];
      } else {
        state.formationLeader[MAX_FORMATIONS_PER_TEAM + fid] = squad[0];
      }
      fid++;
    }
    if (team === 0) {
      state.redFormationCount = fid;
    } else {
      state.blueFormationCount = fid;
    }
  }
}

/**
 * Reassign formation leader when current leader dies.
 * Finds lowest-ID alive member of the formation.
 * Formation slots remain fixed (no mid-fight re-slotting).
 *
 * @param {WorldState} state
 * @param {number} fid - Formation ID
 */
export function reassignLeader(state, fid) {
  if (fid >= MAX_FORMATIONS_PER_TEAM) {
    return;
  }
  let newLeader = -1;
  for (let i = 0; i < state.count; i++) {
    if (state.alive[i] && state.formationId[i] === fid) {
      newLeader = i;
      break;
    }
  }
  if (fid < MAX_FORMATIONS_PER_TEAM) {
    state.formationLeader[fid] = newLeader;
  } else {
    state.formationLeader[fid + MAX_FORMATIONS_PER_TEAM] = newLeader;
  }
}

/**
 * Compute formation bias steering toward assigned slot.
 * Gated by: morale >= 0.4, not in melee (target > 25), distance 2-60 from slot.
 * Skirmishers exempt (formationRole = 'skirmish').
 *
 * @param {WorldState} state
 * @param {number} i - Soldier index
 * @param {number} steerX - Current steer X
 * @param {number} steerY - Current steer Y
 * @returns {{steerX: number, steerY: number}} Updated steer vector
 */
export function formationBias(state, i, steerX, steerY) {
  const fid = state.formationId[i];
  if (fid < 0) {
    return { steerX, steerY };
  }

  const arch = ARCHETYPES[state.archetype[i]] || ARCHETYPES[0];
  if (arch.formationRole === 'skirmish') {
    return { steerX, steerY };
  }

  if (state.morale[i] < 0.4) {
    return { steerX, steerY };
  }

  const leaderIdx = fid < MAX_FORMATIONS_PER_TEAM ? fid : fid + MAX_FORMATIONS_PER_TEAM;
  const leader = state.formationLeader[leaderIdx];
  if (leader < 0 || !state.alive[leader]) {
    return { steerX, steerY };
  }

  const slot = state.formationSlot[i];
  const { x: slotX, y: slotY } = formationSlotOffset(slot);
  const targetX = state.x[leader] + slotX;
  const targetY = state.y[leader] + slotY;

  const dx = targetX - state.x[i];
  const dy = targetY - state.y[i];
  const dist = Math.hypot(dx, dy);
  if (dist > FORMATION_MAX_DIST || dist < 2) {
    return { steerX, steerY };
  }

  // Gate: no formation bias if actively engaged in melee
  const tid = state.targetId[i];
  if (tid >= 0) {
    const td = Math.hypot(state.x[tid] - state.x[i], state.y[tid] - state.y[i]);
    if (td < 25) {
      return { steerX, steerY };
    }
  }

  steerX += (dx / dist) * FORMATION_BIAS_WEIGHT;
  steerY += (dy / dist) * FORMATION_BIAS_WEIGHT;
  return { steerX, steerY };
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
    const gx = Math.floor(sampleX / THREAT_CELL_SIZE);
    const gy = Math.floor(sampleY / THREAT_CELL_SIZE);
    if (gx < 0 || gx >= gridW || gy < 0 || gy >= gridH) {
      continue;
    }
    const threat = grid[gy * gridW + gx];
    const score = baseScore - threat * THREAT_AVOID_WEIGHT;
    if (score > bestScore) {
      bestScore = score;
      bestDirX = dir.x;
      bestDirY = dir.y;
    }
  }
  return { bestDirX, bestDirY };
}

export function chooseAction(state, i, targetId, targetDist, targetAngDiff, neighbors) {
  if (state.actionPhase[i] !== ACTION_PHASE_IDLE) {
    return 0;
  }
  const cfg = state.configOf(i);
  const arch = ARCHETYPES[state.archetype[i]] || ARCHETYPES[0];
  const stamina = state.stamina[i];

  // BLOCK: if relevant incoming attack detected and can defend
  // Only if archetype has BLOCK action
  if (arch.actions.includes(ACTION_BLOCK) && stamina >= 6) {
    for (let n = 0; n < neighbors.length; n++) {
      const j = neighbors[n];
      if (j === i || !state.alive[j] || state.team[j] === state.team[i]) {
        continue;
      }
      const phase = state.actionPhase[j];
      if (phase !== ACTION_PHASE_WINDUP) {
        continue;
      }
      const ax = state.x[i] - state.x[j];
      const ay = state.y[i] - state.y[j];
      const d2 = ax * ax + ay * ay;
      if (d2 > 30 * 30) {
        continue;
      }
      const attackDir = Math.atan2(state.actionDirY[j], state.actionDirX[j]);
      const toMe = Math.atan2(ay, ax);
      if (Math.abs(angleDiff(attackDir, toMe)) > Math.PI * 0.45) {
        continue;
      }
      const toAttacker = Math.atan2(-ay, -ax);
      if (
        Math.abs(angleDiff(state.facing[i], toAttacker)) <= Math.PI * 0.55 &&
        state.actionTimer[j] > 0.08
      ) {
        return ACTION_BLOCK;
      }
    }
  }

  if (targetId < 0) {
    return 0;
  }
  // Use archetype preferred range instead of hardcoded 22
  if (targetDist > arch.preferredRange + 6 || targetAngDiff > 0.7) {
    return 0;
  }

  // KICK: create separation or interrupt opponent
  if (arch.actions.includes(ACTION_KICK) && stamina >= 12 && targetDist < 16) {
    const tPhase = state.actionPhase[targetId];
    if (tPhase === ACTION_PHASE_WINDUP) {
      return ACTION_KICK;
    }
    let closeAllies = 0;
    for (let n = 0; n < neighbors.length; n++) {
      const j = neighbors[n];
      if (j === i || !state.alive[j] || state.team[j] !== state.team[i]) {
        continue;
      }
      const dx = state.x[j] - state.x[i];
      const dy = state.y[j] - state.y[i];
      if (dx * dx + dy * dy < 20 * 20) {
        closeAllies++;
      }
    }
    if (closeAllies >= 3 && stamina >= 14) {
      return ACTION_KICK;
    }
  }

  // BARGE: displacement and forward penetration
  if (arch.actions.includes(ACTION_BARGE) && stamina >= 14 && targetDist < 18) {
    const tdx = state.x[targetId] - state.x[i];
    const tdy = state.y[targetId] - state.y[i];
    const td = Math.sqrt(tdx * tdx + tdy * tdy) || 1;
    const nx = tdx / td,
      ny = tdy / td;
    let blockedBehind = 0;
    for (let n = 0; n < neighbors.length; n++) {
      const j = neighbors[n];
      if (j === i || j === targetId || !state.alive[j]) {
        continue;
      }
      const ox = state.x[j] - state.x[targetId];
      const oy = state.y[j] - state.y[targetId];
      const od2 = ox * ox + oy * oy;
      if (od2 > 28 * 28) {
        continue;
      }
      const forward = ox * nx + oy * ny;
      if (forward > 0) {
        blockedBehind++;
      }
    }
    if (blockedBehind <= 1) {
      return ACTION_BARGE;
    }
  }

  // STRIKE: default when in range and facing
  if (arch.actions.includes(ACTION_STRIKE) && stamina >= 8) {
    return ACTION_STRIKE;
  }
  return 0;
}

/**
 * Main AI update - called once per fixed step per soldier.
 *
 * FLOW:
 * 1. Formation assignment (once per battle)
 * 2. Reaction timer countdown & decision flag
 * 3. Local neighbor query (100 radius) for steering
 * 4. Ally stats: center of mass, velocity, nearest ally
 * 5. DECISION PHASE (on reaction tick):
 *    - Perception query (perception radius)
 *    - Classify visible enemies & nearby allies
 *    - Target selection (utility scoring + hysteresis)
 *    - Update target commitment
 * 6. NON-DECISION TICK: target commitment decay
 * 7. Target info extraction
 * 8. ACTION SELECTION (on reaction tick):
 *    - Tactical action selection (chooseAction)
 *    - Try start action (tryStartAction)
 * 9. STEERING: accumulate weighted influences
 *    - Target approach / ally cohesion / alignment
 *    - Continuity (velocity direction)
 *    - Separation / cohesion / alignment / enemy avoidance
 *    - Congestion penalty
 *    - Regroup if isolated
 * 10. MORALE SCALING (on decision tick):
 *     scale steer, speed, targetCommit by morale
 * 11. FORMATION BIAS (gated by morale/melee/distance)
 * 12. THREAT AVOIDANCE (16-direction scoring with threat penalty)
 * 13. Direction evaluation (16 discrete directions)
 * 14. Movement magnitude & facing
 *
 * @param {WorldState} state
 * @param {SpatialHash} spatial
 * @param {number} dt - Fixed timestep
 */
export function updateAI(state, spatial, dt) {
  const count = state.count;
  const neighbors = [];

  // Assign formations once per battle (after deployment)
  if (state.redFormationCount === 0 && state.blueFormationCount === 0) {
    assignFormations(state);
  }

  for (let i = 0; i < count; i++) {
    if (!state.alive[i]) {
      continue;
    }
    const cfg = state.configOf(i);

    // Reaction timer with staggered intervals
    state.reactionTimer[i] -= dt;
    const decide = state.reactionTimer[i] <= 0;
    if (decide) {
      state.reactionTimer[i] += cfg.reactionInterval;
      if (state.reactionTimer[i] < 0) {
        state.reactionTimer[i] = cfg.reactionInterval;
      }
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
      if (j === i || !state.alive[j] || state.team[j] !== state.team[i]) {
        continue;
      }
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

    // Target selection on reaction ticks (perception radius)
    if (decide) {
      _perceive.length = 0;
      spatial.queryRadius(state.x[i], state.y[i], cfg.perceptionRange, _perceive);
      // Precollect visible enemies and nearby allies for accessibility check
      const allies = _allies;
      const enemies = _enemies;
      allies.length = 0;
      enemies.length = 0;
      for (let n = 0; n < _perceive.length; n++) {
        const j = _perceive[n];
        if (j === i || !state.alive[j]) {
          continue;
        }
        const dx = state.x[j] - state.x[i];
        const dy = state.y[j] - state.y[i];
        const d2 = dx * dx + dy * dy;
        if (state.team[j] === state.team[i]) {
          allies.push(j, dx, dy, d2);
        } else if (canSee(state, i, j)) {
          enemies.push(j, dx, dy, d2);
        }
      }
      let bestId = -1,
        bestScore = -Infinity;
      let currentScore = -Infinity,
        currentValid = false;
      for (let e = 0; e < enemies.length; e += 4) {
        const j = enemies[e];
        const dx = enemies[e + 1];
        const dy = enemies[e + 2];
        const d = Math.sqrt(enemies[e + 3]) + 1e-6;
        const bearing = Math.atan2(dy, dx);
        const bearingDiff = Math.abs(angleDiff(state.facing[i], bearing));
        const proximity = 1 - clamp(d / cfg.perceptionRange, 0, 1);
        const bearingScore = 1 - bearingDiff / Math.PI;
        let blocked = 0;
        for (let a = 0; a < allies.length; a += 4) {
          const k = allies[a];
          if (k === j) {
            continue;
          }
          const kx = allies[a + 1];
          const ky = allies[a + 2];
          const kd = Math.sqrt(allies[a + 3]);
          if (kd < 8 || kd > d) {
            continue;
          }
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

      const prev = state.targetId[i];
      if (
        prev >= 0 &&
        (prev >= count || !state.alive[prev] || state.team[prev] === state.team[i])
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
    } else {
      // Decay commitment off reaction ticks
      state.targetCommit[i] = Math.max(0, state.targetCommit[i] - dt);
      const tid0 = state.targetId[i];
      if (
        tid0 >= 0 &&
        (tid0 >= count || !state.alive[tid0] || state.team[tid0] === state.team[i])
      ) {
        state.targetId[i] = -1;
      }
    }

    // Get target info for steering and action selection
    const tid = state.targetId[i];
    const hasTarget =
      tid >= 0 && tid < count && state.alive[tid] && state.team[tid] !== state.team[i];
    let tx = 0,
      ty = 0,
      tdist = Infinity;
    if (hasTarget) {
      tx = state.x[tid] - state.x[i];
      ty = state.y[tid] - state.y[i];
      tdist = Math.sqrt(tx * tx + ty * ty);
    }

    // Tactical action selection on reaction ticks
    if (decide && hasTarget) {
      const tAng = Math.atan2(ty, tx);
      const facingDiff = Math.abs(angleDiff(state.facing[i], tAng));
      const action = chooseAction(state, i, tid, tdist, facingDiff, neighbors);
      if (action) {
        tryStartAction(state, i, action, tid);
      }
    }

    // STEERING: accumulate weighted influence vectors, then evaluate 16 dirs
    let steerX = 0,
      steerY = 0;
    const curSpeed = Math.sqrt(state.vx[i] * state.vx[i] + state.vy[i] * state.vy[i]);
    const curDirX = curSpeed > 1e-6 ? state.vx[i] / curSpeed : Math.cos(state.facing[i]);
    const curDirY = curSpeed > 1e-6 ? state.vy[i] / curSpeed : Math.sin(state.facing[i]);

    if (hasTarget) {
      const toTargetN = tdist > 1e-6 ? { x: tx / tdist, y: ty / tdist } : { x: 0, y: 0 };
      const desiredDist = 16;
      // Smooth approach: full speed at >16, linear ramp to 0 at 8, gentle retreat only < 4
      const distFactor =
        tdist > desiredDist
          ? 1
          : tdist > 8
            ? clamp((tdist - 8) / 8, 0, 1)
            : tdist > 4
              ? clamp((tdist - 4) / 4, 0, 0.5)
              : 0;
      steerX += toTargetN.x * 1.8 * distFactor;
      steerY += toTargetN.y * 1.8 * distFactor;
      // Facing alignment as mild movement bias
      steerX += Math.cos(state.facing[i]) * 0.08;
      steerY += Math.sin(state.facing[i]) * 0.08;
    } else if (allyCount > 0) {
      const acd = Math.sqrt(allyCx * allyCx + allyCy * allyCy) + 1e-6;
      steerX += (allyCx / acd) * 0.9;
      steerY += (allyCy / acd) * 0.9;
      const avd = Math.sqrt(allyVx * allyVx + allyVy * allyVy);
      if (avd > 2) {
        steerX += (allyVx / avd) * 0.45;
        steerY += (allyVy / avd) * 0.45;
      }
      // Blend strategic steering even when allies present (so excess units advance)
      const { steerX: sx, steerY: sy } = applyStrategicSteer(state, i, 0, 0);
      steerX += sx * 0.5;
      steerY += sy * 0.5;
    } else {
      // No target, no allies: use strategic grid for purposeful movement
      const { steerX: sx, steerY: sy } = applyStrategicSteer(state, i, steerX, steerY);
      steerX = sx;
      steerY = sy;
    }

    // Continuity (maintain current velocity direction)
    if (curSpeed > 1) {
      steerX += curDirX * 0.25;
      steerY += curDirY * 0.25;
    }

    // Single neighbor pass for separation/cohesion/alignment/enemy avoidance
    let congestion = 0;
    for (let n = 0; n < neighbors.length; n++) {
      const j = neighbors[n];
      if (j === i || !state.alive[j]) {
        continue;
      }
      const ox = state.x[j] - state.x[i];
      const oy = state.y[j] - state.y[i];
      const od2 = ox * ox + oy * oy;
      if (od2 > 90 * 90) {
        continue;
      }
      const od = Math.sqrt(od2) + 1e-6;
      const onx = ox / od,
        ony = oy / od;

      if (state.team[j] === state.team[i]) {
        // Separation (close) + weak separation (medium)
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
        // Cohesion (medium range)
        if (od > 30 && od < 85) {
          const cohesionW = hasTarget ? 0.08 : 0.22;
          const w = cohesionW * clamp((od - 30) / 55, 0, 1);
          steerX += onx * w;
          steerY += ony * w;
        }
        // Alignment (velocity matching)
        const av = Math.sqrt(state.vx[j] * state.vx[j] + state.vy[j] * state.vy[j]);
        if (av > 2) {
          const alignW = hasTarget ? 0.08 : 0.16;
          steerX += (state.vx[j] / av) * alignW;
          steerY += (state.vy[j] / av) * alignW;
        }
      } else if (j !== tid) {
        // Enemy avoidance (non-target enemies)
        if (od < 20) {
          const w = (20 - od) / 20;
          steerX -= onx * 0.35 * w;
          steerY -= ony * 0.35 * w;
        }
      }
    }
    // Congestion penalty (radial resistance, preserves tangential sliding)
    if (congestion > 0) {
      const shrink = 1 / (1 + congestion * 0.4);
      steerX *= shrink;
      steerY *= shrink;
    }

    // Regroup if isolated from allies and not actively engaging
    if (allyCount > 0 && nearestAllyDist > 55 && !hasTarget) {
      const nad = nearestAllyDist + 1e-6;
      steerX += (nearestAllyDx / nad) * 0.7;
      steerY += (nearestAllyDy / nad) * 0.7;
    }

    // Apply morale on reaction tick (scales outputs, not thresholds)
    if (decide) {
      const m = state.morale[i];
      steerX *= m;
      steerY *= m;
      state.targetCommit[i] *= m;
    }

    // Apply formation bias (gated by morale, melee, distance)
    const { steerX: fx, steerY: fy } = formationBias(state, i, steerX, steerY);
    steerX = fx;
    steerY = fy;

    // Evaluate resulting steering vector against 16 candidate directions (with threat avoidance)
    const { bestDirX, bestDirY } = scoreDirectionsWithThreat(state, i, steerX, steerY);

    // Movement magnitude / facing
    let moveMag = 1;
    if (hasTarget) {
      if (tdist < 14) {
        moveMag = 0.15;
      } else if (tdist < 20) {
        moveMag = 0.45;
      } else {
        moveMag = 1;
      }
      state.desiredFacing[i] = Math.atan2(ty, tx);
    } else if (allyCount > 0) {
      const acd = Math.sqrt(allyCx * allyCx + allyCy * allyCy);
      if (acd > 28) {
        moveMag = 0.85;
      } else if (acd > 14) {
        moveMag = 0.35;
      } else {
        moveMag = 0.1;
      }
      if (bestDirX !== 0 || bestDirY !== 0) {
        state.desiredFacing[i] = Math.atan2(bestDirY, bestDirX);
      }
    } else {
      moveMag = 0;
      // Deterministic scan when isolated
      state.desiredFacing[i] = state.facing[i] + dt * 0.8;
    }

    state.moveX[i] = bestDirX * moveMag;
    state.moveY[i] = bestDirY * moveMag;
  }
}
