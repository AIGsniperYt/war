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
 * Draws the battlefield grid
 * @param {CanvasRenderingContext2D} ctx
 * @param {Camera} camera
 */
export function drawGrid(ctx, camera) {
  const w = camera.width;
  const h = camera.height;
  const topLeft = camera.screenToWorld(0, 0);
  const bottomRight = camera.screenToWorld(w, h);
  const grid = 40;
  const startX = Math.floor(topLeft.x / grid) * grid;
  const endX = Math.ceil(bottomRight.x / grid) * grid;
  const startY = Math.floor(topLeft.y / grid) * grid;
  const endY = Math.ceil(bottomRight.y / grid) * grid;

  ctx.save();
  ctx.lineWidth = 1;
  for (let x = startX; x <= endX; x += grid) {
    const sx = (x - camera.x) * camera.zoom + w / 2;
    ctx.strokeStyle =
      Math.round(x / grid) % 5 === 0 ? 'rgba(255,255,255,0.07)' : 'rgba(255,255,255,0.035)';
    ctx.beginPath();
    ctx.moveTo(sx, 0);
    ctx.lineTo(sx, h);
    ctx.stroke();
  }
  for (let y = startY; y <= endY; y += grid) {
    const sy = (y - camera.y) * camera.zoom + h / 2;
    ctx.strokeStyle =
      Math.round(y / grid) % 5 === 0 ? 'rgba(255,255,255,0.07)' : 'rgba(255,255,255,0.035)';
    ctx.beginPath();
    ctx.moveTo(0, sy);
    ctx.lineTo(w, sy);
    ctx.stroke();
  }
  ctx.restore();
}
