# Company Sectors and Reinforcement Coordination

**Phase:** 5D  
**Status:** Core sector/reinforcement implementation is present on PR #6. The Stage 4 command-policy implementation now supplies bounded observation freshness to sector safety decisions. Phase 5D.1 positional gap/encirclement detection remains unimplemented; remaining validation and known gaps are recorded in Section 13.  
**Scope:** Company sector responsibilities, reserve/patrol behaviour, reinforcement requests, donor eligibility, temporary detachments, and emergency sector reorganisation.

## 1. Purpose

Give each company a primary area of responsibility while allowing leaders to coordinate support across neighbouring areas. The system must reduce crowding and uncovered areas without turning sectors into hard movement boundaries or weakening a donor company's own responsibility.

This is a company-level coordination layer. It must complement, not replace, individual soldier AI, the existing company command system, formations, morale, threat avoidance, or Skirmisher flank routing.

## 2. Agreed gameplay requirements

The following requirements were agreed before implementation:

1. **Primary responsibility, not confinement.** A sector is a region a company is primarily responsible for. It guides movement and patrol but is not an impassable boundary.
2. **Mixed vulnerability assessment.** A sector's need for assistance is assessed using a combination of friendly strength relative to visible opposition, engagement conditions, and whether the company is losing ground or failing to make progress.
3. **Request plus independent donor assessment.** A company can request support. A potential donor must independently determine whether it can safely provide support.
4. **Minimum meaningful support.** Send only as many troops as needed to make a meaningful difference. Do not automatically transfer an entire company.
5. **Temporary support.** Reassess reinforcement assignments. When support is no longer required, troops should normally return to their original responsibility, unless another higher-priority order takes precedence.
6. **Reserve and patrol.** Keep some troops available as reserves for reinforcement. The remainder patrols the company's designated sector while awaiting further instructions.
7. **Preserve specialist behaviour.** Existing Skirmisher flank routing remains active unless an explicit higher-priority order supersedes it.
8. **Controlled reorganisation.** Ordinary casualties do not automatically redistribute sector ownership. If a company is eliminated or the current arrangement leaves a dangerous gap or risk of encirclement, surviving companies may receive revised responsibilities.
9. **No unsafe donor.** A donor is not eligible merely because it has spare soldiers.

> **Hard safety-of-sector invariant:** A company should never be considered available for reinforcement merely because it has spare soldiers. Its own sector must remain sufficiently secure after those soldiers leave.

## 3. Terminology

- **Sector:** A non-blocking battlefield region with a team-local identity and a primary company responsibility.
- **Owner company:** The company currently responsible for patrolling and maintaining a sector.
- **Requesting company:** The company whose sector assessment indicates that meaningful assistance is needed.
- **Donor company:** A neighbouring company considered for reinforcement.
- **Reserve:** Troops deliberately held uncommitted within their owner's responsibility and available for a support order.
- **Patrol force:** Troops not currently in reserve or assigned to a reinforcement detachment; they continue operating within their sector.
- **Reinforcement detachment:** The smallest suitable, deterministic group of troops temporarily assigned to support another sector.
- **Emergency reorganisation:** A controlled reassignment of sector responsibilities following company elimination or a sufficiently serious coverage/encirclement risk.

## 4. Command hierarchy and movement priority

The intended order of responsibilities is:

1. A valid individual target and immediate tactical response remain authoritative.
2. Close-range threat repulsion and valid strategic-grid guidance retain their existing priority.
3. An explicit reinforcement order supplies a temporary company-level destination to the assigned detachment.
4. Otherwise, the company's current four-mode command guides its members: Advance, Hold, Regroup or Reposition. Charge is a subordinate Advance engagement style; selected Skirmisher lateral lanes are subordinate to Reposition. See `company-command-design.md` for the implementation contract.
5. When no immediate engagement requires movement, patrol/reserve behaviour guides members within their assigned responsibility.
6. Existing morale scaling, formation behaviour, Skirmisher specialist routing, and final threat-direction scoring remain active in their established order unless a documented priority change is required and tested.

Sector and reinforcement steering must be additive guidance, not a hard position clamp. No sector rule may suppress a valid individual target or close-enemy safety response.

