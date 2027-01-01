/**
 * @typedef {Object} WorldState
 * @property {string} phase
 * @property {number} count
 * @property {Float32Array} x
 * @property {Float32Array} y
 * @property {Uint8Array} alive
 * @property {Function} addSoldier
 * @property {Function} removeAt
 */

/**
 * @typedef {Object} Simulation
 * @property {Function} clearAll
 * @property {Function} startBattle
 */

/**
 * @typedef {Object} Camera
 * @property {number} x
 * @property {number} y
 * @property {number} zoom
 */

const PHASE_DEPLOYMENT = 'deployment';
const TEAM_RED = 0;

/**
 * @param {WorldState} world
 * @param {number} countPerSide
 * @param {number} cols
 * @param {number} spacing
 * @param {number} gap
 */
export function makeFrontline(world, countPerSide, cols, spacing, gap) {
  const rows = Math.ceil(countPerSide / cols);
  const halfY = (cols - 1) * spacing * 0.5;
  for (let i = 0; i < countPerSide; i++) {
    const r = Math.floor(i / cols);
    const c = i % cols;
    const y = c * spacing - halfY;
    const redX = -gap / 2 - r * spacing;
    const blueX = gap / 2 + r * spacing;
    world.addSoldier(redX, y, 0, 0, 0);
    world.addSoldier(blueX, y, 1, Math.PI, 0);
  }
}

/**
 * @param {string} name
 * @param {WorldState} world
 * @param {Simulation} sim
 * @param {Camera} camera
 */
export function loadPreset(name, world, sim, camera) {
  sim.clearAll();
  camera.x = 0;
  camera.y = 0;

  if (name === 'frontline-500') {
    makeFrontline(world, 500, 50, 14, 220);
    camera.zoom = 0.55;
  } else if (name === 'frontline-200') {
    makeFrontline(world, 200, 40, 14, 180);
    camera.zoom = 0.75;
  } else if (name === 'skirmish-100') {
    makeFrontline(world, 100, 25, 14, 140);
    camera.zoom = 0.9;
  } else {
    makeFrontline(world, 200, 40, 14, 180);
    camera.zoom = 0.75;
  }
}

/**
 * @param {WorldState} world
 * @param {{team:number,brush:number,mode:string,archetype:number}} uiState
 * @param {number} wx
 * @param {number} wy
 */
export function placeBrush(world, uiState, wx, wy) {
  if (world.phase !== PHASE_DEPLOYMENT) {
    return;
  }
  if (uiState.mode !== 'place') {
    return;
  }

  const n = Math.sqrt(uiState.brush);
  const spacing = 16;
  const offset = (n - 1) * spacing * 0.5;
  const facing = uiState.team === TEAM_RED ? 0 : Math.PI;
  const archetype = Number.isInteger(uiState.archetype) ? uiState.archetype : 0;
  for (let gy = 0; gy < n; gy++) {
    for (let gx = 0; gx < n; gx++) {
      const x = wx + gx * spacing - offset;
      const y = wy + gy * spacing - offset;
      world.addSoldier(x, y, uiState.team, facing, 0, archetype);
    }
  }
}

/**
 * @param {WorldState} world
 * @param {number} wx
 * @param {number} wy
 * @returns {number}
 */
export function removeAt(world, wx, wy) {
  if (world.phase !== PHASE_DEPLOYMENT) {
    return -1;
  }

  const radius = 18;
  const r2 = radius * radius;
  let best = -1;
  let bestD2 = r2;
  for (let i = 0; i < world.count; i++) {
    const dx = world.x[i] - wx;
    const dy = world.y[i] - wy;
    const d2 = dx * dx + dy * dy;
    if (d2 <= bestD2) {
      bestD2 = d2;
      best = i;
    }
  }
  if (best >= 0) {
    world.removeAt(best);
  }
  return best;
}

/**
 * @param {WorldState} world
 * @param {Camera} camera
 * @param {number} wx
 * @param {number} wy
 * @returns {number}
 */
export function findSoldier(world, camera, wx, wy) {
  const radius = 16 / camera.zoom + 8;
  let best = -1;
  let bestD2 = radius * radius;
  for (let i = 0; i < world.count; i++) {
    if (!world.alive[i]) {
      continue;
    }
    const dx = world.x[i] - wx;
    const dy = world.y[i] - wy;
    const d2 = dx * dx + dy * dy;
    if (d2 <= bestD2) {
      bestD2 = d2;
      best = i;
    }
  }
  return best;
}
