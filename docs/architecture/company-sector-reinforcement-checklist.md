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
- [x] Searched README, BUILD, roadmap, architecture/design/checklist, changelog, simulation comments, main/UI/input/renderer/inspector references. UI/render/input do not currently read company/sector ownership or reinforcement arrays; no sector UI/visual representation is currently exposed.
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
- [x] Traced import edges for the company simulation subsystem and its direct dependencies; the companyCommands, companyLeadership, companyMovement, companySectors, companies, formations and compatibility-barrel graph is acyclic. A complete repository-wide dead-export inventory is not claimed.

## C. Sector geometry and lifecycle

- [x] Implemented deterministic team-local forward/lateral geometry and sector boundaries at battle-start assignment.
- [x] Changed company grouping to contiguous lateral sectors and preserved front-to-back company slots for the 5B vanguard.
- [x] Implemented a principal-spread-axis fallback for degenerate lateral deployments and deterministic fallback when enemy centroid is unavailable.
- [x] Covered mirrored frontline geometry, adjacent sector boundaries, partial final companies and company/formation membership independence in tests.
- [x] Kept ordinary casualties and leader replacement from compacting company IDs or stable member slots.
- [x] Implemented deterministic block-level reorganisation for contiguous eliminated sectors, including persistent team-local owner links and weighted responsibility coverage.
- [x] Added a friendly-centre connectivity graph, isolated-sector state, anchor recovery objectives, and 220/180-unit link hysteresis without enemy-position data.
- [x] Enemy-position-based encirclement/flank-gap detection and proactive sector widening are explicitly deferred; the aggregate warning and abstract connectivity graph do not implement that positional behaviour.
- [x] Rebuild/clear sector state with company assignments and clear temporary reinforcement orders at battle end.
- [x] Add rotated/scattered/map-edge/unequal-team geometry tests, including collinear fallback and finite bounds beyond influence-grid limits.
- [x] Added integration tests for adjacent and edge blocks of simultaneous eliminations, no-safe-owner fallback, repeated transfer of inherited coverage, and multiple separate loss blocks.

## D. Sector need and support requests

- [x] Implemented a combined pressure assessment using leader-visible enemy count, friendly engagement, average morale and forward progress/stagnation.
- [x] Added an aggregate understrength pressure signal at 75% or less of effective sector responsibility (the greater of original assigned size and inherited sector-coverage weight), gated by existing normal-perception visibility; no enemy-position geometry is used.
- [x] Isolated sectors without visible opposition receive a friendly-network recovery objective; isolated sectors under visible pressure request support, and isolated sectors cannot donate.
- [x] Used cached normal leader perception; no omniscient enemy positions/counts are introduced.
- [x] Reused the 0.5-second company command cadence.
- [x] Create/update need values, reduce excess support when need falls, and recall remaining support after 3 stable-free coordination intervals.
- [x] Added integration coverage for leader replacement during active support, several simultaneous requests, casualties in dispatched cohorts, and a fully depleted cohort.
- [ ] Add explicit stale-visibility tests across perception loss and command refresh boundaries.
- [ ] Add evidence that a leader's visible-enemy count remains conservative across perception loss and command refresh boundaries.

## E. Donor safety and detachment selection

- [x] Implemented the mandatory donor-security gate.
- [x] Spare headcount alone cannot make a company eligible; the remaining-force requirement is evaluated after proposed detachment departure.
- [x] Check donor pressure, retreat/stagnation, morale, engagement and visible enemies as part of eligibility.
- [x] Select stable ten-slot company cohorts (not formation groups) and preserve permanent company IDs/slots.
- [x] Prevent duplicate assignments and conflicting cohort orders through one order slot per company cohort.
- [x] Resolve requests deterministically by need and stable IDs; trim over-assignment when requested need decreases, and reject a partially depleted cohort whose living size exceeds the remaining request need.
- [x] Test safe/unsafe donors, no safe donor, minimum support, excess-support return, and reinforcement overriding routine flank movement.
- [x] Integration tests cover several simultaneous requests sharing a donor, one request filled by two donors, multiple active cohorts from one donor, partial/depleted cohorts and leader replacement during reinforcement.

## F. Reserve, patrol, return and priority

