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
import { updateAI } from './ai.js';
import { updateCombat } from './combat.js';
import { updatePhysics } from './physics.js';

export class Simulation {
  constructor(state) {
    this.state = state;
    this.spatial = new SpatialHash();
    this.accumulator = 0;
    this.paused = false;
    this.lastSteps = 0;
    this.discardedTime = 0;
  }

  togglePause() {
    if (this.state.phase !== PHASE_RUNNING) return false;
    this.paused = !this.paused;
    return this.paused;
  }

  setPaused(v) {
    this.paused = !!v;
  }

  startBattle() {
    const s = this.state;
    if (s.phase === PHASE_RUNNING) return;
    if (s.phase === PHASE_ENDED) this.resetToDeployment();
    // snapshot deployment for reset
    s.snapshotDeployment();
    s.phase = PHASE_RUNNING;
    s.time = 0;
    s.tick = 0;
    s.winner = null;
    s.killsRed = 0;
    s.killsBlue = 0;
    this.accumulator = 0;
    this.paused = false;
    // reset dynamic state for soldiers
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
      s.reactionTimer[i] = ((i * 0.6180339887498949) % 1) * cfg.reactionInterval;
      s.desiredFacing[i] = s.facing[i];
    }
  }

  resetToDeployment() {
    this.state.restoreDeployment();
    this.accumulator = 0;
    this.paused = false;
  }

  clearAll() {
    this.state.clearAll();
    this.accumulator = 0;
    this.paused = false;
  }

  step(dt) {
    const s = this.state;
    if (s.phase !== PHASE_RUNNING) return;
    s.time += dt;
    s.tick++;

    this.spatial.rebuild(s);
    updateAI(s, this.spatial, dt);
    updateCombat(s, this.spatial, dt);
    updatePhysics(s, this.spatial, dt);
    this.decayStrategicGrids(dt);
    this.decayThreatGrids(dt);
    this.updateMorale(dt);
    for (let i = 0; i < s.count; i++) {
      if (s.hitFlash[i] > 0) s.hitFlash[i] = Math.max(0, s.hitFlash[i] - dt * 5);
    }
    this.checkWinner();
  }

  checkWinner() {
    const s = this.state;
    if (s.phase !== PHASE_RUNNING) return;
    let red = 0,
      blue = 0;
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
  }

  decayStrategicGrids(dt) {
    const s = this.state;
    const decay = 1 - Math.pow(1 - STRATEGIC_DECAY_PER_SEC, dt);
    const redGrid = s.redStrategicGrid;
    const blueGrid = s.blueStrategicGrid;
    for (let i = 0; i < redGrid.length; i++) {
      redGrid[i] *= (1 - decay);
      blueGrid[i] *= (1 - decay);
    }
    // Capture points: add value for soldiers on capture points (center of map for now)
    const captureValue = STRATEGIC_CAPTURE_PER_SEC * dt;
    const captureRadius = STRATEGIC_CELL_SIZE * 2;
    const captureRadiusSq = captureRadius * captureRadius;
    for (let i = 0; i < s.count; i++) {
      if (!s.alive[i]) continue;
      const dx = s.x[i];
      const dy = s.y[i];
      if (dx * dx + dy * dy <= captureRadiusSq) {
        const gx = Math.floor(dx / STRATEGIC_CELL_SIZE) + Math.floor(s.strategicGridWidth / 2);
        const gy = Math.floor(dy / STRATEGIC_CELL_SIZE) + Math.floor(s.strategicGridHeight / 2);
        if (gx >= 0 && gx < s.strategicGridWidth && gy >= 0 && gy < s.strategicGridHeight) {
          const idx = gy * s.strategicGridWidth + gx;
          if (s.team[i] === 0) s.redStrategicGrid[idx] += STRATEGIC_CAPTURE_PER_SEC * dt;
          else s.blueStrategicGrid[idx] += STRATEGIC_CAPTURE_PER_SEC * dt;
        }
      }
    }
    // Casualty value is added in combat.js when soldiers die
  }

  decayThreatGrids(dt) {
    const s = this.state;
    const decay = 1 - Math.pow(1 - THREAT_DECAY_PER_SEC, dt);
    const redGrid = s.redThreatGrid;
    const blueGrid = s.blueThreatGrid;
    for (let i = 0; i < redGrid.length; i++) {
      redGrid[i] *= (1 - decay);
      blueGrid[i] *= (1 - decay);
    }
  }

  updateMorale(dt) {
    const s = this.state;
    const penaltyPerDeath = MORALE_CASUALTY_RATE_PER_SEC * dt;
    const recovery = MORALE_RECOVERY_RATE_PER_SEC * dt;
    for (let i = 0; i < s.count; i++) {
      if (!s.alive[i]) continue;
      const deaths = s.nearbyDeathsThisTick[i];
      s.morale[i] = Math.max(MORALE_MIN, s.morale[i] - deaths * penaltyPerDeath);
      if (deaths === 0) s.morale[i] = Math.min(MORALE_BASE, s.morale[i] + recovery);
      s.nearbyDeathsThisTick[i] = 0; // reset once per tick
    }
  }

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
      if (this.state.phase === PHASE_ENDED) break;
    }
    if (steps === MAX_STEPS_PER_FRAME && this.accumulator > 0) {
      this.discardedTime += this.accumulator;
      this.accumulator = 0; // avoid spiral
    }
    this.lastSteps = steps;
    return steps;
  }
}
