# WAR — TODO / Ideas Dump

> Informal, living dump. Not a commitment list. Stuff I want to try, stuff that's missing, stuff that's probably a bad idea but maybe cool.

## Done ✅

### M0-M3 (Core Simulation)
- [x] Wire `main.js` + input + game loop (pan/zoom/place/remove/start/reset)
- [x] Verify M0 deployment flow end-to-end in browser
- [x] Verify M1: soldiers steer around allies/congestion, no dumb beeline pileups
- [x] Verify M2: dense crowds compress/squeeze, no jitter-lock, displacement opens space
- [x] Verify M3: strike/block/barge/kick feel readable; battles end cleanly; reset works
- [x] Add simple battle outcome banner + restart flow polish
- [x] Basic performance sanity check (500/1000/2000 agents) and note results

### Phase 2 — AI Systems (M4-M7) ✅
- [x] **M4 Strategic Goals** — Per-team strategic grids, gradient steering
- [x] **M5 Morale/Suppression** — Per-soldier morale, casualty penalties, recovery
- [x] **M6 Threat Map** — Per-team enemy threat grids, directional avoidance
- [x] **M7 Archetypes** — Infantry/Heavy/Skirmisher with distinct action sets
- [x] **M8 Formations** — 10-soldier squads → 100-unit companies, leader reassignment

### AI Polish ✅
- [x] Fix excess units standing idle (strategic steer blend)
- [x] Fix swaying/hovering (distFactor curve fix)
- [x] Unit inspector/debug overlay (target, action state, decision score, nearby counts)
- [x] Pause/step/speed controls (0.5x/1x/2x) — **Space** = Pause/Resume
- [x] Deterministic seed / replay-friendly RNG option
- [x] Better visual feedback for hits, blocks, deaths (subtle, no clutter)
- [x] Formation stamp presets as deployment templates (line, wedge, column)
- [x] Configurable soldier archetypes in UI (speed/reaction/aggression etc.)

## Next / Planned

### Phase 3 — Tactical Depth
- [ ] **Leader Intellect Tiers** — Low (charge), Mid (advance), High (flank) behaviors
- [ ] **Leader Visuals** — Crown ring + command radius (debug)
- [ ] **Leader Positioning** — Behind vanguard, not solo charging
- [ ] **Flanker Logic** — 20% skirmishers auto-flank perpendicular to enemy facing
- [ ] **Loose Coordination** — 5 leaders pick different sectors, avoid crowding

### Visuals & Polish
- [ ] Terrain: hills, rivers, bridges, forests
- [ ] Fortifications / obstacles
- [ ] Better visual feedback for hits, blocks, deaths (subtle, no clutter)
- [ ] Formation stamp presets as deployment templates (line, wedge, column)
- [ ] Configurable soldier archetypes in UI (speed/reaction/aggression etc.)

### Systems
- [ ] More action families / weapons with clear trade-offs
- [ ] Morale/suppression visualizers (particles, color shifts)
- [ ] Commanders / squad directives (big jump)
- [ ] RL/self-play sandbox, headless sim, Rust/WASM sim core
- [ ] Replay export / battle analytics
- [ ] Campaign layer - very later

### Quality
- [x] Playwright browser tests (five Chromium E2E tests) configured to run in CI on every push and pull request to `main`.
- [ ] Review the 8 remaining TypeScript `checkJs` diagnostics in simulation source files; the initial 162 diagnostics from UI/DOM typing and declarations have been reduced.
- [ ] Mutation testing (Stryker)
- [ ] Review remaining npm audit findings in development dependencies (3 critical, 7 moderate); assess safe, non-breaking remediations.

## Notes / Reminders
- Keep it explainable. If a soldier does something weird, we should be able to say why.
- No arbitrary buffs. No hidden dice.
- Simple rules first, watch what emerges, then tune.
- Determinism is sacred: identical deployment = identical result.