- [x] Reserve membership is deterministic: rear 20% of ten-slot company cohorts, with at least one reserve cohort for companies larger than one cohort.
- [x] Non-reserve members follow deterministic sector patrol waypoints when no leader-visible opposition or active company command exists.
- [x] Reserve cohorts remain available without being redirected to patrol waypoints.
- [x] Only the assigned reinforcement cohort follows the receiving-sector objective; return orders steer it back into its original sector interval.
- [x] Preserve the existing individual target, close-threat, strategic, morale, formation and threat-scoring pipeline; existing Charge/Advance/Flank and 5C Skirmisher routing regression tests remain.
- [x] Return to reserve status after a stable-free period and after the cohort returns to its original lateral sector interval.
- [x] Clear temporary orders on reset/company-assignment clear and battle end.
- [x] Integration tests cover donor elimination and simultaneous destination eliminations while support cohorts are in transit.

## G. Regression and consistency checks

- [x] Unit tests cover standard sector geometry, need, donor eligibility, reinforcement routing, return, eliminated-sector absorption, patrol and lifecycle cleanup.
- [x] Added a deterministic lifecycle trace covering request, dispatch, casualty, partial relief, recall, and redeployment while preserving permanent membership and slots.
- [x] Existing property tests confirm target references are valid; casualty handling clears references to a casualty in the existing casualty/morale scan.
- [x] Added two deterministic fast-check properties (45 generated cases each) for ownership/coverage conservation, permanent slot uniqueness, valid reserve/cohort orders, incoming support not exceeding assessed need, finite patrol objectives and finite steering.
- [x] Tests cover team-local state and mirrored sector patrol objectives.
- [x] Add map-edge and arbitrary-orientation boundary cases for sector assignment, including exact influence-grid edges and positions outside the represented grid.
- [x] Regression tests retain Charge/Advance/Flank, 5B leader stations and 5C Skirmisher lanes.
- [x] Final verification on head `73cee07`: 100v100 2.789 ms/step, 200v200 4.832 ms/step, and 500v500 8.915 ms/step; original thresholds unchanged.
- [x] Complete Node suite passed **249 tests, 0 failures** on head `73cee07` (CI run [#52996460729](https://github.com/blusparksepik-bit/WarImproved/actions/runs/52996460729)).
- [x] Blocking TypeScript `checkJs` and ESLint passed on head `73cee07`.
- [ ] Confirm a clean, non-mutating `format:check` after restoring the original CI workflow in Batch 6. The final Batch 4 source and test files match the CI-captured Prettier output; the current workflow still runs the temporary capture step.
- [x] Playwright Chromium browser tests passed on head `73cee07`.
- [x] All three CI jobs passed on head `73cee07` in [run #52996460729](https://github.com/blusparksepik-bit/WarImproved/actions/runs/52996460729).
- [x] Reviewed the 40-file PR changed-path list: changes map to the audited simulation refactor, company/sector modules and tests, app wiring, CI formatting capture and documentation. No unrelated path additions were identified. A full source-wide dead-export inventory is not claimed.
- [x] Reconciled README, BUILD, docs/todo.md, PHASE2_CHECKLIST.md, architecture audit, sector design/checklist, changelog and simulation pipeline comments. PR #6 title/body updated to describe Phases 5A–5D, Batch 3/4 evidence, deferred work and final CI verification.

## H. Completion criteria

- [x] All behaviours in the agreed current scope and mandatory sector-safety invariants are covered by focused unit/integration/property tests. Stale-visibility validation, positional encirclement response and visual enhancements are explicitly deferred.
- [x] Enemy-position-based encirclement/flank-gap detection is explicitly scoped as a possible future game feature; the agreed current implementation is abstract friendly-sector connectivity and recovery.
- [x] The simultaneous-elimination and reinforcement integration gaps in this batch are covered; stale-visibility and property-based cohort/invariant testing remain explicit follow-ups above.
- [x] All three CI jobs passed on implementation head `49dd805` in [run #52994900604](https://github.com/blusparksepik-bit/WarImproved/actions/runs/52994900604). A final documentation/PR-summary commit will be rechecked on its own head.
- [x] Final review confirms PR #6 remains open, draft and unmerged at the time of this checklist update.
