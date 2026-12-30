/**
 * Physics Module - Movement integration, soft collision, and compression.
 *
 * RESPONSIBILITIES:
 * - Velocity integration: acceleration toward desired velocity
 * - Facing rotation: smooth rotation toward desired facing
 * - Soft separation: circular footprints with damped repulsion
 * - Compression resistance: normal-only resistance preserves tangential sliding
 * - Accumulated position corrections (reduces iteration-order dependence)
 * - Position integration with speed clamping
 *
 * ARCHITECTURE:
 * - updatePhysics() called once per fixed step per soldier
 * - SoA (Structure of Arrays) for cache-friendly access
 * - Scratch arrays reused per tick (avoid allocations)
 * - Deterministic: no RNG, exact-overlap separation uses deterministic pair hash
 *
 * COLLISION MODEL:
 * - Circular footprints (SOLDIER_RADIUS = 6)
 * - Soft separation: damped repulsion + compression resistance
 * - Normal-only resistance preserves tangential sliding
 * - Pairwise corrections accumulated, then applied (order independence)
 * - Correction clamping prevents explosion in dense piles
 *
 * SEPARATION PHASES:
 * 1. Overlap (d < diameter): repulsion + normal damping + compression resistance
 * 2. Near (diameter < d < diameter + softExtra): gentle nudge apart
 *
 * COMPRESSION RESISTANCE:
 * - Overlap ratio determines compression (0-1)
 * - Normal resistance: exponential decay of normal velocity component
 * - Preserves tangential velocity (allows sliding)
 *
 * @module sim/physics
 */
import {
  ACTION_PHASE_ACTIVE,
  ACTION_PHASE_WINDUP,
  SOLDIER_DIAMETER,
  SOLDIER_RADIUS,
} from './constants.js';
import { clamp, rotateTowards } from '../util/math.js';

// Scratch arrays for position corrections (reused per tick)
let _corrX = null;
let _corrY = null;
let _corrN = null;

/**
 * Ensure scratch arrays have sufficient capacity.
 *
 * @param {number} capacity - Required capacity
 */
function ensureScratch(capacity) {
  if (_corrX && _corrX.length >= capacity) {
    return;
  }
  _corrX = new Float32Array(capacity);
  _corrY = new Float32Array(capacity);
  _corrN = new Uint16Array(capacity);
}

/**
 * Main physics update - called once per fixed step per soldier.
 *
 * FLOW PER SOLDIER:
 * 1. Velocity integration toward desired move direction
 *    - Face toward desiredFacing (rotateTowards with turnSpeed limit)
 *    - Accelerate toward moveX/Y * speed (scaled by action phase)
 *    - Damping: exponential decay (different rates when moving vs idle)
 * 2. Soft separation/compression (using spatial hash)
 *    - Query neighbors within maxDist (diameter + softExtra)
 *    - For each pair (i < j to avoid double processing):
 *      a. Compute overlap/gap
 *      b. Overlap: repulsion + normal damping + compression resistance
 *      c. Near: gentle nudge
 *      c. Accumulate corrections in scratch arrays
 * 3. Apply accumulated corrections (order-independent)
 *    - Clamp total correction to prevent explosions
 * 4. Velocity clamping (max speed * 2.2)
 * 5. Position integration
 *
 * @param {WorldState} state
 * @param {SpatialHash} spatial
 * @param {number} dt - Fixed timestep
 */
