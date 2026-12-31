/**
 * Read-only, non-spatial company status projections for the DOM UI.
 *
 * These helpers inspect only team, membership, slot, alive and leader-reference
 * fields. They do not read coordinates or tactical state and never mutate
 * WorldState.
 *
 * @module ui/companyStatus
 */
import { COMPANY_SIZE, TEAM_RED, TEAM_BLUE } from '../sim/constants.js';

function getTeamCompanyData(state, team) {
  if (team === TEAM_RED) {
    return { count: state.redCompanyCount, leaders: state.redCompanyLeader };
  }
  if (team === TEAM_BLUE) {
    return { count: state.blueCompanyCount, leaders: state.blueCompanyLeader };
  }
  return null;
}

function isCurrentLeader(state, team, companyId, leaderId) {
  return (
    Number.isInteger(leaderId) &&
    leaderId >= 0 &&
    leaderId < state.count &&
    !!state.alive[leaderId] &&
    state.team[leaderId] === team &&
    state.companyId[leaderId] === companyId
  );
}

/**
 * Summarise the selected soldier's current company using membership/lifecycle
 * fields only. Dead members remain assigned; aliveCount counts living members.
 *
 * @param {WorldState} state
 * @param {number} soldierId
 * @returns {{assignedCount:number,aliveCount:number,leaderStatus:'Present'|'Vacant'}|null}
 */
export function getCompanySummary(state, soldierId) {
  if (
    !Number.isInteger(soldierId) ||
    soldierId < 0 ||
    soldierId >= state.count
  ) {
    return null;
  }

  const team = state.team[soldierId];
  const companyData = getTeamCompanyData(state, team);
  const companyId = state.companyId[soldierId];
  if (
    !companyData ||
    !Number.isInteger(companyId) ||
    companyId < 0 ||
    companyId >= companyData.count ||
    companyId >= companyData.leaders.length
  ) {
    return null;
  }

  let assignedCount = 0;
  let aliveCount = 0;
  for (let i = 0; i < state.count; i++) {
    if (state.team[i] !== team || state.companyId[i] !== companyId) {
      continue;
    }
    assignedCount++;
    if (state.alive[i]) {
      aliveCount++;
    }
  }

  const leaderId = companyData.leaders[companyId];
  return {
    assignedCount,
    aliveCount,
    leaderStatus: isCurrentLeader(state, team, companyId, leaderId) ? 'Present' : 'Vacant',
  };
}

/**
 * Aggregate company-membership and leader-reference integrity without spatial
 * or tactical inputs. A vacant leader reference is valid only when the
 * company has no living members.
 *
 * @param {WorldState} state
 * @returns {{
 *   companyRecords:number,
 *   assignedMembers:number,
 *   unassignedMembers:number,
 *   membershipIssues:number,
 *   leaderReferencesValid:number,
 *   leaderReferencesVacant:number,
 *   leaderReferencesInvalid:number
 * }}
 */
export function getCompanyIntegritySummary(state) {
  let membershipIssues = 0;

  const boundedCompanyCount = (count, leaders) => {
    if (!Number.isInteger(count) || count < 0) {
      membershipIssues++;
      return 0;
    }
    if (count > leaders.length) {
      membershipIssues++;
      return leaders.length;
    }
    return count;
  };

  const redCount = boundedCompanyCount(state.redCompanyCount, state.redCompanyLeader);
  const blueCount = boundedCompanyCount(state.blueCompanyCount, state.blueCompanyLeader);
  const redCompanies = Array.from({ length: redCount }, () => ({
    assigned: 0,
    alive: 0,
    slots: new Set(),
  }));
  const blueCompanies = Array.from({ length: blueCount }, () => ({
    assigned: 0,
    alive: 0,
    slots: new Set(),
  }));

  let assignedMembers = 0;
  let unassignedMembers = 0;

  for (let i = 0; i < state.count; i++) {
    const team = state.team[i];
    const companyId = state.companyId[i];
    const slot = state.companySlot[i];

    if (team !== TEAM_RED && team !== TEAM_BLUE) {
      membershipIssues++;
      continue;
    }

    if (companyId === -1) {
      unassignedMembers++;
      if (slot !== -1) {
        membershipIssues++;
      }
      continue;
    }

    const companies = team === TEAM_RED ? redCompanies : blueCompanies;
    if (!Number.isInteger(companyId) || companyId < 0 || companyId >= companies.length) {
      membershipIssues++;
      continue;
    }

    const company = companies[companyId];
    assignedMembers++;
    company.assigned++;
    if (state.alive[i]) {
      company.alive++;
    }

    if (
      !Number.isInteger(slot) ||
      slot < 0 ||
      slot >= COMPANY_SIZE ||
      company.slots.has(slot)
    ) {
      membershipIssues++;
    } else {
      company.slots.add(slot);
    }
  }

  let leaderReferencesValid = 0;
  let leaderReferencesVacant = 0;
  let leaderReferencesInvalid = 0;

  const inspectLeaderReferences = (team, leaders, companies) => {
    for (let companyId = 0; companyId < companies.length; companyId++) {
      const leaderId = leaders[companyId];
      if (isCurrentLeader(state, team, companyId, leaderId)) {
        leaderReferencesValid++;
      } else if (leaderId === -1 && companies[companyId].alive === 0) {
        leaderReferencesVacant++;
      } else {
        leaderReferencesInvalid++;
      }
    }
  };

  inspectLeaderReferences(TEAM_RED, state.redCompanyLeader, redCompanies);
  inspectLeaderReferences(TEAM_BLUE, state.blueCompanyLeader, blueCompanies);

  return {
    companyRecords: redCompanies.length + blueCompanies.length,
    assignedMembers,
    unassignedMembers,
    membershipIssues,
    leaderReferencesValid,
    leaderReferencesVacant,
    leaderReferencesInvalid,
  };
}
