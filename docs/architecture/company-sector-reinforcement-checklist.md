# Phase 5D — Company Sectors and Reinforcement Checklist

Track implementation and verification here. Check an item only when the code and its evidence have been reviewed. The design authority is company-sector-reinforcement-design.md.

## A. Preflight trace and architecture

- [x] Confirmed work is on the existing PR #6 branch; PR remains open, draft and unmerged.
- [x] Traced the former companyAI.js exports and all in-repository consumers.
- [x] Traced company state creation, assignment, update, reads, reset, restore/deployment lifecycle, clear and battle-end cleanup.
- [x] Traced formation assignment and leader replacement independently from company assignment.
- [x] Verified and tested that formation membership can cross company boundaries; reinforcement does not use formationId.
- [x] Traced movement priority: individual targets, strategic gradients, close-enemy repulsion, company steering, morale, formation bias and threat scoring.
- [x] Traced casualty handling, leader replacement, empty-company handling, deployment removal, battle restart and winner cleanup.
- [x] Complete the expanded geometry matrix for rotated, scattered, influence-grid-edge and highly uneven deployments; verify rotation/translation invariance, canonical lane reversal, finite bounds and collinear fallback.
- [ ] Complete a final docs/UI/render/changelog search for every old description after the final documentation commit.
- [x] Recorded the Phase 5C pre-change performance baseline and retained all original performance thresholds.

## B. Design and module split

- [x] Added this design document and the progress checklist before behavioural implementation.
- [x] Extracted command decisions into companyCommands.js.
- [x] Extracted vanguard/leader-anchor logic into companyLeadership.js.
- [x] Extracted member steering and Skirmisher flank routing into companyMovement.js.
- [x] Added companySectors.js for sector and reinforcement coordination; mutable state remains owned by WorldState.
- [x] Updated ai.js, sim.js, and direct tests to import from the owning modules in the same refactor.
- [x] Kept companyAI.js as a documented compatibility barrel; internal imports no longer depend on it.
- [x] Updated affected module headers, JSDoc, comments and simulation-order notes.
- [ ] Complete the final whole-repository dead-export/circular-dependency scan after documentation updates.

## C. Sector geometry and lifecycle

- [x] Implemented deterministic team-local forward/lateral geometry and sector boundaries at battle-start assignment.
- [x] Changed company grouping to contiguous lateral sectors and preserved front-to-back company slots for the 5B vanguard.
- [x] Implemented a principal-spread-axis fallback for degenerate lateral deployments and deterministic fallback when enemy centroid is unavailable.
- [x] Covered mirrored frontline geometry, adjacent sector boundaries, partial final companies and company/formation membership independence in tests.
- [x] Kept ordinary casualties and leader replacement from compacting company IDs or stable member slots.
- [x] Implemented deterministic adjacent-sector absorption when a company is eliminated.
- [x] Added a friendly-centre connectivity graph, isolated-sector state, anchor recovery objectives, and 220/180-unit link hysteresis without enemy-position data.
- [ ] Enemy-position-based encirclement/flank-gap detection and emergency sector widening remain out of scope; the aggregate warning and abstract connectivity graph do not implement that positional behaviour.
- [x] Rebuild/clear sector state with company assignments and clear temporary reinforcement orders at battle end.
- [x] Add rotated/scattered/map-edge/unequal-team geometry tests, including collinear fallback and finite bounds beyond influence-grid limits.
- [ ] Add multiple-simultaneous-elimination geometry/reorganisation tests.

## D. Sector need and support requests

- [x] Implemented a combined pressure assessment using leader-visible enemy count, friendly engagement, average morale and forward progress/stagnation.
- [x] Added an aggregate understrength pressure signal at 75% or less of assigned company strength, gated by existing normal-perception visibility; no enemy-position geometry is used.
- [x] Isolated sectors without visible opposition receive a friendly-network recovery objective; isolated sectors under visible pressure request support, and isolated sectors cannot donate.
- [x] Used cached normal leader perception; no omniscient enemy positions/counts are introduced.
- [x] Reused the 0.5-second company command cadence.
- [x] Create/update need values, reduce excess support when need falls, and recall remaining support after 3 stable-free coordination intervals.
- [ ] Add explicit stale-visibility, lost-leader, several-simultaneous-request and high-casualty integration tests.
- [ ] Add evidence that a leader's visible-enemy count remains conservative across perception loss and command refresh boundaries.

## E. Donor safety and detachment selection

