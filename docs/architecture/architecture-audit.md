# Stage 0 — Architecture & Requirements Audit

**Status:** Stages 0–3 are implemented; Stage 4B's four-mode company command policy is implemented on PR #6 and Stage 4C verification is in progress. Phases 5A–5D core, including lifecycle integration and randomized property invariants, remain implemented. Stage 4 now uses Advance / Hold / Regroup / Reposition, with Charge and Flank as subordinate behaviours. Phase 5D.1 enemy-position-based gap/encirclement detection, Stage 6 leader/sector visuals and Stage 7 full simulation validation remain outstanding. Original performance thresholds are unchanged.  
**Audited branch:** `main`  
**Audited commit:** `b646d87180c5f4b6bc59519cbd17304e5e0d1790` (30 December 2026)  
**Audit branch:** `docs/stage-0-architecture-audit`

This document records the architecture baseline, the staged company implementation, the dependency trace, and the remaining boundaries for sector coordination and presentation work.

## 1. Executive summary

WAR already has a useful foundation: a fixed-step simulation, a structure-of-arrays world state, spatial queries, per-soldier perception and steering, local formations, collision handling, and a rendering layer that is separate from simulation logic.

The original audit found movement-foundation defects in strategic/threat grid mapping, isolated movement, and blue-team formation-leader lookup; Stage 1A–1C corrected those issues. Stage 1 hardening clears influence grids at lifecycle boundaries and rebuilds formation slots after leader promotion. Stage 2 creates deterministic team-local companies and per-soldier intellect; Stage 3 maintains same-company leadership and safe deployment removal. Stage 4B replaces the earlier Charge/Advance/Flank selector with four abstract primary modes, leader-only intellect evaluation, member-archetype aggression, cohesion hysteresis and bounded observation freshness. Phases 5A–5C integrate the resolved company objective, leader stations and selected Skirmisher Reposition lanes. Phase 5D adds team-local sectors, friendly-network recovery, reinforcement, patrol/return and block-level eliminated-sector reorganisation. Batch 3 adds lifecycle integration coverage; Batch 4 adds property testing and fixes post-transfer safety and partial-cohort overfill edge cases. Stage 4C is undergoing final verification; Phase 5D.1, Stage 6 visuals and Stage 7 full validation remain future work.

Company assignment, leadership, tactical commands, member steering and sector coordination are part of the simulation. The command pass reads team-local membership and the current leader's deterministic intellect, then stores an intent/objective and a visible-enemy count derived from normal perception. Sector coordination combines that cached count with friendly engagement, morale and forward progress, without reading enemy coordinates or granting omniscient perception. Reinforcement uses stable company-slot cohorts because formation membership is independent and may cross company boundaries. Sector ownership and coverage weights live in WorldState and are rebuilt/cleared with company assignment lifecycle boundaries.

**Recommendation (historical design baseline):** retain the movement/grid/formation foundations and integrate companies above the 10-soldier formation layer. The implemented system preserves individual perception and local movement; company and sector steering remain additive rather than forcing every member to chase the leader's exact position.

## 2. Current architecture and execution flow

### 2.1 Responsibilities

| Area | Current owner | Current responsibility |
|---|---|---|
| Mutable simulation data | `WorldState` in `src/sim/state.js` | Typed arrays for soldier positions, velocity, team, alive state, targets, actions, morale, formations, company membership, per-soldier intellect and leader references |
| Simulation lifecycle | `Simulation` in `src/sim/sim.js` | Start/reset/clear, fixed-step timing, system order, win conditions |
| Local neighbourhood queries | `SpatialHash` in `src/sim/spatial.js` | Rebuild and query nearby soldiers |
| Company command decisions | `src/sim/companyCommands.js` | Periodic current-leader observation, four-mode policy evaluation, leader-only intellect, aggression/cohesion aggregation, freshness handling and command proposals |
| Company leader positioning | `src/sim/companyLeadership.js` | Vanguard accumulation, station refresh and leader steering |
| Company member movement | `src/sim/companyMovement.js` | Target-free company objective steering, sector/reserve/reinforcement/return influence and Skirmisher flank lanes |
| Company sector coordination | `src/sim/companySectors.js` | Pressure assessment, friendly connectivity, sector owner/coverage lifecycle, safe block reorganisation, donor checks, cohort dispatch, patrol and return |
| Company identity and leadership | `src/sim/companies.js` | Team-local company leader lookup and same-company replacement |
| Formation identity and leadership | `src/sim/formations.js` | Independent 10-soldier formation membership and leader replacement |
| Compatibility exports | `src/sim/companyAI.js` | Re-export barrel only; in-repository consumers import owning modules directly |
| Shared visibility | `src/sim/perception.js` | Shared soldier-range and field-of-view visibility rule |
| Individual decision-making | `src/sim/ai.js` | Perception, target selection, action choice, steering, formation bias, threat scoring |
| Action/death processing | `src/sim/combat.js` | Action state machine, hits, deaths, threat-grid writes, formation and company leader replacement |
| Movement integration | `src/sim/physics.js` | Velocity, facing, separation, collision corrections, position integration |
| Visual representation | `src/render/*` | Draw soldiers, selection/inspection overlays, debug information |

The simulation is mostly data-oriented: soldier properties are held in typed arrays and indexed by the soldier's current array position. Leader references are also soldier indices, not stable unit identifiers. This is safe during a battle because combat deaths retain their array slots; physical swap-removal is now restricted to deployment, where all derived company, formation and target references are invalidated and rebuilt at the next battle start. UI selection and hover indices are separately remapped for the swapped soldier.

### 2.2 Current battle lifecycle

```mermaid
flowchart TD
    A[Deployment] --> B[Simulation.startBattle]
    B --> C[Snapshot and reset dynamic soldier state]
    C --> D[Clear influence grids]
    D --> E[assignFormations]
    E --> F[WorldState.assignCompanies]
    F --> G[Running battle]
    G --> H[SpatialHash rebuild]
    H --> I[updateCompanyCommands]
    I --> J[updateCompanySectorCoordination]
    J --> K[updateCompanyLeaderAnchors]
    K --> L[updateAI]
    L --> M[updateCombat and leader replacement]
    M --> N[updatePhysics]
    N --> O[Decay strategic/threat grids]
    O --> P[Update morale and visual timers]
    P --> Q{Winner?}
    Q -->|No| H
    Q -->|Yes| R[Battle ended]
    R --> S[Clear temporary reinforcement orders]
    S --> T[Reset to deployment or clear]
```

`Simulation.startBattle()` rebuilds formations and companies before the first tick. Each fixed step rebuilds the spatial hash, then runs company commands, sector coordination and leader-anchor updates in that order. Individual AI then consumes applicable company/sector movement influence. Combat resolves deaths and leader replacement after AI; company-sector ownership and requests are reconciled at the next coordination interval. When the battle ends, temporary reinforcement orders and requests are cleared, while sector geometry/ownership is retained for inspection until reset or clear.

### 2.3 Current individual movement path

