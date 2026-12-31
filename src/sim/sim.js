/**
 * Simulation - Fixed-timestep orchestration for the WAR battlefield simulation.
 *
 * RESPONSIBILITIES:
 * - Fixed-timestep game loop (accumulator pattern) decoupled from render FPS
 * - Phase management (deployment → running → ended)
 * - Battle lifecycle: start, reset, clear
 * - Per-tick orchestration: spatial rebuild → AI → Combat → Physics → Grid decay → Morale → Winner check
 * - Win condition detection
 *
 * ARCHITECTURE:
 * - Simulation is stateless orchestration; all mutable state lives in WorldState
 * - Fixed timestep (FIXED_DT = 1/60s) ensures determinism
 * - Accumulator pattern handles variable render frame times
 * - Max steps per frame prevents spiral of death
 *
 * TICK PIPELINE (per fixed step):
 * 1. spatial.rebuild()           - O(N) spatial hash rebuild
 * 2. updateCompanyCommands()      - One due decision per company
 * 3. updateCompanySectorCoordination() - Assess sector needs and reinforce safely
 * 4. updateCompanyLeaderAnchors() - Refresh behind-vanguard leader stations
 * 5. updateAI()                  - Perception, targeting, actions, steering
 * 6. updateCombat()              - Action state machine, damage, knockback
 * 7. updatePhysics()             - Velocity integration, soft collision
 * 8. decayStrategicGrids()       - Exponential decay + capture/casualty accumulation
 * 9. decayThreatGrids()          - Exponential decay of threat maps
 * 10. updateMorale()             - Casualty penalties + recovery
 * 11. hitFlash decay             - Visual feedback decay
 * 12. checkWinner()              - Alive count per team
 *
 * @module sim/sim
 */
import {
  FIXED_DT,
  MAX_FRAME_DT,
  MAX_STEPS_PER_FRAME,
  PHASE_DEPLOYMENT,
  PHASE_ENDED,
  PHASE_RUNNING,
  TEAM_RED,
  TEAM_BLUE,
  STRATEGIC_DECAY_PER_SEC,
  STRATEGIC_CAPTURE_PER_SEC,
  STRATEGIC_CASUALTY_PER_SEC,
  STRATEGIC_CELL_SIZE,
  MORALE_BASE,
  MORALE_MIN,
  MORALE_CASUALTY_RATE_PER_SEC,
  MORALE_RECOVERY_RATE_PER_SEC,
  THREAT_DECAY_PER_SEC,
} from './constants.js';
import { SpatialHash } from './spatial.js';
import { WorldState } from './state.js';
import { updateAI, assignFormations } from './ai.js';
import { updateCompanyCommands, resolveCompanyObjectives } from './companyCommands.js';
import { updateCompanyLeaderAnchors } from './companyLeadership.js';
import {
  updateCompanySectorCoordination,
  clearCompanyReinforcementOrders,
} from './companySectors.js';
import { updateCombat } from './combat.js';
import { updatePhysics } from './physics.js';
import { worldToGridIndex } from './grid.js';

/**
 * Simulation - Fixed-timestep orchestration for the WAR battlefield simulation.
 *
 * All mutable state is owned by WorldState; Simulation is pure orchestration.
 * Deterministic: identical deployment + fixed timestep = identical result.
 */
export class Simulation {
  /**
   * @param {WorldState} state - Shared simulation state (SoA typed arrays)
   */
  constructor(state) {
    /** @type {WorldState} */
    this.state = state;
    this.spatial = new SpatialHash();
    this.accumulator = 0; // Frame time accumulator for fixed-timestep
    this.paused = false; // Pause flag (frozen accumulator)
    this.lastSteps = 0; // Steps taken in last frame (for UI)
    this.discardedTime = 0; // Accumulated time discarded due to max steps/frame
  }

  /** Toggle pause during running battle. */
  togglePause() {
    if (this.state.phase !== PHASE_RUNNING) {
      return false;
    }
    this.paused = !this.paused;
    return this.paused;
  }

  /** Set pause state explicitly. */
  setPaused(v) {
    this.paused = !!v;
  }

  /**
   * Start or restart a battle.
   * - Snapshots deployment for reset capability
   * - Resets all dynamic soldier state (HP, stamina, AI timers, etc.)
   * - Staggers reaction timers using golden ratio for deterministic spread
   */
  startBattle() {
    const s = this.state;
    if (s.phase === PHASE_RUNNING) {
      return;
    }
    if (s.phase === PHASE_ENDED) {
      this.resetToDeployment();
    }

    // Snapshot deployment for reset capability
    s.snapshotDeployment();

    s.phase = PHASE_RUNNING;
    s.time = 0;
    s.tick = 0;
    s.winner = null;
    s.killsRed = 0;
    s.killsBlue = 0;
    this.accumulator = 0;
    this.paused = false;

    // Reset dynamic state for all soldiers
    for (let i = 0; i < s.count; i++) {
      const cfg = s.configOf(i);
      s.alive[i] = 1;
      s.hp[i] = cfg.hp;
      s.stamina[i] = cfg.stamina;
      s.vx[i] = 0;
      s.vy[i] = 0;
      s.moveX[i] = 0;
      s.moveY[i] = 0;
      s.targetId[i] = -1;
      s.targetCommit[i] = 0;
      s.actionId[i] = 0;
      s.actionPhase[i] = 0;
      s.actionTimer[i] = 0;
      s.actionTargetId[i] = -1;
      s.actionDidHit[i] = 0;
      s.hitFlash[i] = 0;
      // Staggered reaction timers using golden ratio for deterministic spread
      s.reactionTimer[i] = ((i * 0.6180339887498949) % 1) * cfg.reactionInterval;
      s.desiredFacing[i] = s.facing[i];
    }
    // Influence maps belong to one battle and must not leak across restarts.
    s.clearInfluenceGrids();

    // Build both independent leadership/grouping layers before the first tick.
    assignFormations(s);
    s.assignCompanies();
  }

