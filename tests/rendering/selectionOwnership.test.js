import test from 'node:test';
import assert from 'node:assert/strict';
import { Renderer } from '../../src/render/renderer.js';
import { drawSoldiers } from '../../src/render/drawSoldiers.js';
import { TEAM_RED } from '../../src/sim/constants.js';

function createContext() {
  const calls = { arcs: 0, fills: 0, strokes: 0 };

  return {
    calls,
    beginPath() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    fill() {
      calls.fills += 1;
    },
    stroke() {
      calls.strokes += 1;
    },
    arc() {
      calls.arcs += 1;
    },
  };
}

function createCamera() {
  return { x: 0, y: 0, width: 100, height: 100, zoom: 1 };
}

function createState() {
  return {
    count: 1,
    alive: [1],
    x: [25],
    y: [25],
    facing: [0],
    team: [TEAM_RED],
    hitFlash: [0],
    actionPhase: [0],
  };
}

test('soldier-body drawing does not also draw a hover or selection ring', () => {
  const context = createContext();

  drawSoldiers(context, createCamera(), createState(), false);

  assert.equal(context.calls.fills, 1, 'the soldier body is still drawn');
  assert.equal(context.calls.arcs, 0, 'the body pass does not draw UI rings');
});

test('Renderer draws one hover ring for one hovered soldier', () => {
  const context = createContext();
  const renderer = new Renderer({ getContext: () => context }, createCamera());

  renderer.drawSoldiers(createState(), false, -1, 0, {});

  assert.equal(context.calls.fills, 1, 'the soldier body is drawn once');
  assert.equal(context.calls.arcs, 1, 'the renderer owns exactly one hover ring');
  assert.equal(context.calls.strokes, 1, 'the hover ring is stroked once');
});


test('Renderer draws the selected-unit inspection overlay once', () => {
  const context = createContext();
  const renderer = new Renderer({ getContext: () => context }, createCamera());
  const state = {
    ...createState(),
    moveX: [0],
    moveY: [0],
    targetId: [-1],
    actionId: [0],
    actionDirX: [1],
    actionDirY: [0],
    configOf: () => ({ perceptionRange: 20, fov: Math.PI / 2, actions: [] }),
  };

  renderer.drawSoldiers(state, false, -1, -1, { fov: true });

  assert.equal(context.calls.arcs, 1, 'the selected-unit FOV overlay is drawn once');
});