```mermaid
flowchart TD
    A[updateAI for a living soldier] --> B[Query local neighbours]
    B --> C[Reaction tick?]
    C -->|Yes| D[Normal perception and target selection]
    C -->|No| E[Decay target commitment]
    D --> F[Read current target]
    E --> F
    F --> G[Choose contextual action when applicable]
    G --> H[Build target/ally/strategic/local-threat steering]
    H --> I{Target-free and no dominant strategic/local threat?}
    I -->|Yes| J[Company/sector steering]
    I -->|No| K[Preserve existing steering priorities]
    J --> L[Morale scaling]
    K --> L
    L --> M[Formation bias]
    M --> N[16-direction threat scoring]
    N --> O[Movement magnitude and direction]
    O --> P[Physics integrates velocity and position]
```

Individual target selection and action choice remain per-soldier. Company movement is additive and is only applied when the movement-priority gate permits it: valid individual targets, a populated strategic gradient and close-enemy repulsion remain dominant. Sector logic resolves a support cohort's destination, return route or reserve state before routine patrol or tactical company objectives; reserve members remain held for support. Morale, formation bias and final threat scoring continue in their existing downstream order. Company sector boundaries are guidance regions, not hard movement barriers.

## 3. Requirements baseline for the company/leader feature

The following records the original requested gameplay behaviour as a historical requirements baseline. The implementation decisions below intentionally differ where the accepted scope evolved: intellect is deterministic per soldier and indexed by stable company/slot, commands use the current leader's intellect; leaders use normal perception rather than enhanced/omniscient perception; leader/sector visualization remains future work. These are game-system requirements, not a claim that every original proposal is implemented.

### 3.1 Company membership and scale

1. A company contains **up to 100 living/deployed soldiers**.
2. A complete 500v500 preset should produce five companies per team.
3. Soldiers in a final partial group must not be silently left without a company. A partial company is preferable to dropping the remainder.
4. Membership and leader selection must be reproducible for the same deployment and configuration.
5. Company assignment must be rebuilt cleanly on battle start/reset and must not retain stale membership from a previous battle.
6. The implementation must explicitly respect `MAX_SOLDIERS = 6000`. The standard 500-soldier side uses five companies, but per-team leader arrays must scale to `ceil(WorldState.capacity / COMPANY_SIZE)` so even a valid 6,000-soldier single-team deployment can be represented.

### 3.2 Two distinct layers of leadership

The repository already has **10-soldier formations**. The requested **100-soldier company** is a different layer.

Recommended hierarchy:

- **Company commander:** one leader for each company; owns the company-level intellect, perception advantage, and current command intent/objective.
- **Formation leader / formation membership:** existing 10-soldier local grouping; retains local cohesion and spacing.
- **Individual soldier:** retains personal perception, target selection, action selection, collision avoidance, morale, and physics.

For a 500v500 battle this means five company commanders per team. The existing 10-soldier formations remain a separate local grouping layer; they should not be renamed or conflated with company commanders. The commander may also belong to one of those formations, but there must be only one authoritative company commander reference for each company.

### 3.3 Company commander selection and lifecycle

- Select a living member near the leading edge of its own company, using a defined and deterministic geometric rule. The current “closest to enemy centroid” sort is only an approximation and can select a side position rather than the actual leading edge.
- A suitable rule is to compute the direction from the company's centroid toward the opposing team's centroid, then select the member with the greatest projection along that direction. Use a stable tie-breaker.
- Define a deterministic fallback when the opposing team has no living members or a meaningful centroid cannot be calculated.
- If a commander dies, appoint a living member of the same team and company. If no members remain, mark the company as empty and its commander as `-1`.
- Reset and deployment edits must invalidate or rebuild all index-based commander references. `WorldState.removeAt()` uses swap-remove, so a stored soldier index cannot be assumed stable across deployment edits.

### 3.4 Intellect and command behaviour

- Intellect belongs to the **company commander/company**, not independently to each soldier.
- The same company-level intellect value must be the source of truth for all decisions made on behalf of that company.
- Intellect must be reproducible. The current `Math.random()` assignment conflicts with the documented deterministic-simulation requirement.
- Intellect should affect decision quality/selection, not grant arbitrary speed, health, damage, or other hidden stat bonuses.
- Use abstract in-game command intents such as **Advance**, **Hold**, **Regroup**, **Reposition**, and **Secure Objective**. Higher intellect can evaluate more context and switch between these intents more consistently; lower intellect can use a simpler, more direct rule set.
- A company intent should influence members through a shared objective/steering term and company cohesion. It must not force every soldier to converge on the commander's exact coordinates.

### 3.5 Commander perception and presentation

- A company commander should have enhanced perception used for company-level awareness. Keep this as a commander/company perception rule rather than silently changing every member's individual archetype statistics.
- The leader should be identifiable at normal gameplay zoom and remain distinguishable from ordinary soldiers. A simple high-contrast marker/ring is preferable to relying on colour alone.
- The inspector/debug view should expose enough information to explain behaviour: team, company ID, commander status, intellect tier/value, current command intent/objective, and the commander's perception range.
- Leader visuals should not obscure the existing team colours, action indicators, or selected-soldier overlays.

## 4. Confirmed findings

Severity is based on impact on the requested movement/company feature, not on general project quality.

