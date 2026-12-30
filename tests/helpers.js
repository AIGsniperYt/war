import { WorldState } from '../src/sim/state.js';
import { Simulation } from '../src/sim/sim.js';
import { TEAM_RED, TEAM_BLUE } from '../src/sim/constants.js';

/**
 * Creates a test world with a simple scenario
 * @param {Object} options
 * @param {number} options.redCount
 * @param {number} options.blueCount
 * @param {number} options.spacing
 * @returns {WorldState}
 */
export function createTestWorld(options = {}) {
  const { redCount = 5, blueCount = 5, spacing = 14 } = options;
  const world = new WorldState();

  for (let i = 0; i < redCount; i++) {
    world.addSoldier(-50 + (i % 5) * spacing, Math.floor(i / 5) * spacing, TEAM_RED, 0, 0);
  }
  for (let i = 0; i < blueCount; i++) {
    world.addSoldier(50 - (i % 5) * spacing, Math.floor(i / 5) * spacing, TEAM_BLUE, Math.PI, 0);
  }

  return world;
}

/**
 * Runs simulation for a number of ticks
 * @param {WorldState} world
 * @param {number} ticks
 * @param {number} dt
 * @returns {Simulation}
 */
export function runTicks(world, ticks, dt = 1 / 60) {
  const sim = new Simulation(world);
  sim.startBattle();
  for (let i = 0; i < ticks; i++) {
    sim.step(dt);
  }
  return sim;
}

/**
 * Runs simulation steps with a fixed timestep
 * @param {Simulation} sim
 * @param {number} steps
 * @param {number} dt
 */
export function stepSimulation(sim, steps, dt = 1 / 60) {
  for (let i = 0; i < steps; i++) {
    sim.step(dt);
  }
}

/**
 * Asserts all position/velocity values are finite
 * @param {WorldState} world
 */
export function assertFinite(world) {
  for (let i = 0; i < world.count; i++) {
    if (!Number.isFinite(world.x[i])) {
      throw new Error(`x[${i}] is not finite: ${world.x[i]}`);
    }
    if (!Number.isFinite(world.y[i])) {
      throw new Error(`y[${i}] is not finite: ${world.y[i]}`);
    }
    if (!Number.isFinite(world.vx[i])) {
      throw new Error(`vx[${i}] is not finite: ${world.vx[i]}`);
    }
    if (!Number.isFinite(world.vy[i])) {
      throw new Error(`vy[${i}] is not finite: ${world.vy[i]}`);
    }
    if (!Number.isFinite(world.facing[i])) {
      throw new Error(`facing[${i}] is not finite: ${world.facing[i]}`);
    }
  }
}

/**
 * Asserts two worlds have identical state (for determinism testing)
 * @param {WorldState} world1
 * @param {WorldState} world2
 */
export function assertDeterministic(world1, world2) {
  if (world1.count !== world2.count) {
    throw new Error(`Count mismatch: ${world1.count} vs ${world2.count}`);
  }

  for (let i = 0; i < world1.count; i++) {
    const fields = ['x', 'y', 'vx', 'vy', 'facing', 'hp', 'stamina', 'team', 'alive'];
    for (const field of fields) {
      if (world1[field][i] !== world2[field][i]) {
        throw new Error(
          `Field ${field}[${i}] mismatch: ${world1[field][i]} vs ${world2[field][i]}`
        );
      }
    }
  }
}

/**
 * Creates a snapshot of world state for comparison
 * @param {WorldState} world
 * @returns {Object}
 */
export function snapshot(world) {
  const result = [];
  for (let i = 0; i < world.count; i++) {
    result.push({
      i,
      alive: world.alive[i],
      hp: world.hp[i],
      x: +world.x[i].toFixed(4),
      y: +world.y[i].toFixed(4),
      vx: +world.vx[i].toFixed(4),
      vy: +world.vy[i].toFixed(4),
      target: world.targetId[i],
      action: world.actionId[i],
      phase: world.actionPhase[i],
    });
  }
  return result;
}

/**
 * Asserts two snapshots are deeply equal
 * @param {Array} snap1
 * @param {Array} snap2
 */
export function assertSnapshotEqual(snap1, snap2) {
  if (snap1.length !== snap2.length) {
    throw new Error(`Snapshot length mismatch: ${snap1.length} vs ${snap2.length}`);
  }
  for (let i = 0; i < snap1.length; i++) {
    const a = snap1[i];
    const b = snap2[i];
    for (const key of Object.keys(a)) {
      if (a[key] !== b[key]) {
        throw new Error(`Snapshot[${i}].${key} mismatch: ${a[key]} vs ${b[key]}`);
      }
    }
  }
}

/**
 * Creates a dense crowd for stress testing
 * @param {WorldState} world
 * @param {number} count
 * @param {number} team
 */
export function createDenseCrowd(world, count, team) {
  for (let i = 0; i < count; i++) {
    world.addSoldier(0, 0, team, 0, 0);
  }
}

/**
 * Moves a percentage of soldiers randomly
 * @param {WorldState} world
 * @param {number} fraction
 * @returns {number[]} indices of moved soldiers
 */
export function moveRandomSoldiers(world, fraction) {
  const moved = [];
  const count = Math.floor(world.count * fraction);
  for (let i = 0; i < count; i++) {
    const idx = Math.floor(Math.random() * world.count);
    world.x[idx] += (Math.random() - 0.5) * 10;
    world.y[idx] += (Math.random() - 0.5) * 10;
    moved.push(idx);
  }
  return moved;
}
