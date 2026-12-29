/**
 * @typedef {Object} PerfMetrics
 * @property {number} fps
 * @property {number} frameMs
 * @property {number} avgSimMs
 * @property {number} steps
 */

/**
 * @typedef {Object} WorldState
 * @property {Function} stats
 */

/**
 * @typedef {Object} Simulation
 * @property {boolean} paused
 */

/**
 * Updates the performance panel
 * @param {HTMLElement} perfEl
 * @param {WorldState} world
 * @param {Simulation} sim
 * @param {PerfMetrics} perf
 */
export function updatePerformancePanel(perfEl, world, sim, perf) {
  const s = world.stats();
  const paused = !!sim.paused;
  perfEl.innerHTML = `
    FPS: <strong>${fmt(perf.fps || 0, 1)}</strong> | Frame: ${fmt(perf.frameMs || 0, 2)}ms<br>
    Sim: ${fmt(perf.avgSimMs || 0, 2)}ms/frame | Steps: ${perf.steps || 0}<br>
    Soldiers: ${world.count} total | ${s.redAlive + s.blueAlive} alive
  `;
}

/**
 * @param {number} n
 * @param {number} d
 * @returns {string}
 */
function fmt(n, d = 1) {
  return Number(n).toFixed(d);
}
