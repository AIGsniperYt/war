/**
 * Camera - World/View transform for WAR simulation.
 * 
 * RESPONSIBILITIES:
 * - World ↔ Screen coordinate transforms
 * - Pan (drag) and zoom (wheel)
 * - Zoom-to-cursor (maintain cursor world position)
 * - Resize handling (viewport dimensions + DPR)
 * 
 * ARCHITECTURE:
 * - World coordinates: simulation space (origin at center)
 * - Screen coordinates: canvas pixels (origin top-left)
 * - Transform: world -> screen: (world - camera) * zoom + viewportCenter
 * - Zoom centered on cursor: adjust camera so cursor world pos stays fixed
 * 
 * COORDINATE SYSTEMS:
 * - World: simulation units, origin at (0,0) = map center
 * - Screen: canvas pixels, origin top-left
 * - Camera: world position of screen center
 * 
 * ZOOM:
 * - Range: 0.25x to 3.5x
 * - Zoom at cursor: adjust camera.x/y so cursor world pos stays fixed
 * 
 * @module render/camera
 */
import { clamp } from '../util/math.js';

/**
 * Camera - World/View transform for WAR simulation.
 */
export class Camera {
  constructor() {
    this.x = 0;           // World X of screen center
    this.y = 0;           // World Y of screen center
    this.zoom = 1;        // Zoom factor (1.0 = 1:1)
    this.minZoom = 0.25;  // Minimum zoom
    this.maxZoom = 3.5;   // Maximum zoom
    this.width = 1;       // Viewport width (screen pixels)
    this.height = 1;      // Viewport height (screen pixels)
    this.dpr = 1;         // Device pixel ratio
  }

  /**
   * Update viewport dimensions.
   * @param {number} width - Viewport width (CSS pixels)
   * @param {number} height - Viewport height (CSS pixels)
   * @param {number} dpr - Device pixel ratio
   */
  resize(width, height, dpr) {
    this.width = width;
    this.height = height;
    this.dpr = dpr || 1;
  }

  /**
   * Convert screen coordinates to world coordinates.
   * 
   * @param {number} sx - Screen X (pixels)
   * @param {number} sy - Screen Y (pixels)
   * @returns {{x: number, y: number}} World coordinates
   */
  screenToWorld(sx, sy) {
    return {
      x: (sx - this.width / 2) / this.zoom + this.x,
      y: (sy - this.height / 2) / this.zoom + this.y,
    };
  }

  /**
   * Convert world coordinates to screen coordinates.
   * 
   * @param {number} wx - World X
   * @param {number} wy - World Y
   * @returns {{x: number, y: number}} Screen coordinates
   */
  worldToScreen(wx, wy) {
    return {
      x: (wx - this.x) * this.zoom + this.width / 2,
      y: (wy - this.y) * this.zoom + this.height / 2,
    };
  }

  /**
   * Pan camera by screen-space delta.
   * 
   * @param {number} dxScreen - Screen X delta (pixels)
   * @param {number} dyScreen - Screen Y delta (pixels)
   */
  pan(dxScreen, dyScreen) {
    this.x -= dxScreen / this.zoom;
    this.y -= dyScreen / this.zoom;
  }

  /**
   * Zoom at screen position (maintains cursor world position).
   * 
   * @param {number} sx - Screen X (pixels)
   * @param {number} sy - Screen Y (pixels)
   * @param {number} factor - Zoom multiplier
   */
  zoomAt(sx, sy, factor) {
    const before = this.screenToWorld(sx, sy);
    this.zoom = clamp(this.zoom * factor, this.minZoom, this.maxZoom);
    const after = this.screenToWorld(sx, sy);
    this.x += before.x - after.x;
    this.y += before.y - after.y;
  }
}