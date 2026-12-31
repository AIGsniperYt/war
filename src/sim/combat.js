/**
 * Combat Module - Action state machine, damage resolution, and threat mapping.
 *
 * RESPONSIBILITIES:
 * - Action state machine: windup → active → recovery
 * - Damage resolution: arc+reach checks, directional blocking, health/death
 * - Knockback/displacement: attacker advance, victim displacement
 * - Threat map generation: rasterize action arcs into per-team threat grids
 * - Formation and company leader reassignment on death
 * - Strategic casualty value accumulation
 *
 * ARCHITECTURE:
 * - updateCombat() called once per fixed step per soldier
 * - Action phases: IDLE → WINDUP → ACTIVE → RECOVERY → IDLE
 * - Deterministic: no RNG, arc+reach geometry, directional blocking
 * - Per-team threat grids (enemy-only) for AI threat avoidance
 * - Formation leader reassignment on death
 * - Strategic casualty value added to own team's grid
 *
 * ACTION PHASES:
 * - IDLE: No action queued
 * - WINDUP: Telegraphing (telegraph time = action.windup)
 * - ACTIVE: Hit detection window (action.active duration)
 * - RECOVERY: Vulnerable recovery (action.recovery duration)
 *
 * @module sim/combat
 */
import {
  ACTION_BARGE,
  ACTION_BLOCK,
  ACTION_KICK,
  ACTION_NONE,
  ACTION_PHASE_ACTIVE,
  ACTION_PHASE_IDLE,
  ACTION_PHASE_RECOVERY,
  ACTION_PHASE_WINDUP,
  ACTION_STRIKE,
  TEAM_RED,
  TEAM_BLUE,
  MORALE_NEARBY_RADIUS,
  THREAT_CELL_SIZE,
  THREAT_STRIKE,
  THREAT_BARGE,
  THREAT_KICK,
  THREAT_BLOCK,
  STRATEGIC_CASUALTY_PER_SEC,
  STRATEGIC_CELL_SIZE,
} from './constants.js';
import { getAction } from './actions.js';
import { angleDiff, distSq, normalize } from '../util/math.js';
import { worldToGridCoord, worldToGridIndex } from './grid.js';
import { formationLeaderIndex, reassignFormationLeader } from './formations.js';
import { companyLeaderIndex, reassignCompanyLeader } from './companies.js';

const _combatNeighbors = [];

/**
 * Threat value per action type.
 * Used to weight threat grid accumulation.
 *
 * @param {Object} action - Action definition
 * @returns {number} Threat value
 */
function actionThreatValue(action) {
  switch (action.id) {
    case ACTION_STRIKE:
      return THREAT_STRIKE; // 1.0
    case ACTION_BARGE:
      return THREAT_BARGE; // 1.5
    case ACTION_KICK:
      return THREAT_KICK; // 1.2
    case ACTION_BLOCK:
      return THREAT_BLOCK; // 0.3
    default:
      return 0;
  }
}

/**
 * Rasterize action threat into ENEMY team's threat grid.
 * Called on WINDUP start and ACTIVE start for sustained threat.
 *
 * Sector rasterization:
 * - Center cell + 2-cell radius (5x5 area)
 * - Check if cell center falls within action arc
 * - Distance check: within action reach + cell size
 *
 * @param {WorldState} state
 * @param {number} attacker - Attacker soldier index
 * @param {Object} action - Action definition
 */
function addThreat(state, attacker, action) {
  const isRed = state.team[attacker] === TEAM_RED;
  const grid = isRed ? state.blueThreatGrid : state.redThreatGrid;
  const cx = worldToGridCoord(state.x[attacker], THREAT_CELL_SIZE, state.threatGridWidth);
  const cy = worldToGridCoord(state.y[attacker], THREAT_CELL_SIZE, state.threatGridHeight);
  const dir = Math.atan2(state.actionDirY[attacker], state.actionDirX[attacker]);
  const arc = action.arc;
  const reach = action.reach;
  const value = actionThreatValue(action);

  // Rasterize sector into grid (cx±2, cy±2)
  for (let dx = -2; dx <= 2; dx++) {
    for (let dy = -2; dy <= 2; dy++) {
      const gx = cx + dx;
      const gy = cy + dy;
      if (gx < 0 || gy < 0 || gx >= state.threatGridWidth || gy >= state.threatGridHeight) {
        continue;
      }
      const cellDir = Math.atan2(dy * THREAT_CELL_SIZE, dx * THREAT_CELL_SIZE);
      // Angle difference normalized to [-PI, PI]
      const angleDiff = Math.abs(((dir - cellDir + Math.PI) % (2 * Math.PI)) - Math.PI);
      if (angleDiff <= arc / 2) {
        const dist = Math.hypot(dx * THREAT_CELL_SIZE, dy * THREAT_CELL_SIZE);
        if (dist <= reach + THREAT_CELL_SIZE) {
          grid[gy * state.threatGridWidth + gx] += value;
        }
      }
    }
  }
}

