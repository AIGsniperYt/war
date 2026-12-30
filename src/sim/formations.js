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
  if (!Number.isInteger(formationId) || formationId < 0 || formationId >= MAX_FORMATIONS_PER_TEAM) {
    return -1;
  }
  if (team === TEAM_RED) return formationId;
  if (team === TEAM_BLUE) return MAX_FORMATIONS_PER_TEAM + formationId;
  return -1;
}

/**
 * Promote the first living member of a formation and rebuild its slot order.
 *
 * The new leader takes slot 0. Remaining living members are assigned
 * contiguous slots in stable state-array order, so a promoted follower does
 * not retain an offset intended for its former position.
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
    if (state.alive[i] && state.team[i] === team && state.formationId[i] === formationId) {
      replacement = i;
      break;
    }
  }

  state.formationLeader[leaderIndex] = replacement;
  if (replacement < 0) return -1;

  state.formationSlot[replacement] = 0;
  let nextSlot = 1;
  for (let i = 0; i < state.count; i++) {
    if (
      i !== replacement &&
      state.alive[i] &&
      state.team[i] === team &&
      state.formationId[i] === formationId
    ) {
      state.formationSlot[i] = nextSlot++;
    }
  }

  return replacement;
}
