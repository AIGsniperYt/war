# Phase 2 Implementation Checklist

> **Historical record:** this file preserves the original Phase 2 implementation notes and checklist. It is not the current roadmap. Use `docs/todo.md` for current planned work and `docs/architecture/` for current architecture, implementation evidence and status. Unchecked legacy rows below are historical notes, not a live list of outstanding project work.

## Phase 2.1: Strategic Goals ✅ COMPLETE

### Files Modified
- [x] `src/sim/constants.js` - Add strategic constants
- [x] `src/sim/state.js` - Add per-team strategic grids
- [x] `src/sim/sim.js` - Add decay pass + capture/casualty accumulation
- [x] `src/sim/ai.js` - Add strategic gradient + steering blend
- [x] `tests/ai/strategic.test.js` - Unit tests (7 tests)

### Verification
- [x] All 39 tests pass (32 original + 7 new)
- [x] CI pipeline passes
- [x] Performance improved:
  - 100v100: 1.85ms/step (was 2.32)
  - 200v200: 4.90ms/step (was 6.05)
  - 500v500: 10.22ms/step (was 12.81)

### Constants to Add
```javascript
export const STRATEGIC_CELL_SIZE = 200;
export const STRATEGIC_DECAY_PER_SEC = 0.02;       // half-life ln(2)/0.02 = 34.7s
export const STRATEGIC_CAPTURE_PER_SEC = 1.0;
export const STRATEGIC_CASUALTY_PER_SEC = 0.5;
export const STRATEGIC_STEER_WEIGHT = 0.3;
```

### State Fields (PER TEAM)
```javascript
redStrategicGrid: new Float32Array(maxCells),
blueStrategicGrid: new Float32Array(maxCells),
strategicGridWidth: 0,
strategicGridHeight: 0,
```

### sim.js - Decay + Accumulation (dedicated end-of-tick pass)
```javascript
function decayStrategicGrids(state, dt) {
  const decay = 1 - Math.pow(1 - STRATEGIC_DECAY_PER_SEC, dt);
  for (let i = 0; i < state.redStrategicGrid.length; i++) {
    state.redStrategicGrid[i] *= (1 - decay);
    state.blueStrategicGrid[i] *= (1 - decay);
  }
  // Capture: STRATEGIC_CAPTURE_PER_SEC * dt per soldier on point
  // Casualty: STRATEGIC_CASUALTY_PER_SEC * dt per death (to OWN team's grid)
}
```

### ai.js - Gradient + Steering Blend
```javascript
function strategicGradient(grid, gx, gy, gridW, gridH) {
  let bestVal = 0, bestX = 0, bestY = 0;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const nx = Math.max(0, Math.min(gridW - 1, gx + dx));
    const ny = Math.max(0, Math.min(gridH - 1, gy + dy));
    const v = grid[ny * gridW + nx];
    if (v > bestVal) { bestVal = v; bestX = dx; bestY = dy; }
  }
  if (bestVal === 0) return { dirX: 0, dirY: 0 };
  const mag = Math.hypot(bestX, bestY) || 1;
  return { dirX: bestX / mag, dirY: bestY / mag };
}

function applyStrategicSteer(state, i, steerX, steerY) {
  if (state.targetId[i] >= 0) return { steerX, steerY };
  const team = state.team[i];
  const grid = team === TEAM_RED ? state.redStrategicGrid : state.blueStrategicGrid;
  const gx = Math.floor(state.x[i] / STRATEGIC_CELL_SIZE);
  const gy = Math.floor(state.y[i] / STRATEGIC_CELL_SIZE);
  const { dirX, dirY } = strategicGradient(grid, gx, gy, state.strategicGridWidth, state.strategicGridHeight);
  steerX += dirX * STRATEGIC_STEER_WEIGHT;
  steerY += dirY * STRATEGIC_STEER_WEIGHT;
  return { steerX, steerY };
}
```

### Tests (tests/ai/strategic.test.js)
- [ ] `strategic.decay`: grid halves in 34.7s ±10% (Math.log(2)/0.02)
- [ ] `strategic.teamAware`: red death → blue grid unchanged
- [ ] `strategic.bounds`: gradient clamps to [0, gridW-1] × [0, gridH-1]
- [ ] `strategic.zeroGrid`: returns (0,0) on all-zero grid
- [ ] `strategic.integration`: 500v500 runs without NaN

---

## Phase 2.2: Morale / Suppression ✅ COMPLETE

### Files Modified
- [x] `src/sim/constants.js` - Add morale constants
- [x] `src/sim/state.js` - Add morale + nearbyDeathsThisTick
- [x] `src/sim/combat.js` - Increment nearbyDeathsThisTick on death
- [x] `src/sim/sim.js` - Dedicated morale update pass
- [x] `src/sim/ai.js` - applyMorale on reaction tick
- [x] `tests/ai/morale.test.js` - Unit tests (7 tests)

