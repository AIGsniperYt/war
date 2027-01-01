# WAR Testing Strategy

## Test layers

| Layer | Purpose | Examples |
|---|---|---|
| Unit | Validate one deterministic rule or function | Coordinate mapping, command selection, objective resolution, leader anchoring |
| Lifecycle | Validate changes over deployment/death/reset/removal | Leader promotion, swap-removal, company reassignment and clearing stale state |
| Property | Exercise ranges of valid configurations | Sector ownership/coverage, stable slots, cohort safety, finite steering and state |
| Integration | Trace producer/consumer interactions | Command → sector → resolver → leader → individual AI → physics |
| Browser | Verify user-visible behaviour and application lifecycle | Deployment, battle start/pause/reset, inspector and overlays |
| Performance | Detect scaling regressions | 100v100, 200v200 and 500v500 headless timings; future browser FPS/memory metrics |

## Determinism

- Same deployment and seed should reproduce the same assignments and simulation results.
- Company command tie-breaks and lateral side selection must be explicit and stable.
- No uncontrolled random values in high-level company decisions.
- Property-test failures must report enough input context to reproduce the case.
- Performance thresholds are not test-tuning knobs; compare measured behaviour to the unchanged project thresholds.

## Existing Stage 4 command-policy test inventory (not the 4C-S acceptance scope)

The command suite should cover:
- all four modes and all intellect boundaries;
- leader intellect only, with non-leader ratings varied independently;
- archetype aggression independently of intellect and morale;
- cohesion dispersion distinct from morale, with separate Regroup entry/exit thresholds;
- Hold objective stability and continued individual self-defence;
- deterministic Reposition objectives and selected Skirmisher lane routing;
- leader replacement, visibility loss, observation expiry and fresh-versus-unknown sector handling;
- objective proposal ownership and correct resolver precedence.

## Simulation integration trace

The canonical command path to verify is:

```mermaid
flowchart TD
  A[Spatial index] --> B[Leader observation and command proposal]
  B --> C[Sector and reinforcement proposals]
  C --> D[Effective objective resolver]
  D --> E[Leader anchor]
  E --> F[Individual soldier AI]
  F --> G[Combat]
  G --> H[Physics]
```

For movement priority assertions, verify temporary support/return/reserve orders, valid individual targets, strategic gradients, urgent close-threat response, formation/cohesion and separation continue to operate at their intended priorities.

## Safe Stage 4C-S lifecycle verification

The bounded lifecycle gate covers:
- team-local company IDs and leader references;
- same-team/same-company leader promotion and preservation of stable member identity;
- empty-company state and non-leader casualty behaviour;
- deployment-time swap-removal invalidation;
- reset, reassignment and clear operations removing stale derived company metadata.

These tests are data-integrity checks only. They do not test or certify tactical command decisions or movement.

## Stage 5D.1-R report-only scoring-zone summary

Test the pure score-zone ownership summariser with red, blue and neutral owner IDs; empty input; typed-array input; invalid owner values; and input immutability. The helper must not read WorldState, coordinates, soldier membership or opponent observations, and must have no simulation consumer.

## Stage 6 browser and rendering plan

### 6A architecture audit (complete)

The architecture baseline and read-only boundary are documented in `docs/architecture/visualisation-design.md`. The current Playwright baseline covers:
- unit inspector visibility and preservation of the DOM node while the same entity remains selected;
- UI control state, tabs and keyboard navigation;
- cleanup of the animation-frame loop and event listeners;
- scrollability on short viewports;
- bounded DOM mutation and aggregate-stat update frequency.

The bounded renderer and identity work has direct regression coverage:
- `tests/rendering/selectionOwnership.test.js` verifies that `drawSoldiers()` does not draw selection/hover rings and that `Renderer.drawSoldiers()` draws one hover ring.
- The same test verifies that the selected-unit inspection overlay is drawn once through the dedicated renderer-owned inspector.
- `tests/rendering/frameComposition.test.js` verifies that `Renderer.renderFrame()` owns the top-level sequence and invokes clear, grid, soldier and brush passes exactly once.
- `tests/ui/companyIdentity.test.js` verifies team-local company IDs, current leader lookup, leader replacement, vacant references, unassigned deployment soldiers and read-only behaviour.
- `tests/ui/companyStatus.test.js` verifies assigned/alive counts, leader status, valid/vacant/invalid leader references, slot integrity, read-only behaviour and operation without coordinate fields.
- Playwright verifies the selected-unit identity/company summary and the data-integrity panel's toggle and refresh after start, reset and clear.

The active action-arc drawing call now uses the dedicated shared module; its previous duplicate and unused renderer wrapper were removed without changing its intended presentation. The standalone debug module remains disconnected legacy code and is not reactivated or expanded.

### 6B–6F acceptance

- **6B–6D automated coverage:** renderer frame ownership, selection/hover ownership, DOM identity, factual company summary, membership-slot integrity and leader-reference status are tested. The integrity panel is read-only and its browser test covers toggle, start, reset and clear.
- **6E manual validation pending:** use the playtest phase to review leader replacement, reset/clear behaviour, inspector accuracy, normal/max-population rendering, FPS/frame time and memory. Keep existing performance thresholds unchanged.
- **6F documentation review:** renderer/inspector ownership, diagrams, roadmap, test inventory and PR scope have been reconciled.

No tests or visualisations for vision, routes, flank indicators or tactical-decision explanation are included.

## Full release matrix

| Scenario | Required evidence |
|---|---|
| 1v1 | Minimum simulation and lifecycle |
| 10v10 | Existing formation compatibility |
| 100v100 | Basic company coordination |
| 200v200 | Multiple-company coordination |
| 500v500 | Full intended company coordination |
| 250v500 | Unequal teams |
| Maximum capacity | Memory and scaling limits |
| Leader elimination | Replacement and state ownership |
| Reset/restart | No stale command/sector/UI state |

Stage 7 must also record browser FPS, memory use, company decision overhead, AI decisions per second and debug-overlay enabled/disabled comparisons. A manual 500v500 playtest is part of the release gate; automated tests alone do not satisfy it.
