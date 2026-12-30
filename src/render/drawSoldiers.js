/**
 * Soldier rendering - triangle meshes with hit flash and team colors.
 *
 * @module render/drawSoldiers
 */
import { TEAM_RED } from '../sim/constants.js';
import { drawHoverSelection } from './drawInspector.js';

/**
 * Draw all alive soldiers as directional triangles.
 *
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

  if (debug) {
    drawDebugAll(ctx, camera, state, w, h, z);
  }
  drawInspectOverlays(ctx, camera, state, selectedId, inspect, w, h, z);
  drawActionArcs(ctx, camera, state, w, h, z);

  for (let i = 0; i < state.count; i++) {
    if (!state.alive[i]) {
      continue;
    }
    const wx = state.x[i];
    const wy = state.y[i];
    const sx = (wx - camera.x) * z + w / 2;
    const sy = (wy - camera.y) * z + h / 2;
    if (sx < -20 || sy < -20 || sx > w + 20 || sy > h + 20) {
      continue;
    }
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

  drawHoverSelection(ctx, camera, state, selectedId, hoverId, w, h, z);
}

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
function drawDebugAll(ctx, camera, state, w, h, z) {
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

/**
 * Draw inspector overlays for selected soldier (FOV, move, target, action).
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Camera} camera
 * @param {WorldState} state
 * @param {number} selectedId
 * @param {Object} inspect
 * @param {number} w
 * @param {number} h
 * @param {number} z
 */
function drawInspectOverlays(ctx, camera, state, selectedId, inspect, w, h, z) {
  if (selectedId < 0 || selectedId >= state.count) {
    return;
  }
  if (!state.alive[selectedId]) {
    return;
  }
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
    const mx = state.moveX[i],
      my = state.moveY[i];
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
      // WINDUP, ACTIVE, RECOVERY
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
 * Draw action arcs for all soldiers (windup/active/recovery).
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Camera} camera
 * @param {WorldState} state
 * @param {number} w
 * @param {number} h
 * @param {number} z
 */
function drawActionArcs(ctx, camera, state, w, h, z) {
  for (let i = 0; i < state.count; i++) {
    if (!state.alive[i]) {
      continue;
    }
    const phase = state.actionPhase[i];
    if (phase !== 1 && phase !== 2 && phase !== 3) {
      continue;
    }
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
    }
    if (phase === 2) {
      alpha = action.defensive ? 0.18 : 0.22;
    }
    if (phase === 3) {
      alpha = 0.05;
    }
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

/**
 * Draw arrow from (x1,y1) to (x2,y2).
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x1
 * @param {number} y1
 * @param {number} x2
 * @param {number} y2
 * @param {string} color
 */
function drawArrow(ctx, x1, y1, x2, y2, color) {
  const dx = x2 - x1,
    dy = y2 - y1;
  const len = Math.sqrt(dx * dx + dy * dy);
  if (len < 1) {
    return;
  }
  const ux = dx / len,
    uy = dy / len;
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

/**
 * Get action by ID from config.
 * @param {Object} config
 * @param {number} id
 * @returns {Object|null}
 */
function getAction(config, id) {
  for (let i = 0; i < config.actions.length; i++) {
    if (config.actions[i].id === id) {
      return config.actions[i];
    }
  }
  return null;
}
