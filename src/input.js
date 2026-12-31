/**
 * @typedef {Object} Camera
 * @property {number} x
 * @property {number} y
 * @property {number} zoom
 * @property {Function} screenToWorld
 * @property {Function} pan
 */

/**
 * @typedef {Object} WorldState
 * @property {string} phase
 * @property {number} count
 * @property {Float32Array} x
 * @property {Float32Array} y
 * @property {Uint8Array} alive
 * @property {Uint8Array} team
 * @property {Function} addSoldier
 * @property {Function} removeAt
 */

/**
 * @typedef {Object} InputState
 * @property {{x:number,y:number,world:{x:number,y:number},down:boolean,button:number}} mouse
 * @property {boolean} dragging
 * @property {{x:number,y:number}|null} dragLast
 * @property {number} selectedId
 * @property {number} hoverId
 */

/**
 * @typedef {Object} InputCallbacks
 * @property {Function} onPlaceBrush
 * @property {Function} onRemoveAt
 * @property {Function} onPickSoldier
 * @property {Function} onClearSelection
 * @property {Function} onPanCamera
 * @property {Function} onZoomCamera
 */

/** @type {InputState} */
let inputState = {
  mouse: { x: 0, y: 0, world: { x: 0, y: 0 }, down: false, button: 0 },
  dragging: false,
  dragLast: null,
  selectedId: -1,
  hoverId: -1,
};

/**
 * Remap a UI-held soldier index after WorldState performs swap-remove.
 *
 * @param {number} soldierIndex
 * @param {number} removedIndex
 * @param {number} previousLastIndex
 * @returns {number} Updated index, or -1 when the referenced soldier was removed.
 */
export function remapIndexAfterSwapRemove(soldierIndex, removedIndex, previousLastIndex) {
  if (soldierIndex === removedIndex) return -1;
  if (soldierIndex === previousLastIndex) return removedIndex;
  return soldierIndex;
}

const PHASE_DEPLOYMENT = 'deployment';
const TEAM_RED = 0;

/**
 * @param {HTMLCanvasElement} canvas
 * @param {Camera} camera
 * @param {WorldState} world
 * @param {{team:number,brush:number,mode:string}} uiState
 * @param {InputState} inputState - Shared application input state
 * @param {InputCallbacks} callbacks
 * @returns {Function} cleanup function
 */