  /** Reset to deployment snapshot (pre-battle state). */
  resetToDeployment() {
    this.state.restoreDeployment();
    this.accumulator = 0;
    this.paused = false;
  }

  /** Clear all soldiers and reset to empty deployment. */
  clearAll() {
    this.state.clearAll();
    this.accumulator = 0;
    this.paused = false;
  }

  /**
   * Single fixed-timestep simulation step.
   *
   * PIPELINE ORDER MATTERS:
   * 1. Spatial rebuild (must be first - all queries depend on it)
   * 2. Company coordination: commands, sector/reinforcement state, leader anchors
   * 3. Individual AI (perception, targeting, actions, steering)
   * 4. Combat (action state machine, damage, knockback, leader replacement)
   * 5. Physics (velocity integration, soft collision)
   * 6. Grid decay (strategic + threat maps)
   * 7. Morale update (casualty penalties + recovery)
   * 8. Visual decay (hit flash)
   * 9. Winner check and battle-end cleanup
   *
   * @param {number} dt - Fixed timestep (FIXED_DT)
   */
  step(dt) {
    const s = this.state;
    if (s.phase !== PHASE_RUNNING) {
      return;
    }
    s.time += dt;
    s.tick++;

    // 1. Rebuild spatial hash for this tick
    this.spatial.rebuild(s);

    // 2. Company decisions run once per company, before member-level decisions.
    updateCompanyCommands(s, this.spatial, dt);
    updateCompanySectorCoordination(s, dt);
    resolveCompanyObjectives(s);
    updateCompanyLeaderAnchors(s);

    // 3. Individual soldier AI consumes company commands and leader stations.
    updateAI(s, this.spatial, dt);

    // 4. Resolve actions, casualties and leadership replacement.
    updateCombat(s, this.spatial, dt);

    // 5. Integrate movement and collision.
    updatePhysics(s, this.spatial, dt);

    // 5-6. Grid decay (strategic + threat)
    this.decayStrategicGrids(dt);
    this.decayThreatGrids(dt);

    // 7. Apply casualty morale penalties and safe recovery.
    this.updateMorale(dt);

    // 8. Decay visual feedback.
    for (let i = 0; i < s.count; i++) {
      if (s.hitFlash[i] > 0) {
        s.hitFlash[i] = Math.max(0, s.hitFlash[i] - dt * 5);
      }
    }

    // 9. Check the winner and apply battle-end cleanup.
    this.checkWinner();
  }

  /** Check win condition: count alive soldiers per team. */
  checkWinner() {
    const s = this.state;
    if (s.phase !== PHASE_RUNNING) {
      return;
    }
    let red = 0;
    let blue = 0;
    for (let i = 0; i < s.count; i++) {
      if (!s.alive[i]) continue;
      if (s.team[i] === TEAM_RED) red++;
      else blue++;
    }

    if (red === 0 && blue === 0) {
      s.winner = -1;
      s.phase = PHASE_ENDED;
    } else if (red === 0) {
      s.winner = TEAM_BLUE;
      s.phase = PHASE_ENDED;
    } else if (blue === 0) {
      s.winner = TEAM_RED;
      s.phase = PHASE_ENDED;
    }

    if (s.phase === PHASE_ENDED) {
      // Preserve sector geometry for inspection, but clear all temporary
      // detachments and requests once the battle is complete.
      clearCompanyReinforcementOrders(s);

      // Combat clears references to each casualty immediately. Keep this
      // final sweep as a defensive boundary for restored or externally edited
      // battle states.
      for (let i = 0; i < s.count; i++) {
        const target = s.targetId[i];
        if (target >= 0 && (target >= s.count || !s.alive[target])) {
          s.targetId[i] = -1;
          s.targetCommit[i] = 0;
        }
        const actionTarget = s.actionTargetId[i];
        if (actionTarget >= 0 && (actionTarget >= s.count || !s.alive[actionTarget])) {
          s.actionTargetId[i] = -1;
        }
      }
    }
  }