## 5. Sector allocation and geometry

### 5.1 Allocation lifecycle

- Sector ownership is created from the deployment at battle start, alongside the existing company and formation assignments.
- Ownership is team-local and deterministic.
- Assignments remain stable through ordinary casualties and leader replacement.
- The sector state is rebuilt on a fresh battle and cleared on reset, clear, or deployment edits.
- Emergency reassignment is a separate, explicit operation; it must not silently compact company IDs or rewrite stable company member slots.

### 5.2 Implemented deployment geometry

Company assignment establishes sector lanes at battle start:

1. Calculate each team's deployment centroid and the opposing deployment centroid.
2. Derive a unit forward axis from the friendly centroid toward the opposing centroid. If the opposing team is empty or the centroids coincide, use the deterministic fallback (red +X, blue -X).
3. Derive a canonical perpendicular lateral axis, with a deterministic sign convention shared by both teams. If lateral variance is less than 10% of the deployment's principal spread variance, use the principal spread axis as a fallback.
4. Project team members onto the lateral axis, sort them into contiguous groups of at most 100, then order members within each company front-to-back along the forward axis.
5. Set adjacent company sector boundaries halfway between their lateral extents. Each company also stores its initial sector centre and assigned count.

This makes company IDs correspond to contiguous lateral areas rather than the previous depth/echelon ordering. The first company slots remain the front-to-back vanguard cohort used by Phase 5B. The sector frame is team-local and deterministic; the canonical lateral direction keeps equivalent lanes aligned for red/blue mirrored deployments.

Company membership and formation membership are separate. Existing 10-soldier formations are still allocated independently and may contain soldiers from more than one company. Reinforcement therefore uses stable ten-slot company cohorts, not formation IDs. A soldier's permanent company ID and company slot never change when temporarily reinforcing another sector.

Geometry tests now cover standard mirrored frontlines, adjacent interval boundaries, partial companies, company/formation independence, empty-opponent fallback, 37-degree and quarter-turn rotations, large translations, scattered deployments, a highly unequal 437-to-13 team split, collinear principal-axis fallback, and positions both at and beyond the finite influence-grid edges. A quarter-turn reverses the canonical lateral axis and full-company lane order; members tied at equal forward depth use the transformed lateral tie-breaker. A separate partial-company test verifies that when a 50-member remainder is present, it moves to the opposite physical edge and the boundary companies are repartitioned deterministically. This follows the existing fixed-size grouping policy. The simulation has no hard world boundary for company assignment; influence-grid lookups return -1 outside their represented area, and sector geometry remains finite without clamping.

The sector boundaries are guidance regions, not movement barriers. A single-company team has no neighbouring sector boundary to maintain and keeps the existing central-objective fallback.

## 6. Assessing whether a sector needs assistance

A request is based on a combination of independent indicators, not a single troop-count threshold:

- **Relative strength:** living friendly strength compared with currently visible opposition.
- **Engagement:** how much of the company is committed to active targets or nearby threats.
- **Progress/ground:** whether the company is failing to advance toward its current objective or is being displaced from its responsibility.
- **Local condition:** casualties, morale, and immediate threat conditions where existing state exposes reliable information.

Use the normal perception model. Do not grant a company leader or sector coordinator omniscient enemy positions or strength. The command state carries an observation-age and validity flag; unknown/expired observations cannot be treated as fresh zero-visible reports for pressure, patrol, recovery or donor eligibility. A fresh zero-visible result is not by itself proof of safety: donor assessment still checks staffing, engagement, morale, progress and sector responsibility.

The decision cadence should align with the existing company command refresh boundary (currently 0.5 seconds) or a separately justified slower cadence. Avoid per-soldier sector scans and avoid new spatial queries unless profiling proves they are needed.

## 6.1 Abstract company-network connectivity

Company sectors also participate in a deliberately abstract friendly-network graph:

