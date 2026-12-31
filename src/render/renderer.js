/**
 * Renderer - Canvas 2D rendering for WAR simulation.
 *
 * RESPONSIBILITIES:
 * - Canvas setup & resize (DPR handling)
 * - Owns top-level canvas frame composition
 * - Delegates grid, soldier, inspector and brush drawing to focused methods
 *
 * ARCHITECTURE:
 * - Single CanvasRenderingContext2D
 * - Camera transform applied via setTransform
 * - World-to-screen conversion via Camera
 * - Modular draw functions (separated into draw*.js)
 * - Z-order: Grid → Action arcs → Soldiers → Inspector → Brush preview
 *
 * RENDER PIPELINE (per frame, owned by renderFrame()):
 * 1. clear() - Full canvas clear with background
 * 2. drawGrid() - Battlefield grid
 * 3. drawSoldiers() - Existing debug/action-state pass and soldier bodies
 * 4. drawInspector() and drawHoverSelection() - Single-owner inspector/selection UI
 * 5. drawBrushPreview() - Deployment brush ghost
 *
 * COORDINATE SYSTEM:
 * - World coordinates (simulation space)
 * - Camera: world -> screen via camera.worldToScreen()
 * - Screen coordinates: pixels, origin top-left
 * - Zoom: camera.zoom scales world->screen
 *
 * PERFORMANCE:
 * - Frustum culling: skip soldiers off-screen
 * - Batched draw calls where possible
 * - Minimal state changes
 *
 * @module render/renderer
 */
import { TEAM_RED } from '../sim/constants.js';
import { drawGrid } from './drawGrid.js';
import { drawSoldiers } from './drawSoldiers.js';
import { drawInspector, drawHoverSelection } from './drawInspector.js';
import { drawActionArcs } from './drawActionArcs.js';

/**
 * Renderer - Canvas 2D rendering for WAR simulation.
 */
export class Renderer {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {Camera} camera
   */
  constructor(canvas, camera) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Unable to create a 2D canvas context');
    }
    /** @type {CanvasRenderingContext2D} */
    this.ctx = context;
    this.camera = camera;
  }

  /**
   * Resize canvas to window size, update camera.
   * Handles device pixel ratio (capped at 2x for performance).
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

  /** Clear canvas with background color. */
  clear() {
    const { ctx } = this;
    const w = this.camera.width;
    const h = this.camera.height;
    ctx.setTransform(this.camera.dpr, 0, 0, this.camera.dpr, 0, 0);
    ctx.fillStyle = '#141821';
    ctx.fillRect(0, 0, w, h);
  }

  /**
   * Render one complete canvas frame.
   *
   * Renderer owns the canvas pass order; the game loop supplies a read-only
   * snapshot of the current world and presentation state.
   *
   * @param {Object} frame
   * @param {WorldState} frame.world
   * @param {boolean} frame.debug
   * @param {number} frame.selectedId
   * @param {number} frame.hoverId
   * @param {Object} frame.inspect
   * @param {{x:number,y:number}|null} frame.mouseWorld
   * @param {number} frame.brushSize
   * @param {number} frame.team
   * @param {string} frame.phase
   */
  renderFrame(frame) {
    this.clear();
    this.drawGrid();
    this.drawSoldiers(
      frame.world,
      frame.debug,
      frame.selectedId,
      frame.hoverId,
      frame.inspect
    );
    this.drawBrushPreview(frame.mouseWorld, frame.brushSize, frame.team, frame.phase);
  }

  /** Draw battlefield grid. */
  drawGrid() {
    drawGrid(this.ctx, this.camera);
  }

  /**
   * Draw all soldiers and related overlays.
   *
   * @param {WorldState} state
   * @param {boolean} debug - Show debug overlays (FOV, targets)
   * @param {number} selectedId - Selected soldier index
   * @param {number} hoverId - Hovered soldier index
   * @param {Object} inspect - Inspector overlay flags
   */
  drawSoldiers(state, debug, selectedId, hoverId, inspect) {
    drawSoldiers(this.ctx, this.camera, state, debug);
    drawInspector(
      this.ctx,
      this.camera,
      state,
      selectedId,
      inspect,
      this.camera.width,
      this.camera.height,
      this.camera.zoom
    );
    drawHoverSelection(
      this.ctx,
      this.camera,
      state,
      selectedId,
      hoverId,
      this.camera.width,
      this.camera.height,
      this.camera.zoom
    );
  }

  /**
   * Draw action arcs for all soldiers (windup/active/recovery).
   *
   * @param {WorldState} state
   */
  drawActionArcs(state) {
    drawActionArcs(
      this.ctx,
      this.camera,
      state,
      this.camera.width,
      this.camera.height,
      this.camera.zoom
    );
  }

  /**
   * Draw deployment brush preview.
   *
   * @param {Object} mouseWorld - Mouse world position
   * @param {number} brushSize - Brush size (1, 4, 9, 16)
   * @param {number} team - Team (TEAM_RED or TEAM_BLUE)
   * @param {string} phase - Battle phase
   */
  drawBrushPreview(mouseWorld, brushSize, team, phase) {
    if (!mouseWorld || phase !== 'deployment') {
      return;
    }
    const { ctx, camera } = this;
    const w = camera.width,
      h = camera.height;
    const z = camera.zoom;
    const n = Math.sqrt(brushSize);
    const spacing = 16;
    const offset = (n - 1) * spacing * 0.5;
    const isRed = team === TEAM_RED;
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