  /**
   * Decay strategic grids and accumulate capture/casualty value.
   *
   * STRATEGIC GRID: Per-team Float32Array (200-unit cells)
   * - Exponential decay: 2%/sec (half-life ~34.7s)
   * - Capture points: center of map adds value to own team
   * - Casualties: nearby deaths add value to own team (added in combat.js)
   *
   * @param {number} dt - Fixed timestep
   */
  decayStrategicGrids(dt) {
    const s = this.state;
    const decay = 1 - Math.pow(1 - STRATEGIC_DECAY_PER_SEC, dt);
    const redGrid = s.redStrategicGrid;
    const blueGrid = s.blueStrategicGrid;
    for (let i = 0; i < redGrid.length; i++) {
      redGrid[i] *= 1 - decay;
      blueGrid[i] *= 1 - decay;
    }

    // Capture points: add value for soldiers on capture points (center of map)
    const captureRadius = STRATEGIC_CELL_SIZE * 2;
    const captureRadiusSq = captureRadius * captureRadius;
    for (let i = 0; i < s.count; i++) {
      if (!s.alive[i]) {
        continue;
      }
      const dx = s.x[i];
      const dy = s.y[i];
      if (dx * dx + dy * dy <= captureRadiusSq) {
        const idx = worldToGridIndex(
          dx,
          dy,
          STRATEGIC_CELL_SIZE,
          s.strategicGridWidth,
          s.strategicGridHeight
        );
        if (idx >= 0) {
          if (s.team[i] === TEAM_RED) {
            s.redStrategicGrid[idx] += STRATEGIC_CAPTURE_PER_SEC * dt;
          } else if (s.team[i] === TEAM_BLUE) {
            s.blueStrategicGrid[idx] += STRATEGIC_CAPTURE_PER_SEC * dt;
          }
        }
      }
    }
    // Casualty value is added in combat.js when soldiers die
  }

  /**
   * Decay threat grids (exponential decay).
   *
   * THREAT GRID: Per-team enemy-only Float32Array (64-unit cells)
   * - Added during action windup/active in combat.js
   * - 20%/sec decay (half-life ~3.47s)
   * - Used by AI for threat avoidance during steering
   *
   * @param {number} dt - Fixed timestep
   */
  decayThreatGrids(dt) {
    const s = this.state;
    const decay = 1 - Math.pow(1 - THREAT_DECAY_PER_SEC, dt);
    const redGrid = s.redThreatGrid;
    const blueGrid = s.blueThreatGrid;
    for (let i = 0; i < redGrid.length; i++) {
      redGrid[i] *= 1 - decay;
      blueGrid[i] *= 1 - decay;
    }
  }

  /**
   * Update morale based on nearby casualties.
   *
   * MORALE SYSTEM:
   * - Per-soldier Float32Array (1.0 = steady, 0.2 = broken)
   * - Nearby deaths tracked per tick (Uint16Array, reset each tick)
   * - Penalty: 0.5 morale/sec per nearby death
   * - Recovery: 0.3 morale/sec when safe
   * - Floor: 0.2 (never fully broken)
   * - Applied to outputs (steer, speed, targetCommit) NOT thresholds
   *
   * @param {number} dt - Fixed timestep
   */
  updateMorale(dt) {
    const s = this.state;
    const penaltyPerDeath = MORALE_CASUALTY_RATE_PER_SEC * dt;
    const recovery = MORALE_RECOVERY_RATE_PER_SEC * dt;
    for (let i = 0; i < s.count; i++) {
      if (!s.alive[i]) {
        continue;
      }
      const deaths = s.nearbyDeathsThisTick[i];
      s.morale[i] = Math.max(MORALE_MIN, s.morale[i] - deaths * penaltyPerDeath);
      if (deaths === 0) {
        s.morale[i] = Math.min(MORALE_BASE, s.morale[i] + recovery);
      }
      s.nearbyDeathsThisTick[i] = 0; // reset once per tick
    }
  }

  /**
   * Variable-timestep update with fixed-timestep accumulator.
   *
   * ACCUMULATOR PATTERN:
   * - Accumulates frame time (capped at MAX_FRAME_DT)
   * - Runs fixed steps while accumulator >= FIXED_DT
   * - Caps steps per frame to prevent spiral of death
   * - Discards excess time if max steps reached
   *
   * @param {number} frameDt - Variable frame delta time (seconds)
   * @returns {number} Number of fixed steps executed
   */
  update(frameDt) {
    if (this.state.phase !== PHASE_RUNNING || this.paused) {
      this.lastSteps = 0;
      return 0;
    }
    this.accumulator += Math.min(frameDt, MAX_FRAME_DT);
    let steps = 0;
    while (this.accumulator >= FIXED_DT && steps < MAX_STEPS_PER_FRAME) {
      this.step(FIXED_DT);
      this.accumulator -= FIXED_DT;
      steps++;
      const phase = /** @type {'deployment'|'running'|'ended'} */ (this.state.phase);
      if (phase === PHASE_ENDED) {
        break;
      }
    }
    if (steps === MAX_STEPS_PER_FRAME && this.accumulator > 0) {
      this.discardedTime += this.accumulator;
      this.accumulator = 0; // avoid spiral
    }
    this.lastSteps = steps;
    return steps;
  }
}
