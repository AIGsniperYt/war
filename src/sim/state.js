/**
 * WorldState - Structure of Arrays (SoA) soldier state container.
 * 
 * RESPONSIBILITIES:
 * - Owns all mutable simulation state (SoA typed arrays)
 * - Capacity-capped with swap-remove for deployment edits
 * - Deployment snapshots for reset capability
 * - Soldier config lookup (supports multiple archetypes)
 * - Battle statistics (kills, time, winner)
 * 
 * ARCHITECTURE:
 * - SoA (Structure of Arrays) for cache-friendly access patterns
 * - Typed arrays: Float32Array (positions, velocities, HP, stamina, etc.)
 * - Typed arrays: Uint8Array (team, alive, actionPhase)
 * - Typed arrays: Int32Array (targetId, actionTargetId, formationId)
 * - Typed arrays: Uint16Array (config index, nearbyDeathsThisTick)
 * - Capacity-capped with swap-remove for O(1) removal
 * 
 * MEMORY LAYOUT:
 * - Positions: x, y (Float32Array)
 * - Velocities: vx, vy (Float32Array)
 * - Facing: facing, desiredFacing (Float32Array)
 * - Movement intent: moveX, moveY (Float32Array)
 * - Team/Status: team, alive (Uint8Array)
 * - Health/Stamina: hp, stamina (Float32Array)
 * - AI state: reactionTimer, targetId, targetCommit
 * - Action state: actionId, actionPhase, actionTimer, actionTargetId, actionDirX/Y, actionDidHit
 * - Visual: hitFlash
 * - Formation: formationId, formationSlot
 * - Archetype: archetype (Uint8Array)
 * - Morale: morale, nearbyDeathsThisTick
 * 
 * DEPLOYMENT SNAPSHOTS:
 * - snapshotDeployment(): copies current positions/teams/facings to snapshot
 * - restoreDeployment(): clears and re-adds from snapshot
 * - Enables reset-to-deployment without full recreation
 * 
 * @module sim/state
 */
import {
  ACTION_NONE,
  ACTION_PHASE_IDLE,
  MAX_SOLDIERS,
  PHASE_DEPLOYMENT,
  TEAM_RED,
  STRATEGIC_CELL_SIZE,
  MORALE_BASE,
  MORALE_NEARBY_RADIUS,
  THREAT_CELL_SIZE,
  ARCHETYPE_INFANTRY,
  MAX_FORMATIONS_PER_TEAM,
} from './constants.js';
import { DEFAULT_CONFIG } from './actions.js';

/**
 * WorldState - SoA container for all soldier simulation state.
 */