- Each living, non-abandoned company is a node.
- The central active company ID is the team's network anchor; if it is inactive, the nearest active company ID becomes the anchor.
- Two nodes are linked when their current friendly company-centre distance is at most 220 world units. The graph reads no enemy coordinates or enemy movement data.
- A sector outside the anchor's connected component is marked isolated. Isolated sectors with no visible opposition receive a high-level recovery objective toward the anchor's current friendly centre. Existing company command decisions remain in control whenever the normal perception cache reports opposition.
- An isolated sector with visible opposition requests at least one company cohort, subject to the existing donor-safety checks. Isolated companies are not eligible donors.
- Reconnection uses a smaller 180-unit radius than the 220-unit disconnect radius. This hysteresis prevents repeated connected/isolated toggling near the boundary.
- Isolation flags are team-local WorldState data, rebuilt during assignment/reset. They are retained after battle end for inspection.

This is a game-level connectivity and coordination abstraction, not an enemy-position-based encirclement detector or a realistic tactical manoeuvre system. It does not change permanent company membership, create hard movement barriers, or infer enemy routes.

## 7. Reinforcement coordination

### 7.1 Requesting support

A requesting company records a team-local support request containing the destination sector, urgency/need level, and the validity window or reassessment time. Requests are based on the combined vulnerability assessment and are cleared or downgraded when the sector stabilises.

### 7.2 Donor eligibility (mandatory gate)

A potential donor must independently pass all of these checks. The headcount floor uses the greater of the company's original assigned size and its current inherited sector-coverage weight; taking responsibility for additional sectors therefore raises the minimum staffing requirement. Before a sector block transfers, the candidate is evaluated against its **projected post-transfer responsibility**: current effective responsibility plus the complete block coverage. A negative projected margin makes that candidate ineligible. Reserve cohort identity is still derived from original stable company slots.

- Its own sector is sufficiently secure after the proposed detachment leaves.
- Its remaining patrol and reserve forces are adequate for its own visible opposition and responsibility.
- It is not already committed to a higher-priority reinforcement order.
- It has a suitable detachment that can provide meaningful support.
- The route/sector relationship is valid and the destination request remains current.

**Spare headcount alone is never a sufficient eligibility condition.** A donor that fails the security assessment must retain its troops, even if another company has a critical request.

### 7.3 Selecting the detachment

- Choose the smallest suitable deterministic detachment that meets the assessed support deficit. The current implementation uses contiguous ten-slot company cohorts (floor(companySlot / 10)), with stable IDs independent of the 10-soldier formation assignment.
- The rear 20% of a company’s cohorts form its initial reserve pool (at least one cohort when a company has more than one cohort). Smaller partial companies use their final cohort as their reserve.
- The donor-security gate is recalculated before each cohort is assigned. Active orders and returning troops count against the donor's committed strength. A partially depleted cohort is eligible only when its living size does not exceed the request's remaining unfilled need; support cannot be overfilled to satisfy a small remainder.
- A soldier's original company identity, stable company slot and existing formation membership remain unchanged during temporary support.

### 7.4 Avoiding duplicate or excessive support

- A requesting sector must not receive multiple overlapping assignments that exceed its assessed need. When its calculated need falls but remains non-zero, excess cohorts are put into the return state; they are not left committed at the old strength.
- A donor must not dispatch the same troops twice or accept conflicting support orders. A company cohort has one team-local order slot, and an active/returning cohort cannot be selected again.
- Resolve simultaneous requests deterministically: higher need first, then lower stable team-local company ID; donor and cohort ties use stable IDs.
- Reassess at the sector coordination interval after dispatch and after relevant company/leader lifecycle changes.

## 8. Reserve, patrol, and return behaviour

- Reserve troops remain within their owner's sector and available for valid support requests. Current reserve membership is derived from the rear 20% of the company's stable ten-slot cohorts.
- Non-reserve troops follow deterministic patrol waypoints inside their sector when their leader has no visible enemies and no active company command. Waypoints cycle every 6 seconds, are staggered by company ID, use a lateral offset of 20% of sector width and a forward offset of ±48 world units, and mirror across teams. A single-company deployment retains its central fallback.
- A reserve cohort is not dispatched unless the donor-security invariant passes after that cohort leaves.
- Reinforcement orders store the origin company and destination sector in the cohort's team-local order slot; permanent company identity is unchanged.
- A request must remain stable-free for three coordination intervals before the assigned detachment is ordered home. If a sector's need shrinks while remaining non-zero, excess cohorts are returned immediately. This is temporal debounce rather than a separate numerical recall threshold.
- A returning cohort is released back to its reserve status once its lateral centroid is back inside its original sector interval. Reset/deployment clear rebuilds all sector state; battle end clears temporary orders while preserving geometry for inspection.