### Verification
- [x] All 46 tests pass (39 + 7 new morale)
- [x] CI pipeline passes
- [x] Performance improved:
  - 100v100: 1.67ms/step (was 1.85)
  - 200v200: 4.44ms/step (was 4.90)
  - 500v500: 9.58ms/step (was 10.22)

### Constants
```javascript
export const MORALE_BASE = 1.0;
export const MORALE_MIN = 0.2;
export const MORALE_CASUALTY_RATE_PER_SEC = 0.5;
export const MORALE_RECOVERY_RATE_PER_SEC = 0.3;
export const MORALE_NEARBY_RADIUS = 40;
```

### State Fields
```javascript
morale: new Float32Array(capacity).fill(1.0),
nearbyDeathsThisTick: new Uint16Array(capacity),
```

### Combat.js - Write Only
```javascript
function onDeath(state, victim) {
  const team = state.team[victim];
  for (let i = 0; i < state.count; i++) {
    if (!state.alive[i] || state.team[i] !== team) continue;
    const dx = state.x[i] - state.x[victim];
    const dy = state.y[i] - state.y[victim];
    if (dx*dx + dy*dy <= MORALE_NEARBY_RADIUS * MORALE_NEARBY_RADIUS) {
      state.nearbyDeathsThisTick[i]++;
    }
  }
}
```

### Sim.js - Single Dedicated Pass
```javascript
function updateMorale(state, dt) {
  const penaltyPerDeath = MORALE_CASUALTY_RATE_PER_SEC * dt;
  const recovery = MORALE_RECOVERY_RATE_PER_SEC * dt;
  for (let i = 0; i < state.count; i++) {
    if (!state.alive[i]) continue;
    const deaths = state.nearbyDeathsThisTick[i];
    state.morale[i] = Math.max(MORALE_MIN, state.morale[i] - deaths * penaltyPerDeath);
    if (deaths === 0) state.morale[i] = Math.min(MORALE_BASE, state.morale[i] + recovery);
    state.nearbyDeathsThisTick[i] = 0;
  }
}
```

### AI.js - Apply on Reaction Tick Only
```javascript
function applyMorale(state, i, steerX, steerY, moveMag) {
  const m = state.morale[i];
  steerX *= m; steerY *= m;
  moveMag *= m;
  state.targetCommit[i] *= m;
  return { steerX, steerY, moveMag };
}
```

### Tests
- [ ] `morale.penalty`: 1 death/sec → 0.2 in ~1.6s
- [ ] `morale.recovery`: safe 2.67s → 1.0
- [ ] `morale.outputOnly`: stamina thresholds unchanged, speed/commit scaled
- [ ] `morale.resetOnce`: nearbyDeathsThisTick reset once per tick

---

## Phase 2.3: Threat Map ✅ COMPLETE

### Files Modified
- [x] `src/sim/constants.js` - Threat constants
- [x] `src/sim/state.js` - Per-team threat grids (redThreatGrid, blueThreatGrid)
- [x] `src/sim/combat.js` - addThreat() called on WINDUP/ACTIVE entry, per-team enemy grids
- [x] `src/sim/sim.js` - decayThreatGrids() called each step (20%/sec, half-life 3.47s)
- [x] `src/sim/ai.js` - scoreDirectionsWithThreat() (16-dir scoring with threat penalty, bounds clamped)
- [x] `tests/ai/threatMap.test.js` - Unit tests (5 tests)

### Verification
- [x] All 52 tests pass (46 + 6 new threat)
- [x] CI pipeline passes
- [x] Performance:
  - 100v100: 1.87ms/step
  - 200v200: 3.63ms/step
  - 500v500: 10.04ms/step

### Constants
```javascript
export const THREAT_CELL_SIZE = 64;
export const THREAT_DECAY_PER_SEC = 0.2;
export const THREAT_STRIKE = 1.0;
export const THREAT_BARGE = 1.5;
export const THREAT_KICK = 1.2;
export const THREAT_BLOCK = 0.3;
export const THREAT_AVOID_WEIGHT = 0.4;
```

### State Fields (PER TEAM - ENEMY THREAT ONLY)
```javascript
redThreatGrid: new Float32Array(maxCells),
blueThreatGrid: new Float32Array(maxCells),
threatGridWidth: 0,
threatGridHeight: 0,
```

### Archetype Array (for Uint8Array indexing)
```javascript
export const ARCHETYPES = [
  { name: 'infantry', ... },   // index 0
  { name: 'heavy', ... },      // index 1
  { name: 'skirmisher', ... }, // index 2
];
```

### Combat.js - Add to ENEMY Grid
```javascript
function addThreat(state, attacker, action) {
  const isRed = state.team[attacker] === TEAM_RED;
  const grid = isRed ? state.blueThreatGrid : state.redThreatGrid;
  // Rasterize sector with bounds check
}
```

