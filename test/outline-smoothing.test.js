import assert from 'node:assert/strict';
import { test } from 'node:test';
import { simplifyPoints, smoothJitters } from '../public/outline-smoothing.js';

test('smoothing removes small zigzags while retaining a deliberate large turn', () => {
  const turn = { x: 20, y: 0 };
  const points = [{ x: 0, y: 0 }, { x: 3, y: 1 }, { x: 6, y: -1 }, { x: 9, y: 0 }, turn, { x: 20, y: 20 }];
  const smoothed = smoothJitters(points, 1.5);
  assert.ok(Math.abs(smoothed[1].y) < 1 && Math.abs(smoothed[2].y) < 1);
  assert.ok(simplifyPoints(smoothed, .75).includes(turn));
});
