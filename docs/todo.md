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

### Phase 4 — Existing Company Command AI baseline (redesign underway)

> The checked items below describe the currently implemented Charge / Advance / Flank baseline only. They do not fulfil the agreed four-mode redesign. See `docs/architecture/company-command-design.md` for the Stage 4A design and dependency trace.
- [x] **Existing intellect-to-command mapping (baseline)** — Low (0–84) Charge, Mid (85–169) Advance, High (170–255) Flank; superseded by the four-mode redesign below.
- [x] **Company command state** — Team-local intent, objective, command timer and issuing leader
- [x] **Leader observation** — Use the leader's normal range and field of view; no omniscient enemy data
- [x] **Deterministic command decisions** — Nearest visible enemy, visible-enemy centroid, and lateral flank objective
- [x] **Leader lifecycle** — Refresh immediately after leader replacement; clear commands for empty companies
- [x] **Separate command pass** — Evaluate each company once per timer interval without changing individual movement

## Next / Planned

### Stage 4 — Four-mode company command redesign
- [x] **4A Design and dependency trace** — Document Advance / Hold / Regroup / Reposition, preserve Charge / Flank as behaviours, trace shared objective ownership and record the expanded test plan in `docs/architecture/company-command-design.md`. No production code changed.
- [ ] **4B Implementation (partially complete)** — The command/sector objective ownership split and baseline precedence tests are complete. Still required: implement Advance / Hold / Regroup / Reposition; preserve Charge / Flank as behaviours; define intellect/aggression semantics, cohesion, hysteresis and stale-observation handling; then extend movement and leader-anchor consumers.
- [ ] **4C Verification (not started)** — Begin only after the four-mode 4B implementation is complete. Then complete command, leader, perception-loss, sector and movement regression tests; trace the full simulation pipeline; run full CI and unchanged performance thresholds.

### Phase 5 — Company Movement & Coordination
- [x] **5A Apply company objectives** — Target-free members blend Charge/Advance/Flank objectives into steering, including when nearby allies are present; valid individual targets retain priority, with formation bias and threat avoidance applied afterwards
- [x] **5B Leader Positioning** — Keep company leaders 20 units behind the first ten company slots outside their own 10-soldier formation; preserve formation leadership and normal target perception/actions; use normal movement when no independent vanguard exists
- [x] **5C Flanker Logic** — One in four stable company slots (phase 2) is eligible; eligible Skirmishers use alternating deterministic waypoints offset 48 units along the stored perpendicular flank axis. Valid individual targets, strategic gradients and close-enemy avoidance retain priority
- [x] **5D Core Sectors & Reinforcement** — Deterministic lateral sectors, pressure assessment, secure donor checks, reserve/patrol behaviour, support reduction/return, and stable company-slot detachments. Simultaneous eliminated sectors are reorganised as blocks; a candidate owner must pass the staffing floor for the complete post-transfer responsibility, otherwise the block remains explicitly unowned. Partially depleted cohorts cannot exceed the remaining support need.
- [ ] **5D.1 Encirclement Response (future candidate)** — Enemy-position-based flank-gap/encirclement detection while the original sector owner is still alive, plus proactive sector widening. Not implemented. The friendly-network graph and aggregate understrength signal do not perform this positional detection.

### Phase 6 — Leader Visuals
- [ ] **Leader Visuals** — Crown ring and optional command radius in debug mode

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
- [ ] Add stale-visibility tests across perception loss and command-refresh boundaries.
- [x] Restore the clean, non-mutating Prettier check; remove the temporary CI capture step and verify the standard check on PR head `541e807` (Batch 6, CI run [#52999363739](https://github.com/blusparksepik-bit/WarImproved/actions/runs/52999363739)).
- [ ] Mutation testing (Stryker)
- [ ] Review remaining npm audit findings in development dependencies (3 critical, 7 moderate); assess safe, non-breaking remediations.

## Notes / Reminders
- Keep it explainable. If a soldier does something weird, we should be able to say why.
- No arbitrary buffs. No hidden dice.
- Simple rules first, watch what emerges, then tune.
- Determinism is sacred: identical deployment = identical result.