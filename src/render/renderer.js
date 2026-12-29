import { drawGrid } from './drawGrid.js';
import { drawSoldiers } from './drawSoldiers.js';
import { drawDebug } from './drawDebug.js';
import { drawInspector } from './drawInspector.js';
import { drawActionArcs } from './drawActionArcs.js';
import { drawHoverSelection } from './drawInspector.js';
import { drawBrushPreview } from './drawBrushPreview.js';

/**
 * @typedef {Object} CanvasRenderingContext2D
 */

/**
 * @typedef {Object} Camera
 * @property {number} x
 * @property {number} y
 * @property {number} zoom
 * @property {number} width
 * @property {number} height
 * @property {number} dpr
 * @property {Function} screenToWorld
 * @property {Function} resize
 */

/**
 * @typedef {Object} WorldState
 * @property {number} count
 * @property {string} phase
 */

/**
 * @typedef {Object} UIState
 * @property {number} brush
 * @property {number} team
 * @property {Object} inspect
 */

export class Renderer {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {Camera} camera
   */
  constructor(canvas, camera) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.camera = camera;
  }

  /**
   * Resizes the canvas to match window size
   */
  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.camera.resize(w, h, dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /**
   * Clears the canvas
   */
  clear() {
    const { ctx } = this;
    const w = this.camera.width;
    const h = this.camera.height;
    ctx.setTransform(this.camera.dpr, 0, 0, this.camera.dpr, 0, 0);
    ctx.fillStyle = '#141821';
    ctx.fillRect(0, 0, w, h);
  }

  /**
   * Draws the battlefield grid
   */
  drawGrid() {
    drawGrid(this.ctx, this.camera);
  }

  /**
   * Draws all soldiers and related overlays
   * @param {WorldState} state
   * @param {boolean} debug
   * @param {number} selectedId
   * @param {number} hoverId
   * @param {Object} inspect
   */
  drawSoldiers(state, debug, selectedId, hoverId, inspect) {
    const { ctx, camera } = this;
    const w = camera.width;
    const h = camera.height;
    const z = camera.zoom;

    if (debug) drawDebug(ctx, camera, state, w, h, z);
    drawActionArcs(ctx, camera, state, w, h, z);
    drawSoldiers(ctx, camera, state, false, selectedId, hoverId, inspect);
    drawInspector(ctx, camera, state, selectedId, inspect, w, h, z);
    drawHoverSelection(ctx, camera, state, selectedId, hoverId, w, h, z);
  }

  /**
   * Draws the brush preview during deployment
   * @param {Object} mouseWorld
   * @param {number} brushSize
   * @param {number} team
   * @param {string} phase
   */
  drawBrushPreview(mouseWorld, brushSize, team, phase) {
    if (!mouseWorld || phase !== 'deployment') return;
    const { ctx, camera } = this;
    const w = camera.width;
    const h = camera.height;
    const z = camera.zoom;
    const n = Math.sqrt(brushSize);
    const spacing = 16;
    const offset = (n - 1) * spacing * 0.5;
    const isRed = team === 0;
    ctx.save();
    ctx.globalAlpha = 0.45;
    for (let gy = 0; gy < n; gy++) {
      for (let gx = 0; gx < n; gx++) {
        const wx = mouseWorld.x + gx * spacing - offset;
        const wy = mouseWorld.y + gy * spacing - offset;
        const sx = (wx - camera.x) * z + w / 2;
        const sy = (wy - camera.y) * z + h / 2;
        ctx.fillStyle = isRed ? '#ff5f6d' : '#5da9ff';
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(2, 4.5 * z), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}
