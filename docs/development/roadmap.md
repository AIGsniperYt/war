# WAR Development Roadmap

**Current branch:** `docs/stage-0-architecture-audit` (PR #6, draft)  
**Current status:** Stages 0–3 and Stage 4B are implemented. The non-tactical Stage 4C-S lifecycle/data-integrity subset is implemented; original command-policy verification is not claimed. Phase 5A–5D core is present. The report-only Stage 5D.1-R scoring-zone summary is implemented; positional gap/encirclement work remains excluded. Stage 6 is planned below; Stage 7 remains outstanding.

This roadmap is the status index. Detailed requirements and implementation evidence live in `docs/architecture/architecture-audit.md`, `docs/architecture/company-command-design.md` and `docs/architecture/company-sector-reinforcement-design.md`.

## Progress

| Stage | Objective | Status | Outstanding gate |
|---|---|---|---|
| 0 | Architecture and requirements audit | Complete | The proposed set of small architecture reference documents is not all split out yet; the consolidated audit remains the main baseline. |
| 1 | Movement algorithm corrections | Complete | No known Stage 1 exit criteria outstanding on the current PR. |
| 2 | Deterministic company assignment | Complete | No known Stage 2 exit criteria outstanding on the current PR. |
| 3 | Leader lifecycle | Complete | No known Stage 3 exit criteria outstanding on the current PR. |
| 4 | Intellect and command AI | 4B implemented; 4C-S lifecycle subset implemented | Exact-head CI for the current safe subset and source/data-lifecycle review. Original command-policy verification is not claimed. |
| 5 | Company movement integration | 5A–5D core present; 5D.1-R report-only summary implemented | Original positional gap/encirclement detection and proactive sector widening remain excluded. |
| 6 | Visualisation and inspection | 6A complete; 6B.1-S selection/hover ownership complete; remaining 6B–6F not claimed | The UI-only selection/hover pass has one owner and regression coverage. This does not close the other pre-existing renderer-pass findings. No new tactical visualisation. |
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
- **4C-S (safe subset):** company identity/lifecycle data integrity only. Tests cover team-local leader references, same-company replacement, stable membership/slots, empty-company handling, deployment removal and reset/clear of derived company state. This subset does not evaluate or tune command choices, tactical movement, targeting or combat decisions. The original tactical-policy 4C gate is not claimed complete.

### Stage 5 — Company movement and coordination

5A applies resolved objectives to target-free members while retaining individual target, strategic, close-threat and formation priorities. 5B positions leaders independently of member destinations. 5C uses selected Skirmisher lanes only for Reposition. 5D implements lateral sectors, reinforcement requests, secure donor selection, reserve cohorts, patrol/return, friendly-network recovery and eliminated-sector reorganisation.

**Original 5D.1 remains excluded:** position-based gap/encirclement detection and proactive widening are not implemented. **5D.1-R (report-only scoring-zone summary)** adds a pure helper that counts externally supplied fixed score-zone ownership states (`red`, `blue`, `neutral`). It does not inspect soldier/company positions, allocate zones, balance units, or influence simulation behaviour.

### Stage 6 — Visualisation and inspection (safe implementation plan)

Stage 6 is a presentation-only layer. It must read simulation state without changing it. **6A is complete:** `docs/architecture/visualisation-design.md` records the renderer/UI composition, entity identity, selection flow, frame cadence, reset/death/removal lifecycle and read-only contracts. A bounded safe subset of 6B.1-S has since made selection/hover rings single-owner and added direct regression coverage. Other pre-existing renderer-pass findings remain unchanged, so full renderer consolidation and identity markers are not claimed complete.

| Substage | Work | Acceptance evidence |
|---|---|---|
| 6A — Architecture audit | **Complete.** Renderer/UI composition, identity sources, selection flow, frame cadence, reset lifecycle and read-only ownership are documented. | `visualisation-design.md` with composition and lifecycle diagrams, current-path trace and identified renderer duplication. |
| 6B.1-S — Selection/hover ownership | **Complete, bounded safe subset.** The renderer owns selection/hover rings once; soldier-body drawing no longer draws a ring. | `tests/rendering/selectionOwnership.test.js` verifies zero rings from the body pass and one ring from the renderer pass. Other renderer-pass findings remain open. |
| 6B — Identity markers | **Not started.** Wait until the remaining permitted renderer baseline is reviewed. Any future markers must be cosmetic, factual and read-only. | Full renderer baseline plus browser checks for identity, visibility, selection and leader-reference changes. |
| 6C — Company inspector | Show team, company ID, current leader identity, assigned/alive member counts and leader-present/vacant state. Keep values factual and sourced from WorldState. | Tests for accuracy after casualties, leader replacement, reset and clear. |
| 6D — Non-tactical debug panel | Expose membership/lifecycle integrity, counts and simple simulation status. Do not add enemy vision, routes, flank indicators or tactical-decision explanations. | Toggle and data-accuracy tests; no simulation-state writes. |
| 6E — Performance and browser validation | Measure render overhead with the presentation layer enabled/disabled; test normal and maximum supported populations. | Playwright coverage plus recorded FPS/frame-time and memory observations. |
| 6F — Final consistency review | Reconcile JSDoc, diagrams, roadmap, UI labels and the complete PR diff. | Exact-head tests, typecheck, lint, formatting, browser suite and review notes. |

The prior ideas for commander vision, command-objective arrows and tactical route/decision overlays are not included in this Stage 6 scope.

### Stage 7 — Full simulation validation

Existing automated tests, browser tests and headless benchmarks provide a strong foundation, but they do not yet equal the full release matrix. The complete stage also requires unequal/max-capacity scenarios, memory/FPS/AI-overhead measurements, debug overlay comparisons and manual 500v500 gameplay review.

## Development workflow

Work continues on the existing PR #6 branch until its quality gate passes. Keep `main` stable; do not merge the draft PR simply because one stage is implemented. Future independent stages should branch from the latest merged `main` where practical rather than depend unnecessarily on unfinished feature branches.