| ID | Severity | Finding | Evidence / consequence / current status |
|---|---|---|---|
| F-01 | **Blocker** | Company assignment was not wired into battle startup. | **Resolved in Stage 2:** `Simulation.startBattle()` now invokes `assignCompanies()` after formation assignment and before the first simulation tick. |
| F-02 | **Blocker** | Company data was not consumed by the AI. | **Resolved in Phases 5A–5D:** owning movement/sector modules provide company objective, patrol, reserve, reinforcement and return influence to target-free members where the priority gate allows it. Valid targets, strategic gradients and close-enemy responses retain priority; morale, formation bias and threat scoring remain downstream. |
| F-03 | **High** | Strategic movement was disabled when a soldier had neither a target nor nearby allies. | Original defect: `computeSteering()` computed a steering direction but set `moveMag = 0`. **Resolved in Stage 1C:** isolated soldiers receive a deterministic central-objective fallback when no strategic gradient exists; zero steering no longer creates arbitrary movement. |
| F-04 | **High** | Strategic grid writer and reader used different coordinate origins. | Original defect: strategic reads and writes could address different cells. **Resolved in Stage 1A:** shared centred conversion is used for strategic reads and writes. |
| F-05 | **High** | Threat grids did not cover negative world coordinates. | Original defect: negative-space threat writes were omitted. **Resolved in Stage 1A:** threat writes and samples use the shared centred mapping; out-of-grid candidate directions remain eligible. |
| F-06 | **High** | Blue soldiers resolved formation leaders using the red team's indices. | Original defect: blue formation ID 0 could resolve the red team's leader 0. **Resolved in Stage 1B:** `formationLeaderIndex(team, formationId)` is shared by formation steering, reassignment and combat death handling; blue follower steering is regression-tested. |
| F-07 | **High** | Formation leader reassignment originally had an ambiguous team contract. | Original defect: `reassignLeader(state, fid)` could not distinguish same-numbered formations on opposing teams. **Resolved in Stage 1B:** the API is team-aware (`reassignLeader(state, team, fid)`) and combat uses the same shared reassignment helper. |
| F-08 | **High** | Company assignment dropped small remainders. | **Resolved in Stage 2:** every non-empty remainder from one to 99 soldiers becomes a final partial company; every living soldier on a valid team is assigned exactly once. |
| F-09 | **High** | Company metadata only had room for five companies per team. | **Resolved in Stage 2:** leader arrays are sized from `WorldState.capacity`; the default 6,000-soldier world supports up to 60 companies on one team. A standard 500-member side still creates five companies. |
| F-10 | **High** | Company intellect assignment used uncontrolled randomness. | **Resolved in Stage 2:** each soldier receives a deterministic 0–255 intellect value derived from team-local company ID and member slot. Corresponding roles in mirrored companies receive matching ratings, preserving symmetric command behaviour. Intellect is stored per soldier; command AI reads the designated leader's value without duplicated per-company intellect arrays. |
| F-11 | **High** | Company commander death/replacement was not implemented. | **Resolved in Stage 3:** `combat.js` checks whether the victim is the current leader and invokes `reassignCompanyLeader()` for that same team and company only. A living replacement is selected by the lowest surviving original `companySlot`, then current soldier index. An empty company stores leader `-1` while retaining its company ID and team company count. |
| F-12 | **High** | Company commanders have no special perception or rendering. | `canSee()` uses the normal per-soldier config; `drawSoldiers()` draws only team-coloured soldier triangles. There is no company leader marker or commander inspector data. |
| F-13 | **Medium** | The original tests did not assert several critical behaviours. | Original gaps: threat avoidance, grid mapping, isolated movement and blue follower leader lookup lacked behavioural assertions. **Addressed in Stage 1A–1C:** regression tests now exercise threat avoidance, coordinate reads/writes, isolated movement, objective arrival and blue follower steering. **Stage 3 adds** combat-death replacement for both teams, non-leader death, empty companies, team-local lookup, reset/restart, deployment compaction and UI index remapping tests. |
| F-14 | **Medium** | A strategic integration test was labelled 500v500 despite creating 50v50. | **Resolved in Stage 1 hardening:** the test is accurately named `50v50`; 500v500 performance remains covered by the separate headless benchmark. |
| F-15 | **Medium** | Project-wide documentation historically overstated or contradicted implementation status. | Batch 5 reconciles README and BUILD project trees/status, design/checklist evidence, the architecture audit, the canonical `docs/todo.md` roadmap and the historical `PHASE2_CHECKLIST.md` record. The Phase 2 checklist is explicitly historical rather than a second live roadmap. |
| F-16 | **Low** | `WorldState` constructor contained duplicate typed-array initialisation blocks. | **Resolved in Stage 1 hardening:** each soldier state array is now allocated once in the constructor. |
| F-17 | **High** | Influence grids were not consistently reset between battle lifecycle transitions. | **Resolved in Stage 1 hardening:** `WorldState.clearInfluenceGrids()` is called by `startBattle()`, `restoreDeployment()` and `clearAll()`. `tests/sim.test.js` verifies all four strategic/threat grids are cleared on restart, deployment reset and clear. |
| F-18 | **High** | Formation slots became stale when a leader died and a follower was promoted. | **Resolved in Stage 1 hardening:** the replacement becomes slot 0 and remaining living members are reindexed in stable state-array order; `formationBias()` excludes the leader from follower steering. Red and blue combat-death tests verify the new anchor and subsequent follower steering. |
| F-19 | **Medium** | Objective-arrival coverage did not exercise incoming momentum. | **Resolved in Stage 1 hardening:** `movementFallback.test.js` starts an isolated soldier just outside the arrival radius with incoming velocity and checks that it settles inside the radius with decaying residual momentum. |

### 4.1 Historical coordinate-mapping defects

Before Stage 1A, threat-grid writes and samples used unshifted coordinates, omitting negative world positions. Strategic writes and reads also used different coordinate origins. Stage 1A resolved both defects with a shared centred conversion policy and tests across all four coordinate quadrants.

## 5. Test and CI baseline

