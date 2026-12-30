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
  MAX_FORMATIONS_PER_TEAM,
  STRATEGIC_CASUALTY_PER_SEC,
  STRATEGIC_CELL_SIZE,
} from './constants.js';
import { getAction } from './actions.js';
import { angleDiff, distSq, normalize } from '../util/math.js';

const _combatNeighbors = [];

function actionThreatValue(action) {
  switch (action.id) {
    case 1: return THREAT_STRIKE;   // STRIKE
    case 3: return THREAT_BARGE;    // BARGE
    case 4: return THREAT_KICK;     // KICK
    case 2: return THREAT_BLOCK;    // BLOCK
    default: return 0;
  }
}

function addThreat(state, attacker, action) {
  const isRed = state.team[attacker] === 0;
  const grid = isRed ? state.blueThreatGrid : state.redThreatGrid;
  const cx = Math.floor(state.x[attacker] / 64);
  const cy = Math.floor(state.y[attacker] / 64);
  const dir = Math.atan2(state.actionDirY[attacker], state.actionDirX[attacker]);
  const arc = action.arc;
  const reach = action.reach;
  const value = actionThreatValue(action);

  // Rasterize sector into grid (cx±2, cy±2)
  for (let dx = -2; dx <= 2; dx++) {
    for (let dy = -2; dy <= 2; dy++) {
      const gx = cx + dx;
      const gy = cy + dy;
      if (gx < 0 || gy < 0 || gx >= state.threatGridWidth || gy >= state.threatGridHeight) continue;
      const cellDir = Math.atan2(dy * 64, dx * 64);
      if (Math.abs((dir - cellDir + Math.PI) % (2 * Math.PI) - Math.PI) <= arc / 2) {
        const dist = Math.hypot(dx * 64, dy * 64);
        if (dist <= reach + 64) {
          grid[gy * state.threatGridWidth + gx] += value;
        }
      }
    }
  }
}

export function tryStartAction(state, i, actionId, targetId = -1) {
  if (state.actionPhase[i] !== ACTION_PHASE_IDLE) return false;
  const cfg = state.configOf(i);
  const action = getAction(cfg, actionId);
  if (!action) return false;
  if (state.stamina[i] < action.staminaCost) return false;

  state.actionId[i] = action.id;
  state.actionPhase[i] = ACTION_PHASE_WINDUP;
  state.actionTimer[i] = action.windup;
  state.actionTargetId[i] = targetId;
  state.actionDidHit[i] = 0;

  // Add threat on windup start
  addThreat(state, i, action);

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
  return true;
}

function isInArc(state, attacker, target, action) {
  const dx = state.x[target] - state.x[attacker];
  const dy = state.y[target] - state.y[attacker];
  const d2 = dx * dx + dy * dy;
  const reach = action.reach + 6 + 6; // target radius + attacker radius approx
  if (d2 > reach * reach) return false;
  const ang = Math.atan2(dy, dx);
  const f = Math.atan2(state.actionDirY[attacker], state.actionDirX[attacker]);
  return Math.abs(angleDiff(f, ang)) <= action.arc * 0.5;
}

function isBlocked(state, defender, attacker, incomingAngle) {
  // Active block defends within its arc relative to defender facing/action dir
  if (state.actionId[defender] !== ACTION_BLOCK) return false;
  if (state.actionPhase[defender] !== ACTION_PHASE_ACTIVE) return false;
  const cfg = state.configOf(defender);
  const block = getAction(cfg, ACTION_BLOCK);
  if (!block) return false;
  // Defender blocks attacks coming from front: attack direction toward defender should be within block arc of defender facing
  const toAttacker = Math.atan2(
    state.y[attacker] - state.y[defender],
    state.x[attacker] - state.x[defender]
  );
  const facing = state.facing[defender];
  return Math.abs(angleDiff(facing, toAttacker)) <= block.arc * 0.5;
}

