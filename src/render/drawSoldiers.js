import { TEAM_RED } from '../sim/constants.js';

/**
 * @typedef {Object} WorldState
 * @property {number} count
 * @property {Float32Array} x
 * @property {Float32Array} y
 * @property {Float32Array} facing
 * @property {Uint8Array} team
 * @property {Uint8Array} alive
 * @property {Float32Array} hitFlash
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
 * Draws soldier triangles only
 * @param {CanvasRenderingContext2D} ctx
 * @param {Camera} camera
 * @param {WorldState} state
 * @param {boolean} debug
 * @param {number} selectedId
 * @param {number} hoverId
 * @param {Object} inspect
 */
export function drawSoldiers(ctx, camera, state, debug, selectedId, hoverId, inspect) {
  const w = camera.width;
  const h = camera.height;
  const z = camera.zoom;
  const size = Math.max(3, 5.5 * z);

  for (let i = 0; i < state.count; i++) {
    if (!state.alive[i]) continue;
    const wx = state.x[i];
    const wy = state.y[i];
    const sx = (wx - camera.x) * z + w / 2;
    const sy = (wy - camera.y) * z + h / 2;
    if (sx < -20 || sy < -20 || sx > w + 20 || sy > h + 20) continue;
    const f = state.facing[i];
    const cos = Math.cos(f);
    const sin = Math.sin(f);
    const isRed = state.team[i] === TEAM_RED;
    const flash = state.hitFlash[i] || 0;
    ctx.fillStyle =
      flash > 0 ? `rgba(255,255,255,${0.55 + flash * 0.45})` : isRed ? '#ff5f6d' : '#5da9ff';
    const tipX = sx + cos * size;
    const tipY = sy + sin * size;
    const backX = sx - cos * size * 0.7;
    const backY = sy - sin * size * 0.7;
    const px = -sin;
    const py = cos;
    const wing = size * 0.75;
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(backX + px * wing, backY + py * wing);
    ctx.lineTo(backX + cos * size * 0.25, backY + sin * size * 0.25);
    ctx.lineTo(backX - px * wing, backY - py * wing);
    ctx.closePath();
    ctx.fill();
  }
}
