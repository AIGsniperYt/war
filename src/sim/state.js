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
 * - Typed arrays: Uint8Array (team, alive, actionPhase, intellect)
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
  COMPANY_COMMAND_NONE,
} from './constants.js';
import { DEFAULT_CONFIG } from './actions.js';

/**
 * Derive a reproducible 8-bit intellect rating from team-local company identity
 * and stable member slot. Mirrored companies therefore assign the same value
 * to corresponding roles without consuming simulation randomness.
 *
 * @param {number} companyId
 * @param {number} companySlot
 * @returns {number} Integer in the inclusive range 0-255.
 */
function deterministicIntellect(companyId, companySlot) {
  let hash = Math.imul(companyId + 1, 0x9e3779b1);
  hash ^= Math.imul(companySlot + 1, 0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 16), 0x7feb352d);
  hash = Math.imul(hash ^ (hash >>> 15), 0x846ca68b);
  hash ^= hash >>> 16;
  return hash & 0xff;
}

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

    // Company membership is team-local; leader arrays scale with WorldState capacity.
    this.maxCompaniesPerTeam = Math.ceil(capacity / COMPANY_SIZE);
    this.companyId = new Int16Array(capacity);
    fillArray(this.companyId, -1);
    this.companySlot = new Int16Array(capacity);
    fillArray(this.companySlot, -1);
    // Intellect belongs to each soldier. A company's active rating is read from
    // its designated leader in later command-AI stages; no duplicate company stat.
    this.intellect = new Uint8Array(capacity);
    this.redCompanyLeader = new Int32Array(this.maxCompaniesPerTeam);
    this.blueCompanyLeader = new Int32Array(this.maxCompaniesPerTeam);
    fillArray(this.redCompanyLeader, -1);
    fillArray(this.blueCompanyLeader, -1);

    // Command state is team-local and indexed by company ID.
    this.redCompanyCommandIntent = new Uint8Array(this.maxCompaniesPerTeam);
    this.blueCompanyCommandIntent = new Uint8Array(this.maxCompaniesPerTeam);
    fillArray(this.redCompanyCommandIntent, COMPANY_COMMAND_NONE);
    fillArray(this.blueCompanyCommandIntent, COMPANY_COMMAND_NONE);
    this.redCompanyObjectiveX = new Float32Array(this.maxCompaniesPerTeam);
    this.blueCompanyObjectiveX = new Float32Array(this.maxCompaniesPerTeam);
    this.redCompanyObjectiveY = new Float32Array(this.maxCompaniesPerTeam);
    this.blueCompanyObjectiveY = new Float32Array(this.maxCompaniesPerTeam);
    // Stable perpendicular axis from the last Flank command decision.
    this.redCompanyFlankDirX = new Float32Array(this.maxCompaniesPerTeam);
    this.blueCompanyFlankDirX = new Float32Array(this.maxCompaniesPerTeam);
    this.redCompanyFlankDirY = new Float32Array(this.maxCompaniesPerTeam);
    this.blueCompanyFlankDirY = new Float32Array(this.maxCompaniesPerTeam);
    this.redCompanyCommandTimer = new Float32Array(this.maxCompaniesPerTeam);
    this.blueCompanyCommandTimer = new Float32Array(this.maxCompaniesPerTeam);
    this.redCompanyCommandLeader = new Int32Array(this.maxCompaniesPerTeam);
    this.blueCompanyCommandLeader = new Int32Array(this.maxCompaniesPerTeam);
    fillArray(this.redCompanyCommandLeader, -1);
    fillArray(this.blueCompanyCommandLeader, -1);
    // Per-tick company leader stations behind each live vanguard cohort.
    this.redCompanyLeaderAnchorX = new Float32Array(this.maxCompaniesPerTeam);
    this.blueCompanyLeaderAnchorX = new Float32Array(this.maxCompaniesPerTeam);
    this.redCompanyLeaderAnchorY = new Float32Array(this.maxCompaniesPerTeam);
    this.blueCompanyLeaderAnchorY = new Float32Array(this.maxCompaniesPerTeam);
    this.redCompanyLeaderAnchorValid = new Uint8Array(this.maxCompaniesPerTeam);
    this.blueCompanyLeaderAnchorValid = new Uint8Array(this.maxCompaniesPerTeam);
    // Hot-path cache: only the current commander has a valid station entry.
    this.companyLeaderStationX = new Float32Array(capacity);
    this.companyLeaderStationY = new Float32Array(capacity);
    this.companyLeaderStationValid = new Uint8Array(capacity);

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
    this.intellect[i] = 0;
    return i;
  }

  /**
   * Remove a soldier from the deployment with swap-remove.
   *
   * Soldier references are array indices, so structural removal is only safe
   * during deployment. Battle-time deaths mark soldiers dead without moving
   * their slots. After a deployment edit, derived group/leader and target
   * references are invalidated and rebuilt at the next battle start.
   *
   * @param {number} index
   * @returns {boolean} True when a soldier was removed.
   */
  removeAt(index) {
    if (
      this.phase !== PHASE_DEPLOYMENT ||
      !Number.isInteger(index) ||
      index < 0 ||
      index >= this.count
    ) {
      return false;
    }

    const last = this.count - 1;
    if (index !== last) {
      this.copySoldier(last, index);
    }
    this.count = last;

    this.clearCompanyAssignments();
    this.clearFormationAssignments();
    this.targetId.fill(-1, 0, this.count);
    this.actionTargetId.fill(-1, 0, this.count);
    return true;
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
    this.intellect[dst] = this.intellect[src];
    this.cfg[dst] = this.cfg[src];
  }

  /**
   * Clear battle-local influence data before a new battle or deployment reset.
   * Strategic and threat values must never leak between battles.
   */
  clearInfluenceGrids() {
    this.redStrategicGrid.fill(0);
    this.blueStrategicGrid.fill(0);
    this.redThreatGrid.fill(0);
    this.blueThreatGrid.fill(0);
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
    this.clearInfluenceGrids();
    this.clearCompanyAssignments();
    this.clearFormationAssignments();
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
    this.clearInfluenceGrids();
    this.clearCompanyAssignments();
    this.clearFormationAssignments();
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
   * Clear all battle-local company membership, leadership, and intellect data.
   * Deployment snapshots intentionally omit these values; the next battle
   * rebuilds them from the restored soldier deployment.
   */
  clearCompanyAssignments() {
    this.companyId.fill(-1);
    this.companySlot.fill(-1);
    this.intellect.fill(0);
    this.redCompanyLeader.fill(-1);
    this.blueCompanyLeader.fill(-1);
    this.redCompanyCommandIntent.fill(COMPANY_COMMAND_NONE);
    this.blueCompanyCommandIntent.fill(COMPANY_COMMAND_NONE);
    this.redCompanyObjectiveX.fill(0);
    this.blueCompanyObjectiveX.fill(0);
    this.redCompanyObjectiveY.fill(0);
    this.blueCompanyObjectiveY.fill(0);
    this.redCompanyFlankDirX.fill(0);
    this.blueCompanyFlankDirX.fill(0);
    this.redCompanyFlankDirY.fill(0);
    this.blueCompanyFlankDirY.fill(0);
    this.redCompanyCommandTimer.fill(0);
    this.blueCompanyCommandTimer.fill(0);
    this.redCompanyCommandLeader.fill(-1);
    this.blueCompanyCommandLeader.fill(-1);
    this.redCompanyLeaderAnchorX.fill(0);
    this.blueCompanyLeaderAnchorX.fill(0);
    this.redCompanyLeaderAnchorY.fill(0);
    this.blueCompanyLeaderAnchorY.fill(0);
    this.redCompanyLeaderAnchorValid.fill(0);
    this.blueCompanyLeaderAnchorValid.fill(0);
    this.companyLeaderStationX.fill(0);
    this.companyLeaderStationY.fill(0);
    this.companyLeaderStationValid.fill(0);
    this.redCompanyCount = 0;
    this.blueCompanyCount = 0;
  }

  /**
   * Clear all battle-local formation membership and leader references.
   * Formation IDs are rebuilt from the restored deployment at battle start.
   */
  clearFormationAssignments() {
    this.formationId.fill(-1);
    this.formationSlot.fill(-1);
    this.formationLeader.fill(-1);
    this.redFormationCount = 0;
    this.blueFormationCount = 0;
  }

  /**
   * Deterministically assign every living soldier to a team-local company of
   * at most COMPANY_SIZE members and select one leading-edge member per company.
   *
   * Membership order is stable for an identical deployment: members are
   * ordered by squared distance to the opposing team's centroid, then by
   * soldier index. If the opposing team is empty, the team's default forward
   * direction (red +X, blue -X) provides a deterministic fallback.
   *
   * The leader is the member with the greatest projection from the company
   * centroid toward the opposing centroid. Equal projections use the lower
   * soldier index as a stable tie-breaker.
   *
   * Intellect is stored per soldier and generated without random values. Later
   * command-AI code should read the designated leader's intellect directly.
   * This method is called once during battle startup; membership is not
   * reshuffled as soldiers are lost during the battle.
   */
  assignCompanies() {
    this.clearCompanyAssignments();

    for (const team of [TEAM_RED, TEAM_BLUE]) {
      const enemyTeam = team === TEAM_RED ? TEAM_BLUE : TEAM_RED;
      const forwardX = team === TEAM_RED ? 1 : -1;
      const ids = [];
      let enemyCx = 0;
      let enemyCy = 0;
      let enemyCount = 0;

      for (let i = 0; i < this.count; i++) {
        if (!this.alive[i]) continue;

        if (this.team[i] === team) {
          ids.push(i);
        } else if (this.team[i] === enemyTeam) {
          enemyCx += this.x[i];
          enemyCy += this.y[i];
          enemyCount++;
        }
      }

      if (ids.length === 0) continue;

      const hasEnemyCentroid = enemyCount > 0;
      if (hasEnemyCentroid) {
        enemyCx /= enemyCount;
        enemyCy /= enemyCount;
      }

      // Front-most members form the first companies. Soldier index is an
      // explicit tie-breaker so equal-distance deployments remain reproducible.
      ids.sort((a, b) => {
        if (hasEnemyCentroid) {
          const dxA = this.x[a] - enemyCx;
          const dyA = this.y[a] - enemyCy;
          const dxB = this.x[b] - enemyCx;
          const dyB = this.y[b] - enemyCy;
          const distanceDifference = dxA * dxA + dyA * dyA - (dxB * dxB + dyB * dyB);
          if (distanceDifference !== 0) return distanceDifference;
        } else {
          const projectionDifference = this.x[b] * forwardX - this.x[a] * forwardX;
          if (projectionDifference !== 0) return projectionDifference;
        }
        return a - b;
      });

      const leaderArray = team === TEAM_RED ? this.redCompanyLeader : this.blueCompanyLeader;
      const countField = team === TEAM_RED ? 'redCompanyCount' : 'blueCompanyCount';
      let companyCount = 0;

      for (let start = 0; start < ids.length; start += COMPANY_SIZE) {
        const members = ids.slice(start, start + COMPANY_SIZE);
        if (companyCount >= leaderArray.length) {
          throw new RangeError(`Company capacity exceeded for team ${team}`);
        }

        let companyCx = 0;
        let companyCy = 0;
        for (let slot = 0; slot < members.length; slot++) {
          const soldierId = members[slot];
          this.companyId[soldierId] = companyCount;
          this.companySlot[soldierId] = slot;
          this.intellect[soldierId] = deterministicIntellect(companyCount, slot);
          companyCx += this.x[soldierId];
          companyCy += this.y[soldierId];
        }
        companyCx /= members.length;
        companyCy /= members.length;

        // Point from this company's centroid toward the enemy centroid. If
        // the centroids coincide (or no enemy exists), use the team's forward
        // direction rather than an undefined/zero direction.
        let directionX = hasEnemyCentroid ? enemyCx - companyCx : forwardX;
        let directionY = hasEnemyCentroid ? enemyCy - companyCy : 0;
        let directionLength = Math.hypot(directionX, directionY);
        if (!(directionLength > Number.EPSILON)) {
          directionX = forwardX;
          directionY = 0;
          directionLength = 1;
        }
        directionX /= directionLength;
        directionY /= directionLength;

        let leaderId = members[0];
        let leadingProjection = -Infinity;
        for (const soldierId of members) {
          const projection =
            (this.x[soldierId] - companyCx) * directionX +
            (this.y[soldierId] - companyCy) * directionY;
          if (
            projection > leadingProjection ||
            (projection === leadingProjection && soldierId < leaderId)
          ) {
            leadingProjection = projection;
            leaderId = soldierId;
          }
        }

        leaderArray[companyCount] = leaderId;
        companyCount++;
      }

      this[countField] = companyCount;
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
