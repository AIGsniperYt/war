# Phase 5D — Company Sectors and Reinforcement Checklist

Track implementation and verification here. Check an item only when the code and its evidence have been reviewed. The design authority is [company-sector-reinforcement-design.md](./company-sector-reinforcement-design.md).

## A. Preflight trace and architecture

- [ ] Confirm PR #6 head and branch before editing; preserve the existing PR and do not merge it.
- [ ] Trace every import/export of `companyAI.js` and every direct consumer.
- [ ] Trace company state creation, assignment, update, read, copy/swap-remove, leader replacement, reset, restore, clear and battle-end lifecycle.
- [ ] Trace formation assignment and leader replacement independently from company assignment.
- [ ] Verify whether a 10-soldier formation can contain members from more than one company; never assume formation/company alignment.
- [ ] Measure company centroids and lateral spread for front-line, deep, scattered, partial, unequal and mirrored deployments.
- [ ] Trace every movement priority gate: individual target, strategic gradient, close-enemy repulsion, company steering, morale, formation bias and threat scoring.
- [ ] Trace death handling, empty-company handling, leader promotion, deployment edits, battle restart and winner cleanup.
- [ ] Search tests, render/UI code, comments, README, architecture audit, roadmap and changelog for affected terminology/imports.
- [ ] Record the current full-suite and benchmark baseline before behavioural changes.

## B. Design and module split

- [ ] Add and review the design document and this checklist in the repository.
- [ ] Extract command decisions into `companyCommands.js`.
- [ ] Extract vanguard/leader-anchor logic into `companyLeadership.js`.
- [ ] Extract member steering and Skirmisher flank routing into `companyMovement.js`.
- [ ] Add `companySectors.js` for new sector/reinforcement responsibilities without duplicating WorldState ownership.
- [ ] Update `ai.js`, `sim.js`, and all tests to import from the correct modules in the same change.
- [ ] Remove the old combined module or make any remaining compatibility barrel explicit and unused internally.
- [ ] Update all affected comments, JSDoc, module headers, flowcharts and architecture notes.
- [ ] Verify there are no stale imports, dead exports, circular dependencies or duplicate state owners.

## C. Sector geometry and lifecycle

- [ ] Implement deterministic team-local sector geometry from a documented deployment frame.
- [ ] Prove sector allocation is compatible with actual company spatial distribution; do not use company ID as a substitute for geometry without evidence.
- [ ] Handle arbitrary/degenerate deployment orientation and a deterministic fallback.
- [ ] Handle one company, multiple companies, partial companies, empty companies and asymmetric team sizes.
- [ ] Keep ordinary casualties and leader replacement from reassigning sector ownership.
- [ ] Add an explicit minimal emergency reorganisation path for eliminated companies, uncovered sectors and encirclement risk.
- [ ] Clear/rebuild sector state correctly on deployment edits, reset, restore, clear, restart and battle end.
- [ ] Add deterministic repeatability and red/blue mirror tests.

## D. Sector need and support requests

- [ ] Add a combined need assessment using relative visible strength, engagement, progress/ground and available morale/threat signals.
- [ ] Respect the existing perception model; no omniscient enemy counts or positions.
- [ ] Reuse the existing company command cadence or justify and test a separate cadence.
- [ ] Add request creation, update, expiry and clearing when the sector stabilises.
- [ ] Test stale visibility, no visible enemies, lost leader, dead/empty company and simultaneous requests.

## E. Donor safety and detachment selection

- [ ] Implement and document the mandatory donor-security check.
- [ ] Prove spare headcount alone cannot make a company eligible.
- [ ] Assess the donor's own sector after the proposed detachment leaves.
- [ ] Select the smallest meaningful deterministic detachment.
- [ ] Preserve permanent company IDs/slots during temporary reinforcement.
- [ ] Resolve formation/company membership mismatch without splitting existing formations silently.
- [ ] Prevent one detachment from being dispatched twice or assigned to conflicting destinations.
- [ ] Prevent several donors from sending more troops than the receiving sector needs.
- [ ] Test safe/unsafe donors, multiple donors, multiple requests, partial detachments, boundary distances and tie-breaks.

## F. Reserve, patrol, return and priority

- [ ] Define deterministic reserve membership/count and keep reserves within their owner's responsibility until dispatched.
- [ ] Route remaining non-reserve troops to patrol/hold their sector when no higher-priority order exists.
- [ ] Apply reinforcement objectives only to the assigned detachment.
- [ ] Preserve individual target priority, close-threat response, strategic gradients, morale, formation behaviour, Skirmisher flank routing and threat scoring.
- [ ] Add return-to-origin behaviour when support is no longer needed.
- [ ] Use send/recall hysteresis and a stable reassessment interval to prevent oscillation.
- [ ] Restore the detachment's prior reserve/patrol status on return unless a newer order supersedes it.
- [ ] Test reset, casualty, leader replacement, destination loss, origin loss and battle-end cleanup.

## G. Regression and consistency checks

- [ ] Unit tests cover sector geometry, ownership, need assessment, donor eligibility, detachment choice, reserve/patrol and return transitions.
- [ ] Integration tests cover complete battles with reinforcement requests and successful/denied reinforcement.
- [ ] Property tests cover valid IDs, finite objectives, team isolation, no duplicate assignment and state bounds.
- [ ] Lifecycle tests cover reset/restore/clear, deployment edits, death, leader replacement and eliminated companies.
- [ ] Determinism tests compare repeated identical deployments and repeated simulation runs.
- [ ] Mirror tests verify red/blue symmetry where expected.
- [ ] Boundary tests cover map/grid edges and degenerate deployments.
- [ ] Regression tests prove existing Charge/Advance/Flank, 5B leader stations and 5C Skirmisher lanes remain correct.
- [ ] Re-run and compare the performance baseline at 100v100, 200v200 and 500v500; do not change thresholds merely to pass.
- [ ] Run `npm test`.
- [ ] Run `npm run typecheck`.
- [ ] Run `npm run lint`.
- [ ] Run `npm run format:check`.
- [ ] Run `npm run test:browser`.
- [ ] Run `npm run bench:headless`.
- [ ] Run the repository CI workflow on the final PR head and inspect all job results/logs.
- [ ] Inspect the final PR diff for unrelated changes, outdated comments/docs, stale references, test gaps and performance regressions.
- [ ] Update README, `docs/todo.md`, architecture audit and PR body to report only verified work.

## H. Completion criteria

- [ ] All agreed gameplay requirements in the design document are implemented.
- [ ] All mandatory consistency checks above are complete or explicitly documented as blocked with evidence.
- [ ] Full CI passes on the final commit.
- [ ] Final review confirms the PR remains open, draft and unmerged.
