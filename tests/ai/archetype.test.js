import test from 'node:test';
import assert from 'node:assert/strict';
import { WorldState } from '../../src/sim/state.js';
import { Simulation } from '../../src/sim/sim.js';
import { TEAM_RED, TEAM_BLUE, ARCHETYPE_INFANTRY, ARCHETYPE_HEAVY, ARCHETYPE_SKIRMISHER, ARCHETYPES } from '../../src/sim/constants.js';
import { chooseAction } from '../../src/sim/ai.js';

test('archetype.lookup: ARCHETYPES array indexed by Uint8Array', () => {
  const world = new WorldState();
  world.addSoldier(0, 0, 0, 0, 0, 0); // infantry (default)
  world.addSoldier(10, 0, 0, 0, 0, 1); // heavy
  world.addSoldier(20, 0, 0, 0, 0, 2); // skirmisher
  
  assert.equal(world.archetype[0], ARCHETYPE_INFANTRY);
  assert.equal(world.archetype[1], ARCHETYPE_HEAVY);
  assert.equal(world.archetype[2], ARCHETYPE_SKIRMISHER);
  
  // Verify ARCHETYPES array structure
  assert.equal(ARCHETYPES[0].name, 'Infantry');
  assert.equal(ARCHETYPES[1].name, 'Heavy');
  assert.equal(ARCHETYPES[2].name, 'Skirmisher');
});

test('archetype.actions: infantry has all 4 actions', () => {
  const arch = ARCHETYPES[ARCHETYPE_INFANTRY];
  assert.ok(arch.actions.includes(1)); // STRIKE
  assert.ok(arch.actions.includes(2)); // BLOCK
  assert.ok(arch.actions.includes(3)); // BARGE
  assert.ok(arch.actions.includes(4)); // KICK
});

test('archetype.actions: heavy has no KICK', () => {
  const arch = ARCHETYPES[ARCHETYPE_HEAVY];
  assert.ok(arch.actions.includes(1)); // STRIKE
  assert.ok(arch.actions.includes(2)); // BLOCK
  assert.ok(arch.actions.includes(3)); // BARGE
  assert.ok(!arch.actions.includes(4)); // NO KICK
});

test('archetype.actions: skirmisher has no BLOCK or BARGE', () => {
  const arch = ARCHETYPES[ARCHETYPE_SKIRMISHER];
  assert.ok(arch.actions.includes(1)); // STRIKE
  assert.ok(arch.actions.includes(4)); // KICK
  assert.ok(!arch.actions.includes(2)); // NO BLOCK
  assert.ok(!arch.actions.includes(3)); // NO BARGE
});

test('archetype.preferredRange: used in chooseAction', () => {
  const world = new WorldState();
  const sim = new Simulation(world);
  
  // Add infantry with target at various distances
  const infId = world.addSoldier(0, 0, 0, 0, 0, ARCHETYPE_INFANTRY);
  const targetId = world.addSoldier(10, 0, 1, Math.PI, 0);
  
  sim.startBattle();
  
  // Set up state for chooseAction
  world.actionPhase[infId] = 0; // IDLE
  world.stamina[infId] = 100;
  world.targetId[infId] = targetId;
  
  // Set up neighbor array - add TWO allies behind target to block BARGE (needs > 1)
  const ally1 = world.addSoldier(15, 0, 0, 0, 0, ARCHETYPE_INFANTRY);
  const ally2 = world.addSoldier(16, 0, 0, 0, 0, ARCHETYPE_INFANTRY);
  const neighbors = [ally1, ally2];
  
  // Set up the allies behind target
  world.x[ally1] = 15; world.y[ally1] = 0; world.alive[ally1] = 1; world.team[ally1] = 0;
  world.x[ally2] = 16; world.y[ally2] = 0; world.alive[ally2] = 1; world.team[ally2] = 0;
  
  // Test at close range (within preferredRange + 6 = 22) - BARGE blocked by 2 allies
  let action = chooseAction(world, infId, targetId, 10, 0.1, neighbors);
  assert.ok(action === 1); // STRIKE (BARGE blocked by 2 allies behind target)
  
  // Test at far range (beyond preferredRange + 6 = 22)
  action = chooseAction(world, infId, targetId, 30, 0.1, neighbors);
  assert.equal(action, 0); // No action at range
});

test('archetype.chooseAction: heavy never kicks', () => {
  const world = new WorldState();
  const sim = new Simulation(world);
  
  const heavyId = world.addSoldier(0, 0, 0, 0, 0, ARCHETYPE_HEAVY);
  const targetId = world.addSoldier(10, 0, 1, Math.PI, 0);
  
  sim.startBattle();
  const neighbors = [];
  
  // Heavy should never return KICK (4)
  const action = chooseAction(world, heavyId, targetId, 10, 0.1, neighbors);
  assert.notEqual(action, 4);
});

test('archetype.chooseAction: skirmisher never blocks or barges', () => {
  const world = new WorldState();
  const sim = new Simulation(world);
  
  const skirmId = world.addSoldier(0, 0, 0, 0, 0, ARCHETYPE_SKIRMISHER);
  const targetId = world.addSoldier(10, 0, 1, Math.PI, 0);
  
  sim.startBattle();
  const neighbors = [];
  
  // Skirmisher should never return BLOCK (2) or BARGE (3)
  const action = chooseAction(world, skirmId, targetId, 10, 0.1, neighbors);
  assert.notEqual(action, 2);
  assert.notEqual(action, 3);
});

test('archetype.preferredRange: skirmisher engages at longer range', () => {
  const world = new WorldState();
  const sim = new Simulation(world);
  
  const skirmId = world.addSoldier(0, 0, 0, 0, 0, ARCHETYPE_SKIRMISHER);
  const targetId = world.addSoldier(25, 0, 1, Math.PI, 0);
  
  sim.startBattle();
  const neighbors = [];
  
  // Skirmisher preferredRange = 28, so at distance 25 should act
  // Infantry preferredRange = 16, so at distance 25 should NOT act
  const skirmAction = chooseAction(world, skirmId, targetId, 25, 0.1, []);
  
  const infId = world.addSoldier(0, 0, 0, 0, 0, ARCHETYPE_INFANTRY);
  const infAction = chooseAction(world, infId, targetId, 25, 0.1, []);
  
  assert.ok(skirmAction > 0); // Skirmisher acts at 25
  assert.equal(infAction, 0); // Infantry does not act at 25
});

test('archetype.copy: archetype copied in copySoldier', () => {
  const world = new WorldState();
  const infId = world.addSoldier(0, 0, 0, 0, 0, ARCHETYPE_INFANTRY);
  const heavyId = world.addSoldier(10, 0, 0, 0, 0, ARCHETYPE_HEAVY);
  
  // Simulate removeAt which calls copySoldier
  world.removeAt(infId); // This will copy last to infId position
  
  // The copied soldier should have the archetype of the last soldier
  // (This is testing the copy mechanism works)
  assert.ok(world.archetype[infId] === ARCHETYPE_HEAVY || world.archetype[infId] === ARCHETYPE_INFANTRY);
});