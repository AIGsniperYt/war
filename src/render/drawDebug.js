/**
 * Debug overlay rendering (FOV cones, target lines).
 *
 * @module render/drawDebug
 */
import { TEAM_RED } from '../sim/constants.js';

/**
 * Draw debug overlays for all soldiers (FOV cones, target lines).
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Camera} camera
 * @param {WorldState} state
 * @param {number} w - Canvas width
 * @param {number} h - Canvas height
 * @param {number} z - Zoom
 */
export function drawDebug(ctx, camera, state, w, h, z) {
  for (let i = 0; i < state.count; i++) {
    if (!state.alive[i]) {
      continue;
    }
    const sx = (state.x[i] - camera.x) * z + w / 2;
    const sy = (state.y[i] - camera.y) * z + h / 2;
    if (sx < -200 || sy < -200 || sx > w + 200 || sy > h + 200) {
      continue;
    }
    const cfg = state.configOf(i);
    const facing = state.facing[i];
    const range = cfg.perceptionRange * z;
    const halfFov = cfg.fov * 0.5;
    const isRed = state.team[i] === TEAM_RED;
    ctx.strokeStyle = isRed ? 'rgba(255,95,109,0.08)' : 'rgba(93,169,255,0.08)';
    ctx.fillStyle = isRed ? 'rgba(255,95,109,0.03)' : 'rgba(93,169,255,0.03)';
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.arc(sx, sy, range, facing - halfFov, facing + halfFov);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    const tid = state.targetId[i];
    if (tid >= 0 && tid < state.count && state.alive[tid]) {
      const tx = (state.x[tid] - camera.x) * z + w / 2;
      const ty = (state.y[tid] - camera.y) * z + h / 2;
      ctx.strokeStyle = isRed ? 'rgba(255,95,109,0.18)' : 'rgba(93,169,255,0.18)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(tx, ty);
      ctx.stroke();
    }
  }
}