export function updatePhysics(state, spatial, dt) {
  const count = state.count;
  ensureScratch(state.capacity);

  // 1. Velocity integration toward desired move direction
  for (let i = 0; i < count; i++) {
    if (!state.alive[i]) {
      continue;
    }
    const cfg = state.configOf(i);

    // Face toward desiredFacing (smooth rotation with turnSpeed limit)
    const maxTurn = cfg.turnSpeed * dt;
    state.facing[i] = rotateTowards(state.facing[i], state.desiredFacing[i], maxTurn);

    let mx = state.moveX[i];
    let my = state.moveY[i];
    const ml = Math.sqrt(mx * mx + my * my);
    if (ml > 1) {
      mx /= ml;
      my /= ml;
    }

    // Action phase reduces movement
    const phase = state.actionPhase[i];
    let moveScale = 1;
    if (phase === ACTION_PHASE_WINDUP) {
      moveScale = 0.25;
    } else if (phase === ACTION_PHASE_ACTIVE) {
      moveScale = 0.15;
    }

    const desiredVx = mx * cfg.speed * moveScale;
    const desiredVy = my * cfg.speed * moveScale;
    // Accelerate toward desired velocity (clamped by accel * dt)
    const ax = clamp(desiredVx - state.vx[i], -cfg.accel * dt, cfg.accel * dt);
    const ay = clamp(desiredVy - state.vy[i], -cfg.accel * dt, cfg.accel * dt);
    state.vx[i] += ax;
    state.vy[i] += ay;

    // Damping: different rates when moving vs idle
    if (ml < 0.01 && phase === 0) {
      const damp = Math.exp(-6 * dt);
      state.vx[i] *= damp;
      state.vy[i] *= damp;
    } else {
      const damp = Math.exp(-2.5 * dt);
      state.vx[i] *= damp;
      state.vy[i] *= damp;
    }
  }

  // 2. Soft separation/compression using spatial hash
  const neighbors = [];
  const sepDist = SOLDIER_DIAMETER;
  const softExtra = SOLDIER_RADIUS * 1.4;
  const maxDist = sepDist + softExtra;

  // Clear scratch arrays
  _corrX.fill(0, 0, count);
  _corrY.fill(0, 0, count);
  _corrN.fill(0, 0, count);

  for (let i = 0; i < count; i++) {
    if (!state.alive[i]) {
      continue;
    }
    neighbors.length = 0;
    spatial.queryRadius(state.x[i], state.y[i], maxDist, neighbors);
    for (let k = 0; k < neighbors.length; k++) {
      const j = neighbors[k];
      if (j <= i || !state.alive[j]) {
        continue;
      } // Process each pair once (i < j)
      let dx = state.x[j] - state.x[i];
      let dy = state.y[j] - state.y[i];
      let d2 = dx * dx + dy * dy;
      if (d2 > maxDist * maxDist) {
        continue;
      }
      if (d2 < 1e-6) {
        // Exact overlap: deterministic separation using pair hash
        const h = (((i + 1) * 73856093) ^ ((j + 1) * 19349663)) >>> 0;
        const a = (h / 4294967296) * Math.PI * 2;
        dx = Math.cos(a) * 0.1;
        dy = Math.sin(a) * 0.1;
        d2 = dx * dx + dy * dy;
      }
      const d = Math.sqrt(d2);
      const nx = dx / d;
      const ny = dy / d;
      const overlap = sepDist - d;

      if (overlap > 0) {
        // OVERLAP: Repulsion + compression resistance
        const compress = clamp(overlap / sepDist, 0, 1);
        // Non-linear push: stronger when less compressed
        const push = overlap * 0.35 * (0.35 + 0.65 * (1 - compress * 0.5));
        _corrX[i] -= nx * push;
        _corrY[i] -= ny * push;
        _corrN[i]++;
        _corrX[j] += nx * push;
        _corrY[j] += ny * push;
        _corrN[j]++;

        // Dampen relative velocity along normal only (preserve tangential sliding)
        const rvx = state.vx[j] - state.vx[i];
        const rvy = state.vy[j] - state.vy[i];
        const relNormal = rvx * nx + rvy * ny;
        if (relNormal < 0) {
          const impulse = -relNormal * 0.45;
          state.vx[i] -= nx * impulse;
          state.vy[i] -= ny * impulse;
          state.vx[j] += nx * impulse;
          state.vy[j] += ny * impulse;
        }
        // Extra normal resistance in dense crowd (applied along normal only)
        const resistance = 8 * compress + 2;
        const normalDrag = Math.exp(-resistance * dt);
        const viN = state.vx[i] * nx + state.vy[i] * ny;
        const vjN = state.vx[j] * nx + state.vy[j] * ny;
        state.vx[i] += nx * (viN * normalDrag - viN);
        state.vy[i] += ny * (viN * normalDrag - viN);
        state.vx[j] += nx * (vjN * normalDrag - vjN);
        state.vy[j] += ny * (vjN * normalDrag - vjN);
      } else {
        // NEAR (gap): gentle nudge apart
        const gap = d - sepDist;
        if (gap < softExtra) {
          const t = 1 - gap / softExtra;
          const nudge = t * 2.0 * dt;
          state.vx[i] -= nx * nudge;
          state.vy[i] -= ny * nudge;
          state.vx[j] += nx * nudge;
          state.vy[j] += ny * nudge;
        }
      }
    }
  }

  // 3. Apply accumulated position corrections (reduces iteration-order dependence)
  for (let i = 0; i < count; i++) {
    if (!state.alive[i]) {
      continue;
    }
    const n = _corrN[i];
    if (n > 0) {
      // Clamp total correction to avoid explosions in very dense piles
      const cx = _corrX[i];
      const cy = _corrY[i];
      const cl = Math.sqrt(cx * cx + cy * cy);
      const maxC = SOLDIER_RADIUS * 1.5;
      if (cl > maxC) {
        const s = maxC / cl;
        state.x[i] += cx * s;
        state.y[i] += cy * s;
      } else {
        state.x[i] += cx;
        state.y[i] += cy;
      }
    }
  }

  // 4. Velocity clamping and position integration
  for (let i = 0; i < count; i++) {
    if (!state.alive[i]) {
      continue;
    }
    const sp = Math.sqrt(state.vx[i] * state.vx[i] + state.vy[i] * state.vy[i]);
    const maxSp = state.configOf(i).speed * 2.2;
    if (sp > maxSp) {
      const s = maxSp / sp;
      state.vx[i] *= s;
      state.vy[i] *= s;
    }
    state.x[i] += state.vx[i] * dt;
    state.y[i] += state.vy[i] * dt;
  }
}
