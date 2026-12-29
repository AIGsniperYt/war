import { COMMIT_HASH } from './version.js';

/**
 * @typedef {Object} WorldState
 * @property {string} phase
 * @property {number} time
 * @property {number} count
 * @property {Function} stats
 */

/**
 * @typedef {Object} Simulation
 * @property {boolean} paused
 * @property {number} lastSteps
 * @property {number} discardedTime
 */

/**
 * @typedef {Object} PerfMetrics
 * @property {number} fps
 * @property {number} frameMs
 * @property {number} simMs
 * @property {number} steps
 * @property {number} accum
 * @property {number} frames
 * @property {number} lastReport
 * @property {number} avgSimMs
 */

/**
 * @typedef {Object} BenchmarkData
 * @property {string} commit
 * @property {string} scenario
 * @property {string} phase
 * @property {number} time
 * @property {{total:number,alive:number,redAlive:number,redTotal:number,blueAlive:number,blueTotal:number}} soldiers
 * @property {{red:number,blue:number}} kills
 * @property {{fps:number,frameMs:number,simMsPerFrame:number,stepsPerFrame:number,discardedSimTime:number}} perf
 */

/**
 * @param {BenchmarkData} data
 * @returns {string}
 */
export function formatBenchmark(data) {
  const lines = [
    '=== WAR BENCHMARK ===',
    `commit: ${data.commit}`,
    `scenario: ${data.scenario}`,
    `phase: ${data.phase}`,
    `time: ${data.time.toFixed(2)}s`,
    `soldiers: ${data.soldiers.total} (alive ${data.soldiers.alive}, red ${data.soldiers.redAlive}/${data.soldiers.redTotal}, blue ${data.soldiers.blueAlive}/${data.soldiers.blueTotal})`,
    `fps: ${data.perf.fps.toFixed(1)}`,
    `frameMs: ${data.perf.frameMs.toFixed(2)}`,
    `simMsPerFrame: ${data.perf.simMsPerFrame.toFixed(2)}`,
    `stepsPerFrame: ${data.perf.stepsPerFrame}`,
    `discardedSimTime: ${data.perf.discardedSimTime.toFixed(3)}s`,
    '=====================',
  ];
  return lines.join('\n');
}

/**
 * @param {WorldState} world
 * @param {Simulation} sim
 * @param {PerfMetrics} perf
 * @param {string} currentScenario
 * @returns {BenchmarkData}
 */
export function collectBenchmarkData(world, sim, perf, currentScenario) {
  const s = world.stats();
  return {
    commit: COMMIT_HASH,
    scenario: currentScenario,
    phase: world.phase + (sim.paused ? ' (paused)' : ''),
    time: world.time,
    soldiers: {
      total: world.count,
      alive: s.redAlive + s.blueAlive,
      redAlive: s.redAlive,
      redTotal: s.redTotal,
      blueAlive: s.blueAlive,
      blueTotal: s.blueTotal,
    },
    kills: {
      red: s.redKills,
      blue: s.blueKills,
    },
    perf: {
      fps: perf.fps || 0,
      frameMs: perf.frameMs || 0,
      simMsPerFrame: perf.avgSimMs || 0,
      stepsPerFrame: perf.steps || 0,
      discardedSimTime: sim.discardedTime || 0,
    },
  };
}

/**
 * @param {BenchmarkData} data
 * @returns {string}
 */
export function logBenchmark(data) {
  const text = formatBenchmark(data);
  console.log(text);
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).catch(() => {});
  }
  return text;
}

/**
 * @param {WorldState} world
 * @param {Simulation} sim
 * @param {PerfMetrics} perf
 * @param {Function} getCurrentScenario
 * @returns {{log:Function,perf:PerfMetrics,world:WorldState,sim:Simulation}}
 */
export function createWarBenchAPI(world, sim, perf, getCurrentScenario) {
  return {
    log: () => {
      const data = collectBenchmarkData(world, sim, perf, getCurrentScenario());
      return logBenchmark(data);
    },
    perf,
    world,
    sim,
  };
}
