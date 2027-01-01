/**
 * Read-only summary of fixed score-zone ownership.
 *
 * This helper accepts only zone-owner IDs. It deliberately does not read unit
 * positions, company membership, enemy observations, or simulation state, and
 * it does not assign zones or influence simulation decisions.
 *
 * @module sim/scoreZoneCoverage
 */
import { TEAM_RED, TEAM_BLUE } from './constants.js';

/**
 * Count fixed score zones by their existing owner.
 *
 * Owner values are TEAM_RED, TEAM_BLUE, or -1 for an unclaimed zone. The caller
 * owns zone definition and scoring; this function only reports the supplied
 * ownership state.
 *
 * @param {ArrayLike<number>} zoneOwners
 * @returns {{
 *   totalZones: number,
 *   redOwnedZones: number,
 *   blueOwnedZones: number,
 *   neutralZones: number,
 *   redShare: number,
 *   blueShare: number
 * }}
 */
export function summariseScoreZoneOwnership(zoneOwners) {
  if (
    zoneOwners === null ||
    typeof zoneOwners !== 'object' ||
    !Number.isSafeInteger(zoneOwners.length) ||
    zoneOwners.length < 0
  ) {
    throw new TypeError('zoneOwners must be an array-like collection');
  }

  let redOwnedZones = 0;
  let blueOwnedZones = 0;
  let neutralZones = 0;

  for (let index = 0; index < zoneOwners.length; index++) {
    const owner = zoneOwners[index];
    if (owner === TEAM_RED) {
      redOwnedZones++;
    } else if (owner === TEAM_BLUE) {
      blueOwnedZones++;
    } else if (owner === -1) {
      neutralZones++;
    } else {
      throw new RangeError(`Invalid score-zone owner at index ${index}: ${owner}`);
    }
  }

  const totalZones = zoneOwners.length;
  return {
    totalZones,
    redOwnedZones,
    blueOwnedZones,
    neutralZones,
    redShare: totalZones === 0 ? 0 : redOwnedZones / totalZones,
    blueShare: totalZones === 0 ? 0 : blueOwnedZones / totalZones,
  };
}
