import { Camera } from './render/camera.js';
import { Renderer } from './render/renderer.js';
import { createUI } from './ui/ui.js';
import { WorldState } from './sim/state.js';
import { Simulation } from './sim/sim.js';
import { PHASE_DEPLOYMENT } from './sim/constants.js';
import { COMMIT_HASH } from './version.js';
import { setupInputHandlers, inputState, remapIndexAfterSwapRemove } from './input.js';
import { loadPreset } from './brush.js';
import { collectBenchmarkData, logBenchmark, createWarBenchAPI } from './benchmark.js';
import { createPerfMetrics, runGameLoop, resizeRenderer } from './loop.js';

const canvasElement = document.getElementById('battlefield');
if (!(canvasElement instanceof HTMLCanvasElement)) {
  throw new Error('Expected #battlefield to be a canvas element');
}
const canvas = canvasElement;

const uiRoot = document.getElementById('ui');
if (!(uiRoot instanceof HTMLElement)) {
  throw new Error('Expected #ui to be an HTML element');
}

const camera = new Camera();
const renderer = new Renderer(canvas, camera);
const world = new WorldState();
const sim = new Simulation(world);

// Expose state and camera for Playwright E2E tests.
window.world = world;
window.camera = camera;

let debug = false;
let currentScenario = 'custom';
const perf = createPerfMetrics();

function handleStart() {
  if (world.phase === PHASE_DEPLOYMENT) {
    sim.startBattle();
  } else if (world.phase === 'ended') {
    sim.startBattle();
  }
}

function handlePause() {
  sim.togglePause();
}

function handleReset() {
  sim.resetToDeployment();
  inputState.selectedId = -1;
  inputState.hoverId = -1;
  currentScenario = 'custom';
}

function handleClear() {
  sim.clearAll();
  inputState.selectedId = -1;
  inputState.hoverId = -1;
  currentScenario = 'custom';
}

function handleDebug(v) {
  debug = !!v;
}

function handleClearSelection() {
  inputState.selectedId = -1;
}

function handleLoadPreset(name) {
  loadPreset(name, world, sim, camera);
  inputState.selectedId = -1;
  inputState.hoverId = -1;
  currentScenario = name;
}

function handleBenchLog() {
  const data = collectBenchmarkData(world, sim, perf, currentScenario);
  logBenchmark(data);
}

const ui = createUI(uiRoot, {
  onStart: handleStart,
  onPause: handlePause,
  onReset: handleReset,
  onClear: handleClear,
  onDebug: handleDebug,
  onClearSelection: handleClearSelection,
  onLoadPreset: handleLoadPreset,
  onBenchLog: handleBenchLog,
});

function onPlaceBrush(wx, wy) {
  if (world.phase !== PHASE_DEPLOYMENT) {
    return;
  }
  const n = Math.sqrt(ui.state.brush);
  const spacing = 16;
  const offset = (n - 1) * spacing * 0.5;
  const facing = ui.state.team === 0 ? 0 : Math.PI;
  for (let gy = 0; gy < n; gy++) {
    for (let gx = 0; gx < n; gx++) {
      const x = wx + gx * spacing - offset;
      const y = wy + gy * spacing - offset;
      world.addSoldier(x, y, ui.state.team, facing, 0);
    }
  }
}

function onRemoveAt(wx, wy) {
  if (world.phase !== PHASE_DEPLOYMENT) {
    return;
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
    const previousLastIndex = world.count - 1;
    if (world.removeAt(best)) {
      inputState.selectedId = remapIndexAfterSwapRemove(
        inputState.selectedId,
        best,
        previousLastIndex
      );
      inputState.hoverId = remapIndexAfterSwapRemove(
        inputState.hoverId,
        best,
        previousLastIndex
      );
    }
  }
}

function onPickSoldier(wx, wy) {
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
  inputState.selectedId = best;
}

function onPanCamera(dx, dy) {
  camera.pan(dx, dy);
}

function onZoomCamera(sx, sy, factor) {
  camera.zoomAt(sx, sy, factor);
}

const cleanupInput = setupInputHandlers(canvas, camera, world, ui.state, inputState, {
  onPlaceBrush,
  onRemoveAt,
  onPickSoldier,
  onClearSelection: handleClearSelection,
  onPanCamera,
  onZoomCamera,
});

const handleResize = () => resizeRenderer(renderer);
window.addEventListener('resize', handleResize);
resizeRenderer(renderer);
camera.x = 0;
camera.y = 0;
camera.zoom = 1;

const cleanupLoop = runGameLoop(
  canvas,
  camera,
  renderer,
  world,
  sim,
  ui,
  inputState,
  perf,
  {
    onFrame: () => {},
    onPerfUpdate: () => {},
    onCursorUpdate: cursor => {
      if (!inputState.dragging) {
        canvas.style.cursor = cursor;
      }
    },
  },
  () => currentScenario,
  () => debug
);

window.WAR_BENCH = createWarBenchAPI(world, sim, perf, () => currentScenario);

console.log(`WAR initialized (commit: ${COMMIT_HASH})`);

let cleanedUp = false;

export function cleanup() {
  if (cleanedUp) {
    return;
  }
  cleanedUp = true;
  ui.cleanup();
  cleanupInput();
  cleanupLoop();
  window.removeEventListener('resize', handleResize);
}
