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
 * @module sim/state
 */
import {
  ACTION_NONE,
  ACTION_PHASE_IDLE,
  MAX_SOLDIERS,
  PHASE_DEPLOYMENT,
  TEAM_RED,
  TEAM_BLUE,
  STRATEGIC_CELL_SIZE,
  MORALE_BASE,
  MORALE_NEARBY_RADIUS,
  THREAT_CELL_SIZE,
  ARCHETYPE_INFANTRY,
  MAX_FORMATIONS_PER_TEAM,
  COMPANY_SIZE,
  MAX_COMPANIES_PER_TEAM,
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

    // Helper: fill typed array with value (compatible with all typed arrays)
    const fillArray = (arr, val) => {
      for (let i = 0; i < arr.length; i++) {
        arr[i] = val;
      }
    };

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
    fillArray(this.targetId, -1);
    this.targetCommit = new Float32Array(capacity);

    // Action state machine
    this.actionId = new Uint8Array(capacity);
    this.actionPhase = new Uint8Array(capacity);
    this.actionTimer = new Float32Array(capacity);
    this.actionTargetId = new Int32Array(capacity);
    fillArray(this.actionTargetId, -1);
    this.actionDirX = new Float32Array(capacity);
    this.actionDirY = new Float32Array(capacity);
    this.actionDidHit = new Uint8Array(capacity);
    this.hitFlash = new Float32Array(capacity);

    // Config index (for archetype lookup)
    this.cfg = new Uint16Array(capacity);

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

    this.reactionTimer = new Float32Array(capacity);
    this.targetId = new Int32Array(capacity);
    fillArray(this.targetId, -1);
    this.targetCommit = new Float32Array(capacity);

    this.actionId = new Uint8Array(capacity);
    this.actionPhase = new Uint8Array(capacity);
    this.actionTimer = new Float32Array(capacity);
    this.actionTargetId = new Int32Array(capacity);
    fillArray(this.actionTargetId, -1);
    this.actionDirX = new Float32Array(capacity);
    this.actionDirY = new Float32Array(capacity);
    this.actionDidHit = new Uint8Array(capacity);
    this.hitFlash = new Float32Array(capacity);

    // Config index (for archetype lookup)
    this.cfg = new Uint16Array(capacity);

    // Strategic grids (per team). World origin maps to floor(gridSize / 2).
    // The extra cells preserve a small margin around the nominal 20,000-unit span.
    const gridW = Math.ceil(20000 / STRATEGIC_CELL_SIZE) + 2;
    const gridH = gridW;
    const gridCells = gridW * gridH;
    this.redStrategicGrid = new Float32Array(gridCells);
    this.blueStrategicGrid = new Float32Array(gridCells);
    this.strategicGridWidth = gridW;
    this.strategicGridHeight = gridH;

    // Morale (per soldier)
    this.morale = new Float32Array(capacity);
    fillArray(this.morale, MORALE_BASE);
    this.nearbyDeathsThisTick = new Uint16Array(capacity);

    // Threat grids (per team - ENEMY threat only), using the same centred world origin.
    const threatGridW = Math.ceil(20000 / THREAT_CELL_SIZE) + 2;
    const threatGridH = threatGridW;
    const threatGridCells = threatGridW * threatGridH;
    this.redThreatGrid = new Float32Array(threatGridCells);
    this.blueThreatGrid = new Float32Array(threatGridCells);
    this.threatGridWidth = threatGridW;
    this.threatGridHeight = threatGridH;

    // Archetype (per soldier)
    this.archetype = new Uint8Array(capacity);
    fillArray(this.archetype, ARCHETYPE_INFANTRY);

    // Formation (per soldier)
    this.formationId = new Int32Array(capacity);
    fillArray(this.formationId, -1);
    this.formationSlot = new Int32Array(capacity);
    fillArray(this.formationSlot, -1);
    this.formationLeader = new Int32Array(MAX_FORMATIONS_PER_TEAM * 2); // both teams
    fillArray(this.formationLeader, -1);
    this.redFormationCount = 0;
    this.blueFormationCount = 0;
    this.redCompanyCount = 0;
    this.blueCompanyCount = 0;
    this.redCompanyIntellect = new Uint8Array(5);
    this.blueCompanyIntellect = new Uint8Array(5);

    // Company (100-soldier companies, per team)
    this.companyId = new Int16Array(capacity);
    fillArray(this.companyId, -1);
    this.companySlot = new Int16Array(capacity);
    fillArray(this.companySlot, -1);
    this.companyIntellect = new Uint8Array(MAX_COMPANIES_PER_TEAM * 2); // per team
    this.redCompanyLeader = new Int32Array(5); // MAX_COMPANIES_PER_TEAM
    this.blueCompanyLeader = new Int32Array(5);
    fillArray(this.redCompanyLeader, -1);
    fillArray(this.blueCompanyLeader, -1);
    this.redFormationCount = 0;
    this.blueFormationCount = 0;
    this.redCompanyCount = 0;
    this.blueCompanyCount = 0;
    this.blueCompanyIntellect = new Uint8Array(5);

    this.targetId = new Int32Array(capacity);
    fillArray(this.targetId, -1);
    this.actionTargetId = new Int32Array(capacity);
    fillArray(this.actionTargetId, -1);

    this.targetId.fill(-1);
    this.actionTargetId.fill(-1);

    /** @type {'deployment'|'running'|'ended'} */
    this.phase = PHASE_DEPLOYMENT;
    this.time = 0;
    this.tick = 0;
    this.winner = null; // 0 red, 1 blue, -1 draw, null ongoing
    this.killsRed = 0;
    this.killsBlue = 0;
    this.configs = [DEFAULT_CONFIG];
    this._deploymentSnapshot = null;
  }

  configOf(i) {
    return this.configs[this.cfg[i]] || DEFAULT_CONFIG;
  }

  addSoldier(x, y, team, facing, configIndex = 0, archetypeIndex = ARCHETYPE_INFANTRY) {
    if (this.count >= this.capacity) {
      return -1;
    }
    const i = this.count++;
    const c = this.configs[configIndex] || DEFAULT_CONFIG;
    this.x[i] = x;
    this.y[i] = y;
    this.vx[i] = 0;
    this.vy[i] = 0;
    const f = facing !== undefined ? facing : team === TEAM_RED ? 0 : Math.PI;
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
    this.companyId[i] = -1;
    this.companySlot[i] = -1;
    return i;
  }

  removeAt(index) {
    if (index < 0 || index >= this.count) {
      return;
    }
    const last = this.count - 1;
    if (index !== last) {
      this.copySoldier(last, index);
    }
    this.count = last;
  }

  copySoldier(src, dst) {
    this.x[dst] = this.x[src];
    this.y[dst] = this.y[src];
    this.vx[dst] = this.vx[src];
    this.vy[dst] = this.vy[src];
    this.facing[dst] = this.facing[src];
    this.desiredFacing[dst] = this.desiredFacing[src];
    this.moveX[dst] = this.moveX[src];
    this.moveY[dst] = this.moveY[src];
    this.team[dst] = this.team[src];
    this.alive[dst] = this.alive[src];
    this.hp[dst] = this.hp[src];
    this.stamina[dst] = this.stamina[src];
    this.reactionTimer[dst] = this.reactionTimer[src];
    this.targetId[dst] = this.targetId[src];
    this.targetCommit[dst] = this.targetCommit[src];
    this.actionId[dst] = this.actionId[src];
    this.actionPhase[dst] = this.actionPhase[src];
    this.actionTimer[dst] = this.actionTimer[src];
    this.actionTargetId[dst] = this.actionTargetId[src];
    this.actionDirX[dst] = this.actionDirX[src];
    this.actionDirY[dst] = this.actionDirY[src];
    this.actionDidHit[dst] = this.actionDidHit[src];
    this.hitFlash[dst] = this.hitFlash[src];
    this.morale[dst] = this.morale[src];
    this.nearbyDeathsThisTick[dst] = this.nearbyDeathsThisTick[src];
    this.archetype[dst] = this.archetype[src];
    this.formationId[dst] = this.formationId[src];
    this.formationSlot[dst] = this.formationSlot[src];
    this.companyId[dst] = this.companyId[src];
    this.companySlot[dst] = this.companySlot[src];
    this.cfg[dst] = this.cfg[src];
  }

  clearAll() {
    this.count = 0;
    this.time = 0;
    this.tick = 0;
    this.winner = null;
    this.killsRed = 0;
    this.killsBlue = 0;
    this.phase = PHASE_DEPLOYMENT;
    this._deploymentSnapshot = null;
    this.redFormationCount = 0;
    this.blueFormationCount = 0;
    this.redCompanyCount = 0;
    this.blueCompanyCount = 0;
    // formationLeader is a combined array for both teams
    for (let i = 0; i < this.formationLeader.length; i++) {
      this.formationLeader[i] = -1;
    }
    for (let i = 0; i < this.redCompanyLeader.length; i++) {
      this.redCompanyLeader[i] = -1;
    }
    for (let i = 0; i < this.blueCompanyLeader.length; i++) {
      this.blueCompanyLeader[i] = -1;
    }
    for (let i = 0; i < this.redCompanyIntellect.length; i++) {
      this.redCompanyIntellect[i] = 0;
    }
    for (let i = 0; i < this.blueCompanyIntellect.length; i++) {
      this.blueCompanyIntellect[i] = 0;
    }
  }

  snapshotDeployment() {
    const n = this.count;
    const snap = {
      count: n,
      x: this.x.slice(0, n),
      y: this.y.slice(0, n),
      facing: this.facing.slice(0, n),
      team: this.team.slice(0, n),
      cfg: this.cfg.slice(0, n),
      archetype: this.archetype.slice(0, n),
    };
    this._deploymentSnapshot = snap;
  }

  restoreDeployment() {
    const snap = this._deploymentSnapshot;
    if (!snap) {
      return false;
    }
    this.count = 0;
    this.time = 0;
    this.tick = 0;
    this.winner = null;
    this.killsRed = 0;
    this.killsBlue = 0;
    this.phase = PHASE_DEPLOYMENT;
    for (let i = 0; i < snap.count; i++) {
      this.addSoldier(
        snap.x[i],
        snap.y[i],
        snap.team[i],
        snap.facing[i],
        snap.cfg[i],
        snap.archetype[i]
      );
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
   * Assign companies and leaders at battle start.
   * Called once when battle starts (from Simulation.startBattle).
   * Creates companies of ~100 soldiers per team, front-most soldiers become leaders.
   */
  assignCompanies() {
    for (const team of [TEAM_RED, TEAM_BLUE]) {
      const ids = [];
      for (let i = 0; i < this.count; i++) {
        if (this.alive[i] && this.team[i] === team && this.companyId[i] < 0) {
          ids.push(i);
        }
      }
      // Sort by distance to enemy centroid (front-most first)
      const enemyTeam = team === TEAM_RED ? TEAM_BLUE : TEAM_RED;
      let enemyCx = 0,
        enemyCy = 0,
        enemyCount = 0;
      for (let i = 0; i < this.count; i++) {
        if (this.alive[i] && this.team[i] === enemyTeam) {
          enemyCx += this.x[i];
          enemyCy += this.y[i];
          enemyCount++;
        }
      }
      if (enemyCount > 0) {
        enemyCx /= enemyCount;
        enemyCy /= enemyCount;
      } else {
        enemyCx = team === TEAM_RED ? 100 : -100;
        enemyCy = 0;
      }

      // Sort by distance to enemy centroid (closest first = front-most)
      const sortedIds = ids.slice().sort((a, b) => {
        const da = (this.x[a] - enemyCx) ** 2 + (this.y[a] - enemyCy) ** 2;
        const db = (this.x[b] - enemyCx) ** 2 + (this.y[b] - enemyCy) ** 2;
        return da - db;
      });

      const leaderArr = team === TEAM_RED ? this.redCompanyLeader : this.blueCompanyLeader;
      const intellectArr = team === TEAM_RED ? this.redCompanyIntellect : this.blueCompanyIntellect;
      const countRef = team === TEAM_RED ? 'redCompanyCount' : 'blueCompanyCount';
      let fid = 0;

      for (let i = 0; i < sortedIds.length; i += COMPANY_SIZE) {
        const squad = sortedIds.slice(i, i + COMPANY_SIZE);
        if (squad.length < 20) {
          break;
        } // Minimum viable company

        squad.forEach((id, si) => {
          this.companyId[id] = fid;
          this.companySlot[id] = si;
        });

        const leader = squad[0]; // Front-most = leader
        leaderArr[fid] = leader;

        // Random intellect per company (0-255)
        intellectArr[fid] = Math.floor(Math.random() * 256);

        fid++;
      }
      this[countRef] = fid;
    }
  }

  stats() {
    let redAlive = 0,
      blueAlive = 0,
      redTotal = 0,
      blueTotal = 0;
    for (let i = 0; i < this.count; i++) {
      const isRed = this.team[i] === TEAM_RED;
      if (isRed) {
        redTotal++;
      } else {
        blueTotal++;
      }
      if (this.alive[i]) {
        if (isRed) {
          redAlive++;
        } else {
          blueAlive++;
        }
      }
    }
    return {
      redAlive,
      blueAlive,
      redTotal,
      blueTotal,
      redKills: this.killsRed,
      blueKills: this.killsBlue,
      time: this.time,
      winner: this.winner,
      phase: this.phase,
    };
  }
}
