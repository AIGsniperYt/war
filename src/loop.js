/**
 * @typedef {Object} Camera
 * @property {Function} resize
 */

/**
 * @typedef {Object} Renderer
 * @property {Function} resize
 * @property {Function} clear
 * @property {Function} drawGrid
 * @property {Function} drawSoldiers
 * @property {Function} drawBrushPreview
 */

/**
 * @typedef {Object} UIState
 * @property {number} brush
 * @property {number} team
 * @property {Object} inspect
 */

/**
 * @typedef {Function} UIUpdateFn
 * @param {WorldState} world
 * @param {Simulation} sim
 * @param {number} selectedId
 * @param {PerfMetrics} perf
 */

/**
 * @typedef {Object} WorldState
 * @property {string} phase
 */

/**
 * @typedef {Object} Simulation
 * @property {Function} update
 * @property {number} lastSteps
 * @property {boolean} paused
 */

/**
 * @typedef {Object} InputState
 * @property {{x:number,y:number,world:{x:number,y:number},down:boolean,button:number}} mouse
 * @property {boolean} dragging
 * @property {number} selectedId
 * @property {number} hoverId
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

/** Textual UI refresh rate; rendering and simulation remain frame-driven. */
const UI_REFRESH_INTERVAL_MS = 100;

/**
 * @returns {PerfMetrics}
 */
export function createPerfMetrics() {
  return {
    fps: 0,
    frameMs: 0,
    simMs: 0,
    steps: 0,
    accum: 0,
    frames: 0,
    lastReport: performance.now(),
    avgSimMs: 0,
  };
}

/**
 * @typedef {Object} LoopCallbacks
 * @property {Function} onFrame
 * @property {Function} onPerfUpdate
 * @property {Function} onCursorUpdate
 */

/**
 * @param {HTMLCanvasElement} canvas
 * @param {Camera} camera
 * @param {Renderer} renderer
 * @param {WorldState} world
 * @param {Simulation} sim
 * @param {{state:UIState,update:UIUpdateFn,cleanup:Function}} ui
 * @param {InputState} inputState
 * @param {PerfMetrics} perf
 * @param {LoopCallbacks} callbacks
 * @param {Function} getCurrentScenario
 * @param {()=>boolean} getDebug
 * @returns {Function} cleanup function
 */
export function runGameLoop(
  canvas,
  camera,
  renderer,
  world,
  sim,
  ui,
  inputState,
  perf,
  callbacks,
  getCurrentScenario,
  getDebug
) {
  let lastTime = performance.now();
  let lastUiUpdate = -Infinity;
  /** @type {number} */
  let animationFrameId;

  function frame(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    const t0 = performance.now();
    sim.update(dt);
    const simMs = performance.now() - t0;

    perf.frames++;
    perf.simMs += simMs;
    perf.steps = sim.lastSteps || 0;

    const nowPerf = performance.now();
    if (nowPerf - perf.lastReport >= 500) {
      perf.fps = (perf.frames * 1000) / (nowPerf - perf.lastReport);
      perf.frameMs = (nowPerf - perf.lastReport) / perf.frames;
      perf.avgSimMs = perf.simMs / perf.frames;
      perf.frames = 0;
      perf.simMs = 0;
      perf.lastReport = nowPerf;
      callbacks.onPerfUpdate(perf);
    }

    callbacks.onCursorUpdate(
      inputState.dragging
        ? 'grabbing'
        : world.phase === 'deployment'
          ? 'crosshair'
          : inputState.hoverId >= 0
            ? 'pointer'
            : 'default'
    );

    renderer.clear();
    renderer.drawGrid();
    renderer.drawSoldiers(
      world,
      getDebug(),
      inputState.selectedId,
      inputState.hoverId,
      ui.state.inspect
    );
    renderer.drawBrushPreview(inputState.mouse.world, ui.state.brush, ui.state.team, world.phase);

    if (now - lastUiUpdate >= UI_REFRESH_INTERVAL_MS) {
      ui.update(world, sim, inputState.selectedId, perf);
      lastUiUpdate = now;
    }

    callbacks.onFrame(dt);
    animationFrameId = requestAnimationFrame(frame);
  }

  animationFrameId = requestAnimationFrame(frame);

  return () => {
    cancelAnimationFrame(animationFrameId);
  };
}

/**
 * @param {Renderer} renderer
 */
export function resizeRenderer(renderer) {
  renderer.resize();
}
