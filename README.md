# WAR

Browser-based real-time military battlefield simulation. No game engine, no build step, plain JavaScript ES modules.

**Play:** https://aigsniperyt.github.io/war

> Purposeful simplicity, emergent behaviour, explainability, computational efficiency, and incremental development.

## What it is

A real-time tactical battlefield simulation where autonomous soldiers perceive, decide, and fight. Deploy red and blue armies on an open grid, start the battle, and watch soldiers perceive their surroundings, select targets, maneuver in formation, manage morale, and fight until one side is eliminated.

**Key features:**
- **Autonomous AI** — Soldiers perceive via FOV/cones, select targets with hysteresis, choose actions contextually (strike/block/barge/kick), and steer via 16-direction evaluation
- **Morale & suppression** — Nearby casualties reduce morale, lowering speed/commitment; recovery when safe
- **Threat mapping** — Per-team threat grids track enemy windup/active actions; soldiers route around danger
- **Strategic goals** — Per-team strategic grids guide movement toward objectives when no local target
- **Formations** — Squads of 10 maintain line formation; leaders reassigned on death; skirmishers exempt
- **Company command and sector AI** — Deterministic Charge/Advance/Flank orders, non-blocking lateral sectors, sector patrol and temporary reinforcement cohorts; donors must remain secure after dispatch
- **Archetypes** — Infantry (balanced), Heavy (tanky, no kick), Skirmisher (fast, no block/barge)
- **Deterministic** — Fixed 60Hz timestep, golden-ratio staggered decisions, zero RNG

## Run locally

```bash
cd WarImproved
python3 -m http.server 5173
# open http://localhost:5173
```

Any static server works. ES modules must be served via HTTP (not `file://`).

## Controls

| Action | Input |
|--------|-------|
| Place soldiers | Left-click (deployment phase) |
| Remove soldiers | Left-click in Remove mode |
| Pan camera | Right-click / Middle-click drag |
| Zoom | Mouse wheel |
| Inspect unit | Left-click on soldier (battle phase) |
| Start battle | **Start Battle** button |
| Pause/Resume | **Pause** / **Resume** button |
| Reset to deployment | **Reset** button |
| Clear all | **Clear** button |
| Toggle debug overlays | **Debug** button |

**UI Panel tabs:**
- **Controls** — Team, brush size (1/4/9/16), place/remove mode, start/pause/reset/clear/debug
- **Battles** — Presets (Frontline 500v500, 200v200, Skirmish 100v100), Benchmark logger

**Keyboard shortcuts:** (during battle) `Space` = Pause/Resume

## Project layout

```
WarImproved/
├── index.html              # entry
├── styles.css              # UI/battlefield styling
├── CHANGELOG.md            # developer changelog
├── BUILD.md                # run/build notes
├── PHASE2_CHECKLIST.md     # AI development roadmap
├── package.json            # dev dependencies (ESLint, globals, Playwright, Prettier, TypeScript)
├── .github/workflows/ci.yml # CI pipeline
├── assets/
│   └── changelog.md        # player-facing changelog
├── docs/
│   ├── architecture/
│   │   ├── architecture-audit.md
│   │   ├── company-sector-reinforcement-design.md
│   │   └── company-sector-reinforcement-checklist.md
│   └── todo.md             # informal planned features / ideas dump
├── tests/
│   ├── helpers.js
│   ├── sim.test.js                    # original sim tests
│   ├── refactor/parity.test.js        # refactor parity checks
│   ├── sim/property.test.js           # property-based invariants
│   ├── perf/bench.test.js             # performance regression
│   ├── ai/
│   │   ├── strategic.test.js          # strategic grid tests
│   │   ├── morale.test.js             # morale system tests
│   │   ├── threatMap.test.js          # threat map tests
│   │   ├── archetype.test.js          # archetype tests
│   │   ├── formation.test.js          # formation tests
│   │   └── boundaries.test.js         # state-machine boundaries
│   ├── perf/bench.test.js
│   └── integration/
│       └── gameplay.test.js           # player gameplay scenarios
└── src/
    ├── main.js                 # boot + game loop wiring
    ├── input.js                # mouse/touch/keyboard handlers
    ├── brush.js                # placement/removal, presets
    ├── benchmark.js            # benchmark data, WAR_BENCH API
    ├── loop.js                 # frame loop, perf tracking
    ├── sim/                    # deterministic simulation (no DOM)
    │   ├── constants.js        # all magic numbers, archetypes
    │   ├── actions.js          # action definitions, getAction
    │   ├── state.js            # SoA WorldState, deployment snapshots
    │   ├── spatial.js          # spatial hash, queryRadius
    │   ├── ai.js               # perception, targeting, actions, steering
    │   ├── combat.js           # action state machine, threat maps
    │   ├── physics.js          # velocity, soft collision, compression
    │   ├── sim.js              # fixed-timestep orchestrator
    │   └── actions.js
    ├── render/
    │   ├── camera.js           # world↔screen, pan/zoom
    │   ├── renderer.js         # render pipeline orchestrator
    │   ├── drawGrid.js
    │   ├── drawSoldiers.js
    │   ├── drawDebug.js
    │   ├── drawInspector.js
    │   ├── drawActionArcs.js
    │   ├── drawBrushPreview.js
    │   └── drawBrushPreview.js
    ├── ui/
    │   ├── ui.js               # root wiring, callbacks, state
    │   ├── tabs.js             # Controls/Battles tabs
    │   ├── inspector.js        # unit inspector build/update
    │   ├── performancePanel.js # FPS/sim stats
    │   └── tabs.js
    └── util/
        └── math.js             # angleDiff, clamp, rotateTowards, etc.
```

