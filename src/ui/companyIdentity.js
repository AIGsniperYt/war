/**
 * Read-only, non-spatial company identity for a selected soldier.
 *
 * The result is intended for DOM inspector labels. It deliberately contains
 * no coordinates, routes, tactical state or rendering instructions.
 *
 * @param {WorldState} state
 * @param {number} soldierId
 * @returns {{teamLabel:string,companyLabel:string,roleLabel:string,leaderLabel:string}|null}
 */
import { TEAM_RED, TEAM_BLUE } from '../sim/constants.js';

export function getCompanyIdentity(state, soldierId) {
  if (!Number.isInteger(soldierId) || soldierId < 0 || soldierId >= state.count) {
    return null;
  }

  const team = state.team[soldierId];
  const teamLabel =
    team === TEAM_RED
      ? 'Red'
      : team === TEAM_BLUE
        ? 'Blue'
        : 'Unknown';
  const companyId = state.companyId[soldierId];
  if (!Number.isInteger(companyId) || companyId < 0) {
    return {
      teamLabel,
      companyLabel: 'Unassigned',
      roleLabel: '—',
      leaderLabel: '—',
    };
  }

  const leaders =
    team === TEAM_RED
      ? state.redCompanyLeader
      : team === TEAM_BLUE
        ? state.blueCompanyLeader
        : null;
  const companyCount =
    team === TEAM_RED
      ? state.redCompanyCount
      : team === TEAM_BLUE
        ? state.blueCompanyCount
        : 0;

  if (!leaders || companyId >= companyCount || companyId >= leaders.length) {
    return {
      teamLabel,
      companyLabel: 'Unassigned',
      roleLabel: '—',
      leaderLabel: '—',
    };
  }

  const leaderId = leaders[companyId];
  const leaderIsValid =
    Number.isInteger(leaderId) &&
    leaderId >= 0 &&
    leaderId < state.count &&
    !!state.alive[leaderId] &&
    state.team[leaderId] === team &&
    state.companyId[leaderId] === companyId;

  return {
    teamLabel,
    companyLabel: `Company ${companyId}`,
    roleLabel: leaderIsValid && leaderId === soldierId ? 'Leader' : 'Member',
    leaderLabel: leaderIsValid ? `Soldier #${leaderId}` : 'Vacant',
  };
}
