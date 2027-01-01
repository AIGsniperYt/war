import test from 'node:test';
import assert from 'node:assert/strict';
import { worldToGridCoord, worldToGridIndex } from '../../src/sim/grid.js';

test('grid.coordinates: all four world quadrants map around the grid centre', () => {
  const width = 315;
  const height = 211;
  const centreX = Math.floor(width / 2);
  const centreY = Math.floor(height / 2);

  assert.equal(worldToGridCoord(1, 64, width), centreX);
  assert.equal(worldToGridCoord(-1, 64, width), centreX - 1);
  assert.equal(worldToGridCoord(1, 64, height), centreY);
  assert.equal(worldToGridCoord(-1, 64, height), centreY - 1);

  const quadrants = [
    { x: 1, y: 1, gx: centreX, gy: centreY },
    { x: -1, y: 1, gx: centreX - 1, gy: centreY },
    { x: -1, y: -1, gx: centreX - 1, gy: centreY - 1 },
    { x: 1, y: -1, gx: centreX, gy: centreY - 1 },
  ];

  for (const point of quadrants) {
    assert.equal(
      worldToGridIndex(point.x, point.y, 64, width, height),
      point.gy * width + point.gx
    );
  }
});

test('grid.boundaries: exact cell boundaries use consistent floor semantics', () => {
  const gridSize = 5;
  const cellSize = 64;

  assert.equal(worldToGridCoord(-64.001, cellSize, gridSize), 0);
  assert.equal(worldToGridCoord(-64, cellSize, gridSize), 1);
  assert.equal(worldToGridCoord(-0.001, cellSize, gridSize), 1);
  assert.equal(worldToGridCoord(0, cellSize, gridSize), 2);
  assert.equal(worldToGridCoord(63.999, cellSize, gridSize), 2);
  assert.equal(worldToGridCoord(64, cellSize, gridSize), 3);
});

test('grid.bounds: index conversion handles rectangular grids and both edges', () => {
  const width = 5;
  const height = 7;
  const cellSize = 10;

  assert.equal(worldToGridIndex(-20, -30, cellSize, width, height), 0);
  assert.equal(worldToGridIndex(20, 30, cellSize, width, height), width * height - 1);
  assert.equal(worldToGridIndex(-30, 0, cellSize, width, height), -1);
  assert.equal(worldToGridIndex(0, 40, cellSize, width, height), -1);
});
