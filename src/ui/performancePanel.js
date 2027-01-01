/**
 * Performance Panel - FPS/sim stats display.
 *
 * @module ui/performancePanel
 */

/**
 * Update the performance panel only when its displayed values change.
 *
 * @param {HTMLElement} perfEl
 * @param {WorldState} world
 * @param {Simulation} sim
 * @param {Object} perf
 */
export function updatePerformancePanel(perfEl, world, sim, perf) {
  const stats = world.stats();
  const markup = `
    FPS: <strong>${fmt(perf.fps || 0, 1)}</strong> | Frame: ${fmt(perf.frameMs || 0, 2)}ms<br>
    Sim: ${fmt(perf.avgSimMs || 0, 2)}ms/frame | Steps: ${perf.steps || 0}<br>
    Soldiers: ${world.count} total | ${stats.redAlive + stats.blueAlive} alive
  `;

  if (perfEl.innerHTML !== markup) {
    perfEl.innerHTML = markup;
  }
}

/**
 * Format number with fixed decimal places.
 * @param {number} n
 * @param {number} d
 * @returns {string}
 */
function fmt(n, d = 1) {
  return Number(n).toFixed(d);
}