/**
 * Attempt to start an action for a soldier.
 *
 * PRECONDITIONS:
 * - Soldier must be in IDLE phase
 * - Must have sufficient stamina
 * - Action must exist in archetype
 *
 * EFFECTS:
 * - Sets actionId, actionPhase=WINDUP, actionTimer=windup
 * - Sets actionTargetId, actionDirX/Y toward target
 * - Rotates desiredFacing toward target
 * - Deducts stamina cost
 *
 * @param {WorldState} state
 * @param {number} i - Actor index
 * @param {number} actionId - Action ID to start
 * @param {number} targetId - Target index (optional)
 * @returns {boolean} True if action started
 */
export function tryStartAction(state, i, actionId, targetId = -1) {
  if (state.actionPhase[i] !== ACTION_PHASE_IDLE) {
    return false;
  }
  const cfg = state.configOf(i);
  const action = getAction(cfg, actionId);
  if (!action) {
    return false;
  }
  if (state.stamina[i] < action.staminaCost) {
    return false;
  }

  state.actionId[i] = action.id;
  state.actionPhase[i] = ACTION_PHASE_WINDUP;
  state.actionTimer[i] = action.windup;
  state.actionTargetId[i] = targetId;
  state.actionDidHit[i] = 0;

  if (targetId >= 0 && targetId < state.count && state.alive[targetId]) {
    const dx = state.x[targetId] - state.x[i];
    const dy = state.y[targetId] - state.y[i];
    const n = normalize(dx, dy);
    if (n.x !== 0 || n.y !== 0) {
      state.actionDirX[i] = n.x;
      state.actionDirY[i] = n.y;
      state.desiredFacing[i] = Math.atan2(n.y, n.x);
    }
  } else {
    state.actionDirX[i] = Math.cos(state.facing[i]);
    state.actionDirY[i] = Math.sin(state.facing[i]);
  }

  state.stamina[i] = Math.max(0, state.stamina[i] - action.staminaCost);

  // Add threat to ENEMY grid on windup start
  addThreat(state, i, action);

  return true;
}

/**
 * Check if target is within action's arc and reach.
 *
 * @param {WorldState} state
 * @param {number} attacker - Attacker index
 * @param {number} target - Target index
 * @param {Object} action - Action definition
 * @returns {boolean}
 */
function isInArc(state, attacker, target, action) {
  const dx = state.x[target] - state.x[attacker];
  const dy = state.y[target] - state.y[attacker];
  const d2 = dx * dx + dy * dy;
  const reach = action.reach + 6 + 6; // target radius + attacker radius approx
  if (d2 > reach * reach) {
    return false;
  }
  const ang = Math.atan2(dy, dx);
  const f = Math.atan2(state.actionDirY[attacker], state.actionDirX[attacker]);
  return Math.abs(angleDiff(f, ang)) <= action.arc * 0.5;
}

/**
 * Check if defender's active block intercepts the attack.
 * Block works against attacks coming from front within block arc.
 *
 * @param {WorldState} state
 * @param {number} defender - Defender index
 * @param {number} attacker - Attacker index
 * @param {number} incomingAngle - Angle of incoming attack
 * @returns {boolean}
 */
function isBlocked(state, defender, attacker, incomingAngle) {
  if (state.actionId[defender] !== ACTION_BLOCK) {
    return false;
  }
  if (state.actionPhase[defender] !== ACTION_PHASE_ACTIVE) {
    return false;
  }
  const cfg = state.configOf(defender);
  const block = getAction(cfg, ACTION_BLOCK);
  if (!block) {
    return false;
  }
  // Defender blocks attacks coming from front: attack direction toward defender
  // should be within block arc of defender facing
  const toAttacker = Math.atan2(
    state.y[attacker] - state.y[defender],
    state.x[attacker] - state.x[defender]
  );
  const facing = state.facing[defender];
  return Math.abs(angleDiff(facing, toAttacker)) <= block.arc * 0.5;
}

