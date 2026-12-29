import { TEAM_RED } from '../sim/constants.js';
import { getAction } from '../sim/actions.js';

/**
 * @typedef {Object} WorldState
 * @property {number} count
 * @property {Float32Array} x
 * @property {Float32Array} y
 * @property {Float32Array} facing
 * @property {Float32Array} moveX
 * @property {Float32Array} moveY
 * @property {Uint8Array} team
 * @property {Uint8Array} alive
 * @property {Int32Array} targetId
 * @property {Uint8Array} actionId
 * @property {Uint8Array} actionPhase
 * @property {Float32Array} actionDirX
 * @property {Float32Array} actionDirY
 * @property {Function} configOf
 */

/**
 * @typedef {Object} Camera
 * @property {number} x
 * @property {number} y
 * @property {number} zoom
 * @property {number} width
 * @property {number} height
 */

/**
 * @typedef {Object} CanvasRenderingContext2D
 */

/**
 * Draws inspector overlays for selected unit
 * @param {CanvasRenderingContext2D} ctx
 * @param {Camera} camera
 * @param {WorldState} state
 * @param {number} selectedId
 * @param {Object} inspect
 * @param {number} w
 * @param {number} h
 * @param {number} z
 */
export function drawInspector(ctx, camera, state, selectedId, inspect, w, h, z) {
  if (selectedId < 0 || selectedId >= state.count) return;
  if (!state.alive[selectedId]) return;
  const i = selectedId;
  const sx = (state.x[i] - camera.x) * z + w / 2;
  const sy = (state.y[i] - camera.y) * z + h / 2;
  const isRed = state.team[i] === TEAM_RED;
  const color = isRed ? '255,95,109' : '93,169,255';

  if (inspect.fov) {
    const cfg = state.configOf(i);
    const facing = state.facing[i];
    const range = cfg.perceptionRange * z;
    const halfFov = cfg.fov * 0.5;
    ctx.fillStyle = `rgba(${color},0.06)`;
    ctx.strokeStyle = `rgba(${color},0.22)`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.arc(sx, sy, range, facing - halfFov, facing + halfFov);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  if (inspect.move) {
    const mx = state.moveX[i];
    const my = state.moveY[i];
    const mag = Math.sqrt(mx * mx + my * my);
    if (mag > 0.01) {
      const ex = sx + (mx / mag) * 36 * z;
      const ey = sy + (my / mag) * 36 * z;
      drawArrow(ctx, sx, sy, ex, ey, 'rgba(255,255,255,0.55)');
    }
  }

  if (inspect.target) {
    const tid = state.targetId[i];
    if (tid >= 0 && tid < state.count && state.alive[tid]) {
      const tx = (state.x[tid] - camera.x) * z + w / 2;
      const ty = (state.y[tid] - camera.y) * z + h / 2;
      drawArrow(ctx, sx, sy, tx, ty, `rgba(${color},0.75)`);
      ctx.strokeStyle = `rgba(${color},0.9)`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(tx, ty, Math.max(7, 7 * z), 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  if (inspect.action) {
    const phase = state.actionPhase[i];
    if (phase === 1 || phase === 2 || phase === 3) {
      const action = getAction(state.configOf(i), state.actionId[i]);
      if (action) {
        const dir = Math.atan2(state.actionDirY[i], state.actionDirX[i]);
        const reach = (action.reach + 6) * z;
        const halfArc = action.arc * 0.5;
        ctx.strokeStyle = 'rgba(255,255,255,0.6)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.arc(sx, sy, reach, dir - halfArc, dir + halfArc);
        ctx.closePath();
        ctx.stroke();
      }
    }
  }
}

/**
 * Draws hover/selection rings
 * @param {CanvasRenderingContext2D} ctx
 * @param {Camera} camera
 * @param {WorldState} state
 * @param {number} selectedId
 * @param {number} hoverId
 * @param {number} w
 * @param {number} h
 * @param {number} z
 */
export function drawHoverSelection(ctx, camera, state, selectedId, hoverId, w, h, z) {
  const drawRing = (id, style, lw, r) => {
    if (id < 0 || id >= state.count) return;
    const sx = (state.x[id] - camera.x) * z + w / 2;
    const sy = (state.y[id] - camera.y) * z + h / 2;
    if (sx < -40 || sy < -40 || sx > w + 40 || sy > h + 40) return;
    ctx.strokeStyle = style;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.stroke();
  };
  if (hoverId >= 0 && hoverId !== selectedId && state.alive[hoverId]) {
    drawRing(hoverId, 'rgba(255,255,255,0.35)', 1, Math.max(8, 8.5 * z));
  }
  if (selectedId >= 0 && state.alive[selectedId]) {
    drawRing(selectedId, 'rgba(255,255,255,0.95)', 2, Math.max(9, 10 * z));
    drawRing(selectedId, 'rgba(255,255,255,0.18)', 4, Math.max(11, 12 * z));
  }
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x1
 * @param {number} y1
 * @param {number} x2
 * @param {number} y2
 * @param {string} color
 */
function drawArrow(ctx, x1, y1, x2, y2, color) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.sqrt(dx * dx + dy * dy);
  if (len < 1) return;
  const ux = dx / len;
  const uy = dy / len;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  const ah = Math.min(10, len * 0.25);
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - ux * ah - uy * ah * 0.5, y2 - uy * ah + ux * ah * 0.5);
  ctx.lineTo(x2 - ux * ah + uy * ah * 0.5, y2 - uy * ah - ux * ah * 0.5);
  ctx.closePath();
  ctx.fill();
}
