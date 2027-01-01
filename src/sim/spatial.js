/**
 * Spatial Hash - Grid-based neighbor queries for O(1) spatial lookups.
 *
 * RESPONSIBILITIES:
 * - Insert soldier positions into grid cells
 * - Query neighbors within radius
 * - Rebuild grid each tick from current positions
 * - Bucket reuse to avoid allocations
 * - Query deduplication via stamp system
 *
 * ARCHITECTURE:
 * - Uniform grid with fixed cell size (SPATIAL_CELL_SIZE = 36)
 * - Hash map: cell coordinate -> array of soldier indices
 * - Rebuild each tick: clear buckets, insert all alive soldiers
 * - Query: compute cell range, collect unique soldiers via stamp system
 * - Deterministic: no RNG, fixed cell size, consistent hashing
 *
 * COMPLEXITY:
 * - Rebuild: O(N) where N = soldier count
 * - Query: O(k) where k = neighbors in radius (typically small)
 * - Memory: O(N) for soldier indices + O(grid cells) for buckets
 *
 * HASH FUNCTION:
 * - 2D coordinate -> uint32 hash
 * - ((cx * 73856093) ^ (cy * 19349663)) >>> 0
 * - Large primes for good distribution
 *
 * @module sim/spatial
 */
import { SPATIAL_CELL_SIZE } from './constants.js';

/**
 * SpatialHash - Grid-based spatial partitioning for neighbor queries.
 */
export class SpatialHash {
  /**
   * @param {number} cellSize - Grid cell size (default: SPATIAL_CELL_SIZE)
   */
  constructor(cellSize = SPATIAL_CELL_SIZE) {
    this.cellSize = cellSize;
    this.invCell = 1 / cellSize;
    this.map = new Map(); // hash -> soldier index array
    this._usedKeys = []; // Keys with non-empty buckets (for fast clear)
    this._queryStamp = 1; // Incrementing stamp for deduplication
    this._stamps = null; // Per-soldier stamp array (lazy init)
  }

  /** Clear all buckets for rebuild. */
  clear() {
    for (let i = 0; i < this._usedKeys.length; i++) {
      const arr = this.map.get(this._usedKeys[i]);
      if (arr) {
        arr.length = 0;
      }
    }
    this._usedKeys.length = 0;
  }

  /**
   * Hash function for cell coordinates.
   * Uses large primes for good distribution.
   *
   * @param {number} cx - Cell X
   * @param {number} cy - Cell Y
   * @returns {number} Hash key
   */
  _key(cx, cy) {
    return ((cx * 73856093) ^ (cy * 19349663)) >>> 0;
  }

  /**
   * Insert soldier into grid cell.
   *
   * @param {number} id - Soldier index
   * @param {number} x - World X
   * @param {number} y - World Y
   */
  insert(id, x, y) {
    const cx = Math.floor(x * this.invCell);
    const cy = Math.floor(y * this.invCell);
    const k = this._key(cx, cy);
    let arr = this.map.get(k);
    if (!arr) {
      arr = [];
      this.map.set(k, arr);
    }
    if (arr.length === 0) {
      this._usedKeys.push(k);
    }
    arr.push(id);
  }

  /**
   * Rebuild entire spatial hash from current soldier positions.
   * Called once per tick before AI/Combat/Physics queries.
   *
   * @param {WorldState} state
   */
  rebuild(state) {
    this.clear();
    for (let i = 0; i < state.count; i++) {
      if (!state.alive[i]) {
        continue;
      }
      this.insert(i, state.x[i], state.y[i]);
    }
  }

  /**
   * Query all soldiers within radius of a point.
   * Uses stamp system for O(1) deduplication.
   *
   * @param {number} x - Query center X
   * @param {number} y - Query center Y
   * @param {number} radius - Query radius
   * @param {number[]} out - Output array (cleared and filled)
   * @returns {number[]} out array with unique soldier indices
   */
  queryRadius(x, y, radius, out) {
    out.length = 0;
    const minCx = Math.floor((x - radius) * this.invCell);
    const maxCx = Math.floor((x + radius) * this.invCell);
    const minCy = Math.floor((y - radius) * this.invCell);
    const maxCy = Math.floor((y + radius) * this.invCell);
    const stamp = ++this._queryStamp;
    if (!this._stamps) {
      this._stamps = new Uint32Array(8192);
    }
    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const arr = this.map.get(this._key(cx, cy));
        if (!arr || arr.length === 0) {
          continue;
        }
        for (let j = 0; j < arr.length; j++) {
          const id = arr[j];
          if (id >= this._stamps.length) {
            // Grow stamp array if needed
            const ns = new Uint32Array(Math.max(id + 1, this._stamps.length * 2));
            ns.set(this._stamps);
            this._stamps = ns;
          }
          if (this._stamps[id] === stamp) {
            continue;
          }
          this._stamps[id] = stamp;
          out.push(id);
        }
      }
    }
    return out;
  }
}