function applyHit(state, attacker, target, action) {
  if (!state.alive[target]) return;
  if (action.defensive) return;

  const toTargetAng = Math.atan2(
    state.y[target] - state.y[attacker],
    state.x[target] - state.x[attacker]
  );
  if (isBlocked(state, target, attacker, toTargetAng)) {
    // blocked: reduced displacement and no damage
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
      if (state.team[attacker] === TEAM_RED) state.killsRed++;
      else state.killsBlue++;

      // Increment nearby deaths for allies of the victim
      for (let i = 0; i < state.count; i++) {
        if (!state.alive[i] || state.team[i] !== victimTeam) continue;
        const dx = state.x[i] - victimX;
        const dy = state.y[i] - victimY;
        if (dx * dx + dy * dy <= radiusSq) {
          state.nearbyDeathsThisTick[i]++;
        }
      }

      // If victim was a formation leader, reassign leadership
      const victimFid = state.formationId[target];
      if (victimFid >= 0) {
        const teamOffset = victimTeam === TEAM_RED ? 0 : MAX_FORMATIONS_PER_TEAM;
        const leaderIdx = victimFid + teamOffset;
        if (state.formationLeader[leaderIdx] === target) {
          // Find lowest-ID alive member of this formation
          let newLeader = -1;
          for (let i = 0; i < state.count; i++) {
            if (state.alive[i] && state.team[i] === victimTeam && state.formationId[i] === victimFid) {
              newLeader = i;
              break;
            }
          }
          state.formationLeader[leaderIdx] = newLeader;
        }
      }

      // Add casualty value to own team's strategic grid
      const casualtyValue = STRATEGIC_CASUALTY_PER_SEC * (1/60); // per-tick value (assuming FIXED_DT)
      const gx = Math.floor(victimX / STRATEGIC_CELL_SIZE) + Math.floor(state.strategicGridWidth / 2);
      const gy = Math.floor(victimY / STRATEGIC_CELL_SIZE) + Math.floor(state.strategicGridHeight / 2);
      if (gx >= 0 && gx < state.strategicGridWidth && gy >= 0 && gy < state.strategicGridHeight) {
        const idx = gy * state.strategicGridWidth + gx;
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

export function updateCombat(state, spatial, dt) {
  for (let i = 0; i < state.count; i++) {
    if (!state.alive[i]) continue;
    const cfg = state.configOf(i);
    // stamina regen
    state.stamina[i] = Math.min(cfg.stamina, state.stamina[i] + cfg.staminaRegen * dt);

    const phase = state.actionPhase[i];
    if (phase === ACTION_PHASE_IDLE) continue;
    const action = getAction(cfg, state.actionId[i]);
    if (!action) {
      state.actionPhase[i] = ACTION_PHASE_IDLE;
      state.actionId[i] = ACTION_NONE;
      continue;
    }

    state.actionTimer[i] -= dt;

    if (phase === ACTION_PHASE_WINDUP) {
      // face action direction during windup
      state.desiredFacing[i] = Math.atan2(state.actionDirY[i], state.actionDirX[i]);
      if (state.actionTimer[i] <= 0) {
        state.actionPhase[i] = ACTION_PHASE_ACTIVE;
        state.actionTimer[i] = action.active;
        state.actionDidHit[i] = 0;
        // Add threat on active start (for sustained threat)
        addThreat(state, i, action);
      }
    } else if (phase === ACTION_PHASE_ACTIVE) {
      // attacker follow-through for displacement actions
      if (action.attackerAdvance > 0) {
        state.vx[i] += state.actionDirX[i] * action.attackerAdvance * 60 * dt;
        state.vy[i] += state.actionDirY[i] * action.attackerAdvance * 60 * dt;
      }

      if (!action.defensive && !state.actionDidHit[i]) {
        // apply to primary target if valid, else nearest eligible enemy in arc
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
            if (i === j || !state.alive[j] || state.team[j] === state.team[i]) continue;
            if (!isInArc(state, i, j, action)) continue;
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
