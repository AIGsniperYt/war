# Company Sectors and Reinforcement Coordination

**Phase:** 5D  
**Status:** Gameplay principles approved; implementation design subject to the dependency and geometry checks below.  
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
4. Otherwise, the company's current tactical command (Charge, Advance, or Flank) guides its members.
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

### 5.2 Geometry prerequisite

Do not assume that a company ID already represents a geographic lane. The existing company assignment sorts team members by distance to the opposing-team centroid before allocating 100-member companies. The existing formation assignment instead groups soldiers in team state-array order. These are independent membership layers.

Before committing to a geometric mapping, tests must measure company centroid positions and within-company lateral spread for representative deployments (front lines, deep formations, scattered deployments, partial companies, and unequal teams). A mapping based only on company ID or a centroid tie-break must not be mistaken for evidence of spatial separation.

The final geometry must:
- Work for either team and for deployments with arbitrary orientation where practical.
- Use a deterministic team-local frame derived from deployment geometry, with a documented fallback for degenerate or one-dimensional deployments.
- Keep sector regions non-overlapping for ownership purposes while allowing movement/support across boundaries.
- Avoid assigning a sector using information unavailable to the relevant command logic during the battle.
- Handle one company, more companies than nominal sectors, partial companies, and uneven teams.
- Keep boundaries and calculations within the supported map/grid range.

If current company membership cannot support coherent sector ownership, implement an explicit stable sector/subunit mapping rather than silently changing the meaning of existing company or formation IDs.

## 6. Assessing whether a sector needs assistance

A request is based on a combination of independent indicators, not a single troop-count threshold:

- **Relative strength:** living friendly strength compared with currently visible opposition.
- **Engagement:** how much of the company is committed to active targets or nearby threats.
- **Progress/ground:** whether the company is failing to advance toward its current objective or is being displaced from its responsibility.
- **Local condition:** casualties, morale, and immediate threat conditions where existing state exposes reliable information.

Use the normal perception model. Do not grant a company leader or sector coordinator omniscient enemy positions or strength. Where a signal is unavailable or stale, the assessment must degrade conservatively rather than assume the sector is safe or unsafe.

The decision cadence should align with the existing company command refresh boundary (currently 0.5 seconds) or a separately justified slower cadence. Avoid per-soldier sector scans and avoid new spatial queries unless profiling proves they are needed.

## 7. Reinforcement coordination

### 7.1 Requesting support

A requesting company records a team-local support request containing the destination sector, urgency/need level, and the validity window or reassessment time. Requests are based on the combined vulnerability assessment and are cleared or downgraded when the sector stabilises.

### 7.2 Donor eligibility (mandatory gate)

A potential donor must independently pass all of these checks:

- Its own sector is sufficiently secure after the proposed detachment leaves.
- Its remaining patrol and reserve forces are adequate for its own visible opposition and responsibility.
- It is not already committed to a higher-priority reinforcement order.
- It has a suitable detachment that can provide meaningful support.
- The route/sector relationship is valid and the destination request remains current.

**Spare headcount alone is never a sufficient eligibility condition.** A donor that fails the security assessment must retain its troops, even if another company has a critical request.

### 7.3 Selecting the detachment

- Choose the smallest suitable deterministic detachment that meets the assessed support deficit.
- Prefer intact existing tactical groups where the membership trace proves they belong to the donor company.
- Do not split or reassign existing formations merely to make the reinforcement algorithm convenient.
- Current formation membership is independent from company membership; code must verify this explicitly. If intact formation ownership cannot be guaranteed, use a separately tracked stable company subunit/detachment identity, or introduce a deliberate and fully tested assignment relationship.
- A soldier's original company identity and stable company slot remain unchanged during temporary support.

### 7.4 Avoiding duplicate or excessive support

- A requesting sector must not receive multiple overlapping assignments that exceed its assessed need.
- A donor must not dispatch the same troops twice or accept conflicting support orders.
- Resolve simultaneous requests deterministically (need/urgency first, then stable team-local IDs as tie-breakers).
- Reassess after dispatch and after any relevant company/leader lifecycle change.

## 8. Reserve, patrol, and return behaviour

- Reserve troops remain within their owner's responsibility and available for valid support requests.
- Non-reserve troops patrol or hold within the designated sector, awaiting further instructions.
- A reserve formation/detachment must not be considered available if taking it would leave the donor's sector insecure.
- Reinforcement orders are temporary and have explicit origin and destination sector identities.
- Return uses hysteresis: the threshold to recall a detachment should be lower than the threshold that caused it to be sent, and the stable condition should persist for a defined period.
- On return, restore the detachment's previous reserve/patrol state, unless a newer valid order supersedes it.
- Reset, deployment edit, battle end, or loss of the owning company must clear or resolve every temporary assignment.

## 9. Emergency sector reorganisation and encirclement risk

Ordinary attrition does not trigger wholesale sector redistribution. Reorganisation is considered only when:
- A company is eliminated or its sector no longer has a valid owner; or
- The existing sector layout leaves a severe uncovered gap or a credible encirclement risk.

Reorganisation must be:
- Team-local and deterministic.
- Minimal: change only the ownership needed to restore coverage.
- Stable after the change; do not continuously reshuffle boundaries.
- Aware of active detachments and outstanding requests.
- Tested for map edges, partial companies, empty sectors, simultaneous losses, and unequal team sizes.

A company that takes over an abandoned responsibility must still pass the donor-security invariant before sending any of its own troops elsewhere.

## 10. Refactor boundary

The current `src/sim/companyAI.js` combines three unrelated hot-path responsibilities:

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
| `companyAI.js` | Removed or retained only as a documented compatibility barrel; all in-repository consumers must import the owning module directly. |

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
- Visual leader/sector overlays.
- Hard movement walls at sector boundaries.
- Random tactical decisions.
- Per-soldier spatial queries for sector decisions.
- Reassigning every company after each casualty.
- Changing a soldier's permanent company identity when temporarily reinforcing another sector.
