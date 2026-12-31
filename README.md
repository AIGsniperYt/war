# WAR

Browser-based real-time military battlefield simulation. No game engine, no build step, plain JavaScript ES modules.

**Play ORIGINAL build:** https://aigsniperyt.github.io/war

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
├── .github/workflows/ci.yml
├── .gitignore
├── .prettierrc
├── BENCHMARK_BROWSER.md
├── BENCHMARK_HEADLESS.md
├── BUILD.md
├── CHANGELOG.md
├── PHASE2_CHECKLIST.md          # historical Phase 2 implementation record
├── README.md
├── eslint.config.js
├── index.html
├── package-lock.json
├── package.json
├── playwright.config.js
├── styles.css
├── tsconfig.json
├── scripts/
│   └── benchmark-headless.js
├── assets/
│   └── changelog.md
├── docs/
│   ├── architecture/
│   │   ├── architecture-audit.md
│   │   ├── company-sector-reinforcement-design.md
│   │   └── company-sector-reinforcement-checklist.md
│   └── todo.md                  # canonical current roadmap
├── src/
│   ├── main.js
│   ├── input.js
│   ├── brush.js
│   ├── benchmark.js
│   ├── loop.js
│   ├── version.js
│   ├── sim/
│   │   ├── actions.js
│   │   ├── ai.js
│   │   ├── combat.js
│   │   ├── companies.js
│   │   ├── companyAI.js           # compatibility export barrel
│   │   ├── companyCommands.js
│   │   ├── companyLeadership.js
│   │   ├── companyMovement.js
│   │   ├── companySectors.js
│   │   ├── constants.js
│   │   ├── formations.js
│   │   ├── grid.js
│   │   ├── perception.js
│   │   ├── physics.js
│   │   ├── sim.js
│   │   ├── spatial.js
│   │   └── state.js
│   ├── render/
│   │   ├── camera.js
│   │   ├── drawActionArcs.js
│   │   ├── drawBrushPreview.js
│   │   ├── drawDebug.js
│   │   ├── drawGrid.js
│   │   ├── drawInspector.js
│   │   ├── drawSoldiers.js
│   │   └── renderer.js
│   ├── types/
│   │   └── global.d.ts
│   ├── ui/
│   │   ├── inspector.js
│   │   ├── performancePanel.js
│   │   ├── tabs.js
│   │   └── ui.js
│   └── util/
│       └── math.js
└── tests/
    ├── ai/
    │   ├── archetype.test.js
    │   ├── boundaries.test.js
    │   ├── companyAssignment.test.js
    │   ├── companyCommands.test.js
    │   ├── companyLeadershipMovement.test.js
    │   ├── companyLifecycle.test.js
    │   ├── companySectorIntegration.test.js
    │   ├── companySectorProperties.test.js
    │   ├── companySectors.test.js
    │   ├── formation.test.js
    │   ├── gridCoordinates.test.js
    │   ├── morale.test.js
    │   ├── movementFallback.test.js
    │   ├── strategic.test.js
    │   └── threatMap.test.js
    ├── e2e/
    │   ├── gameplay.spec.ts
    │   └── ui-regressions.spec.ts
    ├── integration/
    │   └── gameplay.test.js
    ├── perf/
    │   └── bench.test.js
    ├── refactor/
    │   └── parity.test.js
    ├── sim/
    │   └── property.test.js
    ├── helpers.js
    ├── input.test.js
    ├── shell-wiring.test.js
    └── sim.test.js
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
┌─────────────────────────────────────────────────────────────────────┐
│                       SIMULATION STEP (60Hz)                       │
├─────────────────────────────────────────────────────────────────────┤
│ 1. SpatialHash.rebuild()                                            │
│ 2. Company coordination: commands → sectors/reinforcement → anchors│
│ 3. updateAI() — individual perception, targeting and steering      │
│ 4. updateCombat() — actions, casualties and leader replacement     │
│ 5. updatePhysics() — velocity, facing and collision                 │
│ 6. Strategic/threat grid decay                                      │
│ 7. Morale update                                                    │
│ 8. Hit-flash decay                                                  │
│ 9. Winner check and battle-end cleanup                              │
└─────────────────────────────────────────────────────────────────────┘
```

Company coordination runs after the spatial hash rebuild and before individual soldier AI. It calls `updateCompanyCommands()`, `updateCompanySectorCoordination()`, and `updateCompanyLeaderAnchors()`. Individual AI then consumes the applicable company objective, sector patrol, reserve, reinforcement or return influence. Combat resolves deaths afterwards; sector ownership and reinforcement orders are reconciled at the next coordination boundary, while battle-end cleanup clears temporary orders.

**Determinism:** Fixed 60Hz timestep, golden-ratio staggered reaction timers, and deterministic company/sector decisions. Identical deployment and simulation inputs produce reproducible results.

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
- 249 Node tests (unit, property-based, integration, company/sector and performance regression) plus separate Playwright browser tests and three-job CI.

## Performance

| Scenario | Agents | ms/step | steps/sec |
|----------|--------|---------|-----------|
| 100v100  | 200    | 2.789   | 359       |
| 200v200  | 400    | 4.832   | 207       |
| 500v500  | 1000   | 8.915   | 112       |

Headless bench: `npm run bench:headless`

## Status

**M0–M4 complete** — Deployment, autonomous AI, physics, combat, strategic goals, morale, threat maps, archetypes and 10-soldier formations.

**Stages 1–3 and Phases 4–5D core are implemented on PR #6.** This includes deterministic team-local companies and leaders; Charge/Advance/Flank commands from normal leader perception; target-free member steering; commander positioning; selected Skirmisher flank lanes; lateral company sectors; friendly-network recovery; safe reinforcement requests, donor checks, reserves, patrol and return; and deterministic block-level sector reorganisation after simultaneous or individual company eliminations.

Eliminated sectors transfer only when a surviving boundary owner can safely staff the **post-transfer** responsibility. If no candidate passes that floor, the sector block remains explicitly unowned. Partial reinforcement cohorts cannot exceed the request's remaining need. Permanent company membership and slots remain stable.

**Explicitly not implemented:** enemy-position-based flank-gap or encirclement detection while the original company remains alive, and proactive sector widening before elimination. The friendly connectivity graph and aggregate understrength signal are not substitutes for those positional behaviours. Enhanced commander perception and leader/sector visualisation also remain future work.

**Quality status at verified PR head `541e807`:**
- ✅ 249 Node tests passed, 0 failed.
- ✅ ESLint and blocking TypeScript `checkJs` passed.
- ✅ The standard, non-mutating Prettier `format:check` passed; all matched files use Prettier code style.
- ✅ Playwright Chromium browser tests passed.
- ✅ Headless performance benchmarks passed: 100v100 **1.830 ms/step**, 200v200 **4.272 ms/step**, 500v500 **10.002 ms/step**. Original thresholds were unchanged.
- ✅ Full CI run [#52999363739](https://github.com/blusparksepik-bit/WarImproved/actions/runs/52999363739): all three jobs passed on head `541e807`.

Batch 6 is complete. The temporary formatter-capture step has been removed, the original non-mutating CI formatting check is restored, and the two files that needed formatting were committed.

The canonical roadmap is `docs/todo.md`. The historical Phase 2 record is `PHASE2_CHECKLIST.md`; implementation evidence is in `docs/architecture/`.

---

**Play ORIGINAL build:** https://aigsniperyt.github.io/war  

DISCLAIMER:

Although this build is supposed to be an improved version, the game itself is just a unit spawner, that's it.
There will be more updates and soon an entire revamp. Then this game will be ready for hosting!
