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

## Stage 4 command-policy coverage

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