- [x] Implemented the mandatory donor-security gate.
- [x] Spare headcount alone cannot make a company eligible; the remaining-force requirement is evaluated after proposed detachment departure.
- [x] Check donor pressure, retreat/stagnation, morale, engagement and visible enemies as part of eligibility.
- [x] Select stable ten-slot company cohorts (not formation groups) and preserve permanent company IDs/slots.
- [x] Prevent duplicate assignments and conflicting cohort orders through one order slot per company cohort.
- [x] Resolve requests deterministically by need and stable IDs; trim over-assignment when requested need decreases.
- [x] Test safe/unsafe donors, no safe donor, minimum support, excess-support return, and reinforcement overriding routine flank movement.
- [ ] Expand tests for several simultaneous requests, two donors, a donor with multiple active cohorts, partial/depleted cohorts and leader replacement during reinforcement.

## F. Reserve, patrol, return and priority

- [x] Reserve membership is deterministic: rear 20% of ten-slot company cohorts, with at least one reserve cohort for companies larger than one cohort.
- [x] Non-reserve members follow deterministic sector patrol waypoints when no leader-visible opposition or active company command exists.
- [x] Reserve cohorts remain available without being redirected to patrol waypoints.
- [x] Only the assigned reinforcement cohort follows the receiving-sector objective; return orders steer it back into its original sector interval.
- [x] Preserve the existing individual target, close-threat, strategic, morale, formation and threat-scoring pipeline; existing Charge/Advance/Flank and 5C Skirmisher routing regression tests remain.
- [x] Return to reserve status after a stable-free period and after the cohort returns to its original lateral sector interval.
- [x] Clear temporary orders on reset/company-assignment clear and battle end.
- [ ] Add more lifecycle coverage for a donor or destination being eliminated while support is in transit.

## G. Regression and consistency checks

- [x] Unit tests cover standard sector geometry, need, donor eligibility, reinforcement routing, return, eliminated-sector absorption, patrol and lifecycle cleanup.
- [ ] Add a complete long-running integration battle that exercises request, dispatch, casualty, partial relief, recall and redeployment in one scenario.
- [x] Existing property tests confirm target references are valid; casualty handling clears references to a casualty in the existing casualty/morale scan.
- [ ] Add dedicated property tests for cohort-order bounds, finite patrol waypoints, and no duplicate or over-capacity assignments across many randomised deployments.
- [x] Tests cover team-local state and mirrored sector patrol objectives.
- [x] Add map-edge and arbitrary-orientation boundary cases for sector assignment, including exact influence-grid edges and positions outside the represented grid.
- [x] Regression tests retain Charge/Advance/Flank, 5B leader stations and 5C Skirmisher lanes.
- [x] Benchmarks pass on the final verified Batch 2 head: 100v100 3.339 ms/step, 200v200 8.107 ms/step, and 500v500 14.446 ms/step; original thresholds unchanged. The 200v200 result is close to its 8.125 ms threshold and should be watched in later performance runs.
- [x] Complete Node suite passed **231 tests, 0 failures** on final verified head `f31aae5` (CI run #52986618790).
- [x] Blocking TypeScript `checkJs` passed on the final verified head.
- [x] ESLint passed on the final verified head.
- [ ] Confirm a clean, non-mutating `format:check` after restoring the original CI workflow; run #52986618790 passed formatting after the existing temporary capture step, and `companyAssignment.test.js` is committed in Prettier format.
- [x] Playwright Chromium browser tests passed on the final verified head.
- [x] Inspected the complete CI result on the exact final PR head; all three jobs passed in [run #52986618790](https://github.com/blusparksepik-bit/WarImproved/actions/runs/52986618790).
- [ ] Inspect the final PR diff for unrelated changes, stale comments/docs, dead exports and remaining test gaps.
- [ ] Update README, docs/todo.md, architecture audit and PR body from final verified CI evidence.

## H. Completion criteria

- [ ] All agreed behaviours and mandatory safety-of-sector invariant are implemented and covered.
- [x] Enemy-position-based encirclement/flank-gap detection is explicitly scoped as a possible future game feature; the agreed current implementation is abstract friendly-sector connectivity and recovery.
- [ ] Remaining geometry/integration coverage is complete or explicitly recorded as follow-up.
- [x] Full CI passes on the final PR head (all three jobs passed in run #52986618790).
- [ ] Final review confirms PR #6 remains open, draft and unmerged.
