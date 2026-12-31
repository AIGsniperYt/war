# Company Command AI — Four-Mode Design

**Stage:** 4A design baseline; 4B implementation in progress  
**Status:** The four-mode design remains unimplemented. The current PR contains a partial 4B objective-ownership refactor and its regression tests; see §14 for the consistency audit.  
**Branch:** `docs/stage-0-architecture-audit`  
**Scope:** Replace the current intellect-to-command mapping with four abstract company command modes while preserving useful Charge and Flank behaviour and protecting the existing individual AI and sector systems.

## 1. Purpose and governing requirements

The original Stage 4 requirement is to introduce explainable company-level decisions. Every soldier has an 8-bit intellect rating, but **only the current company leader's intellect may influence the company's high-level decision-making**.

The three attributes remain distinct:

| Attribute | Responsibility |
|---|---|
| Intellect | Quality and complexity of company-level decisions |
| Aggression | Willingness to pursue engagements |
| Morale | Reliability of individual soldier behaviour |

The four primary command modes are:

- **Advance:** progress towards a designated game objective.
- **Hold:** maintain a designated objective or assigned area.
- **Regroup:** restore company cohesion around a deterministic rally objective.
- **Reposition:** select a different suitable objective or movement destination.

These are abstract fictional game commands. They do not replace individual perception, target selection, actions, collision avoidance, morale, formation behaviour or physics.

The `NONE` value remains an internal sentinel for an invalid, empty or not-yet-issued command. It is not a fifth gameplay mode.

## 2. Current implementation — baseline to preserve during the redesign

The current production implementation is a deterministic three-command system:

| Current intellect | Current intent | Current objective |
|---|---|---|
| 0–84 | Charge | Nearest visible enemy |
| 85–169 | Advance | Centroid of enemies visible to the leader |
| 170–255 | Flank | Lateral offset from that visible-enemy centroid |

With no visible enemies, the current selector issues Advance towards `(0, 0)`.

The selector reads the current leader's intellect, observes enemies through the leader's ordinary perception range and field of view, and re-evaluates every 0.5 seconds unless the leader changes. It stores the team-local intent, objective, flank direction, timer, issuing leader and cached visible-enemy count.

The existing behaviours are valuable and should not be discarded:

- **Charge** is retained as an aggressive Advance / engagement behaviour, not as a primary command selected merely because intellect is low. Its nearest-visible-enemy objective calculation is a candidate to preserve.
- **Flank** is retained as a lateral objective / routing behaviour associated with Reposition, not as a primary command selected merely because intellect is high. Its deterministic lateral geometry and selected Skirmisher lanes should be preserved where compatible.

This mapping is a design direction. Stage 4B must confirm the exact representation and transitions before changing production code.

## 3. Proposed four-mode semantics

### 3.1 Advance

The company progresses towards its current valid game objective. The objective may be the existing central capture objective, a visible-opponent-derived destination, or another explicitly selected game objective.

The existing Charge behaviour may be used as an aggressive engagement style within Advance. It must not become synonymous with low intellect.

### 3.2 Hold

The company maintains its designated objective or assigned sector. A Hold order controls the company's shared movement intention; it does **not** disable individual soldiers' perception, target selection, immediate combat response, local separation or threat avoidance.

A Hold objective must remain stable unless a declared higher-priority override applies. It must not drift because of incidental changes in visible-enemy centroids.

### 3.3 Regroup

The company temporarily prioritises restoring cohesion around a deterministic rally objective derived from company state.

The rally objective must not be the physical position of the leader, and it must not cause all members to converge on one point. Individual movement continues to use existing spacing, formation and target priorities. The regroup trigger must measure cohesion explicitly; low morale alone is not a substitute for measuring cohesion.

The exact cohesion metric, entry threshold, exit threshold and rally-point calculation remain to be specified and tested in Stage 4B.

### 3.4 Reposition

The company chooses a different suitable destination when its current objective is no longer appropriate. Existing lateral Flank geometry is a candidate Reposition behaviour. A lateral route is not automatically appropriate for every company or every situation.

