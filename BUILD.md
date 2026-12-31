# WAR — Build & Run Guide

> **Stack:** Plain JavaScript (ES modules) + Canvas 2D + DOM UI  
> **Entry:** `index.html` → `src/main.js`  
> **Build:** none required for dev; static files are deployable as-is.

---

## 1. Project structure

```
WarImproved/
├── index.html
├── styles.css
├── README.md
├── BUILD.md
├── CHANGELOG.md
├── PHASE2_CHECKLIST.md          # historical Phase 2 record
├── package.json
├── .github/workflows/ci.yml
├── assets/
│   └── changelog.md
├── docs/
│   ├── architecture/
│   │   ├── architecture-audit.md
│   │   ├── company-sector-reinforcement-design.md
│   │   └── company-sector-reinforcement-checklist.md
│   └── todo.md                  # canonical roadmap
├── tests/
│   ├── ai/                      # company, sector, formation and movement tests
│   ├── e2e/                     # Playwright browser specs
│   ├── integration/
│   ├── perf/
│   ├── refactor/
│   ├── sim/
│   ├── helpers.js
│   ├── input.test.js
│   ├── shell-wiring.test.js
│   └── sim.test.js
└── src/
    ├── main.js
    ├── input.js
    ├── brush.js
    ├── benchmark.js
    ├── loop.js
    ├── version.js
    ├── sim/                     # deterministic simulation; no DOM
    │   ├── actions.js
    │   ├── ai.js
    │   ├── combat.js
    │   ├── companies.js
    │   ├── companyAI.js          # compatibility export barrel
    │   ├── companyCommands.js
    │   ├── companyLeadership.js
    │   ├── companyMovement.js
    │   ├── companySectors.js
    │   ├── constants.js
    │   ├── formations.js
    │   ├── grid.js
    │   ├── perception.js
    │   ├── physics.js
    │   ├── sim.js
    │   ├── spatial.js
    │   └── state.js
    ├── render/
    │   ├── camera.js
    │   ├── drawActionArcs.js
    │   ├── drawBrushPreview.js
    │   ├── drawDebug.js
    │   ├── drawGrid.js
    │   ├── drawInspector.js
    │   ├── drawSoldiers.js
    │   └── renderer.js
    ├── ui/
    │   ├── inspector.js
    │   ├── performancePanel.js
    │   ├── tabs.js
    │   └── ui.js
    └── util/
        └── math.js
```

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

CI runs three independent jobs on pull requests and pushes to `main`:

1. **Lint and tests** — ESLint, the complete Node suite (249 tests at the verified Batch 4 head), headless performance regression benchmarks, and Prettier.
2. **Typecheck** — blocking TypeScript `checkJs` over source JavaScript.
3. **Browser tests** — Playwright Chromium end-to-end tests.

The Phase 5D workflow currently uses a temporary Prettier capture step for selected legacy files. Batch 6 tracks restoring a non-mutating format check.

## 5. Project structure notes

- **No build step** required for development. The source tree is the deployable artifact.
- **No bundler** — ES modules loaded directly by browser.
- **Deterministic simulation** — fixed 60Hz timestep, no render-frame-dependent decisions.
- **No game engine** — Canvas 2D + plain JS.