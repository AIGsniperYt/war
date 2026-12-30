/**
 * Shared world-to-grid coordinate conversion for simulation influence maps.
 *
 * Grid cell zero is not the world origin: the world origin maps to the
 * middle cell (Math.floor(gridSize / 2)). This keeps negative and positive
 * world coordinates represented by the same grid.
 *
 * Coordinates use floor semantics. Each cell covers:
 * [cellIndex * cellSize, (cellIndex + 1) * cellSize) in world-cell space,
 * after the grid-centre offset is applied.
 *
 * @module sim/grid
 */

/**
 * Convert one world-space axis coordinate into a grid coordinate.
 *
 * @param {number} value - World-space coordinate.
 * @param {number} cellSize - Width/height of a grid cell in world units.
 * @param {number} gridSize - Number of cells along this axis.
 * @returns {number} Grid coordinate; may be outside [0, gridSize).
 */
export function worldToGridCoord(value, cellSize, gridSize) {
  return Math.floor(value / cellSize) + Math.floor(gridSize / 2);
}

/**
 * Convert a world-space position into a flat grid-array index.
 *
 * Returns -1 when the position lies outside the represented grid area.
 * This helper performs no clamping: callers can therefore distinguish
 * positions beyond the grid from positions on its edge.
 *
 * @param {number} x - World-space X coordinate.
 * @param {number} y - World-space Y coordinate.
 * @param {number} cellSize - Width/height of a grid cell in world units.
 * @param {number} gridWidth - Number of grid columns.
 * @param {number} gridHeight - Number of grid rows.
 * @returns {number} Flat array index, or -1 when out of bounds.
 */
export function worldToGridIndex(x, y, cellSize, gridWidth, gridHeight) {
  const gx = Math.floor(x / cellSize) + Math.floor(gridWidth / 2);
  const gy = Math.floor(y / cellSize) + Math.floor(gridHeight / 2);
  if (gx < 0 || gx >= gridWidth || gy < 0 || gy >= gridHeight) {
    return -1;
  }
  return gy * gridWidth + gx;
}