## 9. Emergency sector reorganisation and encirclement risk

Ordinary attrition does not trigger geometric sector redistribution. At each coordination boundary, consecutive eliminated sectors are processed as one block. The live owners immediately outside the block are evaluated against their projected post-transfer staffing floor, including the full inherited coverage of the block. Only a candidate with a non-negative resulting margin may inherit the complete block. If neither boundary owner passes, the block remains explicitly abandoned and unowned, and is reconsidered on later coordination intervals rather than being treated as covered. Each original sector retains a team-local owner reference and coverage weight. If an expanded owner is later eliminated, its full contiguous inherited responsibility transfers with it and is subjected to the same projected-coverage check. The surviving owner's sector bounds and weighted centre are updated, while original company IDs, assigned headcounts, permanent membership and stable slots remain unchanged. Orders targeting an eliminated block are cancelled; any surviving in-flight cohort is sent home. A fully depleted cohort releases its stale order slot.

Donor safety and the understrength warning use effective sector responsibility (original assignment or inherited coverage, whichever is greater). Reserve cohorts and all member-slot calculations still use the original assigned membership, so inherited coverage does not change the permanent company structure.

The pressure assessment now also has an **aggregate understrength warning**: when living strength falls to or below 75% of its effective sector responsibility (the greater of original assigned size and inherited coverage), the warning can contribute to a support request if the company's normal perception already reports at least the configured minimum visible opposition. This uses aggregate friendly strength and the existing cached visible-enemy count only. It does not inspect enemy positions, infer approach routes, or identify a flank crossing.

Not implemented: enemy-position-based flank-gap or encirclement detection while the original sector owner is still alive, and proactive geometric sector widening. The understrength warning is not a substitute for those behaviours; eliminated-company absorption remains a separate coverage fallback. These positional behaviours remain out of scope for this implementation.

Any future reorganisation must be team-local, deterministic, minimal and stable; account for active detachments and outstanding requests; and be tested for map edges, partial companies, simultaneous losses and unequal team sizes. A company that takes over an abandoned responsibility must still pass the donor-security invariant before sending any of its own troops elsewhere.

## 10. Refactor boundary

The former `src/sim/companyAI.js` combined three unrelated hot-path responsibilities:

- Company command selection and command-state updates.
- Leader behind-vanguard anchor calculation and application.
- Member-level company objective steering, including Skirmisher flank routes.

The intended split is:

| Module | Responsibility |
|---|---|
| `companyCommands.js` | Leader perception, deterministic command selection, command-state updates. |
| `companyLeadership.js` | Vanguard accumulation, leader anchor refresh and leader steering. |
| `companyMovement.js` | Member-level company objective steering and Skirmisher flank routes. |
| `companySectors.js` | Sector lifecycle, need assessment, donor eligibility, reserve/patrol and reinforcement assignments. |
| `companyAI.js` | Small compatibility barrel only; all in-repository consumers import the owning module directly. |

WorldState remains the owner of mutable typed-array state. Company identity and leader replacement remain in `companies.js`; formation identity and leader replacement remain in `formations.js`. The split must not create duplicate state owners or circular dependencies.

## 11. Consistency and quality requirements

Every implementation stage must complete the checklist in `company-sector-reinforcement-checklist.md`. In particular:

- Trace every affected import/export, state write/read/reset/copy, combat-death path, deployment-edit path, battle-start/reset path, UI/render reference, test and documentation reference.
- Update affected imports immediately in the same commit as a module split.
- Review JSDoc, inline comments, architecture diagrams, README status and roadmap text for stale descriptions.
- Test deterministic repeatability, team isolation/mirroring, edge geometry, partial/empty companies, leader replacement, reserve eligibility, duplicate support prevention, return hysteresis and emergency reassignment.
- Keep existing individual target, strategic gradient, local threat, morale, formation, and Skirmisher behaviour covered by regression tests.
- Run full Node tests, typecheck, lint, format check, browser tests, and representative performance benchmarks. Do not loosen performance thresholds to accommodate the feature.
- Review the complete PR diff and rerun CI on the final commit.

