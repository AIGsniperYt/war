// Shared global type aliases used by source-file JSDoc annotations.
// Paths are relative to src/types/global.d.ts.
type WorldState = import('../sim/state.js').WorldState & {
  x: Float32Array;
  y: Float32Array;
  alive: Uint8Array;
};
type Camera = import('../render/camera.js').Camera;
type SpatialHash = import('../sim/spatial.js').SpatialHash;
type Renderer = import('../render/renderer.js').Renderer;
type Simulation = import('../sim/sim.js').Simulation;

// Browser globals added by the application for runtime tooling and E2E tests.
interface Window {
  world: any;
  camera: Camera;
  WAR_BENCH: {
    log: Function;
    perf: any;
    world: any;
    sim: Simulation;
  };
}
