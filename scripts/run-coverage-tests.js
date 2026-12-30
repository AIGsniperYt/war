import { spawnSync } from 'node:child_process';

// Keep timing-sensitive performance tests out of instrumented runs.
// The complete test suite still runs every test, including tests/perf/bench.test.js.
const testFiles = [
  'tests/ai/archetype.test.js',
  'tests/ai/boundaries.test.js',
  'tests/ai/formation.test.js',
  'tests/ai/morale.test.js',
  'tests/ai/strategic.test.js',
  'tests/ai/threatMap.test.js',
  'tests/integration/gameplay.test.js',
  'tests/refactor/parity.test.js',
  'tests/sim.test.js',
  'tests/sim/property.test.js',
];

const result = spawnSync(process.execPath, ['--test', ...testFiles], {
  stdio: 'inherit',
  env: process.env,
});

if (result.error) {
  console.error('Unable to start the coverage test process:', result.error);
  process.exitCode = 1;
} else {
  process.exitCode = result.status ?? 1;
}