The validity test for the current objective, alternative selection, deterministic tie-breaking and switching thresholds remain to be specified and tested in Stage 4B.

## 4. Intellect, aggression and morale

### 4.1 Intellect

The current boundaries are retained as the initial decision-capability bands:

- Low: 0–84
- Mid: 85–169
- High: 170–255

They must no longer map directly to Charge, Advance and Flank. A leader in any band may select any of the four commands when the available game state warrants it.

The bands should instead determine how much available company-state information is considered and how carefully competing options are evaluated. A working progression is:

- Low: immediate leader-visible information and simple company-state checks.
- Mid: additionally considers company cohesion and recent progress.
- High: additionally considers objective suitability and available sector / congestion context.

The precise inputs must be limited to information already available to the simulation and be justified by tests. Intellect must not provide hidden enemy information, random advantages, arbitrary movement buffs or guaranteed access to a particular command.

Only `state.intellect[currentLeader]` is authoritative for the company. Non-leader intellect values must not influence the command decision. A leader replacement must trigger an immediate fresh decision.

### 4.2 Aggression

Archetype configuration currently contains aggression values. The company command selector does not read aggression when choosing its current intent. Before reusing aggression for Charge or any engagement behaviour, Stage 4B must trace all existing consumers and establish what the value currently means in the individual AI.

Do not infer a company-wide aggression score, use the leader's archetype aggression as a proxy for all members, or couple aggression to intellect without a separate explicit design decision. Tests must prove that changing intellect does not silently change aggression and vice versa.

### 4.3 Morale

Morale remains per-soldier state. It already affects individual steering, and sector assessment uses aggregate morale information. Regroup may consider cohesion and morale as separate signals, but must not treat a low morale value by itself as proof that a company is physically dispersed.

## 5. Perception, stale observations and deterministic decisions

Company decisions must continue to use only the current leader's normal perception rules through `canSee()`. No omniscient enemy coordinates or full opposing-team state may be introduced.

The current command pass samples visible enemies on its 0.5-second cadence. The cached visible-enemy count is also consumed by sector coordination. The current state does not store a last-seen enemy snapshot or a separate observation timestamp.

**No visible enemy is not evidence that an area is safe.** It means only that the leader currently has no visible enemy under its normal range and field-of-view rules. The new design must define a deterministic no-observation fallback and freshness policy; it must not convert lost visibility into a false safety conclusion or erase valid sector pressure without an explicit rule.

The command update cadence should initially remain 0.5 seconds. A leader change continues to force immediate reevaluation. Add deterministic hysteresis / transition stability so small changes around a threshold do not cause rapid command oscillation. Entry and exit conditions must be separately testable; exact thresholds are not fixed by this Stage 4A document.

## 6. Critical objective ownership and priority issue

The original implementation had multiple systems writing the same `redCompanyObjectiveX/Y` and `blueCompanyObjectiveX/Y` arrays. That shared-write conflict has been **partially resolved on PR #6** with separate proposal arrays and one resolver:

- `companyCommands.js` writes only `red/blueCompanyCommandObjectiveX/Y`.
- `companySectors.js` writes only `red/blueCompanySectorObjectiveX/Y` and the corresponding validity flags.
- `resolveCompanyObjectives()` writes the effective `red/blueCompanyObjectiveX/Y` after command and sector coordination have run.
- `companyMovement.js` and `companyLeadership.js` consume only the effective objective.

The resolver currently preserves the old baseline: explicit command objectives win; sector recovery/patrol is selected when no command is active, or for the legacy multi-company Advance fallback when the leader's cached visible-enemy count is zero. Temporary support/return/reserve cohort orders still take priority in the movement consumer.

This resolves the shared-write defect, but does **not** complete the intended four-mode priority policy. Hold, Regroup and Reposition still need explicit objective and leader-anchor semantics.

The intended priority for the four-mode implementation is:

