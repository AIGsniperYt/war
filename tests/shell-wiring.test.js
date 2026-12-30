import assert from 'node:assert/strict';
import test from 'node:test';

import { inputState, setupInputHandlers } from '../src/input.js';
import { runGameLoop } from '../src/loop.js';

function createEventTarget() {
  const listeners = new Map();

  return {
    style: { cursor: 'crosshair' },
    addEventListener(type, listener) {
      if (!listeners.has(type)) {
        listeners.set(type, new Set());
      }
      listeners.get(type).add(listener);
    },
    removeEventListener(type, listener) {
      listeners.get(type)?.delete(listener);
    },
    dispatch(type, event) {
      for (const listener of listeners.get(type) ?? []) {
        listener(event);
      }
    },
    listenerCount(type) {
      return listeners.get(type)?.size ?? 0;
    },
  };
}

function resetInputState() {
  inputState.mouse = {
    x: 0,
    y: 0,
    world: { x: 0, y: 0 },
    down: false,
    button: 0,
  };
  inputState.dragging = false;
  inputState.dragLast = null;
  inputState.selectedId = -1;
  inputState.hoverId = -1;
}

test('setupInputHandlers updates the shared input state passed by the application', () => {
  const hadWindow = Object.hasOwn(globalThis, 'window');
  const previousWindow = globalThis.window;
  const windowTarget = createEventTarget();
  const canvas = createEventTarget();
  canvas.getBoundingClientRect = () => ({ left: 10, top: 20 });

  const camera = {
    zoom: 1,
    screenToWorld: (x, y) => ({ x: x + 100, y: y + 200 }),
  };
  const world = {
    phase: 'deployment',
    count: 0,
    x: new Float32Array(0),
    y: new Float32Array(0),
    alive: new Uint8Array(0),
    removeAt() {},
    addSoldier() {},
  };
  const uiState = { team: 0, brush: 1, mode: 'place' };
  const callbacks = {
    onPlaceBrush() {},
    onRemoveAt() {},
    onPickSoldier() {},
    onClearSelection() {},
    onPanCamera() {},
    onZoomCamera() {},
  };

  resetInputState();
  globalThis.window = windowTarget;

  let cleanup;
  try {
    cleanup = setupInputHandlers(canvas, camera, world, uiState, inputState, callbacks);
    windowTarget.dispatch('mousemove', { clientX: 55, clientY: 72 });

    assert.deepEqual(inputState.mouse, {
      x: 45,
      y: 52,
      world: { x: 145, y: 252 },
      down: false,
      button: 0,
    });
    assert.equal(inputState.hoverId, -1);
  } finally {
    cleanup?.();
    resetInputState();
    if (hadWindow) {
      globalThis.window = previousWindow;
    } else {
      Reflect.deleteProperty(globalThis, 'window');
    }
  }

  assert.equal(windowTarget.listenerCount('mousemove'), 0);
  assert.equal(canvas.listenerCount('mousedown'), 0);
});

test('runGameLoop reads the current debug value through its getter', () => {
  const hadRequestAnimationFrame = Object.hasOwn(globalThis, 'requestAnimationFrame');
  const previousRequestAnimationFrame = globalThis.requestAnimationFrame;
  const hadCancelAnimationFrame = Object.hasOwn(globalThis, 'cancelAnimationFrame');
  const previousCancelAnimationFrame = globalThis.cancelAnimationFrame;
  let scheduledFrame;
  let nextFrameId = 0;
  let cancelledFrameId = null;

  globalThis.requestAnimationFrame = callback => {
    scheduledFrame = callback;
    nextFrameId += 1;
    return nextFrameId;
  };
  globalThis.cancelAnimationFrame = id => {
    cancelledFrameId = id;
  };

  let debugEnabled = false;
  let renderedDebugValue = null;
  const renderer = {
    clear() {},
    drawGrid() {},
    drawSoldiers(_world, debug) {
      renderedDebugValue = debug;
    },
    drawBrushPreview() {},
  };
  const world = { phase: 'deployment' };
  const sim = { update() {}, lastSteps: 0, paused: false };
  const ui = {
    state: { brush: 1, team: 0, inspect: {} },
    update() {},
  };
  const loopInputState = {
    mouse: { world: { x: 0, y: 0 } },
    dragging: false,
    selectedId: -1,
    hoverId: -1,
  };
  const now = performance.now();
  const perf = {
    fps: 0,
    frameMs: 0,
    simMs: 0,
    steps: 0,
    accum: 0,
    frames: 0,
    lastReport: now,
    avgSimMs: 0,
  };
  const callbacks = {
    onFrame() {},
    onPerfUpdate() {},
    onCursorUpdate() {},
  };

  let cleanup;
  try {
    cleanup = runGameLoop(
      null,
      null,
      renderer,
      world,
      sim,
      ui,
      loopInputState,
      perf,
      callbacks,
      () => 'custom',
      () => debugEnabled
    );

    debugEnabled = true;
    scheduledFrame(performance.now() + 16);
    assert.equal(renderedDebugValue, true);
  } finally {
    cleanup?.();
    if (hadRequestAnimationFrame) {
      globalThis.requestAnimationFrame = previousRequestAnimationFrame;
    } else {
      Reflect.deleteProperty(globalThis, 'requestAnimationFrame');
    }
    if (hadCancelAnimationFrame) {
      globalThis.cancelAnimationFrame = previousCancelAnimationFrame;
    } else {
      Reflect.deleteProperty(globalThis, 'cancelAnimationFrame');
    }
  }

  assert.equal(cancelledFrameId, nextFrameId);
});