- The original CI baseline for audited commit `b646d87180c5f4b6bc59519cbd17304e5e0d1790` completed successfully on 30 December 2026: [baseline CI run](https://github.com/blusparksepik-bit/WarImproved/actions/runs/52821726507).
- This audit did not execute tests locally. The green CI result is recorded as the repository's latest remote verification, not as a test run performed during this audit.
- The original audit had no dedicated company-assignment tests. Stage 2 adds `tests/ai/companyAssignment.test.js` for partitioning, remainders, team isolation, leader selection, deterministic intellect, reset behaviour and maximum-capacity assignment.
- Stage 3 covers company-leader replacement and index-reference lifecycle. Stage 4 covers four-mode command selection, normal-FOV visibility, leader-only intellect, independent archetype-aggression and morale contracts, cohesion hysteresis, objective arbitration, bounded observation freshness, leader-change refresh and reset coverage. Stage 4C verification is in progress. Enhanced perception and commander-rendering remain future-stage work.

## 6. Recommended target architecture

The company layer should be additive and should not replace the current individual AI or 10-soldier formations.

```mermaid
flowchart TD
    A[Battle start] --> B[Clear old derived leadership data]
    B --> C[Assign deterministic company membership]
    C --> D[Choose one commander per non-empty company]
    D --> E[Assign deterministic company intellect]
    E --> F[Validate membership and leader references]
    F --> G[Run simulation]
    G --> H[Commander perception and company state]
    H --> I[Select abstract company intent/objective]
    I --> J[Members receive shared intent/objective]
    J --> K[Individual perception, targets and actions]
    K --> L[Formation cohesion and local steering]
    L --> M[Threat avoidance and physics]
    M --> G
    G --> N[Commander death]
    N --> O[Replace within same company or mark empty]
    O --> G
```

**Data ownership recommendation:**

- Keep soldier-specific facts in per-soldier arrays: `companyId`, `companySlot`, formation membership, individual target, morale, actions, and movement.
- Keep company-specific facts in a single per-team company state representation: leader index, member count, intellect, command intent, objective, and command update timer.
- Remove or consolidate the currently duplicated company-intellect representations. There should be one authoritative value per company.
- Store commander references as indices only while the lifecycle guarantees those indices cannot be compacted. Otherwise introduce stable soldier IDs or rebuild all references after swap-remove.
- Do not let rendering mutate simulation state. The renderer should only read company/leader metadata.

## 7. Stage 1 implementation and verification record

Stage 1A–1C were implemented in sequence on this branch. The records below describe the resulting behaviour and its regression coverage; the foundation-hardening status is recorded after those implementation notes.

### Stage 1A — Coordinate mapping

- Define one world-to-grid conversion helper for each grid, with the world origin and map bounds explicitly documented.
- Apply the same conversion convention to strategic writes, strategic reads, threat writes, and threat reads.
- Add tests for negative and positive X/Y, origin, cell boundaries, and map edges.
- Verify threat scoring chooses a genuinely safer candidate when the forward candidate has a higher threat value.

**Stage 1A implementation record (PR #6)**

- Added `src/sim/grid.js` with shared `worldToGridCoord()` and `worldToGridIndex()` helpers. The convention is `floor(worldCoordinate / cellSize) + floor(gridSize / 2)`; conversion does not clamp coordinates, and flat-index conversion returns `-1` outside the represented grid.
- Updated strategic grid reads, capture writes, casualty writes, threat raster writes, and threat-direction samples to use the centred origin.
- Kept out-of-grid threat candidates eligible with zero recorded threat. An unrepresented area must not make the steering function return a zero direction merely because every sample lies outside the grid.
- Documented the centred origin where strategic and threat grid arrays are allocated in `WorldState`.
- Added coverage in `tests/ai/gridCoordinates.test.js`, `tests/ai/strategic.test.js`, and `tests/ai/threatMap.test.js`: all four quadrants, exact cell boundaries, rectangular-grid limits, strategic steering reads, capture writes, casualty writes, negative-coordinate threat writes, and threat avoidance.
- No change has been made to the separate no-target/no-ally movement-magnitude behaviour; that remains Stage 1C.

```mermaid
flowchart TD
    A[World-space position] --> B[worldToGridCoord]
    B --> C{Inside allocated grid?}
    C -->|Yes| D[Calculate flat array index]
    C -->|No| E[Return -1]
    D --> F[Read or write the matching cell]
    E --> G[Skip grid write/read, or treat as no recorded threat]
```

### Stage 1B — Formation correctness

**Status: implemented on PR #6.**

- [x] Resolve the leader index using both team and local formation ID.
- [x] Replace the ambiguous `reassignLeader(state, fid)` contract with `reassignLeader(state, team, fid)`.
- [x] Test that red and blue followers read their own team's leader.
- [x] Test leader death and replacement for both teams, including an empty formation.
- [x] Define the 1–2-member remainder rule and retain every living soldier in a formation.

**Stage 1B implementation record (PR #6)**

- Added `src/sim/formations.js` as the shared source of truth for `formationLeaderIndex(team, formationId)` and `reassignFormationLeader(state, team, formationId)`. Red IDs occupy the first half of the leader array; blue IDs occupy the second half.
- Updated `assignFormations()` to reset derived formation state before assignment and build team-local formation IDs deterministically.
- Remainder rule: every non-empty remainder of one to nine members forms a partial formation. The first member in stable state-array order is its leader; all following members receive slots in that same order. No living member is left with `formationId = -1`.
- Updated `formationBias()` to use the soldier's team plus its local formation ID. It now rejects invalid, dead, cross-team, or mismatched formation leaders instead of steering towards another team's leader.
- Updated combat death handling to use the same shared index/reassignment helpers. A replacement must be alive and belong to the same team and formation; an empty formation stores leader `-1`. On promotion, the replacement becomes slot 0 and the remaining living members receive contiguous slots in stable state-array order. The promoted leader is excluded from follower steering.
- Added regression coverage for partial remainders, blue follower steering, team-local reassignment, and real combat deaths of red and blue leaders.

```mermaid
flowchart TD
    A[Assign formations] --> B[Build team-local formation IDs]
    B --> C[Resolve leader index using team and formation ID]
    C --> D[Store initial leader]
    E[Formation leader dies] --> F[Resolve the same team and formation]
    F --> G{Living members remain?}
    G -->|Yes| H[Assign first living member]
    G -->|No| I[Set leader index to -1]
    H --> J[Reindex living members; promoted leader is slot 0]
    I --> J
```

**Verification:** GitHub Actions run [#52830353322](https://github.com/blusparksepik-bit/WarImproved/actions/runs/52830353322) passed for commit `63f4cbc1b5aaf1cc58a2aa01c46e8df74a688db7`. All three CI jobs passed: source typecheck, lint plus the complete Node suite/headless benchmarks/format check, and Playwright browser tests.

### Stage 1C — Movement fallback

**Status: implemented and verified on PR #6.**

- [x] Give isolated soldiers a deterministic objective when they have no current target, no nearby allies, and no non-zero strategic-grid direction.
- [x] Use the central capture point as the fallback objective; preserve an existing strategic-grid gradient when one is available.
- [x] Stop adding centre-directed steering inside the 50-unit arrival radius, preventing idle drift at the objective.
- [x] Keep local enemy avoidance active inside and outside the arrival radius; do not scale away genuine avoidance steering.
- [x] Prevent the threat scorer's tie-break direction from creating movement when the combined steering vector is zero.
- [x] Leave physics acceleration, damping, collision and separation integration unchanged.
- [x] Add multi-tick movement tests for sparse opposing soldiers, objective arrival, incoming-momentum settling, close-enemy avoidance, and strategic gradients.
- [x] Optimise the fallback checks with squared magnitudes and a precomputed squared arrival radius; do not relax benchmark thresholds.

**Stage 1C implementation record (PR #6)**

- In `computeSteering()`, a soldier without a target or a nearby ally first receives the existing strategic-grid steering. If the grid has no local gradient, it receives a deterministic steering vector toward the central capture objective at world coordinate `(0, 0)`.
- The fallback is limited to that no-target/no-nearby-ally case. Existing strategic-grid gradients remain authoritative, including gradients that point away from the centre.
- The centre-directed term is not added within `STRATEGIC_OBJECTIVE_ARRIVAL_RADIUS = 50`. Momentum continuity is also suppressed inside that arrival radius so a soldier without any local influence settles instead of orbiting the objective.
- Enemy avoidance remains a separate steering influence. Inside the arrival radius, a real close-range avoidance vector can still produce movement; the arrival rule does not blanket-scale it to zero.
- If the resulting steering vector is zero, movement magnitude is zero even though the threat scorer has a deterministic tie-break direction. This prevents unexplained drifting.
- The existing directional-blocking test was corrected to advance the combat state machine directly. It is intended to test blocking, so it no longer lets the complete AI/physics loop change the controlled attack geometry.
- Added `tests/ai/movementFallback.test.js` covering isolated movement over multiple ticks, no drift at the objective, settling after approach with incoming momentum, avoidance outside and inside the arrival radius, and preservation of a populated strategic-grid gradient.

```mermaid
flowchart TD
    A[No target and no nearby allies] --> B[Read strategic-grid gradient]
    B --> C{Non-zero gradient?}
    C -->|Yes| D[Use existing strategic objective]
    C -->|No| E[Measure distance to central capture point]
    E --> F{Outside 50-unit arrival radius?}
    F -->|Yes| G[Steer toward world origin]
    F -->|No| H[Do not add centre steering or momentum]
    D --> I[Apply local avoidance and threat scoring]
    G --> I
    H --> I
    I --> J{Final steering vector non-zero?}
    J -->|Yes| K[Move using selected direction]
    J -->|No| L[Set movement to zero]
```

**Verification:** GitHub Actions run [#52833744786](https://github.com/blusparksepik-bit/WarImproved/actions/runs/52833744786) passed for commit `8cd2640dcd687731b523e86b59b86213830351ef`. All three CI jobs passed: blocking source typecheck; lint, complete Node tests, headless benchmarks and formatting; and Playwright browser tests.

**Stage 1 implementation exit criteria:** met. Grid conversion is symmetric and bounded; threat avoidance is behaviourally tested; both teams use their own formation leaders; isolated soldiers move toward a valid objective; objective arrival and local avoidance are tested. The separate hardening closure check below records the latest full-CI result.

### Stage 1 foundation hardening

- [x] Clear strategic and threat influence grids on battle start, deployment restoration, and clear.
- [x] Rebuild surviving formation slots when a formation leader is promoted; exclude the leader from follower steering.
- [x] Test objective arrival after approaching with incoming momentum.
- [x] Remove duplicate typed-array allocations from the `WorldState` constructor.
- [x] Correct the 50v50 strategic integration test name.
- [x] Correct the formation-death flowchart and lifecycle comments.
- [x] Confirm formatting, all CI jobs, and a final PR-diff review on the latest hardening head.

The three hardening implementation commits are:
- `b305082` — battle reset and formation leader promotion.
- `5fdc4d4` — duplicate state allocation removal.
- `0559568` — influence-grid lifecycle assertion cleanup.

GitHub Actions run [#52851392117](https://github.com/blusparksepik-bit/WarImproved/actions/runs/52851392117) passed on commit `7aff8de88114a93d8367edd70c1ff7426d6d5f07`: blocking TypeScript `checkJs`, ESLint, the complete Node test suite, headless performance benchmarks, Prettier formatting, and Playwright browser tests. The Prettier failure found during this review was fixed to match the formatter's exact output. Benchmark thresholds were not changed; the subsequent benchmark run passed.

### Stage 2 — Deterministic company assignment

**Objective:** create the 100-soldier company layer as part of battle startup, while keeping it separate from the existing 10-soldier formation system.

Implementation decisions:

- Company IDs are team-local. Red company IDs and blue company IDs each begin at zero; their leader references are stored in separate team arrays.
- `companySlot` is assigned contiguously within each company in deterministic membership order. Every company contains between one and 100 members; partial companies are retained.
- For a team with living opponents, members are ordered by squared distance to the opposing team's centroid, with soldier index as a stable tie-breaker. This retains the existing grouping intent while removing non-deterministic ties.
- Initial company leadership is selected separately from grouping: compute the company's centroid, project each member onto the direction from that centroid toward the opposing team's centroid, and choose the greatest projection. Equal projections choose the lower soldier index.
- If no opposing soldiers exist, red uses +X and blue uses -X as the deterministic forward fallback. If the two centroids coincide, the same fallback prevents an undefined leader direction.
- The standard 500-member side still produces five companies. `MAX_COMPANIES_PER_TEAM` supports the entire global `MAX_SOLDIERS = 6000` capacity on one side (60 companies); each `WorldState` sizes its leader arrays from its configured capacity.
- Each soldier receives an 8-bit `intellect` rating from 0 to 255 using a deterministic integer hash of team-local company ID and company slot. Equivalent roles in mirrored companies receive the same value; no `Math.random()` call is used. Command AI reads `intellect[companyLeader]`; duplicate company-intellect arrays were removed.
- `Simulation.startBattle()` rebuilds formations and then companies before the first tick. Deployment reset and `clearAll()` clear company IDs, slots, intellect values, leader references and company counts. Restarting a battle rebuilds the same assignments from the same ordered deployment.
- Company membership is not rebalanced during the battle. Stage 3 now handles leader replacement without changing surviving members' company IDs or original slots; empty companies retain their team-local ID and count with leader `-1`. Deployment swap-removal invalidates derived leader/group/target references before the next battle rebuilds them.

```mermaid
flowchart TD
    A[Simulation.startBattle] --> B[Reset dynamic soldier state]
    B --> C[Clear battle influence grids]
    C --> D[Assign 10-soldier formations]
    D --> E[Collect living soldiers by team]
    E --> F[Compute opposing-team centroid or forward fallback]
    F --> G[Sort deterministically with soldier-index tie-break]
    G --> H[Partition into groups of at most 100]
    H --> I[Assign team-local company IDs and contiguous slots]
    I --> J[Assign deterministic intellect to every member]
    J --> K[Compute each company's centroid and forward direction]
    K --> L[Choose maximum-projection member as initial leader]
    L --> M[Store leader and team company count]
    M --> N[Running battle]
```

**Regression coverage:** `tests/ai/companyAssignment.test.js` covers the roadmap's army sizes (1, 10, 99, 100, 101, 200, 450 and 500), additional sub-20 remainders, unequal armies, team-local IDs, partial-company slots, leading-edge selection, stable tie-breaking, no-enemy fallback, deterministic membership/intellect, dead/invalid slots, copied soldier data, battle startup/reset, and a single team occupying all 6,000 soldier slots.

**Verification:** GitHub Actions run [#52856966741](https://github.com/blusparksepik-bit/WarImproved/actions/runs/52856966741) passed on final PR head `b67af3516ea8ef502be90ca1a6ea548ebe740eac`: blocking TypeScript `checkJs`, ESLint, 156 Node tests (156 passed, 0 failed), headless benchmarks, Prettier, and Playwright browser tests. Benchmark results were 100v100 **2.950 ms/step**, 200v200 **5.883 ms/step**, and 500v500 **13.001 ms/step**. All results remained within the existing regression thresholds; none were lowered.

### Stage 3 — Company leader lifecycle and index-safe deployment removal

**Objective:** maintain correct company leadership after casualties while preserving the deterministic company membership established in Stage 2 and keeping array-index references safe.

Implementation decisions:

- `src/sim/companies.js` centralises team-local company leader lookup and replacement. Red and blue company IDs may overlap because their leader arrays are separate.
- When combat marks a soldier dead, `src/sim/combat.js` checks whether that soldier is the current leader of their company. Only that team's matching company is reassigned; a same-numbered company on the opposing team is unaffected.
- Replacement is the living member of the same team and company with the lowest original `companySlot`. A tie is resolved by the lower current state-array index. This is deterministic and does not reshuffle the company.
- Surviving members retain their `companyId`, `companySlot` and intellect. Slots are not compacted after deaths. The team company count is not reduced when a company becomes empty; its leader reference becomes `-1`, preserving the local company ID and preventing later companies from being renumbered.
- Combat deaths do not physically remove soldiers from the arrays. A soldier's array index therefore remains stable for the duration of the battle.
- `WorldState.removeAt()` now enforces deployment-only removal and rejects invalid/non-integer indices. After swap-remove it clears all company and formation membership/leader metadata plus `targetId` and `actionTargetId`; the next battle rebuilds those derived references.
- The UI remaps both selected and hovered soldier indices after a successful swap-remove: references to the removed soldier are cleared, references to the moved last soldier follow it to the removed slot, and unrelated references remain unchanged. Reset, clear and preset loading clear stale UI indices.
- `WorldState.clearFormationAssignments()` is the shared formation-reset operation used by formation assignment, deployment restoration, clear and deployment removal. This keeps the independent 10-soldier formation system consistent with company lifecycle resets.

**Company leader death flow:**

```mermaid
flowchart TD
    A[Combat marks soldier dead] --> B{Was the soldier this company's leader?}
    B -->|No| C[Keep company leader unchanged]
    B -->|Yes| D[Find living members of the same team and company]
    D --> E{Any living member remains?}
    E -->|Yes| F[Choose lowest original companySlot]
    F --> G[Use lower state index for a tie]
    G --> H[Update only that team's leader reference]
    E -->|No| I[Set leader to -1]
    I --> J[Preserve company ID and team company count]
```

**Deployment swap-remove flow:**

```mermaid
flowchart TD
    A[Deployment removal request] --> B{Deployment phase and valid integer index?}
    B -->|No| C[Return false without changing state]
    B -->|Yes| D[Swap last soldier into removed slot when needed]
    D --> E[Clear company and formation assignments]
    E --> F[Clear target and action-target indices]
    F --> G[Remap selected and hovered UI indices]
    G --> H[Next battle rebuilds formations and companies]
```

**Regression coverage:** `tests/ai/companyLifecycle.test.js` adds eight tests for team-local leader lookup, deterministic same-company replacement, empty-company handling, actual red/blue combat leader deaths, non-leader death, deployment swap-remove, invalid removal and running/ended phase guards, and reset/restart/clear. `tests/input.test.js` adds four tests for selected/hovered index remapping. Together with Stage 2, the suite contains **168 passing Node tests**.

**Verification:** GitHub Actions run [#52952091740](https://github.com/blusparksepik-bit/WarImproved/actions/runs/52952091740) passed on implementation commit `8842a83998968e502ed32c10e477fab2a065b16a`: blocking TypeScript `checkJs`, ESLint, 168 Node tests, headless benchmarks, Prettier and Playwright browser tests. Benchmarks were 100v100 **2.910 ms/step**, 200v200 **6.410 ms/step**, and 500v500 **12.910 ms/step**. All stayed within existing regression thresholds; none were changed.

### Existing Phase 4 baseline — Deterministic Charge / Advance / Flank command AI

**Objective:** turn the Stage 2/3 company and leader metadata into explainable, deterministic company-level decisions, without yet changing individual soldier movement.

> This section records the legacy implementation for historical traceability only. It is superseded by the Stage 4B four-mode implementation described in `docs/architecture/company-command-design.md`; it must not be read as the current production policy.

Implementation decisions:

- `src/sim/companyAI.js` owns a dedicated company decision pass. It runs once per fixed tick after `SpatialHash.rebuild()` and before `updateAI()`; each non-empty company is actually re-evaluated only when its command timer expires or its leader changes.
- `src/sim/perception.js` contains the shared `canSee()` rule used by both individual AI and company command AI. A commander currently uses their normal soldier perception range and field of view; this phase does not grant enhanced perception.
- Intellect boundaries are explicit lower bounds: Low starts at 0, Mid at 85, and High at 170. The resulting ranges are Low **0–84**, Mid **85–169**, and High **170–255**.
- Low intellect issues **Charge** toward the nearest visible enemy. Equal-distance targets use the lower soldier index as a deterministic tie-breaker.
- Mid intellect issues **Advance** toward the centroid of enemies visible to that company's current leader.
- High intellect issues **Flank** toward a lateral objective offset from the visible enemy centroid by `COMPANY_FLANK_OFFSET`. Company IDs alternate the flank side so adjacent companies do not all choose the same side; the side is also mirrored by team so geometrically mirrored armies choose mirrored world-space objectives.
- If the leader has no visible enemies, the company receives **Advance** toward the existing central capture objective at `(0, 0)`. No omniscient opposing-team centroid is read by the command pass.
- The command update interval is **0.5 seconds**. A changed company leader forces an immediate decision refresh rather than waiting for the previous leader's timer.
- Red and blue command state is stored in separate per-team arrays: intent, objective X/Y, update timer and the soldier index that issued the current order. Command state is initialized and cleared with company assignments, deployment restoration, deployment removal and reset.
- This phase records orders only. It does not modify soldier movement vectors, targets, action choices, formation membership or combat behaviour. Phase 5 will consume the stored objectives in the existing movement pipeline while preserving personal target selection, formation cohesion and threat avoidance.

**Command-decision flow:**

```mermaid
flowchart TD
    A[SpatialHash rebuilt] --> B[Visit each team-local company]
    B --> C{Valid living company leader?}
    C -->|No| D[Clear stale command and objective]
    C -->|Yes| E{Leader changed or command timer expired?}
    E -->|No| F[Keep current order]
    E -->|Yes| G[Query enemies within normal perception range]
    G --> H[Filter with the shared field-of-view rule]
    H --> I{Any visible enemies?}
    I -->|No| J[Advance to central objective]
    I -->|Yes| K{Leader intellect tier}
    K -->|Low 0–84| L[Charge nearest visible enemy]
    K -->|Mid 85–169| M[Advance to visible-enemy centroid]
    K -->|High 170–255| N[Flank to deterministic lateral objective]
    J --> O[Store team-local intent and objective]
    L --> O
    M --> O
    N --> O
    O --> P[Individual soldier AI runs unchanged]
```

**Regression coverage:** `tests/ai/companyCommands.test.js` adds 12 tests covering shared field-of-view/range visibility, exact tier boundaries, Low/Mid/High command selection, nearest-enemy selection, visible-enemy centroid, lateral flank geometry, no-visible-enemy fallback, independent red/blue commands for the same local company ID, timer-based reevaluation, immediate refresh after leader replacement, empty-company clearing, reset/restart/clear, deterministic outputs and the guarantee that command generation does not modify movement.

**Verification:** GitHub Actions run [#52953888539](https://github.com/blusparksepik-bit/WarImproved/actions/runs/52953888539), attempt 2, passed on implementation commit `60e1df84ba6b1b81d4dedfc5fb26de4dee2f2f73`: blocking TypeScript `checkJs`, ESLint, **180 Node tests** (180 passed, 0 failed), headless benchmarks, Prettier and Playwright browser tests. Benchmarks were 100v100 **2.449 ms/step**, 200v200 **4.757 ms/step**, and 500v500 **9.691 ms/step**. Existing regression thresholds were preserved.


### Phase 5A — Apply company objectives to member movement

**Objective:** connect the current Advance, Hold, Regroup and Reposition objectives to target-free company members without replacing individual target pursuit, local cohesion, formation behaviour or threat avoidance. Charge and Flank are subordinate behaviours.

Implementation decisions:

- `updateCompanyCommands()` validates each current living leader once per company before the individual AI pass. `applyCompanySteer()` then uses the member's team-local company ID and the already-validated command, avoiding repeated leader checks for every member. Invalid, stale and empty-company state contributes no steering.
- `computeSteering()` invokes this influence for every soldier without a valid individual target, regardless of whether nearby allies are present. A soldier with a valid individual target receives no company steering contribution, so existing target approach and target/action selection remain authoritative.
- The company objective contributes a deterministic normalized vector with weight `COMPANY_STEER_WEIGHT = 0.9`. Its influence tapers linearly inside `COMPANY_OBJECTIVE_ARRIVAL_RADIUS = 40`, reaching zero at the objective.
- Company steering is additive. Close-range enemy repulsion and an already populated strategic-grid gradient retain priority; isolated Advance-to-centre orders reuse the existing central fallback rather than double-counting it. Local separation/cohesion, morale scaling, the existing 10-soldier formation bias and final threat-direction scoring remain active.
- The implementation adds no per-member spatial query, does not alter company membership or command timing, and does not change target IDs, action state, formation assignment or combat. The normal AI pass clears references to casualties on its next tick; if the battle ends on the same tick as a casualty, `checkWinner()` performs one terminal cleanup pass so completed battles expose no live references to dead targets.
- This substage does not implement leader positioning, a separate skirmisher flank objective, or distinct company sectors. Those remain Phases 5B–5D.

**Movement flow:**

```mermaid
flowchart TD
    A[Company command updated before soldier AI] --> B[Individual target validated]
    B --> C{Valid individual target?}
    C -->|Yes| D[Keep individual target steering]
    C -->|No| E[Resolve team-local company order]
    E --> F{Current leader and command valid?}
    F -->|No| G[Keep existing target-free steering]
    F -->|Yes| H[Add tapered objective direction]
    D --> I[Local separation and cohesion]
    G --> I
    H --> I
    I --> J[Morale scaling]
    J --> K[10-soldier formation bias]
    K --> L[Threat direction scoring]
    L --> M[Movement output]
```

**Regression coverage:** `tests/ai/companyCommands.test.js` verifies that members with nearby allies receive company steering, valid individual targets take priority, red and blue local company IDs use independent objectives, steering tapers at the objective, isolated central fallback is not duplicated, and stale/empty leader state has no effect. `tests/ai/movementFallback.test.js` continues to cover central arrival, close-range avoidance and populated strategic-gradient priority. The full suite and benchmark results are recorded below after CI.

### Phase 5B — Leader positioning behind the vanguard

**Objective:** stop a company commander from pursuing a distant individual target ahead of the company while retaining normal target perception and tactical action selection.

**Trace findings and implementation decisions:**

- The two leadership layers are independent: a company leader can also be a 10-soldier formation leader or a follower. Phase 5B does not rewrite formation IDs, slots or leader references.
- Company slots are assigned in stable order by distance to the opposing deployment centroid. The first ten slots outside the commander's own 10-soldier formation form the deterministic leading cohort; the commander's own formation remains a separate support echelon. Casualties do not compact or reshuffle those slots.
- `updateCompanyLeaderAnchors()` performs one O(N) accumulation pass per tick, using the live members of that cohort. It computes the cohort centroid and places the company leader's station `LEADER_OFFSET_DIST = 20` units behind the current company objective direction. A cohort with fewer than two living members receives no station. If the first ten slots all belong to the commander's own formation, there is no independent vanguard and the commander retains normal movement; this prevents its formation following it backwards.
- The commander uses the station as its movement objective while normal target perception and action selection remain intact. It continues to face its current target while moving back, so ordinary field-of-view rules do not discard an enemy solely because the commander is repositioning.
- The station is a steering influence, not a physics teleport. Local separation/cohesion, morale, any applicable 10-soldier formation bias and final threat-direction scoring remain in the pipeline. Momentum bias tapers inside the 8-unit station radius.
- Anchor calculation runs after the company command pass and before individual AI. It performs no spatial query, sorting or per-company scan of all soldiers. Invalid, stale, dead, empty and reset company state yields no valid station.

**Regression coverage:** `tests/ai/companyLeadershipMovement.test.js` verifies independent first-rank centroid geometry, the 20-unit offset, red/blue mirrored stations, commander movement despite a distant personal target, tactical action retention, independent formation leadership, leader replacement, single-formation fallback, lifecycle clearing and deterministic results.

### Phase 5C — Deterministic skirmisher flank routes

**Objective:** give a deterministic subset of Skirmishers a perpendicular route while their company is in Reposition, without redirecting Infantry/Heavy members or overriding individual targets.

**Trace findings and implementation decisions:**

- Every soldier retains a stable team-local `companySlot` for the battle. `ARCHETYPE_SKIRMISHER` already uses `formationRole: 'skirmish'`, and `formationBias()` explicitly exempts it; no formation reassignment or extra per-soldier role state is needed.
- One in four company slots is route-eligible (`slot % 4 === 2`). Only eligible Skirmishers use the alternate route, and only while the current intent is `COMPANY_COMMAND_FLANK`. Other Skirmishers follow the ordinary company objective; Infantry and Heavy are unchanged.
- The command pass stores the unit perpendicular flank direction alongside the existing objective. This is calculated from the leader's visible-enemy centroid and deterministic company/team flank side. It remains fixed between the 0.5-second command decisions, preventing route orientation from rotating with individual soldiers.
- Selected slots alternate between two parallel route lanes using `floor(companySlot / 4) % 2`. The waypoint is offset 48 world units along the stored flank direction from the main company objective. The route remains deterministic and team-local.
- Route steering reuses `applyCompanySteer()` and its existing 40-unit taper. It is only reached for target-free members when the existing priority gate allows company steering; valid individual targets, populated strategic gradients and close-enemy repulsion therefore retain priority. Morale, the formation pipeline (Skirmishers remain exempt), and final 16-direction threat scoring remain active.
- No per-soldier arrays, spatial queries, random values or extra simulation pass are introduced. The two per-company flank direction arrays are reset with the rest of company command state.

**Regression coverage:** `tests/ai/companyCommands.test.js` covers selected versus unselected Skirmisher slots, Infantry exclusion, alternating lanes, red/blue team-local mirroring, non-Flank commands, normalized stored flank direction and reset lifecycle. Existing company-command and movement tests continue to exercise target priority and steering order.

### Phase 5D — Company sectors and reinforcement coordination

**Objective:** assign each company a primary lateral area of responsibility, support vulnerable sectors without weakening donors, and deterministically reorganise coverage after company elimination.

**Ownership and lifecycle trace:**
- `WorldState` owns original assigned member count, effective sector coverage count, team-local owner IDs, bounds, centres, pressure flags, cohort orders, leader references and patrol objectives. `assignCompanies()` initializes owner=self and coverage=original company size; `clearCompanyAssignments()` resets owners to -1 and coverage to 0.
- Deployment snapshots intentionally omit derived company/sector data. `restoreDeployment()`, `clearAll()` and deployment `removeAt()` clear derived company/formation state. Battle start rebuilds both identity layers before the first tick. Combat deaths retain soldier indices and stable company slots; leaders are replaced within their own team/company. Winner cleanup clears temporary reinforcement orders and requests while retaining sector metadata for inspection.
- `companyCommands.js` uses normal leader perception and stores the cached visible-enemy count. `companySectors.js` consumes that cache plus living friendly strength, engagement, morale and progress; it does not read enemy coordinates. `companyMovement.js` resolves stable company-slot support/return/reserve/patrol orders before routine company steering. `ai.js` applies this influence only when target/strategic/close-threat priority permits, followed by morale, formation and threat scoring.
- The renderer, inspector, UI tabs, input layer and main application shell do not read company/sector ownership or reinforcement arrays; no sector UI/visual representation is currently exposed.

**Implemented sector/reinforcement behaviour:**
- Deterministic team-local lateral sector geometry, partial-company coverage, rotated/scattered/grid-edge and uneven-team tests.
- Friendly-centre connectivity graph with 220-unit disconnect and 180-unit reconnect hysteresis; isolated friendly sectors recover towards a network anchor or request support under cached visible pressure. This is not enemy-position-based encirclement detection.
- Donors are assessed against post-departure staffing requirements. If a company inherits sector responsibility, effective responsibility is the greater of original assigned size and inherited coverage; original company slot/cohort structure remains unchanged.
- Support requests are resolved deterministically. A candidate cohort must be large enough to be meaningful and no larger than the request's remaining need. The donor-safety gate is recalculated before dispatch. Requests cannot be overfilled by partially depleted cohorts.
- Reserves are the rear 20% of original ten-slot company cohorts. Non-reserve members patrol finite deterministic waypoints when no command/visible opposition is active. Excess support is recalled when need falls; remaining detachments return after three stable-free intervals and are released when home. A fully depleted cohort releases its order slot.

**Emergency reorganisation after eliminations:**
- Consecutive eliminated sectors are handled as one block. Candidate owners immediately outside the block are evaluated using projected post-transfer responsibility, including the full block's coverage weight.
- Only a candidate whose resulting staffing margin is non-negative can inherit the block. If no boundary owner passes, the entire block stays explicitly abandoned and unowned; it remains eligible for reassessment at later coordination boundaries.
- Persistent team-local owner links and coverage weights allow later eliminations to transfer previously inherited responsibility without losing or double-counting coverage. A transferred block cancels destination orders and surviving in-flight detachments are sent home. Permanent company IDs, assigned counts, member slots and leader identity are not compacted.
- Batch 3 integration tests cover multiple simultaneous eliminations, edge blocks, no-safe-owner results, repeated coverage transfer, multiple requests/donors, leader replacement and in-flight donor/destination losses. A full lifecycle trace covers request → dispatch → casualty → partial relief → recall → redeployment.
- Batch 4 adds two deterministic fast-check properties (45 generated cases each) covering coverage/ownership conservation, permanent member-slot uniqueness, reserve/cohort order validity, incoming support ≤ current need, finite patrol waypoints and finite steering. A regression covers partially depleted cohorts that would otherwise exceed the remaining support request.

**Known gaps and deferred work:**
- Enemy-position-based flank-gap/encirclement detection while a company remains alive, and proactive sector widening, are not implemented and remain a separate possible future game feature.
- Cached visible-enemy counts are based on normal leader perception and carry explicit age/validity state. Stage 4 adds expiry, stale-route invalidation and unknown-observation sector/donor safeguards; full-suite CI and review remain part of the Stage 4C gate.
- Thresholds are initial deterministic tuning values requiring gameplay observation.
- Enhanced commander perception and leader/sector overlays are not implemented.

**Verification:** PR head `541e807` passed [CI run #52999363739](https://github.com/blusparksepik-bit/WarImproved/actions/runs/52999363739): 249 Node tests (249 passed, 0 failed), ESLint, blocking TypeScript checkJs, the standard non-mutating Prettier check and Playwright browser tests. Headless benchmarks were 100v100 1.830 ms/step, 200v200 4.272 ms/step and 500v500 10.002 ms/step. Performance thresholds were unchanged. See the companion checklist for detailed trace and current remaining work.

## 8. Quality gate for every later stage

A feature is not complete merely because code compiles or a test passes. Each stage must include:

1. **Code trace:** identify where each new datum is created, updated, reset, copied, read, and rendered.
2. **Implementation review:** inspect edge cases, invariants, ownership, deterministic behaviour, capacity, and side effects.
3. **Unit/property tests:** verify local rules and boundary conditions.
4. **Integration tests:** exercise the complete simulation lifecycle, including reset and leader death.
5. **Documentation:** update architecture notes, constants, comments, and user-facing status honestly.
6. **Flowchart:** update the relevant lifecycle or decision-flow diagram.
7. **Regression/performance:** run Node tests, browser tests, and relevant benchmarks at representative army sizes.
8. **Diff review:** inspect the complete branch diff for unrelated changes, stale comments, dead code, and test gaps.

## 9. Project documentation reconciliation

**Batch 5 completed:** `docs/todo.md` is the canonical current roadmap; `PHASE2_CHECKLIST.md` is labelled as a historical implementation record. README and BUILD project trees have been reconciled against the current repository file tree, duplicates have been removed, and the simulation/sector status now reflects the implemented code. The sector checklist remains the source of truth for remaining implementation and verification gaps.

## 10. Stage 0 exit decision

**Stage 0 is complete.** The current architecture and code gaps are documented, the CI baseline is identified, and the implementation order is defined.

**Stage 1A has been implemented and verified on this same PR.** The full CI suite passed on commit `599f4cab0c403b37356ca3bdbaedf3dc41b2c0bb`: source typecheck, lint, Node tests (including headless performance benchmarks), and browser tests.

**Stage 1B is implemented and verified on this same PR.** The complete CI suite passed on commit `63f4cbc1b5aaf1cc58a2aa01c46e8df74a688db7`: source typecheck, lint, full Node tests, headless benchmarks, formatting, and browser tests.

**Stage 1C is implemented and verified on this same PR.** The complete CI suite passed on commit `8cd2640dcd687731b523e86b59b86213830351ef`: source typecheck, lint, full Node tests, headless benchmarks, formatting, and browser tests.

**Stages 1–3, Stage 4B implementation and Phases 5A–5D core are implemented on this PR.** Stage 1 establishes coordinate mapping, formation correctness, movement fallback and lifecycle hardening. Stage 2 assigns living soldiers to deterministic team-local companies of up to 100 and assigns intellect. Stage 3 maintains company leadership through deaths and safe deployment edits. Stage 4B implements Advance, Hold, Regroup and Reposition using ordinary leader perception, leader-only intellect evaluation, archetype-aggression and dispersion metrics, explicit hysteresis and observation freshness. Phases 5A–5C integrate member objectives, commander stations and deterministic Skirmisher Reposition lanes. Phase 5D implements sectors, friendly-network recovery, safe reinforcement, reserve/patrol/return and post-transfer-safe block-level reorganisation. Batch 3 and 4 integration/property tests cover key concurrency and lifecycle invariants. Stage 4C verification is in progress; Phase 5D.1 enemy-position-based gap/encirclement detection, Stage 6 leader/sector visuals and Stage 7 full simulation validation remain outstanding.
