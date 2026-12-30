/**
 * Performance Panel - FPS/sim stats display.
 *
 * @module ui/performancePanel
 */

/**
 * Update the performance panel with current metrics.
 *
 * @param {HTMLElement} perfEl - Performance panel element
 * @param {WorldState} world - World state
 * @param {Simulation} sim - Simulation instance
 * @param {Object} perf - Performance metrics
 */
export function updatePerformancePanel(perfEl, world, sim, perf) {
  const s = world.stats();
  const markup = `
    FPS: <strong>${fmt(perf.fps || 0, 1)}</strong> | Frame: ${fmt(perf.frameMs || 0, 2)}ms<br>
    Sim: ${fmt(perf.avgSimMs || 0, 2)}ms/frame | Steps: ${perf.steps || 0}<br>
    Soldiers: ${world.count} total | ${s.redAlive + s.blueAlive} alive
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
