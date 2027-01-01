# WAR — Roadmap and Ideas

> Canonical current roadmap and planned-work status. Completed implementation evidence and verification details live in `docs/architecture/`; historical Phase 2 notes remain in `PHASE2_CHECKLIST.md`.

## Done ✅

### M0-M3 (Core Simulation)
- [x] Wire `main.js` + input + game loop (pan/zoom/place/remove/start/reset)
- [x] Verify M0 deployment flow end-to-end in browser
- [x] Verify M1: soldiers steer around allies/congestion, no dumb beeline pileups
- [x] Verify M2: dense crowds compress/squeeze, no jitter-lock, displacement opens space
- [x] Verify M3: strike/block/barge/kick feel readable; battles end cleanly; reset works
- [x] Add simple battle outcome banner + restart flow polish
- [x] Basic performance sanity check (500/1000/2000 agents) and note results

### Phase 2 — AI Systems (M4-M7) ✅
- [x] **M4 Strategic Goals** — Per-team strategic grids, gradient steering
- [x] **M5 Morale/Suppression** — Per-soldier morale, casualty penalties, recovery
- [x] **M6 Threat Map** — Per-team enemy threat grids, directional avoidance
- [x] **M7 Archetypes** — Infantry/Heavy/Skirmisher with distinct action sets
- [x] **M8 Formations** — 10-soldier squads → 100-unit companies, leader reassignment

### AI Polish ✅
- [x] Fix excess units standing idle (strategic steer blend)
- [x] Fix swaying/hovering (distFactor curve fix)
- [x] Unit inspector/debug overlay (target, action state, decision score, nearby counts)
- [x] Pause/step/speed controls (0.5x/1x/2x) — **Space** = Pause/Resume
- [x] Deterministic seed / replay-friendly RNG option
- [x] Better visual feedback for hits, blocks, deaths (subtle, no clutter)
- [x] Formation stamp presets as deployment templates (line, wedge, column)
- [x] Configurable soldier archetypes in UI (speed/reaction/aggression etc.)

### Stage 4 — Intellect and company command AI

- [x] **4A Design and dependency audit** — Define the four abstract modes, attribute separation, state ownership, observation dependencies and test partition.
- [x] **4B Implementation** — Advance / Hold / Regroup / Reposition; Charge and Flank retained as subordinate behaviours; leader-only intellect; member-archetype aggression aggregation; RMS cohesion and Regroup hysteresis; stable Hold; deterministic Reposition; bounded observation freshness; separate command/sector objective proposals and one resolver; movement and leader-anchor consumers updated.
- [x] **4C-S Safe lifecycle/data-integrity subset** — Team-local leader references, same-company replacement, stable IDs/slots, empty-company handling, deployment removal and clearing derived company state are covered. This does not claim that tactical command-policy behaviour has been verified.

## Next / Planned

### Stage 4 — Four-mode company command redesign
- [x] **4A Design and dependency trace** — Document four primary modes, subordinate behaviours, attribute contracts, state ownership and test obligations.
- [x] **4B Implementation** — Four-mode policy, leader-only intellect, aggression aggregation from member archetypes, RMS cohesion/hysteresis, Hold stability, Reposition routing, bounded observation freshness, distinct objective proposals/resolver, movement/leader-anchor consumers and dedicated policy tests are implemented.
- [x] **4C-S lifecycle/data-integrity verification** — Completed as a bounded non-tactical subset. Original command-policy verification remains unclaimed and outside this scope.

### Phase 5 — Company Movement & Coordination
- [x] **5A Apply company objectives** — Target-free members receive the resolved Advance/Hold/Regroup/Reposition objective; Charge is a subordinate Advance style and selected Skirmisher lateral lanes are a Reposition behaviour. Valid individual targets retain priority, with formation bias and threat avoidance applied afterwards
- [x] **5B Leader Positioning** — Keep company leaders 20 units behind the first ten company slots outside their own 10-soldier formation; preserve formation leadership and normal target perception/actions; use normal movement when no independent vanguard exists
- [x] **5C Reposition lane behaviour** — One in four stable company slots (phase 2) is eligible; eligible Skirmishers use alternating deterministic waypoints offset 48 units along the stored perpendicular axis while the primary command is Reposition. Valid individual targets, strategic gradients and close-enemy avoidance retain priority
- [x] **5D Core Sectors & Reinforcement** — Deterministic lateral sectors, pressure assessment, secure donor checks, reserve/patrol behaviour, support reduction/return, and stable company-slot detachments. Simultaneous eliminated sectors are reorganised as blocks; a candidate owner must pass the staffing floor for the complete post-transfer responsibility, otherwise the block remains explicitly unowned. Partially depleted cohorts cannot exceed the remaining support need.
- [ ] **Original 5D.1 Encirclement Response (excluded)** — Enemy-position-based flank-gap/encirclement detection and proactive sector widening are not implemented.
- [x] **5D.1-R Report-only scoring-zone summary** — Pure read-only aggregation of externally supplied fixed score-zone owner IDs. It reports red/blue/neutral zone counts and shares; it does not inspect unit positions, assign zones, rebalance units or affect simulation behaviour.

