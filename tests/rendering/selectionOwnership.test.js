import test from 'node:test';
import assert from 'node:assert/strict';
import { Renderer } from '../../src/render/renderer.js';
import { drawSoldiers } from '../../src/render/drawSoldiers.js';
import { TEAM_RED } from '../../src/sim/constants.js';

function createContext() {
  const calls = { arcs: 0, fills: 0, strokes: 0, strokeText: 0, fillText: 0 };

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
    strokeText() {
      calls.strokeText += 1;
    },
    fillText() {
      calls.fillText += 1;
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
    archetype: [0], // Infantry
  };
}

test('soldier-body drawing does not also draw a hover or selection ring', () => {
  const context = createContext();

  drawSoldiers(context, createCamera(), createState(), false);

  assert.equal(context.calls.fillText, 1, 'the soldier body is still drawn');
  assert.equal(context.calls.arcs, 0, 'the body pass does not draw UI rings');
});

test('Renderer draws one hover ring for one hovered soldier', () => {
  const context = createContext();
  const renderer = new Renderer({ getContext: () => context }, createCamera());

  renderer.drawSoldiers(createState(), false, -1, 0, {});

  assert.equal(context.calls.fillText, 1, 'the soldier body is drawn once');
  assert.equal(context.calls.arcs, 1, 'the renderer owns exactly one hover ring');
  assert.equal(context.calls.strokes, 2, 'the hover ring + soldier symbol are stroked');
});
