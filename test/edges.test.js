import assert from 'node:assert/strict';
import { test } from 'node:test';
import { edgeMap, snapLiveStroke, snapOutline } from '../public/edges.js';

const size = 100;
function image(fill) {
  const pixels = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) pixels.set(fill(x, y), (y * size + x) * 4);
  }
  return edgeMap(pixels, size, size);
}

test('snaps an offset stroke to a continuous color boundary', () => {
  // These two colors have nearly identical luminance.
  const edges = image((x, y) => x === 39 && y === 48 ? [255, 255, 255, 255]
    : x < 50 ? [255, 0, 0, 255] : [0, 130, 0, 255]);
  const points = Array.from({ length: 30 }, (_, i) => ({ x: 39 + i % 3, y: 18 + i * 2 }));
  const snapped = snapOutline(points, edges, size, size, 24);
  assert.ok(snapped.every(({ x }) => x >= 48 && x <= 51));
});

test('preserves flat strokes and bypasses snapping with radius zero', () => {
  const points = [{ x: 12, y: 13 }, { x: 44, y: 12 }, { x: 43, y: 47 }, { x: 12, y: 13 }];
  const flat = image(() => [100, 100, 100, 255]);
  assert.equal(snapOutline(points, flat, size, size, 24), points);
  assert.equal(snapOutline(points, flat, size, size, 0), points);
});

test('the live stroke snaps as samples arrive and keeps earlier points steady', () => {
  const edges = image((x) => x < 50 ? [255, 0, 0, 255] : [0, 130, 0, 255]);
  const points = [];
  const snapped = [];
  for (let y = 20; y <= 40; y += 2) {
    const earliest = snapped[0];
    points.push({ x: 40, y });
    snapLiveStroke(points, snapped, edges, size, size, 24);
    if (points.length > 1) assert.ok(snapped.at(-1).x >= 48 && snapped.at(-1).x <= 51);
    if (points.length > 2) assert.equal(snapped[0], earliest);
  }
});
