import test from 'node:test';
import assert from 'node:assert/strict';
import { Renderer } from '../../src/render/renderer.js';

test('Renderer owns the top-level frame order and invokes each pass once', () => {
  const calls = [];
  const renderer = Object.create(Renderer.prototype);
  renderer.clear = () => calls.push('clear');
  renderer.drawGrid = () => calls.push('grid');
  renderer.drawSoldiers = (...args) => calls.push(['soldiers', ...args]);
  renderer.drawBrushPreview = (...args) => calls.push(['brush', ...args]);

  const frame = {
    world: { count: 0 },
    debug: false,
    selectedId: -1,
    hoverId: -1,
    inspect: {},
    mouseWorld: { x: 12, y: 34 },
    brushSize: 4,
    team: 0,
    phase: 'deployment',
  };

  renderer.renderFrame(frame);

  const passNames = calls.map(call =>
    Array.isArray(call) ? call[0] : call
  );
  const soldierCalls = calls.filter(
    call => Array.isArray(call) && call[0] === 'soldiers'
  );
  const brushCalls = calls.filter(
    call => Array.isArray(call) && call[0] === 'brush'
  );

  assert.deepEqual(passNames, ['clear', 'grid', 'soldiers', 'brush']);
  assert.equal(calls.filter(call => call === 'clear').length, 1);
  assert.equal(calls.filter(call => call === 'grid').length, 1);
  assert.equal(soldierCalls.length, 1);
  assert.equal(brushCalls.length, 1);
  assert.deepEqual(soldierCalls[0].slice(1), [
    frame.world,
    frame.debug,
    frame.selectedId,
    frame.hoverId,
    frame.inspect,
  ]);
  assert.deepEqual(brushCalls[0].slice(1), [
    frame.mouseWorld,
    frame.brushSize,
    frame.team,
    frame.phase,
  ]);
});
