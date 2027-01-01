import test from 'node:test';
import assert from 'node:assert/strict';
import { WorldState } from '../../src/sim/state.js';
import { Simulation } from '../../src/sim/sim.js';

const BASELINE = {
  'frontline-100v100': { msPerStep: 3.0, stepsPerSec: 333 },
  'frontline-200v200': { msPerStep: 6.5, stepsPerSec: 150 },
  'frontline-500v500': { msPerStep: 14.0, stepsPerSec: 70 },
};

const REGRESSION_THRESHOLD = 1.25; // 25% regression allowed (accounts for system load variance)

function makeFrontline(world, countPerSide, cols, spacing, gap) {
  const rows = Math.ceil(countPerSide / cols);
  const halfY = (cols - 1) * spacing * 0.5;
  for (let i = 0; i < countPerSide; i++) {
    const r = Math.floor(i / cols);
    const c = i % cols;
    const y = c * spacing - halfY;
    const redX = -gap / 2 - r * spacing;
    const blueX = gap / 2 + r * spacing;
    world.addSoldier(redX, y, 0, 0, 0);
    world.addSoldier(blueX, y, 1, Math.PI, 0);
  }
}

function runBenchmark(countPerSide, cols, spacing, gap) {
  const world = new WorldState();
  const sim = new Simulation(world);
  makeFrontline(world, countPerSide, cols, spacing, gap);
  sim.startBattle();

  // Warmup
  for (let i = 0; i < 120; i++) {
    sim.step(1 / 60);
  }

  // Measured
  const steps = 300;
  const t0 = performance.now();
  for (let i = 0; i < steps; i++) {
    sim.step(1 / 60);
  }
  const total = performance.now() - t0;

  return {
    totalSoldiers: world.count,
    steps,
    totalMs: total,
    msPerStep: total / steps,
    stepsPerSec: 1000 / (total / steps),
  };
}

test('perf: frontline-100v100 within regression threshold', () => {
  const result = runBenchmark(100, 25, 14, 140);
  const baseline = BASELINE['frontline-100v100'];

  console.log(`100v100: ${result.msPerStep.toFixed(3)}ms/step (baseline: ${baseline.msPerStep})`);

  assert.ok(
    result.msPerStep < baseline.msPerStep * REGRESSION_THRESHOLD,
    `Performance regression: ${result.msPerStep.toFixed(3)}ms/step > ${(baseline.msPerStep * REGRESSION_THRESHOLD).toFixed(3)}ms/step`
  );
});

test('perf: frontline-200v200 within regression threshold', () => {
  const result = runBenchmark(200, 40, 14, 180);
  const baseline = BASELINE['frontline-200v200'];

  console.log(`200v200: ${result.msPerStep.toFixed(3)}ms/step (baseline: ${baseline.msPerStep})`);

  assert.ok(
    result.msPerStep < baseline.msPerStep * REGRESSION_THRESHOLD,
    `Performance regression: ${result.msPerStep.toFixed(3)}ms/step > ${(baseline.msPerStep * REGRESSION_THRESHOLD).toFixed(3)}ms/step`
  );
});

test('perf: frontline-500v500 within regression threshold', () => {
  const result = runBenchmark(500, 50, 14, 220);
  const baseline = BASELINE['frontline-500v500'];

  console.log(`500v500: ${result.msPerStep.toFixed(3)}ms/step (baseline: ${baseline.msPerStep})`);

  assert.ok(
    result.msPerStep < baseline.msPerStep * REGRESSION_THRESHOLD,
    `Performance regression: ${result.msPerStep.toFixed(3)}ms/step > ${(baseline.msPerStep * REGRESSION_THRESHOLD).toFixed(3)}ms/step`
  );
});
