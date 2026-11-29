import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moveOutline, nearestOutline, outlineHandle } from '../public/outline-adjustment.js';

test('dragging the closing edge of a region moves only a local span', () => {
  const square = [{ x: 20, y: 20 }, { x: 80, y: 20 }, { x: 80, y: 80 }, { x: 20, y: 80 }];
  assert.equal(nearestOutline([square], { x: 50, y: 50 }, 8), undefined);
  const hit = nearestOutline([square], { x: 22, y: 50 }, 8);
  assert.equal(hit.index, 3);
  const moved = moveOutline(outlineHandle(square, hit, 20), -30, 0, 100, 100);
  assert.deepEqual(moved[0], { x: 0, y: 50 });
  assert.ok(moved.some(({ x, y }) => x === 20 && y === 20));
  assert.ok(moved.some(({ x, y }) => x === 80 && y === 80));
  assert.ok(moved.some(({ x, y }) => x > 0 && x < 20 && y > 50));
});