export class WorldState {
  /**
   * @param {number} capacity - Maximum soldier capacity (default: MAX_SOLDIERS)
   */
  constructor(capacity = MAX_SOLDIERS) {
    this.capacity = capacity;
    this.count = 0;

    // Position & velocity
    this.x = new Float32Array(capacity);
    this.y = new Float32Array(capacity);
    this.vx = new Float32Array(capacity);
    this.vy = new Float32Array(capacity);
    this.facing = new Float32Array(capacity);
    this.desiredFacing = new Float32Array(capacity);
    this.moveX = new Float32Array(capacity);
    this.moveY = new Float32Array(capacity);

    // Team & status
    this.team = new Uint8Array(capacity);
    this.alive = new Uint8Array(capacity);
    this.hp = new Float32Array(capacity);
    this.stamina = new Float32Array(capacity);

    // AI state
    this.reactionTimer = new Float32Array(capacity);
    this.targetId = new Int32Array(capacity);
    this.targetCommit = new Float32Array(capacity);

    // Action state machine
    this.actionId = new Uint8Array(capacity);
    this.actionPhase = new Uint8Array(capacity);
    this.actionTimer = new Float32Array(capacity);
    this.actionTargetId = new Int32Array(capacity);
    this.actionDirX = new Float32Array(capacity);
    this.actionDirY = new Float32Array(capacity);
    this.actionDidHit = new Uint8Array(capacity);
    this.hitFlash = new Float32Array(capacity);

    // Config index (for archetype lookup)
    this.cfg = new Uint16Array(capacity);

    this.targetId.fill(-1);
    this.actionTargetId.fill(-1);

    // Strategic grids (per team)
    const gridW = Math.ceil(20000 / STRATEGIC_CELL_SIZE) + 2; // ~200x200 for 40k map
    const gridH = gridW;
    const gridCells = gridW * gridH;
    this.redStrategicGrid = new Float32Array(gridCells);
    this.blueStrategicGrid = new Float32Array(gridCells);
    this.strategicGridWidth = gridW;
    this.strategicGridHeight = gridH;

    // Morale (per soldier)
    this.morale = new Float32Array(capacity);
    this.morale.fill(MORALE_BASE);
    this.nearbyDeathsThisTick = new Uint16Array(capacity);

    // Threat grids (per team - ENEMY threat only)
    const threatGridW = Math.ceil(20000 / THREAT_CELL_SIZE) + 2;
    const threatGridH = threatGridW;
    const threatGridCells = threatGridW * threatGridH;
    this.redThreatGrid = new Float32Array(threatGridCells);
    this.blueThreatGrid = new Float32Array(threatGridCells);
    this.threatGridWidth = threatGridW;
    this.threatGridHeight = threatGridH;

    // Archetype (per soldier)
    this.archetype = new Uint8Array(capacity);
    this.archetype.fill(ARCHETYPE_INFANTRY);

    // Formation (per soldier)
    this.formationId = new Int32Array(capacity);
    this.formationId.fill(-1);
    this.formationSlot = new Int32Array(capacity);
    this.formationSlot.fill(-1);
    this.formationLeader = new Int32Array(MAX_FORMATIONS_PER_TEAM * 2); // both teams
    this.formationLeader.fill(-1);
    this.redFormationCount = 0;
    this.blueFormationCount = 0;

    this.targetId.fill(-1);
    this.actionTargetId.fill(-1);

    this.phase = PHASE_DEPLOYMENT;
    this.time = 0;
    this.tick = 0;
    this.winner = null; // 0 red, 1 blue, -1 draw, null ongoing
    this.killsRed = 0;
    this.killsBlue = 0;
    this.configs = [DEFAULT_CONFIG];
    this._deploymentSnapshot = null;
  }

  /**
   * Get soldier config (supports multiple archetypes via config index).
   * @param {number} i - Soldier index
   * @returns {Object} Soldier config
   */
  configOf(i) {
    return this.configs[this.cfg[i]] || DEFAULT_CONFIG;
  }

  /**
   * Add a soldier to the world.
   * 
   * @param {number} x - World X
   * @param {number} y - World Y
   * @param {number} team - Team (TEAM_RED or TEAM_BLUE)
   * @param {number} facing - Facing angle (radians)
   * @param {number} configIndex - Config index (default: 0)
   * @param {number} archetypeIndex - Archetype index (default: ARCHETYPE_INFANTRY)
   * @returns {number} Soldier index, or -1 if capacity reached
   */
  addSoldier(x, y, team, facing, configIndex = 0, archetypeIndex = ARCHETYPE_INFANTRY) {
    if (this.count >= this.capacity) return -1;
    const i = this.count++;
    const c = this.configs[configIndex] || DEFAULT_CONFIG;
    this.x[i] = x;
    this.y[i] = y;
    this.vx[i] = 0;
    this.vy[i] = 0;
    const f = facing !== undefined ? facing : (team === TEAM_RED ? 0 : Math.PI);
    this.facing[i] = f;
    this.desiredFacing[i] = f;
    this.moveX[i] = 0;
    this.moveY[i] = 0;
    this.team[i] = team;
    this.alive[i] = 1;
    this.hp[i] = c.hp;
    this.stamina[i] = c.stamina;
    this.reactionTimer[i] = ((i * 0.6180339887498949) % 1) * c.reactionInterval;
    this.targetId[i] = -1;
    this.targetCommit[i] = 0;
    this.actionId[i] = ACTION_NONE;
    this.actionPhase[i] = ACTION_PHASE_IDLE;
    this.actionTimer[i] = 0;
    this.actionTargetId[i] = -1;
    this.actionDirX[i] = Math.cos(f);
    this.actionDirY[i] = Math.sin(f);
    this.actionDidHit[i] = 0;
    this.hitFlash[i] = 0;
    this.morale[i] = MORALE_BASE;
    this.nearbyDeathsThisTick[i] = 0;
    this.archetype[i] = archetypeIndex;
    this.cfg[i] = configIndex;
    this.formationId[i] = -1;
    this.formationSlot[i] = -1;
    return i;
  }

  /**
   * Remove soldier at index (swap-remove for O(1)).
   * 
   * @param {number} index - Soldier index to remove
   */
  removeAt(index) {
    if (index < 0 || index >= this.count) return;
    const last = this.count - 1;
    if (index !== last) this.copySoldier(last, index);
    this.count = last;
  }

