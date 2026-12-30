// Shared global type aliases used by source-file JSDoc annotations.
// These paths are relative to src/types/global.d.ts.
type WorldState = import('../sim/state.js').WorldState;
type Camera = import('../render/camera.js').Camera;
type SpatialHash = import('../sim/spatial.js').SpatialHash;
type Renderer = import('../render/renderer.js').Renderer;
type Simulation = import('../sim/sim.js').Simulation;

// Browser globals added by the application for runtime tooling and E2E tests.
interface Window {
  world: WorldState;
  WAR_BENCH: {
    log: Function;
    perf: any;
    world: WorldState;
    sim: Simulation;
  };
}