## Development

```bash
# Install dev dependencies
npm install

# Run the complete Node test suite, including performance thresholds
npm test

# Type-check (JSDoc + checkJs)
npm run typecheck

# Lint
npm run lint

# Format JavaScript and CSS
npm run format

# Check formatting
npm run format:check

# Run browser tests
npm run test:browser

# Run benchmarks
npm run bench:headless

# Full CI pipeline
npm run ci
```

**CI Pipeline** (`.github/workflows/ci.yml`) runs independent jobs so one failure does not hide other diagnostics:
1. `lint-and-test` — ESLint, the complete Node suite, headless benchmarks and Prettier for JavaScript, TypeScript tests and CSS.
2. `typecheck` — blocking TypeScript `checkJs` over source JavaScript; failures remain blocking and are not suppressed or excluded.
3. `browser-test` — Playwright Chromium E2E tests, run on every push and pull request to `main`.

## Simulation architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    SIMULATION STEP (60Hz)                   │
├─────────────────────────────────────────────────────────────┤
│ 1. SpatialHash.rebuild()     — O(N) grid rebuild            │
│ 2. updateAI()                — perception, targeting, steer │
│ 3. updateCombat()            — action state machine, damage │
│ 3. updatePhysics()           — velocity, collision, corr.   │
│ 4. decayStrategicGrids()     — 2%/sec decay + capture value │
│ 5. decayThreatGrids()        — 20%/sec decay                │
│ 6. updateMorale()            — casualty penalties + recovery│
│ 7. hitFlash decay            — visual feedback              │
│ 8. checkWinner()             — alive count per team         │
└─────────────────────────────────────────────────────────────┘
```

**Determinism:** Fixed 60Hz timestep, golden-ratio staggered reaction timers, zero RNG in simulation. Identical deployment = identical result.

## Soldier AI pipeline (per tick)

```
reactionTimer → DECIDE?
  ├─ YES: perception query → classify allies/enemies
  │         → target selection (utility + hysteresis)
  │         → action selection (block/kick/barge/strike)
  └─ NO: targetCommit decay
  
steering = target approach + ally cohesion + separation + 
           alignment + enemy avoidance + continuity + regroup
           
IF decide: morale scales steer/speed/targetCommit
formationBias (gated by morale/melee/dist)
threatAvoidance (16-dir scoring)
16-dir evaluation → bestDir → moveMag → moveX/moveY
```

## Design guardrails

- No game engines. Browser-first, zero dependencies.
- Sim/render separation; sim is deterministic fixed-timestep.
- Simple local rules → emergent collective behaviour. No hardcoded tactics.
- Explainable mechanics. No arbitrary stat boosts or hidden RNG.
- Performance-aware: typed arrays, spatial hash, squared distances, staggered decisions.
- 203 tests (unit, property, integration, company AI, flank routing and performance regression) + CI pipeline.

## Performance

| Scenario | Agents | ms/step | steps/sec |
|----------|--------|---------|-----------|
| 100v100  | 200    | ~2.0    | ~490      |
| 200v200  | 400    | ~4.0    | ~250      |
| 500v500  | 1000   | ~10.0   | ~100      |

Headless bench: `npm run bench:headless`

## Status

**M0–M4 complete** — Deployment, autonomous AI, physics, combat, strategic goals, morale, threat maps, archetypes and 10-soldier formations. **Stages 2–3 and Phases 4–5C company AI are implemented**: deterministic team-local companies of up to 100, stable membership and intellect, same-company leader replacement, safe deployment removal, tiered Charge/Advance/Flank commands based on normal leader perception, movement integration for target-free members, commander positioning behind an independent vanguard, and deterministic perpendicular routes for selected Skirmishers during Flank commands. Company and formation leadership remain separate. **Still planned:** company-sector coordination (5D), enhanced commander perception and leader visualisation.

**Quality Status:**
- ✅ 203 Node.js tests (unit, property-based, integration, company command AI, movement, flank-routing and performance) passed in Phase 5C verification.
- ✅ Deterministic simulation (fixed 60Hz timestep; no uncontrolled random values).
- ✅ Blocking TypeScript `checkJs` source check passes. `noImplicitAny` remains intentionally disabled.
- ✅ ESLint and Prettier formatting checks pass.
- ✅ Playwright Chromium browser tests pass.
- ✅ Headless performance benchmarks pass at 100v100 (**1.424 ms/step**), 200v200 (**3.551 ms/step**) and 500v500 (**12.816 ms/step**).
- ✅ Phase 5C full verification: [GitHub Actions run #52964463920](https://github.com/blusparksepik-bit/WarImproved/actions/runs/52964463920) (all three jobs passed; 203 tests, typecheck, lint, Prettier, benchmarks and Playwright).
- ℹ️ Run `npm audit` to check current development-dependency advisories; the lockfile contains no production dependencies.

See `CHANGELOG.md` for detailed history, `docs/todo.md` for planned features (terrain, commanders, morale visualizers, campaign layer).

---

**Play:** https://aigsniperyt.github.io/war  
**Source:** https://github.com/blusparksepik-bit/WarImproved