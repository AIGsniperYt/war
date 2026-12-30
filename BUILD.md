# WAR — Build & Run Guide

> **Stack:** Plain JavaScript (ES modules) + Canvas 2D + DOM UI  
> **Entry:** `index.html` → `src/main.js`  
> **Build:** none required for dev; static files are deployable as-is.

---

## 1. Project structure

```
WarImproved/
├── index.html              # dev/prod entry (loads src/main.js directly)
├── styles.css              # battlefield + UI styles
├── package.json            # dev dependencies (c8, fast-check, eslint, prettier)
├── CHANGELOG.md            # developer changelog
├── README.md
├── BUILD.md                # run/build notes
├── PHASE2_CHECKLIST.md     # AI development roadmap
├── .github/workflows/ci.yml # CI pipeline
├── assets/
│   └── changelog.md        # player-facing changelog
├── docs/
│   └── todo.md             # informal planned features / ideas dump
├── tests/
│   ├── helpers.js
│   ├── sim.test.js
│   ├── refactor/parity.test.js
│   ├── sim/property.test.js
│   ├── perf/bench.test.js
│   ├── ai/
│   │   ├── strategic.test.js
│   │   ├── morale.test.js
│   │   ├── threatMap.test.js
│   │   ├── archetype.test.js
│   │   ├── formation.test.js
│   │   └── boundaries.test.js
│   ├── perf/bench.test.js
│   ├── refactor/parity.test.js
│   ├── sim.test.js
│   └── integration/
│       └── gameplay.test.js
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
    │   └── sim.js              # fixed-timestep orchestrator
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

---

## 2. Run locally

No install required.

```bash
python3 -m http.server 5173
# open http://localhost:5173
```

Or any static server. ES modules must be served over HTTP (not `file://`) in most browsers.

---

## 3. Dev workflow

- Edit files in `src/`, refresh browser.
- Simulation logic goes in `src/sim/`; rendering in `src/render/`; DOM/UI in `src/ui/`.
- Keep sim deterministic: fixed timestep, no render-frame-dependent decisions.
- Prefer simple, inspectable mechanisms over opaque cleverness.

---

## 4. Development commands

```bash
# Install dev dependencies
npm install

# Run tests
npm test

# Type-check (JSDoc + checkJs)
npm run typecheck

# Lint
npm run lint

# Format
npm run format

# Run benchmarks
npm run bench:headless

# Full CI pipeline
npm run ci
```

---

## 5. CI Pipeline

The CI pipeline runs on every push/PR:

1. **Typecheck** — TypeScript `checkJs` (JSDoc-based)
2. **Lint** — ESLint
3. **Test** — 126 tests (unit, property, integration, perf regression)
4. **Bench** — Headless performance regression check

---

## 5. Project structure notes

- **No build step** required for development. The source tree is the deployable artifact.
- **No bundler** — ES modules loaded directly by browser.
- **Deterministic simulation** — fixed 60Hz timestep, no render-frame-dependent decisions.
- **No game engine** — Canvas 2D + plain JS.