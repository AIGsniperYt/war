/**
 * Formation indexing and lifecycle helpers.
 *
 * Formation IDs are local to each team. The shared leader array stores red
 * formations in the first half and blue formations in the second half.
 *
 * @module sim/formations
 */
import { MAX_FORMATIONS_PER_TEAM, TEAM_RED, TEAM_BLUE } from './constants.js';

/**
 * Resolve a team's local formation ID to the combined leader-array index.
 *
 * @param {number} team
 * @param {number} formationId
 * @returns {number} Leader-array index, or -1 for an invalid team/formation.
 */
export function formationLeaderIndex(team, formationId) {
  if (
    !Number.isInteger(formationId) ||
    formationId < 0 ||
    formationId >= MAX_FORMATIONS_PER_TEAM
  ) {
    return -1;
  }
  if (team === TEAM_RED) return formationId;
  if (team === TEAM_BLUE) return MAX_FORMATIONS_PER_TEAM + formationId;
  return -1;
}

/**
 * Reassign a formation to the first living member of the same team and ID.
 * Membership and slots are deliberately left unchanged.
 *
 * @param {WorldState} state
 * @param {number} team
 * @param {number} formationId
 * @returns {number} Replacement soldier index, or -1 if the formation is empty.
 */
export function reassignFormationLeader(state, team, formationId) {
  const leaderIndex = formationLeaderIndex(team, formationId);
  if (leaderIndex < 0) return -1;

  let replacement = -1;
  for (let i = 0; i < state.count; i++) {
    if (
      state.alive[i] &&
      state.team[i] === team &&
      state.formationId[i] === formationId
    ) {
      replacement = i;
      break;
    }
  }

  state.formationLeader[leaderIndex] = replacement;
  return replacement;
}
