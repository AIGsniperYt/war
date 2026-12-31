# WAR Development Roadmap

**Current branch:** `docs/stage-0-architecture-audit` (PR #6, draft)  
**Current status:** Stages 0–3 and Stage 4B implementation are complete on this branch; Stage 4C verification is open. Phase 5A–5D core is implemented. Stage 6 and Stage 7 remain outstanding.

This roadmap is the status index. Detailed requirements and implementation evidence live in `docs/architecture/architecture-audit.md`, `docs/architecture/company-command-design.md` and `docs/architecture/company-sector-reinforcement-design.md`.

## Progress

| Stage | Objective | Status | Outstanding gate |
|---|---|---|---|
| 0 | Architecture and requirements audit | Complete | The proposed set of small architecture reference documents is not all split out yet; the consolidated audit remains the main baseline. |
| 1 | Movement algorithm corrections | Complete | No known Stage 1 exit criteria outstanding on the current PR. |
| 2 | Deterministic company assignment | Complete | No known Stage 2 exit criteria outstanding on the current PR. |
| 3 | Leader lifecycle | Complete | No known Stage 3 exit criteria outstanding on the current PR. |
| 4 | Intellect and command AI | 4B complete; 4C in progress | Exact-head CI, cross-component trace, full diff review and documentation reconciliation. |
| 5 | Company movement integration | 5A–5D core complete | 5D.1 is separately deferred: enemy-position-based gap/encirclement detection while the current owner remains alive and proactive sector widening. |
| 6 | Visualisation and inspection | Not started | Leader markers, company identity, vision/command overlays, company-aware inspector and debug explanations. |
| 7 | Full simulation validation | Partial foundation only | Full battle matrix, memory/FPS/CPU measurements, debug-on/off comparison and manual 500v500 playtest. |

## Stage acceptance

### Stage 0 — Architecture and requirements

The consolidated architecture audit documents the simulation lifecycle, system dependencies, state ownership, known defects and staged acceptance criteria. Historical diagrams and flowcharts in that document are labelled as historical where their code has since changed.

### Stage 1 — Movement foundation

Coordinate mapping, team-local formation leadership and strategic movement fallback are corrected. Regression and boundary tests cover the coordinate conventions, formation lifecycle and movement output path.

### Stage 2 — Company assignment

Deterministic company membership, stable slots and same-company leader selection are implemented. Partial companies are retained and company assignment is independent for each team. The separate 10-soldier formation system remains intact.

### Stage 3 — Leader lifecycle

Leader replacement, company membership consistency, deployment removal/swap-removal and reset lifecycle are implemented and regression-tested.

### Stage 4 — Intellect and command AI

- **4A:** four-mode requirements and dependency audit.
- **4B:** Advance, Hold, Regroup and Reposition; subordinate Charge/Flank behaviours; leader-only intellect; living-member archetype aggression aggregation; RMS dispersion with Regroup hysteresis; bounded observation freshness; distinct command/sector objective proposals; movement and leader-anchor consumers.
- **4C:** final verification. It must pass exact-head unit/integration/property tests, TypeScript checkJs, lint, formatting, Playwright, unchanged benchmarks, code tracing and independent diff review.

### Stage 5 — Company movement and coordination

5A applies resolved objectives to target-free members while retaining individual target, strategic, close-threat and formation priorities. 5B positions leaders independently of member destinations. 5C uses selected Skirmisher lanes only for Reposition. 5D implements lateral sectors, reinforcement requests, secure donor selection, reserve cohorts, patrol/return, friendly-network recovery and eliminated-sector reorganisation.

**5D.1 is not part of the completed 5D core:** position-based gap/encirclement detection and proactive widening are not implemented.

### Stage 6 — Visualisation

No complete company-leader visualisation or company-aware inspector is claimed. Existing generic soldier inspection/debugging does not satisfy this stage.

### Stage 7 — Full simulation validation

Existing automated tests, browser tests and headless benchmarks provide a strong foundation, but they do not yet equal the full release matrix. The complete stage also requires unequal/max-capacity scenarios, memory/FPS/AI-overhead measurements, debug overlay comparisons and manual 500v500 gameplay review.

## Development workflow

Work continues on the existing PR #6 branch until its quality gate passes. Keep `main` stable; do not merge the draft PR simply because one stage is implemented. Future independent stages should branch from the latest merged `main` where practical rather than depend unnecessarily on unfinished feature branches.