/**
 * Apply hit effects to target.
 * - Block check: active block in correct direction negates damage
 * - Damage: reduces HP, triggers hit flash, handles death
 * - Displacement: knockback (reduced if blocked)
 * - Formation leader reassignment on death
 * - Strategic casualty value added to own team's grid
 *
 * @param {WorldState} state
 * @param {number} attacker - Attacker index
 * @param {number} target - Target index
 * @param {Object} action - Action definition
 */
function applyHit(state, attacker, target, action) {
  if (!state.alive[target]) {
    return;
  }
  if (action.defensive) {
    return;
  }

  const toTargetAng = Math.atan2(
    state.y[target] - state.y[attacker],
    state.x[target] - state.x[attacker]
  );
  if (isBlocked(state, target, attacker, toTargetAng)) {
    // Blocked: reduced displacement, no damage
    if (action.displacement > 0) {
      const n = normalize(state.x[target] - state.x[attacker], state.y[target] - state.y[attacker]);
      const impulse = action.displacement * 0.25;
      state.vx[target] += n.x * impulse;
      state.vy[target] += n.y * impulse;
    }
    return;
  }

  if (action.damage > 0) {
    state.hp[target] -= action.damage;
    state.hitFlash[target] = 1;
    if (state.hp[target] <= 0 && state.alive[target]) {
      const victimTeam = state.team[target];
      const victimX = state.x[target];
      const victimY = state.y[target];
      const radiusSq = MORALE_NEARBY_RADIUS * MORALE_NEARBY_RADIUS;

      state.alive[target] = 0;
      state.hp[target] = 0;
      state.vx[target] = 0;
      state.vy[target] = 0;
      state.actionPhase[target] = ACTION_PHASE_IDLE;
      state.actionId[target] = ACTION_NONE;
      state.targetId[target] = -1;
      state.targetCommit[target] = 0;
      if (state.team[attacker] === TEAM_RED) {
        state.killsRed++;
      } else {
        state.killsBlue++;
      }

      // Invalidate references to the dead soldier immediately. Waiting for each
      // observer's next reaction tick can leave stale target IDs at battle end.
      for (let i = 0; i < state.count; i++) {
        if (state.targetId[i] === target) {
          state.targetId[i] = -1;
          state.targetCommit[i] = 0;
        }
        if (state.actionTargetId[i] === target) {
          state.actionTargetId[i] = -1;
        }
        if (!state.alive[i] || state.team[i] !== victimTeam) {
          continue;
        }
        const dx = state.x[i] - victimX;
        const dy = state.y[i] - victimY;
        if (dx * dx + dy * dy <= radiusSq) {
          state.nearbyDeathsThisTick[i]++;
        }
      }

      // If the victim was a formation leader, replace them within
      // the same team and formation. Empty formations resolve to leader -1.
      const victimFid = state.formationId[target];
      const formationIdx = formationLeaderIndex(victimTeam, victimFid);
      if (formationIdx >= 0 && state.formationLeader[formationIdx] === target) {
        reassignFormationLeader(state, victimTeam, victimFid);
      }

      // Company IDs are team-local. Replace only the victim's own company
      // leader; the other team's company with the same local ID is independent.
      const victimCompanyId = state.companyId[target];
      const companyIdx = companyLeaderIndex(state, victimTeam, victimCompanyId);
      const companyLeaders =
        victimTeam === TEAM_RED ? state.redCompanyLeader : state.blueCompanyLeader;
      if (companyIdx >= 0 && companyLeaders[companyIdx] === target) {
        reassignCompanyLeader(state, victimTeam, victimCompanyId);
      }

      // Add casualty value to own team's strategic grid
      const casualtyValue = STRATEGIC_CASUALTY_PER_SEC * (1 / 60);
      const idx = worldToGridIndex(
        victimX,
        victimY,
        STRATEGIC_CELL_SIZE,
        state.strategicGridWidth,
        state.strategicGridHeight
      );
      if (idx >= 0) {
        if (victimTeam === TEAM_RED) {
          state.redStrategicGrid[idx] += casualtyValue;
        } else {
          state.blueStrategicGrid[idx] += casualtyValue;
        }
      }
    }
  }

  if (action.displacement > 0 && state.alive[target]) {
    const n = normalize(state.x[target] - state.x[attacker], state.y[target] - state.y[attacker]);
    const impulse = action.displacement;
    state.vx[target] += n.x * impulse;
    state.vy[target] += n.y * impulse;
  }
}

