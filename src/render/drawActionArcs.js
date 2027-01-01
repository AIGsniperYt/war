/**
 * Action arc rendering (windup/active/recovery arcs for all soldiers).
 *
 * @module render/drawActionArcs
 */
import { TEAM_RED } from '../sim/constants.js';
import { getAction } from '../sim/actions.js';

/**
 * Draw action arcs for all soldiers (windup/active/recovery).
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Camera} camera
 * @param {WorldState} state
 * @param {number} w
 * @param {number} h
 * @param {number} z
 */
export function drawActionArcs(ctx, camera, state, w, h, z) {
  for (let i = 0; i < state.count; i++) {
    if (!state.alive[i]) {
      continue;
    }
    const phase = state.actionPhase[i];
    if (phase !== 1 && phase !== 2 && phase !== 3) {
      continue;
    } // WINDUP, ACTIVE, RECOVERY
    const action = getAction(state.configOf(i), state.actionId[i]);
    if (!action || action.id === 0) {
      continue;
    }
    const sx = (state.x[i] - camera.x) * z + w / 2;
    const sy = (state.y[i] - camera.y) * z + h / 2;
    if (sx < -100 || sy < -100 || sx > w + 100 || sy > h + 100) {
      continue;
    }
    const dir = Math.atan2(state.actionDirY[i], state.actionDirX[i]);
    const reach = (action.reach + 6) * z;
    const halfArc = action.arc * 0.5;
    const isRed = state.team[i] === TEAM_RED;
    let alpha = 0.08;
    if (phase === 1) {
      alpha = action.defensive ? 0.12 : 0.1;
    } // Windup
    if (phase === 2) {
      alpha = action.defensive ? 0.18 : 0.22;
    } // Active
    if (phase === 3) {
      alpha = 0.05;
    } // Recovery
    ctx.fillStyle = action.defensive
      ? isRed
        ? `rgba(255,180,180,${alpha})`
        : `rgba(160,210,255,${alpha})`
      : isRed
        ? `rgba(255,95,109,${alpha})`
        : `rgba(93,169,255,${alpha})`;
    ctx.strokeStyle = action.defensive
      ? isRed
        ? `rgba(255,200,200,${alpha + 0.08})`
        : `rgba(180,220,255,${alpha + 0.08})`
      : isRed
        ? `rgba(255,120,130,${alpha + 0.1})`
        : `rgba(120,180,255,${alpha + 0.1})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.arc(sx, sy, reach, dir - halfArc, dir + halfArc);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}