1. Valid temporary reinforcement, return or reserve orders for the affected cohort retain their documented priority.
2. The selected primary company command determines the ordinary company objective.
3. Sector recovery or patrol objectives provide a defined fallback / sector-specific override, rather than silently replacing an explicit Hold or Regroup objective.
4. Sector-boundary guidance remains additive and non-blocking.

The exact policy for an isolated company, a Hold order, and a Regroup order must be agreed in Stage 4B. The resolver must be deterministic and observable in tests.

## 7. Current simulation data flow

The current fixed-step pipeline is:

```text
SpatialHash.rebuild
  -> updateCompanyCommands
  -> updateCompanySectorCoordination
  -> resolveCompanyObjectives
  -> updateCompanyLeaderAnchors
  -> updateAI
  -> updateCombat / leader replacement
  -> updatePhysics
  -> grid decay and morale
```

The command pass runs before sector coordination. The objective resolver then combines the independently owned command and sector proposals before leader-anchor refresh and individual movement. This makes objective precedence explicit; the current resolver preserves legacy behaviour and must be extended with tested Hold, Regroup and Reposition semantics.

Individual AI preserves its existing priorities:

- Company leaders use their behind-vanguard station and retain normal perception / tactical actions.
- Non-leader members receive company steering only when target-free and without a dominant strategic gradient or close-enemy avoidance condition.
- Valid individual targets remain authoritative.
- Morale scaling, formation bias, threat scoring and physics remain downstream.

The four-mode redesign must preserve this layering. Company commands must not write individual targets, actions, movement vectors or formation membership.

## 8. Component impact map

| Component | Current responsibility | Stage 4B impact / required review |
|---|---|---|
| `src/sim/constants.js` | Intellect boundaries, command enum and Charge / Flank tuning | Introduce four primary modes and separate behaviour identifiers without breaking existing constants prematurely. |
| `src/sim/state.js` | Per-soldier intellect; team-local command, sector and effective objective arrays, timer, leader and visibility arrays; lifecycle clearing | Separate proposal/effective objective state is implemented and reset. Add four-mode, observation-age, hysteresis and cohesion fields only with explicit lifecycle handling. |
| `src/sim/companyCommands.js` | Leader validation, normal perception, visible-enemy aggregation, command choice and timer | Replace fixed intellect-to-command mapping with a deterministic four-mode decision policy, hysteresis and defined no-observation handling. |
| `src/sim/perception.js` | Shared range and field-of-view rule | Preserve as the only company observation rule; add tests for visibility changes across refresh boundaries. |
| `src/sim/companies.js` and `src/sim/combat.js` | Leader selection, death and replacement | Ensure replacement leader's intellect is used immediately and old command/observation state cannot leak. |
| `src/sim/companySectors.js` | Support orders, recovery, patrol and sector state | Sector proposal ownership is separated; define how each new command interacts with sector fallback/override policy. |
| `src/sim/companyMovement.js` | Member steering, temporary sector orders, Flank lanes | Consume all four modes while preserving Charge and Flank as behaviours; test each mode through the existing priority gates. |
| `src/sim/companyLeadership.js` | Leader station and orientation derived from company objective | Verify Hold, Regroup and Reposition do not create invalid stations or misleading facing. |
| `src/sim/ai.js` | Individual perception, target/action choice and steering priorities | Preserve target, strategic-gradient, close-threat, morale, formation and threat-scoring order. |
| `src/sim/sim.js` | Fixed-step ordering and 0.5-second update cadence | Keep ordering explicit; change only if the objective resolver requires it and tests prove the new order. |
| Renderer / inspector / UI | Current Stage 5 trace found no consumers of company command or sector state | No UI change is required for Stage 4B. Visual inspection remains a separate Stage 6 task. |

`src/sim/companyAI.js` is currently a compatibility re-export barrel; production consumers import the owning modules directly. Keep it compatible if exports or names change.

## 9. Test plan and quality gates

The current `tests/ai/companyCommands.test.js` covers the existing three-mode baseline, normal range/FOV visibility, the six intellect boundary values, visible-enemy targeting / centroid / flank geometry, red-blue independence, timer refresh, leader replacement, empty-company clearing, reset lifecycle, determinism and the fact that command generation itself does not write movement.