export function setupInputHandlers(canvas, camera, world, uiState, inputState, callbacks) {
  /**
   * @param {MouseEvent|Touch} e
   * @returns {{x:number,y:number}}
   */
  function screenPos(e) {
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function updateMouseWorld() {
    inputState.mouse.world = camera.screenToWorld(inputState.mouse.x, inputState.mouse.y);
  }

  function placeBrush(wx, wy) {
    if (world.phase !== PHASE_DEPLOYMENT) {
      return;
    }
    const n = Math.sqrt(uiState.brush);
    const spacing = 16;
    const offset = (n - 1) * spacing * 0.5;
    const facing = uiState.team === TEAM_RED ? 0 : Math.PI;
    for (let gy = 0; gy < n; gy++) {
      for (let gx = 0; gx < n; gx++) {
        const x = wx + gx * spacing - offset;
        const y = wy + gy * spacing - offset;
        world.addSoldier(x, y, uiState.team, facing, 0);
      }
    }
  }

  function removeAt(wx, wy) {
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

  /**
   * @param {number} wx
   * @param {number} wy
   * @returns {number}
   */
  function findSoldier(wx, wy) {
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

  function pickSoldier(wx, wy) {
    inputState.selectedId = findSoldier(wx, wy);
  }

  /** @param {MouseEvent} e */
  function handleMouseDown(e) {
    const p = screenPos(e);
    inputState.mouse.x = p.x;
    inputState.mouse.y = p.y;
    inputState.mouse.down = true;
    inputState.mouse.button = e.button;
    updateMouseWorld();

    if (e.button === 1 || e.button === 2) {
      inputState.dragging = true;
      inputState.dragLast = { x: p.x, y: p.y };
      canvas.style.cursor = 'grabbing';
      return;
    }

    if (e.button === 0) {
      if (world.phase === PHASE_DEPLOYMENT) {
        if (uiState.mode === 'place') {
          callbacks.onPlaceBrush(inputState.mouse.world.x, inputState.mouse.world.y);
        } else {
          callbacks.onRemoveAt(inputState.mouse.world.x, inputState.mouse.world.y);
        }
      } else {
        callbacks.onPickSoldier(inputState.mouse.world.x, inputState.mouse.world.y);
      }
    }
  }

  /** @param {MouseEvent} e */
  function handleMouseMove(e) {
    const p = screenPos(e);
    inputState.mouse.x = p.x;
    inputState.mouse.y = p.y;
    updateMouseWorld();

    if (inputState.dragging && inputState.dragLast) {
      const dx = p.x - inputState.dragLast.x;
      const dy = p.y - inputState.dragLast.y;
      callbacks.onPanCamera(dx, dy);
      inputState.dragLast = { x: p.x, y: p.y };
    }

    if (world.phase !== PHASE_DEPLOYMENT) {
      inputState.hoverId = findSoldier(inputState.mouse.world.x, inputState.mouse.world.y);
    } else {
      inputState.hoverId = -1;
    }
  }

  /** @param {MouseEvent} e */
  function handleMouseUp(e) {
    if (inputState.dragging && (e.button === 1 || e.button === 2)) {
      inputState.dragging = false;
      inputState.dragLast = null;
      canvas.style.cursor = 'crosshair';
    }
    if (e.button === 0) {
      inputState.mouse.down = false;
    }
  }

  /** @param {WheelEvent} e */
  function handleWheel(e) {
    e.preventDefault();
    const p = screenPos(e);
    const factor = Math.pow(1.0015, -e.deltaY);
    callbacks.onZoomCamera(p.x, p.y, factor);
  }

  /** @param {MouseEvent} e */
  function handleContextMenu(e) {
    e.preventDefault();
  }

  /** @type {{x:number,y:number}|null} */
  let touchPan = null;

  /** @param {TouchEvent} e */
  function handleTouchStart(e) {
    if (e.touches.length === 1) {
      const t = e.touches[0];
      const p = screenPos(t);
      inputState.mouse.x = p.x;
      inputState.mouse.y = p.y;
      updateMouseWorld();
      if (world.phase === PHASE_DEPLOYMENT) {
        if (uiState.mode === 'place') {
          callbacks.onPlaceBrush(inputState.mouse.world.x, inputState.mouse.world.y);
        } else {
          callbacks.onRemoveAt(inputState.mouse.world.x, inputState.mouse.world.y);
        }
      }
    } else if (e.touches.length === 2) {
      touchPan = {
        x: (e.touches[0].clientX + e.touches[1].clientX) / 2,
        y: (e.touches[0].clientY + e.touches[1].clientY) / 2,
      };
    }
  }

  /** @param {TouchEvent} e */
  function handleTouchMove(e) {
    if (e.touches.length === 2 && touchPan) {
      const nx = (e.touches[0].clientX + e.touches[1].clientX) / 2;
      const ny = (e.touches[0].clientY + e.touches[1].clientY) / 2;
      callbacks.onPanCamera(nx - touchPan.x, ny - touchPan.y);
      touchPan = { x: nx, y: ny };
    }
  }

  function handleTouchEnd() {
    touchPan = null;
  }

  canvas.addEventListener('contextmenu', handleContextMenu);
  canvas.addEventListener('mousedown', handleMouseDown);
  window.addEventListener('mousemove', handleMouseMove);
  window.addEventListener('mouseup', handleMouseUp);
  canvas.addEventListener('wheel', handleWheel, { passive: false });
  canvas.addEventListener('touchstart', handleTouchStart, { passive: true });
  canvas.addEventListener('touchmove', handleTouchMove, { passive: true });
  canvas.addEventListener('touchend', handleTouchEnd);

  return () => {
    canvas.removeEventListener('contextmenu', handleContextMenu);
    canvas.removeEventListener('mousedown', handleMouseDown);
    window.removeEventListener('mousemove', handleMouseMove);
    window.removeEventListener('mouseup', handleMouseUp);
    canvas.removeEventListener('wheel', handleWheel);
    canvas.removeEventListener('touchstart', handleTouchStart);
    canvas.removeEventListener('touchmove', handleTouchMove);
    canvas.removeEventListener('touchend', handleTouchEnd);
  };
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {InputState} state
 * @param {WorldState} world
 * @param {boolean} dragging
 */
export function updateCursor(canvas, state, world, dragging) {
  if (!dragging) {
    if (world.phase === PHASE_DEPLOYMENT) {
      canvas.style.cursor = 'crosshair';
    } else {
      canvas.style.cursor = state.hoverId >= 0 ? 'pointer' : 'default';
    }
  }
}

export { inputState };
