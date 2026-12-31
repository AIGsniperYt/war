/**
 * Soldier rendering - archetype symbols with hit flash and team colors.
 *
 * @module render/drawSoldiers
 */
import {
  TEAM_RED,
  ARCHETYPE_INFANTRY,
  ARCHETYPE_HEAVY,
  ARCHETYPE_SKIRMISHER,
} from '../sim/constants.js';
import { drawActionArcs } from './drawActionArcs.js';
import { getArchetypeIcon } from '../ui/identityIcons.js';

/**
 * Draw the soldier layer, retaining its existing debug and action-state passes.
 * Selection and inspection overlays are owned by Renderer.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Camera} camera
 * @param {WorldState} state
 * @param {boolean} debug
 */
export function drawSoldiers(ctx, camera, state, debug) {
  const w = camera.width;
  const h = camera.height;
  const z = camera.zoom;
  const size = Math.max(3, 5.5 * z);

  if (debug) {
    drawDebugAll(ctx, camera, state, w, h, z);
  }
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
    const isRed = state.team[i] === TEAM_RED;
    const flash = state.hitFlash[i] || 0;

    // Determine archetype symbol
    const archetype = state.archetype[i];
    let symbol;
    if (archetype === ARCHETYPE_HEAVY) {
      symbol = '🛡️';
    } else if (archetype === ARCHETYPE_SKIRMISHER) {
      symbol = '⚡';
    } else {
      symbol = '⚔️';
    }

    // Font size scales with zoom, minimum 10px
    const fontSize = Math.max(10, 14 * z);
    ctx.font = `${fontSize}px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Team color with hit flash
    const teamColor =
      flash > 0 ? `rgba(255,255,255,${0.55 + flash * 0.45})` : isRed ? '#ff5f6d' : '#5da9ff';
    ctx.fillStyle = teamColor;

    // Draw symbol with white stroke for contrast
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = Math.max(1, 2 * z);
    ctx.strokeText(symbol, sx, sy);
    ctx.fillText(symbol, sx, sy);

    // Draw facing indicator as small line from center
    const f = state.facing[i];
    const cos = Math.cos(f);
    const sin = Math.sin(f);
    const indicatorLength = Math.max(6, 10 * z);
    ctx.strokeStyle = teamColor;
    ctx.lineWidth = Math.max(1, 1.5 * z);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + cos * indicatorLength, sy + sin * indicatorLength);
    ctx.stroke();
  }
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