That coverage is not enough for the four-mode redesign. Stage 4B/4C must add or adapt tests for:

### Command semantics
- Advance, Hold, Regroup and Reposition can each be selected from game state; no intellect band is hard-wired to one mode.
- Hold maintains a stable objective and does not suppress individual self-defence or target selection.
- Regroup uses a deterministic company rally objective and improves cohesion for target-free members without making all members converge on the leader or one physical point.
- Reposition changes an unsuitable objective deterministically; lateral Flank behaviour remains limited to its declared route policy.
- Charge remains an engagement behaviour under Advance and is not a primary command.

### Attribute separation and leadership
- Test intellect values 0, 84, 85, 169, 170 and 255, plus representative interior values.
- Change non-leader intellect while keeping the leader fixed: the company decision must not change.
- Change the leader's intellect while keeping member values fixed: only the appropriate decision-evaluation capability changes.
- Vary aggression independently of intellect and verify the agreed engagement behaviour; vary morale independently and verify it is not mistaken for cohesion.
- Test multiple companies on one team, same-numbered companies on opposing teams, mirrored deployments and deterministic tie-breaking.
- Test leader death, immediate replacement refresh, empty companies and reset / restart / deployment edits.

### Perception, objective arbitration and timing
- Test visible-to-not-visible transitions immediately before, at and after the 0.5-second refresh boundary.
- Verify zero visible enemies is treated as an observation state, not proof of safety.
- Verify stale cached visibility has a bounded, documented lifetime and does not create false sector safety.
- Test command objectives against sector patrol, isolation recovery, reinforcement dispatch and return orders.
- Test command hysteresis under small signal changes and prove decisions remain stable until a defined transition condition is met.
- Assert finite objectives, valid command enum values and no stale issuing-leader references.

### Movement and regression
- Verify the four commands integrate with target-free member steering.
- Preserve individual target priority, strategic-gradient priority, close-enemy avoidance, formation cohesion, morale scaling, threat scoring, collision and physics.
- Verify company leader station / facing remains valid for all four modes.
- Preserve selected Skirmisher lateral routing under Reposition without redirecting other archetypes or overriding individual targets.
- Run the full Node suite, TypeScript checkJs, ESLint, clean Prettier check, Playwright suite and unchanged headless performance thresholds, including 500v500.

The existing sector integration/property suites remain mandatory regression coverage; they are not substitutes for dedicated command/visibility tests.

## 10. Stage boundaries

**Stage 4A (this document):** record the four-mode direction, trace actual dependencies, identify the shared-objective issue and define the test obligations. No production code changes.

**Stage 4B:** partially implemented. The command/sector/effective objective ownership split and baseline precedence tests are complete. The primary four-mode policy, Charge/Flank subordinate behaviour model, cohesion, aggression contract, hysteresis, stale-observation policy and Hold/Regroup/Reposition consumer semantics are still outstanding. Finish these before starting 4C.

**Stage 4C:** the final verification stage of Stage 4. Complete command-policy, perception-loss, lifecycle and movement integration tests; trace the full fixed-step path; update the architecture and sector documents; run full CI and unchanged benchmarks.

Do not mark the four-mode command redesign complete until Stage 4C passes.


## 11. Additional code-trace findings (PR #6 head `b22d50d`)

This section records details confirmed by tracing the current branch implementation. It supplements the design baseline above; it does not change production behaviour.

### 11.1 Observation and sector-data dependency

- `updateCompanyCommands()` refreshes a company's visible-enemy count only when its command timer expires or its issuing leader changes.
- Each refresh queries the spatial hash around the leader and filters candidates with the shared `canSee()` function.
- `companySectors.js` reads that same team-local visible-enemy-count array when calculating pressure, outnumbering, stagnation and reinforcement need.
- The fixed-step order is currently command refresh, sector coordination, leader-anchor refresh, then individual AI.
- Consequently, command selection and sector coordination share a sampled observation. A future refactor must not accidentally move sector pressure ahead of its observation producer without introducing a separate observation phase or explicitly accepting a one-refresh delay.