/**
 * Main combat update - called once per fixed step per soldier.
 *
 * FLOW PER SOLDIER:
 * 1. Stamina regeneration
 * 2. If IDLE, skip
 * 3. Get action definition
 * 4. Decrement action timer
 * 5. WINDUP phase:
 *    - Face action direction
 *    - On timer expiry: transition to ACTIVE, reset hit flag
 *    - Add threat to ENEMY grid (sustained threat)
 * 6. ACTIVE phase:
 *    - Attacker follow-through (attackerAdvance)
 *    - Hit resolution (once per action):
 *      - Primary target if valid & in arc
 *      - Fallback: nearest eligible enemy in arc
 *    - On timer expiry: transition to RECOVERY
 * 7. RECOVERY phase:
 *    - On timer expiry: return to IDLE
 *
 * @param {WorldState} state
 * @param {SpatialHash} spatial
 * @param {number} dt - Fixed timestep
 */
export function updateCombat(state, spatial, dt) {
  for (let i = 0; i < state.count; i++) {
    if (!state.alive[i]) {
      continue;
    }
    const cfg = state.configOf(i);
    // Stamina regeneration
    state.stamina[i] = Math.min(cfg.stamina, state.stamina[i] + cfg.staminaRegen * dt);

    const phase = state.actionPhase[i];
    if (phase === ACTION_PHASE_IDLE) {
      continue;
    }
    const action = getAction(cfg, state.actionId[i]);
    if (!action) {
      state.actionPhase[i] = ACTION_PHASE_IDLE;
      state.actionId[i] = ACTION_NONE;
      continue;
    }

    state.actionTimer[i] -= dt;

    if (phase === ACTION_PHASE_WINDUP) {
      // Face action direction during windup
      state.desiredFacing[i] = Math.atan2(state.actionDirY[i], state.actionDirX[i]);
      if (state.actionTimer[i] <= 0) {
        state.actionPhase[i] = ACTION_PHASE_ACTIVE;
        state.actionTimer[i] = action.active;
        state.actionDidHit[i] = 0;
        // Add threat on active start (sustained threat)
        addThreat(state, i, action);
      }
    } else if (phase === ACTION_PHASE_ACTIVE) {
      // Attacker follow-through for displacement actions
      if (action.attackerAdvance > 0) {
        state.vx[i] += state.actionDirX[i] * action.attackerAdvance * 60 * dt;
        state.vy[i] += state.actionDirY[i] * action.attackerAdvance * 60 * dt;
      }

      if (!action.defensive && !state.actionDidHit[i]) {
        // Apply to primary target if valid, else nearest eligible enemy in arc
        const tid = state.actionTargetId[i];
        if (
          tid >= 0 &&
          tid < state.count &&
          state.alive[tid] &&
          state.team[tid] !== state.team[i] &&
          isInArc(state, i, tid, action)
        ) {
          applyHit(state, i, tid, action);
          state.actionDidHit[i] = 1;
        } else {
          const reach = action.reach + 12;
          const neighbors = _combatNeighbors;
          neighbors.length = 0;
          spatial.queryRadius(state.x[i], state.y[i], reach, neighbors);
          let best = -1;
          let bestD2 = Infinity;
          for (let n = 0; n < neighbors.length; n++) {
            const j = neighbors[n];
            if (i === j || !state.alive[j] || state.team[j] === state.team[i]) {
              continue;
            }
            if (!isInArc(state, i, j, action)) {
              continue;
            }
            const dx = state.x[j] - state.x[i];
            const dy = state.y[j] - state.y[i];
            const d2 = dx * dx + dy * dy;
            if (d2 < bestD2) {
              bestD2 = d2;
              best = j;
            }
          }
          if (best >= 0) {
            applyHit(state, i, best, action);
            state.actionDidHit[i] = 1;
          }
        }
      }

      if (state.actionTimer[i] <= 0) {
        state.actionPhase[i] = ACTION_PHASE_RECOVERY;
        state.actionTimer[i] = action.recovery;
      }
    } else if (phase === ACTION_PHASE_RECOVERY) {
      if (state.actionTimer[i] <= 0) {
        state.actionPhase[i] = ACTION_PHASE_IDLE;
        state.actionId[i] = ACTION_NONE;
        state.actionTargetId[i] = -1;
        state.actionDidHit[i] = 0;
      }
    }
  }
}