### AI.js - Direction Scoring
```javascript
function scoreDirectionsWithThreat(state, i, steerX, steerY) {
  const isRed = state.team[i] === TEAM_RED;
  const grid = isRed ? state.redThreatGrid : state.blueThreatGrid;
  const gridW = state.threatGridWidth;
  const gridH = state.threatGridHeight;
  
  let bestDirX = 0, bestDirY = 0, bestScore = -Infinity;
  for (let d = 0; d < 16; d++) {
    const dir = DIRS[d];
    const baseScore = dir.x * steerX + dir.y * steerY;
    const sampleX = state.x[i] + dir.x * THREAT_CELL_SIZE * 3;
    const sampleY = state.y[i] + dir.y * THREAT_CELL_SIZE * 3;
    const gx = Math.floor(sampleX / THREAT_CELL_SIZE);
    const gy = Math.floor(sampleY / THREAT_CELL_SIZE);
    if (gx < 0 || gx >= gridW || gy < 0 || gy >= gridH) continue;
    const threat = grid[gy * gridW + gx];
    const score = baseScore - threat * THREAT_AVOID_WEIGHT;
    if (score > bestScore) { bestScore = score; bestDirX = dir.x; bestDirY = dir.y; }
  }
  return { bestDirX, bestDirY };
}
```

### Tests
- [ ] `threat.perTeam`: red strike → blue grid only
- [ ] `threat.bounds`: gx/gy clamped to [0, gridW-1] × [0, gridH-1]
- [ ] `threat.decay`: half-life 3.47s ±10%
- [ ] `archetype.lookup`: ARCHETYPES[state.archetype[i]] works

---

## Phase 2.5: Archetypes (Before Formation) ✅ COMPLETE

### Files Modified
- [x] `src/sim/constants.js` - ARCHETYPES array (infantry, heavy, skirmisher)
- [x] `src/sim/state.js` - archetype Uint8Array, updated addSoldier/copySoldier
- [x] `src/sim/ai.js` - chooseAction uses arch.preferredRange and arch.actions
- [x] `tests/ai/archetype.test.js` - Unit tests (9 tests)

### Verification
- [x] All 61 tests pass (52 + 9 new archetype)
- [x] CI pipeline passes
- [x] Performance maintained

### Archetypes
```javascript
export const ARCHETYPES = [
  { name: 'infantry', speed: 42, accel: 120, turnSpeed: Math.PI*1.8, hp: 100, stamina: 100, staminaRegen: 12, reactionInterval: 0.22, perceptionRange: 180, fov: Math.PI*1.35, aggression: 0.5, preferredRange: 16, formationRole: 'line', actions: [STRIKE, BLOCK, BARGE, KICK] },
  { name: 'heavy', speed: 28, accel: 80, turnSpeed: Math.PI*1.2, hp: 200, stamina: 80, staminaRegen: 8, reactionInterval: 0.30, perceptionRange: 150, fov: Math.PI*1.0, aggression: 0.4, preferredRange: 12, formationRole: 'line', actions: [STRIKE, BLOCK, BARGE] },
  { name: 'skirmisher', speed: 55, accel: 150, turnSpeed: Math.PI*2.2, hp: 70, stamina: 120, staminaRegen: 18, reactionInterval: 0.18, perceptionRange: 220, fov: Math.PI*1.5, aggression: 0.6, preferredRange: 28, formationRole: 'skirmish', actions: [STRIKE, KICK] },
];
```

---

## Phase 2.4: Formation Awareness ✅ COMPLETE

### Files Modified
- [x] `src/sim/constants.js` - Formation constants
- [x] `src/sim/state.js` - Formation fields (per-team leaders)
- [x] `src/sim/ai.js` - assignFormations, reassignLeader, formationBias, formationSlotOffset
- [x] `src/sim/combat.js` - Leader reassignment on death, strategic casualty value
- [x] `tests/ai/formation.test.js` - Unit tests (10 tests)

### Verification
- [x] All 71 tests pass (61 + 10 new formation)
- [x] CI pipeline passes
- [x] Performance maintained

### Constants
```javascript
export const FORMATION_SLOT_RADIUS = 14;
export const FORMATION_BIAS_WEIGHT = 0.4;
export const FORMATION_MAX_DIST = 60;
export const MAX_FORMATIONS_PER_TEAM = 600;  // MAX_SOLDIERS / 10
```

### State Fields (PER TEAM)
```javascript
formationId: new Int32Array(capacity).fill(-1),
formationSlot: new Int32Array(capacity).fill(-1),
redFormationLeader: new Int32Array(MAX_FORMATIONS_PER_TEAM).fill(-1),
blueFormationLeader: new Int32Array(MAX_FORMATIONS_PER_TEAM).fill(-1),
redFormationCount: 0,
blueFormationCount: 0,
```

### AI.js - Key Fixes
- [ ] Per-team fid counter in assignFormations
- [ ] No re-slotting on death (only leader pointer)
- [ ] Normalized bias vector, gated by morale/melee/dist
- [ ] Leader array indexed by fid, not soldier ID

### Tests
- [ ] `formation.leaderArray`: sized by fid, per-team
- [ ] `formation.stableSlots`: slot never reassigned
- [ ] `formation.gated`: morale<0.4, melee, dist>60
- [ ] `formation.normalized`: bias ≤ FORMATION_BIAS_WEIGHT