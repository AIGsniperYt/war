# Changelog

> **Convention:** tag a change you want surfaced as a highlight with `MAJOR`
> inside its bold lead — `- **MAJOR: added: ...**`. Keep MAJOR for player-facing
> highlights; everything else stays developer detail.

### UPDATE 30/12/2026 M4 — Company/Leader System & AI Polish

#### Date: 30/12/2026
- **MAJOR: added: Company/Leader System** — Soldiers now organize into 100-unit companies (5 per side max). Front-most soldiers become leaders. Leaders reassigned on death (lowest-ID alive becomes new leader). Leaders have intellect (0-255) driving behavior: Low (charge), Mid (advance), High (tactical/flank).
- **MAJOR: added: Formation Bias** — Soldiers in formations steer toward their slot behind the leader (weight 0.4). Gated by morale ≥0.4, not in melee, distance 2-60. Skirmishers exempt.
- **MAJOR: added: Strategic Casualty Value** — Deaths add value to own team's strategic grid, encouraging advance toward enemy casualties.
- **MAJOR: added: Leader Death Morale Hit** — Nearby allies take -0.15 morale when leader dies.
- **MAJOR: added: Leader Visuals** — Gold crown ring + dashed command radius (debug mode).

### M4 — Company/Leader System & AI Polish (2026-12-30)

#### Date: 30/12/2026
- **MAJOR: added: Company/Leader System** — Soldiers now organize into 100-unit companies (5 per side max). Front-most soldiers become leaders. Leaders reassigned on death (lowest-ID alive becomes new leader). Leaders have intellect (0-255) driving behavior: Low (charge), Mid (advance), High (tactical/flank).
- **MAJOR: added: Formation Bias** — Soldiers in formations steer toward their slot behind the leader (weight 0.4). Gated by morale ≥0.4, not in melee, distance 2-60. Skirmishers exempt.
- **MAJOR: added: Strategic Casualty Value** — Deaths add value to own team's strategic grid, encouraging advance toward enemy casualties.
- **MAJOR: added: Leader Death Morale Hit** — Nearby allies take -0.15 morale when leader dies.
- **MAJOR: added: Leader Visuals** — Gold crown ring + dashed command radius (debug mode).

### Phase 2.4 — Formation Awareness (2026-12-30)

- **added: 10-soldier squads grouped into 100-unit companies** (5 per side max)
- **added: Per-team leader arrays** with leader reassignment on death (lowest ID alive)
- **added: Formation slot bias** (weight 0.4) gated by morale/melee/distance
- **added: Skirmishers exempt** from formation bias
- **added: Formation slots fixed after deploy** (no mid-fight re-slotting)

### Phase 2.5 — Archetypes (2026-12-30)

- **added: Infantry** — Balanced, all 4 actions, range 16
- **added: Heavy** — Tanky (200 HP), no KICK, range 12, more HP
- **added: Skirmisher** — Fast (55 speed), no BLOCK/BARGE, range 28, KICK/STRIKE only

### Phase 2.3 — Threat Map (2026-12-30)

- **added: Per-team enemy threat grids** (64-unit cells, 20%/sec decay, half-life ~3.5s)
- **added: Sector rasterization** into grid cells within action arc/reach
- **added: 16-direction threat avoidance** (weight 0.4), bounds clamped

### Phase 2.2 — Morale / Suppression (2026-12-30)

- **added: Per-soldier morale** (1.0 base, 0.2 floor), nearby deaths tracked per tick
- **added: Penalty 0.5/sec per nearby death**, recovery 0.3/sec when safe
- **added: Applied to outputs only** (steer/speed/commit), not thresholds

### Phase 2.3 — Threat Map (2026-12-30)

- **added: Per-team enemy threat grids** (64-unit cells), 20%/sec decay (half-life ~3.5s)
- **added: Sector rasterization** on WINDUP/ACTIVE entry
- **added: 16-direction threat avoidance** (weight 0.4), bounds clamped

### Phase 2.2 — Morale / Suppression (2026-12-30)

- **added: Per-soldier morale** (1.0 base, 0.2 floor), nearby deaths tracked per tick
- **added: Penalty 0.5/sec per nearby death**, recovery 0.3/sec when safe
- **added: Applied to outputs only** (steer/speed/commit), not thresholds

### Phase 2.1 — Strategic Goals (2026-12-30)

- **added: Per-team strategic grids** (200-unit cells), 2%/sec decay (half-life 34.7s)
- **added: Capture points** add value to own team; casualties add value to own team
- **added: Gradient steering** (weight 0.3) when no target/allies

### UPDATE 25/11/2026 M0-M3 prototype

#### Date: 25/11/2026
- **MAJOR: added: a battlefield you can set up yourself** — open the game, pick red or blue, paint soldiers onto a dark grid with 1×1 to 4×4 brushes, pan and zoom around the field, then start the fight when you're ready.
- **MAJOR: added: soldiers that think for themselves** — once the battle starts, every soldier looks around, picks a target, commits to it, and moves with purpose. They don't just beeline into a pile; they react to allies, congestion, and openings.
- **MAJOR: added: crowds that push and squeeze** — soldiers have soft physical bodies. They slow down in dense crowds, shove through gaps, and get displaced by heavy hits instead of clipping through each other.
- **MAJOR: added: directional combat** — soldiers wind up strikes, block from the front, and use displacement moves to barge through or kick enemies back. Battles play out until one side has no one left standing.
- **changed: clearer battles and tighter armies** — you can pause the fight, the status sits at the top center, hits flash white, attacks show their arcs, and soldiers stick with their army instead of drifting off alone. Debug view can show FOV and target lines when you want to inspect what's happening.
- **added: unit inspector** — hover and click soldiers during battle to inspect them. The inspector shows clean bars and key state, and you can toggle visual overlays like target lines, move intent, FOV, and action arcs instead of reading raw numbers.
- **changed: more reliable battles and better performance** — battles now play out the same way from the same setup, soldiers make clearer combat choices, dense crowds slide past each other instead of freezing, and large fights run faster.