# Stage 4 — Company Intellect and Command AI

**Status:** Stage 4B implementation is present on PR #6. The bounded 4C-S lifecycle/data-integrity subset is implemented and covered by tests. The original command-policy verification is not claimed complete by this re-scoped milestone.
**Branch:** `docs/stage-0-architecture-audit`
**Implementation scope:** `src/sim/companyCommands.js`, `src/sim/companySectors.js`, `src/sim/companyMovement.js`, `src/sim/companyLeadership.js`, `src/sim/state.js`, and `src/sim/constants.js`.

## 1. Governing requirements

Only the current living company leader's intellect may influence the company's high-level decision evaluation. Non-leader intellect values must not affect the command.

The three attributes remain independent:

| Attribute | Responsibility |
|---|---|
| Intellect | Depth of company-state evaluation |
| Aggression | Engagement style derived from member archetype configuration |
| Morale | Individual soldier reliability; not a measure of company dispersion |

The four primary modes are Advance, Hold, Regroup and Reposition. Charge and Flank are subordinate behaviours, not additional primary modes. Company commands do not replace individual perception, target selection, actions, formation behaviour, collision handling or physics.

## 2. Implemented command policy

### Advance

Advance is the default when no higher-priority condition selects another mode. With visible opponents, the effective objective is the visible-opponent centroid. If the subordinate Charge style is active, the objective is the nearest visible opponent, using deterministic soldier-index tie-breaking. With no visible opponents, the command proposal is the central fallback `(0, 0)`; in a multi-company team, a valid sector patrol/recovery proposal can replace that fallback through the objective resolver.

### Hold

Hold is entered when a fresh leader observation reports between one and five visible opponents and the mean archetype aggression of living company members is at most `0.45`. A current Hold remains active while a fresh observation reports at most five visible opponents. Its objective is the stable responsibility/deployment centre stored for the company, not the moving opponent centroid. The leader maintains the team-forward orientation. Hold does not disable soldier perception, target selection or self-defence.

### Regroup

Company cohesion is measured as RMS radial dispersion of living members from their live company centroid:

\[D = \sqrt{\frac{1}{N}\sum_{i=1}^{N}((x_i-\bar{x})^2+(y_i-\bar{y})^2)}\]

Regroup enters when dispersion is at least `55` world units. Once active, it remains until dispersion is at most `34` units. The distinct entry and exit thresholds provide hysteresis.

The shared rally base is `75%` of the live company centroid plus `25%` of its stable sector centre. Individual movement adds a deterministic ten-column slot grid with `14`-unit spacing along the team's sector/forward axes. Members therefore receive distinct rally destinations rather than converging on the leader or a single point. Morale does not enter the dispersion calculation.

### Reposition

Reposition is considered when the visible-opponent centroid is within `36` units of the live company centre, more than `36` units behind the company-forward axis, or when the current leader's evaluation tier detects the defined stagnation/isolation condition. The destination is a deterministic lateral offset of `80` units from the currently observed centroid. Company ID and team determine the side. The order is retained until the company centre comes within `28` units of the objective or a fresh observation reports no visible opponents.

The existing selected Skirmisher lane logic is subordinate to Reposition only. It continues to use stable company slots and the persisted perpendicular direction. It does not become a fifth command mode.

## 3. Intellect, aggression and morale

### Intellect bands

| Leader rating | Evaluation depth |
|---|---|
| `0–84` | Current leader observation, dispersion and basic engagement checks |
| `85–169` | Adds sector stagnation evaluation; three stagnant coordination intervals can justify Reposition |
| `170–255` | Adds sector-isolation context; an isolated company with an opponent centroid within `72` units can justify Reposition |

These bands do not reserve commands. All four primary modes are tested as selectable in every band. The decision function reads only `state.intellect[currentLeader]`.

### Aggression

There is no separate per-soldier aggression array in WorldState. The source data is the static `aggression` property in each member's archetype configuration. The implemented contract takes the arithmetic mean across living company members; it does not use the leader's archetype as a proxy for the whole company.

- Mean aggression at least `0.55` activates Charge as an Advance engagement style.
- Mean aggression at most `0.45` can select Hold when the fresh visible-opponent count is between one and five.
- The gap between these thresholds avoids overlapping entry rules.

This is an explicit deterministic interpretation of the existing archetype configuration. It is not a claim that WAR already has a separate mutable aggression attribute for every soldier.

### Morale

Morale remains per-soldier state and continues to influence individual reliability. It is not used as a substitute for dispersion. Low morale alone cannot trigger Regroup.

## 4. Perception freshness

The command pass samples opponents through the shared `canSee()` rule using the current leader's ordinary perception range and field of view. It does not receive omniscient opponent coordinates.

