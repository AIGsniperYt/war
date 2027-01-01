import test from 'node:test';
import assert from 'node:assert/strict';
import { WorldState } from '../../src/sim/state.js';
import { Simulation } from '../../src/sim/sim.js';
import { TEAM_RED, TEAM_BLUE, PHASE_DEPLOYMENT } from '../../src/sim/constants.js';
import { loadPreset, makeFrontline, placeBrush, removeAt, findSoldier } from '../../src/brush.js';
import {
  collectBenchmarkData,
  formatBenchmark,
  logBenchmark,
  createWarBenchAPI,
} from '../../src/benchmark.js';
import { createPerfMetrics, runGameLoop } from '../../src/loop.js';
import { setupInputHandlers, updateCursor, inputState } from '../../src/input.js';

function runSim(world, steps, dt = 1 / 60) {
  const sim = new Simulation(world);
  sim.startBattle();
  for (let i = 0; i < steps; i++) {
    sim.step(dt);
  }
  return sim;
}

function snapshot(world) {
  const s = [];
  for (let i = 0; i < world.count; i++) {
    s.push({
      i,
      alive: world.alive[i],
      hp: world.hp[i],
      x: +world.x[i].toFixed(4),
      y: +world.y[i].toFixed(4),
      vx: +world.vx[i].toFixed(4),
      vy: +world.vy[i].toFixed(4),
      target: world.targetId[i],
      action: world.actionId[i],
      phase: world.actionPhase[i],
    });
  }
  return s;
}

test('brush.js: makeFrontline produces identical deployment', () => {
  const world1 = new WorldState();
  const world2 = new WorldState();
  makeFrontline(world1, 100, 25, 14, 140);
  makeFrontline(world2, 100, 25, 14, 140);

  assert.equal(world1.count, world2.count);
  for (let i = 0; i < world1.count; i++) {
    assert.equal(world1.x[i], world2.x[i]);
    assert.equal(world1.y[i], world2.y[i]);
    assert.equal(world1.team[i], world2.team[i]);
    assert.equal(world1.facing[i], world2.facing[i]);
  }
});

test('brush.js: loadPreset produces correct soldier counts', () => {
  const world = new WorldState();
  const sim = new Simulation(world);
  const camera = { x: 0, y: 0, zoom: 1 };

  // skirmish-100 means 100 per side = 200 total
  loadPreset('skirmish-100', world, sim, camera);
  assert.equal(world.count, 200);

  const s = world.stats();
  assert.equal(s.redTotal, 100);
  assert.equal(s.blueTotal, 100);
});

test('brush.js: placeBrush adds soldiers in grid pattern', () => {
  const world = new WorldState();
  const uiState = { team: TEAM_RED, brush: 4, mode: 'place' }; // 2x2

  placeBrush(world, uiState, 0, 0);

  assert.equal(world.count, 4);
  // Check grid positions (spacing 16, centered)
  const positions = [];
  for (let i = 0; i < world.count; i++) {
    positions.push(`${world.x[i].toFixed(1)},${world.y[i].toFixed(1)}`);
  }
  positions.sort();
  // 2x2 grid centered at 0,0 with spacing 16
  assert.deepEqual(positions, ['-8.0,-8.0', '-8.0,8.0', '8.0,-8.0', '8.0,8.0']);
});

test('brush.js: removeAt removes closest soldier within radius', () => {
  const world = new WorldState();
  world.addSoldier(0, 0, TEAM_RED, 0, 0);
  world.addSoldier(20, 0, TEAM_RED, 0, 0);
  world.addSoldier(50, 0, TEAM_RED, 0, 0); // outside radius

  const removed = removeAt(world, 5, 0);
  assert.equal(removed, 0); // closest to (5,0) is soldier at (0,0)
  assert.equal(world.count, 2);
});

test('brush.js: findSoldier returns closest alive soldier', () => {
  const world = new WorldState();
  const id1 = world.addSoldier(0, 0, TEAM_RED, 0, 0);
  const id2 = world.addSoldier(20, 0, TEAM_RED, 0, 0);
  world.alive[id1] = 0; // dead

  const camera = { zoom: 1 };
  const found = findSoldier(world, camera, 5, 0);
  assert.equal(found, id2);
});

