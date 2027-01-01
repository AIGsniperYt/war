/**
 * Company leader indexing and lifecycle helpers.
 *
 * Company IDs are local to each team. The leader arrays are separate, so the
 * same company ID can safely exist on both sides.
 *
 * @module sim/companies
 */
import { TEAM_RED, TEAM_BLUE } from './constants.js';

/**
 * Resolve a team's local company ID to an index in that team's leader array.
 *
 * @param {WorldState} state
 * @param {number} team
 * @param {number} companyId
 * @returns {number} Team-local leader-array index, or -1 when invalid.
 */
export function companyLeaderIndex(state, team, companyId) {
  if (!Number.isInteger(companyId) || companyId < 0) return -1;

  if (team === TEAM_RED) {
    return companyId < state.redCompanyCount && companyId < state.redCompanyLeader.length
      ? companyId
      : -1;
  }
  if (team === TEAM_BLUE) {
    return companyId < state.blueCompanyCount && companyId < state.blueCompanyLeader.length
      ? companyId
      : -1;
  }
  return -1;
}

/**
 * Promote the earliest surviving member of a company.
 *
 * Membership and companySlot values are deliberately not changed on death:
 * they describe the original, deterministic assignment. Replacement chooses
 * the lowest surviving companySlot, then the lower current state index as a
 * deterministic tie-breaker. An empty company keeps its ID/count and stores
 * leader -1 rather than compacting later companies.
 *
 * @param {WorldState} state
 * @param {number} team
 * @param {number} companyId
 * @returns {number} Replacement soldier index, or -1 when the company is empty/invalid.
 */
export function reassignCompanyLeader(state, team, companyId) {
  const leaderIndex = companyLeaderIndex(state, team, companyId);
  if (leaderIndex < 0) return -1;

  const leaders = team === TEAM_RED ? state.redCompanyLeader : state.blueCompanyLeader;
  let replacement = -1;
  let bestSlot = Infinity;

  for (let i = 0; i < state.count; i++) {
    if (!state.alive[i] || state.team[i] !== team || state.companyId[i] !== companyId) {
      continue;
    }

    const slot =
      Number.isInteger(state.companySlot[i]) && state.companySlot[i] >= 0
        ? state.companySlot[i]
        : Number.MAX_SAFE_INTEGER;
    if (slot < bestSlot || (slot === bestSlot && (replacement < 0 || i < replacement))) {
      bestSlot = slot;
      replacement = i;
    }
  }

  leaders[leaderIndex] = replacement;
  return replacement;
}
