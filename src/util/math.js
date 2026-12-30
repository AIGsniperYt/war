/**
 * Math utilities - Common geometric and trigonometric functions.
 *
 * @module util/math
 */

export const TAU = Math.PI * 2;

/**
 * Clamp value between min and max.
 * @param {number} v - Value
 * @param {number} min - Minimum
 * @param {number} max - Maximum
 * @returns {number} Clamped value
 */
export function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

/**
 * Linear interpolation.
 * @param {number} a - Start
 * @param {number} b - End
 * @param {number} t - Interpolation factor [0,1]
 * @returns {number} Interpolated value
 */
export function lerp(a, b, t) {
  return a + (b - a) * t;
}

/**
 * Squared length of 2D vector.
 * @param {number} x
 * @param {number} y
 * @returns {number} Squared length
 */
export function lengthSq(x, y) {
  return x * x + y * y;
}

/**
 * Length of 2D vector.
 * @param {number} x
 * @param {number} y
 * @returns {number} Length
 */
export function length(x, y) {
  return Math.sqrt(x * x + y * y);
}

/**
 * Normalize 2D vector.
 * @param {number} x
 * @param {number} y
 * @returns {{x: number, y: number}} Normalized vector (or {0,0} if zero)
 */
export function normalize(x, y) {
  const l = Math.sqrt(x * x + y * y);
  if (l <= 1e-8) {
    return { x: 0, y: 0 };
  }
  return { x: x / l, y: y / l };
}

/**
 * Dot product of two 2D vectors.
 * @param {number} ax
 * @param {number} ay
 * @param {number} bx
 * @param {number} by
 * @returns {number} Dot product
 */
export function dot(ax, ay, bx, by) {
  return ax * bx + ay * by;
}

/**
 * Wrap angle to [-PI, PI].
 * @param {number} a - Angle in radians
 * @returns {number} Wrapped angle
 */
export function wrapAngle(a) {
  let r = a % TAU;
  if (r > Math.PI) {
    r -= TAU;
  }
  if (r < -Math.PI) {
    r += TAU;
  }
  return r;
}

/**
 * Signed angle difference (a -> b) in [-PI, PI].
 * @param {number} a - From angle
 * @param {number} b - To angle
 * @returns {number} Signed difference
 */
export function angleDiff(a, b) {
  let diff = b - a;
  while (diff > Math.PI) {
    diff -= TAU;
  }
  while (diff < -Math.PI) {
    diff += TAU;
  }
  return diff;
}

/**
 * Rotate angle towards target by at most maxDelta.
 * @param {number} current - Current angle
 * @param {number} target - Target angle
 * @param {number} maxDelta - Maximum rotation (radians)
 * @returns {number} New angle
 */
export function rotateTowards(current, target, maxDelta) {
  const diff = angleDiff(current, target);
  const ad = Math.abs(diff);
  if (ad <= maxDelta) {
    return wrapAngle(target);
  }
  return wrapAngle(current + Math.sign(diff) * maxDelta);
}

/**
 * Squared distance between two points.
 * @param {number} ax
 * @param {number} ay
 * @param {number} bx
 * @param {number} by
 * @returns {number} Squared distance
 */
export function distSq(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

/**
 * Angle from point A to point B.
 * @param {number} ax
 * @param {number} ay
 * @param {number} bx
 * @param {number} by
 * @returns {number} Angle in radians
 */
export function angleTo(ax, ay, bx, by) {
  return Math.atan2(by - ay, bx - ax);
}