test('benchmark.js: collectBenchmarkData returns correct structure', () => {
  const world = new WorldState();
  world.addSoldier(-10, 0, TEAM_RED, 0, 0);
  world.addSoldier(10, 0, TEAM_BLUE, Math.PI, 0);

  const sim = new Simulation(world);
  sim.startBattle();
  for (let i = 0; i < 10; i++) {
    sim.step(1 / 60);
  }

  const perf = {
    fps: 60,
    frameMs: 16.67,
    simMs: 2,
    steps: 1,
    accum: 0,
    frames: 1,
    lastReport: 0,
    avgSimMs: 2,
  };
  const data = collectBenchmarkData(world, sim, perf, 'test-scenario');

  assert.equal(data.commit, 'dev');
  assert.equal(data.scenario, 'test-scenario');
  assert.equal(data.soldiers.total, 2);
  assert.equal(data.soldiers.redTotal, 1);
  assert.equal(data.soldiers.blueTotal, 1);
  assert.equal(data.perf.fps, 60);
});

test('benchmark.js: formatBenchmark produces expected output format', () => {
  const data = {
    commit: 'abc123',
    scenario: 'test',
    phase: 'running',
    time: 5.5,
    soldiers: { total: 100, alive: 90, redAlive: 45, redTotal: 50, blueAlive: 45, blueTotal: 50 },
    kills: { red: 5, blue: 5 },
    perf: { fps: 60, frameMs: 16.67, simMsPerFrame: 2.5, stepsPerFrame: 1, discardedSimTime: 0 },
  };

  const output = formatBenchmark(data);
  assert.ok(output.includes('WAR BENCHMARK'));
  assert.ok(output.includes('abc123'));
  assert.ok(output.includes('test'));
  assert.ok(output.includes('5.50s'));
  assert.ok(output.includes('100'));
});

test('loop.js: createPerfMetrics returns initialized metrics', () => {
  const perf = createPerfMetrics();
  assert.equal(perf.fps, 0);
  assert.equal(perf.frameMs, 0);
  assert.equal(perf.simMs, 0);
  assert.equal(perf.steps, 0);
  assert.equal(perf.avgSimMs, 0);
});

// input.js tests require DOM - skip in Node environment
// These are tested manually in browser
if (typeof document !== 'undefined') {
  test('input.js: setupInputHandlers returns cleanup function', () => {
    const canvas = document.createElement('canvas');
    const camera = {
      x: 0,
      y: 0,
      zoom: 1,
      screenToWorld: () => ({ x: 0, y: 0 }),
      pan: () => {},
      zoomAt: () => {},
    };
    const world = new WorldState();
    const uiState = { team: TEAM_RED, brush: 1, mode: 'place' };
    const callbacks = {
      onPlaceBrush: () => {},
      onRemoveAt: () => {},
      onPickSoldier: () => {},
      onClearSelection: () => {},
      onPanCamera: () => {},
      onZoomCamera: () => {},
    };

    const cleanup = setupInputHandlers(canvas, camera, world, uiState, callbacks);
    assert.ok(typeof cleanup === 'function');
    cleanup();
  });

  test('input.js: updateCursor sets correct cursor', () => {
    const canvas = document.createElement('canvas');
    const state = { ...inputState, hoverId: 5, dragging: false };
    const world = { phase: 'running' };

    updateCursor(canvas, state, world, false);
    assert.equal(canvas.style.cursor, 'pointer');

    state.hoverId = -1;
    updateCursor(canvas, state, world, false);
    assert.equal(canvas.style.cursor, 'default');

    world.phase = PHASE_DEPLOYMENT;
    updateCursor(canvas, state, world, false);
    assert.equal(canvas.style.cursor, 'crosshair');
  });
} else {
  test('input.js: skipped in Node (requires DOM)', () => {
    assert.ok(true);
  });
}