## 12. Explicit non-goals

- Enhanced or omniscient commander perception.
- Enemy-position-based encirclement, flank-crossing inference, or tactical route/position selection. The aggregate understrength warning is not an encirclement or flank-gap detector.
- Visual leader/sector overlays.
- Hard movement walls at sector boundaries.
- Random tactical decisions.
- Per-soldier spatial queries for sector decisions.
- Reassigning every company after each casualty.
- Changing a soldier's permanent company identity when temporarily reinforcing another sector.


## 13. Current implementation status and known gaps

The refactor and core behaviour have been implemented on the existing PR #6 branch:

- companyCommands.js, companyLeadership.js, and companyMovement.js now own the three former companyAI.js responsibilities. companyAI.js remains a compatibility barrel; in-repository consumers import the owning modules directly.
- companySectors.js owns sector coordination. Mutable sector and cohort state remains in WorldState; company leader replacement remains in companies.js, and formation leadership remains in formations.js.
- The company command pass stores each leader's visible-enemy count from its normal perception. Sector pressure uses that cached count, living company strength, valid active targets, average morale and forward progress.
- An aggregate understrength signal joins the pressure assessment at 75% or less of effective sector responsibility (the greater of original assigned size and inherited coverage), but only while the normal perception cache reports the minimum visible opposition. No enemy positional data is used for this signal.
- An abstract friendly-sector connectivity graph identifies isolated company-centre components relative to a central active company. Isolated sectors without visible opposition receive a network-anchor recovery objective; isolated sectors with visible opposition request support. Links disconnect beyond 220 world units and reconnect inside 180 units.
- Current tuning values: coordination every 0.5 seconds; minimum visible opposition 6; outnumbered ratio 0.4; engaged ratio 0.25; low-morale threshold 0.65; retreat threshold 10 forward units per interval; stagnation after 3 intervals; support cap 20; minimum useful cohort 5; donor engaged-ratio ceiling 0.45; donor morale floor 0.65; and donor post-departure remaining strength at least the maximum of 10, 50% of assigned company strength, or 1.5 times its visible enemy count.
- Need is rounded to ten-soldier cohorts, capped at 20. Excess reinforcement is recalled when need falls; a stable-free request must persist for 3 coordination intervals before the remaining detachment returns.
- Batch 3 integration tests cover simultaneous eliminated blocks, edge losses, no-safe-owner handling, repeated inherited-coverage transfer, multiple simultaneous requests/donors, leader replacement, in-flight donor/destination losses and the full request-to-redeployment lifecycle. Batch 4 adds two deterministic fast-check properties with 45 generated scenarios each for coverage/ownership conservation, permanent member-slot uniqueness, valid reserve/cohort orders, incoming support not exceeding current need, finite patrol objectives and finite steering. A separate regression proves that partially depleted cohorts cannot overfill the remaining request. CI on the exact implementation head remains the source of truth for pass/fail status.

Known gaps that must not be hidden by the current implementation:
- Enemy-position-based encirclement/flank-gap detection and emergency sector widening before a company is eliminated are not implemented; the aggregate understrength warning and friendly-network graph are explicitly not described as completing this work.
- The named geometry matrix and generated ownership/coverage, cohort-order, support-capacity and movement-finiteness properties are covered. Wider simulation-level fuzzing and stale-visibility/perception-loss tests remain possible follow-up validation.
- Dedicated integration tests cover simultaneous requests and multiple donors, leader replacement during reinforcement, depleted cohorts, in-flight donor/destination elimination and full request/casualty/partial-relief/recall/redeployment traces. Stage 4 adds explicit fresh/unknown observation tests, donor and patrol safeguards, and invalidation of enemy-derived routes when an observation expires. Broader full-simulation refresh-boundary verification is recorded in the Stage 4C gate.
- The rule thresholds are initial deterministic tuning values and need gameplay observation/tuning; they are not claimed to be universally optimal.

See company-sector-reinforcement-checklist.md for the evidence-based completion state.