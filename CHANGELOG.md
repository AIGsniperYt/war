# Developer Changelog

---

## 2026-12-31

### Stage 4A — Four-mode company command design

- Documented the proposed Advance / Hold / Regroup / Reposition command model while retaining Charge and Flank as behaviours.
- Traced command, sector, member-movement, leader-station and fixed-step dependencies. Identified shared command/sector objective arrays as a required Stage 4B arbitration change.
- Recorded the expanded command, perception freshness, lifecycle, movement-priority and determinism test plan. No production code or tests were changed in Stage 4A.


### Batch 6 — Clean formatting gate

- Removed the temporary Phase 5D formatter-capture step and restored the standard, non-mutating `npm run format:check` CI step.
- Applied Prettier's exact output to `src/sim/companyMovement.js` and `tests/ai/companySectors.test.js`; the other five captured files were already formatted.
- Verified the restored formatting check and all three CI jobs on PR head `541e807` in [run #52999363739](https://github.com/blusparksepik-bit/WarImproved/actions/runs/52999363739): 249 Node tests passed, 0 failed; ESLint, blocking TypeScript `checkJs`, Playwright and headless benchmarks passed. Existing performance thresholds were unchanged.

### Company sectors, reinforcement and verification

- Added block-level sector reorganisation for simultaneous company eliminations. A boundary owner must pass the staffing floor for the complete post-transfer responsibility; otherwise the block remains explicitly unowned. Persistent owner links and coverage weights preserve responsibility through later eliminations.
- Reinforcement dispatch now rejects a partially depleted cohort if its living size exceeds the request's remaining need.
- Added Phase 5D integration coverage for multiple simultaneous eliminations and requests, two-donor support, in-flight donor/destination losses, leader replacement, casualties, partial relief, recall and redeployment.
- Added deterministic fast-check properties for sector ownership/coverage conservation, stable company slots, cohort orders, incoming support limits, patrol bounds and finite steering across randomized deployments.
- Reconciled the current roadmap, architecture audit, design/checklist, README, build guide and historical Phase 2 record.

## 2026-12-30

### CI and tooling maintenance

- Playwright installation and execution now share the same browser-cache path at the job level.
- TypeScript `checkJs` is enabled for source JavaScript, with `strict: true` and `noImplicitAny: false`.
- Documentation now distinguishes the 126 Node.js tests from the separate five-test Playwright browser suite and records the current dependency-audit findings (3 critical, 7 moderate, all development dependencies).
- Typechecking runs as an independent CI job so its diagnostics remain visible even if Node tests or benchmarks fail.
- Corrected Playwright setup: switch back to Controls before using Start, and select the inspector test unit using its current screen position rather than a stale deployment coordinate.
- The performance threshold was left unchanged after a single timing variance; a subsequent CI run passed the benchmark suite.
- Corrected DOM typings and runtime guards in the UI, renderer and application bootstrap; exposed the camera only for deterministic E2E coordinate conversion. Narrowed the remaining UI benchmark globals to the values exposed by the benchmark helper.
- Full-source TypeScript diagnostics reduced from 162 to 8; remaining diagnostics are confined to simulation source type annotations and are tracked separately.


### M4 — Company/Leader System & AI Polish

- **Company/Leader System** — Soldiers organized into 100-unit companies (5 per side max). Front-most soldiers become leaders. Leaders reassigned on death (lowest-ID alive becomes new leader). Leader intellect (0-255) drives behavior tier: Low (charge), Mid (advance), High (tactical/flank).
- **Formation Bias** — Units in formations steer toward their slot behind the leader (weight 0.4). Gated by morale ≥0.4, not in melee, distance 2-60. Skirmishers exempt.
- **Strategic Casualty Value** — Deaths add value to own team's strategic grid, encouraging advance toward enemy casualties.
- **Leader Death Morale Hit** — Nearby allies take -0.15 morale when leader dies.
- **Leader Visuals** — Gold crown ring + dashed command radius (debug mode).

### Phase 2.4 — Formation Awareness ✅

- 10-soldier squads grouped into 100-unit companies (5 per side max)
- Per-team leader arrays, leader reassignment on death (lowest ID alive)
- Formation slot bias (0.4 weight) gated by morale ≥0.4, not in melee, distance 2-60
- Skirmishers exempt from formation bias
- Formation slots fixed after deploy (no mid-fight re-slotting)

### Phase 2.5 — Archetypes ✅

- **Infantry** — Balanced: all 4 actions, range 16
- **Heavy** — Tanky (200 HP), no KICK, range 12, higher HP
- **Skirmisher** — Fast (55 speed), no BLOCK/BARGE, range 28, KICK/STRIKE only

### Phase 2.3 — Threat Map ✅

- Per-team enemy threat grids (64-unit cells, 20%/sec decay, half-life ~3.5s)
- Sector rasterization on WINDUP/ACTIVE entry
- 16-direction threat avoidance (weight 0.4), bounds clamped

### Phase 2.2 — Morale / Suppression ✅

- Per-soldier morale (1.0 base, 0.2 floor)
- Nearby deaths: -0.5/sec, recovery +0.3/sec when safe
- Applied to outputs (steer/speed/targetCommit), not thresholds

### Phase 2.1 — Strategic Goals ✅

- Per-team strategic grids (200-unit cells, 2%/sec decay, half-life ~35s)
- Capture points + casualties add value
- Gradient steering (weight 0.3) when no target/allies

### Phase 2.1 — Strategic Goals (2026-12-30)

- Per-team strategic grids (200-unit cells), 2%/sec decay (half-life 34.7s)
- Capture points add value to own team; casualties add value to own team
- Strategic gradient steering (weight 0.3) when no target/allies

### Morale / Suppression (2026-12-30)

- Per-soldier morale (1.0 base, 0.2 floor), nearby deaths tracked per tick
- Penalty: 0.5 morale/sec per nearby death; Recovery: 0.3/sec when safe
- Applied to outputs (steer/speed/targetCommit), not thresholds

### Threat Map (2026-12-30)

- Per-team enemy threat grids (64-unit cells), 20%/sec decay (half-life ~3.5s)
- Sector rasterization on WINDUP/ACTIVE entry
- 16-direction threat avoidance (weight 0.4), bounds clamped

### Phase 2.5 — Archetypes (2026-12-30)

- **Infantry**: Balanced, all 4 actions, range 16
- **Heavy**: 200 HP, no KICK, range 12, +HP
- **Skirmisher**: 55 speed, no BLOCK/BARGE, range 28, KICK/STRIKE only

### Phase 2.4 — Formation Awareness (2026-12-30)

- 10-soldier squads → 100-unit companies (5 per side)
- Per-team leader arrays, leader reassignment on death
- Slot bias (weight 0.4) gated by morale/melee/distance
- Skirmishers exempt, fixed slots post-deploy

---

## 2026-11-25

### M0 — Deployment playground scaffold (`index.html`, `styles.css`, `src/main.js`, `src/sim/*`, `src/render/*`, `src/ui/*`)
- **Project bootstrap** — plain JavaScript ES modules, no bundler, no framework. `index.html` loads `src/main.js` directly; `styles.css` at root. Static server (`python3 -m http.server`) for local dev.
- **Sim/render split** — simulation state and stepping live under `src/sim/`, Canvas 2D rendering under `src/render/`, DOM controls under `src/ui/`. Fixed-timestep sim decoupled from render FPS.
- **Deployment playground** — dark grid battlefield, camera pan (RMB/MMB drag) and wheel zoom, red/blue directional chevron soldiers, place/remove mode, square brush sizes 1/4/9/16 with preview, start/reset/clear controls, basic battle phase state.
- **Data layout** — typed-array SoA soldier state (`WorldState`) for hot fields (position, velocity, facing, hp, stamina, action state, AI state). Capacity-capped, swap-remove for deployment edits.

### M1 — Autonomous movement (in progress)
- **Perception** — spatial hash neighbor queries, distance + directional FOV checks, no omniscience.
- **Target selection** — weighted utility score (proximity, facing, opportunity, congestion/threat penalties) with target commitment/hysteresis to avoid thrashing.
- **Steering** — candidate-direction evaluation (16 directions) scoring target progress, ally separation, local congestion, enemy threat, movement continuity; not naive beeline-only.
- **Reaction scheduling** — per-soldier reaction interval with staggered timers; decision updates spread across ticks.

### M2 — Physical interactions (in progress)
- **Soft separation** — circular footprints with damped repulsion, compression resistance, squeeze-through behavior; no rigid locking.
- **Spatial hash** — grid-based neighbor queries for AI/physics/combat.

### M3 — Combat (in progress)
- **Action system** — data-driven action defs with reach, arc, windup, active, recovery, damage, displacement, attacker advance, stamina cost.
- **Baseline actions** — Strike, Block, Barge, Kick (Barge/Kick share displacement action family with different physical parameters).
- **Resolution** — deterministic arc+reach checks, directional block defense, health/death, battle termination, basic results.

### Post-scaffold polish (2026-11-25)
- **Pause/resume** — simulation can be paused/resumed during battle; accumulator freezes while paused.
- **UI layout** — controls moved to top-right; centered status banner replaces the top-right phase pill. Banner reflects deployment/running/paused/ended states.
- **Battle readability** — hit flashes on damage, action arc indicators for windup/active/recovery, optional debug overlay (FOV cones + target lines).
- **Cohesion/alignment fix** — stronger ally cohesion and alignment, regrouping when no target is visible, isolated units scan instead of wandering off. Reduces "deserting" behavior.
- **Unit inspector** — during sim/ended phases cursor returns to pointer; hovering highlights units, clicking selects with a clear ring, and a left-side inspector shows organized stats (HP/stamina bars), compact state (position/speed/facing/target/action/reaction), and visual overlay toggles (target line, move intent, FOV, action arc).

### Correctness & performance audit patch (2026-11-25)
- **Determinism** — removed `Math.random()` from sim (reaction offsets use deterministic ID-based scheduling; exact-overlap separation uses deterministic pair hash; combat/action decisions are contextual/deterministic). Identical deployments reproduce identical results.
- **AI** — removed unused target scoring/dead code; target selection uses distance, bearing, accessibility, and commitment with no per-candidate spatial scans; no 2v1 focus-fire penalty, only direct-line accessibility penalty. Action selection is deterministic and contextual (strike/block/barge/kick) and runs on reaction intervals; execution/physics continue every tick.
- **Steering** — preserved 16-direction evaluation but accumulated linear influence vectors in one neighbor pass (O(k+16) per agent instead of O(16k)); extensible for future obstacles.
- **Physics** — normal-only collision resistance preserves tangential sliding; accumulated pairwise position corrections reduce iteration-order dependence; dense crowds resist freezing.
- **Combat** — local spatial fallback for hits (nearest eligible in arc), preserves original target when valid; block defense applies on active block phase; deterministic directional geometry preserved.
- **Perf/sim** — single spatial-hash rebuild per tick, bucket reuse in spatial hash, fixed-timestep constants used consistently, anti-spiral discard time measured (`sim.discardedTime`).
- **Tests** — added Node built-in test suite (`npm test`) covering determinism, target retention, 1v1, 2v1 local superiority, directional blocking, exact-overlap stability, crowd squeezing, mirrored deployment, opposing dense formations.
- **Benchmarks** — `BENCHMARK_HEADLESS.md`/`BENCHMARK_BROWSER.md` updated; headless suite in `scripts/benchmark-headless.js` reports dirty commit hashes to avoid misattribution; browser logger includes discarded sim time.