The current command state does not store a last-seen enemy position or a separate observation timestamp. Tests for visibility loss must therefore distinguish the current cached count from any future last-known-information mechanism; the latter must not be assumed to exist.

### 11.2 Current sector metrics do not constitute a cohesion measure

The sector aggregation currently calculates or maintains:

- living company-member count and live company centre;
- average individual morale;
- engaged-member count;
- forward progress, retreating and stagnation indicators;
- isolation, reinforcement need and sector ownership/coverage.

It does not publish a member-dispersion or company-cohesion measure. Regroup therefore needs an explicitly defined cohesion input. Average morale, retreating, stagnation or sector understrength may be relevant context, but none should silently be relabelled as cohesion.

A candidate implementation is to extend the existing bounded company aggregation with a deterministic dispersion statistic. Its exact definition must be chosen before implementation and tested with compact, spread, rotated and partially depleted companies. Avoid pairwise member comparisons in the per-company decision loop if a bounded O(N) aggregate can provide the required signal.

### 11.3 Aggression is currently configuration data, not a proven live decision input

The current configuration defines `aggression` values, including the default and archetype-specific values. The command selector does not read them. The inspected individual AI and combat decision paths also do not read aggression as an active decision input.

There is no separate per-soldier aggression array in `WorldState`; intellect is the per-soldier typed-array attribute. Therefore Stage 4B must not claim that aggression already changes engagement behaviour. It must either:
1. deliberately connect the existing leader configuration value to a narrowly specified behaviour and test that contract; or
2. specify a separate deterministic aggression attribute and implement its assignment, copy/swap, reset and lifecycle handling.

The first option is smaller, but it couples company aggression to the leader's configuration/archetype. That is a design trade-off, not an assumption.

### 11.4 Exact downstream movement precedence

The current `applyCompanySteer()` path in `companyMovement.js` has the following precedence:

1. A member assigned to a support/return/reserve cohort receives its sector-order influence and returns before normal company-command steering.
2. With no active command, an eligible member can follow the sector patrol/recovery waypoint; sector-boundary influence can also apply.
3. With an active command, an eligible member follows the shared company objective. The selected Skirmisher slot route is added only for the current Flank intent.
4. Sector-boundary influence is additive after the normal command objective calculation.

The call from `ai.js` is further gated: company steering is used only for an eligible non-leader with no valid individual target, no dominant strategic gradient and no urgent close-enemy avoidance. The leader uses the separate leader-anchor path.

`companyLeadership.js` currently treats every valid non-`NONE` command alike when deriving a behind-vanguard station. It reads the same resolved objective used by member movement. Hold and Regroup therefore require explicit leader-anchor semantics; changing the command enum alone is insufficient.

### 11.5 State and lifecycle obligations

The current team-local command state in `state.js` includes intent, command-proposal coordinates, effective coordinates, sector-proposal coordinates and validity, flank direction, timer, issuing leader and cached visible-enemy count. These arrays are initialized in the constructor and cleared by `clearCompanyAssignments()`.

If Stage 4B adds command subtype, objective-source, hysteresis, observation-age or cohesion/dispersion state, every field must have:
- a typed representation and documented owner;
- deterministic initialization;
- a reset/clear path;
- correct handling when a company becomes empty or its leader changes;
- tests for deployment restore, state reuse and any soldier swap-removal/copy path that applies.

Team-local company arrays must remain independent. Company IDs and permanent member slots must remain stable during battle.

## 12. Refined Stage 4C test partition

To keep command-policy failures distinct from movement regressions, use two complementary layers:

**Command-policy unit tests** (a focused new suite, e.g. `tests/ai/companyCommandPolicy.test.js`):
- all four primary commands and their subordinate behaviour identifiers;
- each intellect band can select each command in a suitable state;
- leader-only intellect influence and aggression/intellect separation;
- cohesion/dispersion metric boundaries and Regroup entry/exit hysteresis;
- Hold-area stability, Reposition validity, deterministic tie-breaking;
- observation refresh, visibility loss and expiry;
- finite objectives and valid state transitions.

