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
 */

/**
 * Draws brush preview during deployment
 * @param {CanvasRenderingContext2D} ctx
 * @param {Camera} camera
 * @param {Object} mouseWorld
 * @param {number} brushSize
 * @param {number} team
 * @param {number} z
 * @param {number} w
 * @param {number} h
 */
export function drawBrushPreview(ctx, camera, mouseWorld, brushSize, team, z, w, h) {
  if (!mouseWorld) return;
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
