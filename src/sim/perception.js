/**
 * Shared field-of-view visibility rules for individual and company-level perception.
 *
 * Company commanders currently use their own normal soldier perception config.
 * Enhanced commander perception is deliberately a later stage.
 *
 * @module sim/perception
 */
import { angleDiff } from '../util/math.js';

/**
 * Return whether observer can see target using the observer's own range and FOV.
 *
 * @param {WorldState} state
 * @param {number} observer
 * @param {number} target
 * @returns {boolean}
 */
export function canSee(state, observer, target) {
  const cfg = state.configOf(observer);
  const dx = state.x[target] - state.x[observer];
  const dy = state.y[target] - state.y[observer];
  const distanceSq = dx * dx + dy * dy;
  const range = cfg.perceptionRange;
  if (distanceSq > range * range) return false;
  const angle = Math.atan2(dy, dx);
  return Math.abs(angleDiff(state.facing[observer], angle)) <= cfg.fov * 0.5;
}