**Cross-component command integration tests** (extend the existing company command / lifecycle tests or add a dedicated integration suite):
- explicit command objective versus sector patrol/recovery precedence;
- support/return/reserve orders still take priority for their assigned cohorts;
- Hold and Regroup behaviour through both member movement and leader-anchor code;
- the existing Flank/Skirmisher route remains available only under the declared Reposition behaviour;
- target, action, strategic-gradient, close-threat, formation, morale and sector-boundary priorities remain unchanged;
- leader death/replacement, empty companies, reset and deployment lifecycle;
- existing Phase 5A–5D sector/reinforcement regression suites remain green.

The current `tests/ai/companyCommands.test.js` mixes Stage 4 command-policy checks with Phase 5A–5C movement integration checks. It is reasonable to keep existing regression coverage in place while adding the focused policy suite; any extraction of the older movement tests must be a mechanical test-only change with no coverage loss.

## 13. Updated Stage 4A outcome

- [x] The four primary command direction is recorded.
- [x] Existing command, sector, leader-anchor and individual-movement consumers are traced.
- [x] The shared visibility-cache dependency and shared-objective write conflict are recorded.
- [x] The absence of a dedicated cohesion/dispersion metric is recorded.
- [x] The current aggression configuration is distinguished from an implemented live aggression decision input.
- [x] The Stage 4C unit/integration test split is specified.
- [ ] The remaining 4B policy contracts (cohesion thresholds, aggression behaviour, hysteresis and stale-observation rules) still require explicit resolution.
- [x] The legacy three-command selector remains unchanged; the separate objective-proposal/resolver plumbing is a partial 4B production change.


## 14. Stage 4B consistency audit — PR #6 checkpoint

**Audited source commit:** `1ca17f7e0862555637e09c61f1d32a58524b9715` (31 December 2026). This audit distinguishes the implemented objective-ownership slice from the unimplemented four-mode redesign.

### Completed in the current 4B slice

- Command and sector systems have independent objective proposal arrays. The effective objective is written only by `resolveCompanyObjectives()`.
- The fixed-step sequence calls the resolver after both proposal-producing passes and before leader-anchor refresh and individual AI.
- The resolver keeps the current legacy command precedence: explicit command objective first, with sector patrol/recovery as the no-command or legacy no-visible-enemy multi-company Advance fallback.
- Objective proposal arrays and validity flags clear through `clearCompanyAssignments()`; command and sector arrays remain team-local.
- Focused tests cover producer isolation, legacy Advance fallback, non-Advance precedence, empty-company clearing and lifecycle reset.
- CI on the audited source commit passed: 255 Node tests, typecheck, lint, clean Prettier, browser tests and unchanged performance thresholds. The benchmark run reported 2.488 ms/step (100v100), 7.609 ms/step (200v200) and 12.713 ms/step (500v500).

### Still required before Stage 4C

- Replace the fixed low-intellect Charge / mid-intellect Advance / high-intellect Flank selector with Advance, Hold, Regroup and Reposition. Preserve Charge and lateral Flank as subordinate behaviours, not primary command modes.
- Specify and test how intellect changes decision complexity without hard-wiring a command to an intellect band; keep leader intellect authoritative.
- Decide and implement the aggression contract without conflating it with intellect or morale.
- Add a genuine company cohesion/dispersion metric and define Regroup entry/exit hysteresis and a deterministic rally objective.
- Define Hold-area stability, Reposition objective validity/alternatives/tie-breaking and a bounded stale-observation policy.
- Extend the resolver, movement and leader-anchor consumers for the four modes while retaining temporary cohort-order priority and individual AI precedence.
- Complete dedicated policy tests before the broader cross-component integration and visibility-loss tests.

**Stage decision:** Stage 4B is not complete. Do not mark Stage 4C started or complete until the remaining items above are implemented and tested. Stage 4C is the final part of Stage 4, not the final stage of the wider project; Phase 6 visuals and the explicitly deferred Phase 5D.1 work remain separate future scope.