  /**
   * Copy all soldier data from src to dst index.
   * Used by removeAt for swap-remove.
   * 
   * @param {number} src - Source index
   * @param {number} dst - Destination index
   */
  copySoldier(src, dst) {
    this.x[dst] = this.x[src]; this.y[dst] = this.y[src];
    this.vx[dst] = this.vx[src]; this.vy[dst] = this.vy[src];
    this.facing[dst] = this.facing[src]; this.desiredFacing[dst] = this.desiredFacing[src];
    this.moveX[dst] = this.moveX[src]; this.moveY[dst] = this.moveY[src];
    this.team[dst] = this.team[src]; this.alive[dst] = this.alive[src];
    this.hp[dst] = this.hp[src]; this.stamina[dst] = this.stamina[src];
    this.reactionTimer[dst] = this.reactionTimer[src];
    this.targetId[dst] = this.targetId[src]; this.targetCommit[dst] = this.targetCommit[src];
    this.actionId[dst] = this.actionId[src]; this.actionPhase[dst] = this.actionPhase[src];
    this.actionTimer[dst] = this.actionTimer[src]; this.actionTargetId[dst] = this.actionTargetId[src];
    this.actionDirX[dst] = this.actionDirX[src]; this.actionDirY[dst] = this.actionDirY[src];
    this.actionDidHit[dst] = this.actionDidHit[src];
    this.hitFlash[dst] = this.hitFlash[src];
    this.morale[dst] = this.morale[src];
    this.nearbyDeathsThisTick[dst] = this.nearbyDeathsThisTick[src];
    this.archetype[dst] = this.archetype[src];
    this.formationId[dst] = this.formationId[src];
    this.formationSlot[dst] = this.formationSlot[src];
    this.cfg[dst] = this.cfg[src];
  }

  /** Clear all soldiers and reset battle state. */
  clearAll() {
    this.count = 0;
    this.time = 0;
    this.tick = 0;
    this.winner = null;
    this.killsRed = 0;
    this.killsBlue = 0;
    this.phase = PHASE_DEPLOYMENT;
    this._deploymentSnapshot = null;
  }

  /**
   * Snapshot current deployment for reset capability.
   * Copies positions, teams, facings, configs, and archetypes.
   */
  snapshotDeployment() {
    const n = this.count;
    const snap = {
      count: n,
      x: this.x.slice(0, n), y: this.y.slice(0, n),
      facing: this.facing.slice(0, n), team: this.team.slice(0, n),
      cfg: this.cfg.slice(0, n),
      archetype: this.archetype.slice(0, n),
    };
    this._deploymentSnapshot = snap;
  }

  /**
   * Restore deployment from snapshot.
   * Clears current state and re-adds all soldiers from snapshot.
   * 
   * @returns {boolean} True if restored, false if no snapshot
   */
  restoreDeployment() {
    const snap = this._deploymentSnapshot;
    if (!snap) return false;
    this.count = 0;
    this.time = 0;
    this.tick = 0;
    this.winner = null;
    this.killsRed = 0;
    this.killsBlue = 0;
    this.phase = PHASE_DEPLOYMENT;
    for (let i = 0; i < snap.count; i++) {
      this.addSoldier(snap.x[i], snap.y[i], snap.team[i], snap.facing[i], snap.cfg[i], snap.archetype[i]);
    }
    this.time = 0;
    this.tick = 0;
    this.winner = null;
    this.killsRed = 0;
    this.killsBlue = 0;
    this.phase = PHASE_DEPLOYMENT;
    // Re-snapshot so repeated resets work
    this.snapshotDeployment();
    return true;
  }

  /**
   * Get battle statistics.
   * 
   * @returns {Object} Stats object
   */
  stats() {
    let redAlive = 0, blueAlive = 0, redTotal = 0, blueTotal = 0;
    for (let i = 0; i < this.count; i++) {
      const isRed = this.team[i] === TEAM_RED;
      if (isRed) redTotal++; else blueTotal++;
      if (this.alive[i]) { if (isRed) redAlive++; else blueAlive++; }
    }
    return {
      redAlive, blueAlive, redTotal, blueTotal,
      redKills: this.killsRed, blueKills: this.killsBlue,
      time: this.time, winner: this.winner, phase: this.phase,
    };
  }
}