### Phase 6 — Visualisation and inspection

- [x] **6A Architecture audit** — Completed `docs/architecture/visualisation-design.md`: renderer/inspector data flow, entity identity, selection and lifecycle sources, render cadence, read-only boundaries and Mermaid diagrams.
- [x] **6B.1-S Selection/hover ownership** — Renderer owns the hover/selection ring once; regression coverage in `tests/rendering/selectionOwnership.test.js`.
- [x] **6B.1-R Renderer organisation** — Added `Renderer.renderFrame()` as the single owner of top-level canvas order. Removed the duplicate selected-unit inspection draw from `drawSoldiers()`; the dedicated inspector pass remains the only owner. Added frame-order and single-inspection regression tests.
- [x] **6B-I Company identity labels (DOM-only)** — Selected-unit inspector displays team, team-local company ID, member/leader role and current leader identity. Labels are factual and non-spatial; no labels are attached to battlefield positions.
- [x] **6C Company inspector summary** — Selected-unit DOM inspector reports factual assigned/alive counts and leader-present/vacant status.
- [x] **6D Non-tactical data-integrity panel** — Collapsed read-only panel reports aggregate membership-slot and leader-reference integrity; no spatial or tactical data.
- [ ] **6E Browser/performance validation** — Automated browser coverage is present. Manual playtesting must review leader replacement, reset/clear, inspector accuracy, frame time and memory.
- [x] **6F Documentation and final review** — Reconcile diagrams/JSDoc, tests, roadmap and PR scope; exact-head CI review remains the final verification check.

Excluded from this scope: commander-vision overlays, tactical routes, flank indicators, command-objective arrows and displays explaining tactical manoeuvres. The active action-arc call now uses one shared module without changing its intended display. The standalone debug module remains disconnected legacy code and is not reactivated.

### Stage 7 — Full simulation validation (release gate)

- [ ] Run the battle matrix: 1v1, 10v10, 100v100, 200v200, 500v500, 250v500, maximum capacity, leader elimination, reset/restart.
- [ ] Record simulation milliseconds per step, browser FPS, memory use, command-system CPU overhead and AI decisions per second.
- [ ] Compare visual-debugging enabled/disabled performance.
- [ ] Complete a manual 500v500 playtest and review gameplay consistency.
- [ ] Record performance comparisons; keep benchmark thresholds unchanged unless a separately justified product decision is approved.

### Visuals & Polish
- [ ] Terrain: hills, rivers, bridges, forests
- [ ] Fortifications / obstacles
- [ ] Better visual feedback for hits, blocks, deaths (subtle, no clutter)
- [ ] Formation stamp presets as deployment templates (line, wedge, column)
- [ ] Configurable soldier archetypes in UI (speed/reaction/aggression etc.)

### Systems
- [ ] More action families / weapons with clear trade-offs
- [ ] Morale/suppression visualizers (particles, color shifts)
- [ ] Commanders / squad directives (big jump)
- [ ] RL/self-play sandbox, headless sim, Rust/WASM sim core
- [ ] Replay export / battle analytics
- [ ] Campaign layer - very later

### Quality
- [x] Playwright browser tests (five Chromium E2E tests) configured to run in CI on every push and pull request to `main`.
- [x] Review the TypeScript `checkJs` diagnostics in simulation source files; the blocking source check passes in current CI and remains enabled.
- [x] Add deterministic fast-check properties for randomized sector ownership/coverage, stable company slots, valid reserve/cohort orders, incoming-support ceilings, finite patrol objectives and finite steering (45 generated cases per property).
- [x] Add bounded observation-age/validity tests, stale enemy-route invalidation, and unknown-observation donor/patrol safeguards. Broader refresh-boundary integration remains unverified and is outside the completed 4C-S lifecycle subset.
- [x] Restore the clean, non-mutating Prettier check; remove the temporary CI capture step and verify the standard check on PR head `541e807` (Batch 6, CI run [#52999363739](https://github.com/blusparksepik-bit/WarImproved/actions/runs/52999363739)).
- [ ] Mutation testing (Stryker)
- [ ] Review remaining npm audit findings in development dependencies (3 critical, 7 moderate); assess safe, non-breaking remediations.

## Notes / Reminders
- Keep it explainable. If a soldier does something weird, we should be able to say why.
- No arbitrary buffs. No hidden dice.
- Simple rules first, watch what emerges, then tune.
- Determinism is sacred: identical deployment = identical result.