Each company stores a cached visible-opponent count, observation age and observation-valid flag. The command refresh cadence remains `0.5` seconds; a leader change forces immediate reevaluation. An observation expires when its age exceeds `0.75` seconds. An expired observation is unknown, not a fresh zero.

When an enemy-derived Reposition or Charge destination expires, that route is cleared and a new observation is forced. The new sample replaces the expired cache in the same command update. A replacement leader does not inherit the old leader's command, observation or hysteresis state.

**A zero visible count is not proof that an area is safe.** Sector coordination refuses to use an invalid/expired observation as a fresh zero for pressure, patrol, isolation recovery or donor eligibility. Donor selection also retains its independent staffing, engagement, morale and progress checks. No last-seen enemy position is currently stored.

## 5. Objective ownership and update order

Command and sector systems write separate proposal arrays. The resolver is the sole writer of the effective company objective. A sector patrol/recovery proposal is used when there is no current command, or as a multi-company Advance fallback when the current leader has a fresh observation with zero visible opponents. A sector proposal cannot silently replace an explicit Hold, Regroup or Reposition objective.

The fixed-step pipeline is:

```mermaid
flowchart TD
  A[Rebuild spatial index] --> B[Update leader command proposals]
  B --> C[Update sector and reinforcement proposals]
  C --> D[Resolve effective company objectives]
  D --> E[Update company leader anchors]
  E --> F[Individual soldier AI]
  F --> G[Combat and physics]
```

At the member-movement layer, temporary support/return/reserve cohort orders retain priority. Otherwise, company steering is only an additive input for target-free members and remains subject to the existing strategic-gradient, close-threat, formation and spacing priorities. Commands do not overwrite individual targets, actions, or movement state.

Leader anchors continue to station the leader relative to an independent vanguard rather than making the leader a destination for every member. Hold uses the fixed team-forward direction; other modes use the resolved objective for orientation.

## 6. State ownership and lifecycle

New per-company state is team-local and held in typed arrays:

- observation age and validity;
- RMS cohesion dispersion;
- mean living-member archetype aggression;
- subordinate Charge active flag;
- existing command, objective, sector proposal and effective objective state.

All new arrays are initialised with WorldState and cleared by `clearCompanyAssignments()`. An invalid or empty company clears its command and effective objective. Leader replacement invalidates the previous command/observation and forces a fresh decision.

## 7. Stage 4B implementation tests

`tests/ai/companyCommandPolicy.test.js` covers all four modes across every intellect boundary, leader-only intellect influence, high-tier evaluation inputs, RMS dispersion, Regroup entry/exit hysteresis, morale/dispersion separation, Hold stability and self-defence, Regroup slot offsets, aggression-driven Charge and observation expiry.

`tests/ai/companyCommands.test.js` retains normal perception range/FOV, deterministic objective geometry, timer refresh, leader replacement, reset behaviour, individual target priority and Reposition/Skirmisher lane regressions.

`tests/ai/companyObjective.test.js` covers command/sector proposal write ownership and effective-objective arbitration. `tests/ai/companySectors.test.js`, `companySectorIntegration.test.js` and `companySectorProperties.test.js` cover fresh/unknown observations, donor eligibility, reinforcement and sector invariants.

## 8. Explicit tuning caveats

The thresholds (`55`, `34`, `36`, `28`, `72`, `80`, `0.55`, `0.45`, `0.75s`) are initial deterministic policy values. Tests establish predictable contracts, not gameplay optimality. Stage 7 must observe these behaviours across minimum, normal, maximum and unequal deployments before tuning. Do not change benchmark limits to make the implementation pass.

## 9. Stage 4C verification boundaries

### 9.1 Safe lifecycle/data-integrity subset (4C-S)

The completed 4C-S scope is restricted to company identity and derived-state lifecycle:

- Company IDs and leader arrays are team-local; identical local IDs on opposing teams are independent.
- Leader replacement selects a living member of the same team and company.
- Replacement does not rewrite the original company ID or stable member slot.
- An empty company retains its identity and has leader index `-1`.
- A non-leader casualty does not change the stored company leader.
- Deployment removal invalidates index-based company/formation/target references before those indices can become stale.
- Deployment restore, assignment clear and full simulation clear reset derived company metadata.

The lifecycle evidence is in `tests/ai/companyLifecycle.test.js`. The 4C-S scope does not assert command-selection quality, command timing, objective choice, tactical movement, target selection or combat effectiveness.

### 9.2 Verification status of the original 4C scope

The former full 4C gate also asked for a cross-component trace from leader observation through command policy, sector coordination, objective resolution and movement consumers. That is not part of the completed 4C-S lifecycle subset. The original tactical-policy verification is therefore **not marked complete** here. No policy thresholds or tactical behaviours are tuned or certified by this document.

The repository-wide CI suite remains required for the current PR head. A successful lifecycle test run does not, by itself, certify the excluded command-policy scope or complete Stage 4 as originally conceived.
