import assert from 'node:assert/strict';
import { test } from 'node:test';
import { edgeMap, snapPoint } from '../public/edges.js';

test('a slightly off-edge stroke snaps to a nearby contrast boundary', () => {
  const size = 24;
  const pixels = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const shade = x < 12 ? 0 : 255;
      pixels.set([shade, shade, shade, 255], (y * size + x) * 4);
    }
  }
  const edges = edgeMap(pixels, size, size);
  assert.deepEqual(snapPoint({ x: 8, y: 11 }, edges, size, size, 6), { x: 11, y: 11 });
});

test('a stroke over a flat area retains its original coordinates', () => {
  const size = 24;
  const pixels = new Uint8ClampedArray(size * size * 4);
  const point = { x: 8.2, y: 11.7 };
  assert.deepEqual(snapPoint(point, edgeMap(pixels, size, size), size, size, 6), point);
});
