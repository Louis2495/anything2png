import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inwardNormal, moveOutline, nearestOutline, outlineHandle, refitOutline } from '../public/outline-adjustment.js';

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

test('the deformed arc can refit to nearby edges and leaves the rest of the outline alone', () => {
  const square = [{ x: 20, y: 40 }, { x: 120, y: 40 }, { x: 120, y: 100 }, { x: 20, y: 100 }];
  const hit = nearestOutline([square], { x: 70, y: 40 }, 8);
  const handle = outlineHandle(square, hit, 35);
  const moved = moveOutline(handle, 0, -12, 140, 120);
  const edge = new Float32Array(140 * 120);
  edge.fill(180, 25 * 140 + 45, 25 * 140 + 96);
  const fitted = refitOutline(moved, handle, edge, 140, 120, 8);
  assert.ok(fitted.some(({ x, y }) => Math.abs(x - 70) < 2 && Math.abs(y - 25) < 1));
  assert.ok(fitted.some(({ x, y }) => x === 20 && y === 40));
  assert.ok(fitted.some(({ x, y }) => x === 120 && y === 100));
  assert.equal(refitOutline(moved, handle, edge, 140, 120, 0), moved);
});

test('pulling an outward bump inward trims excess contour length and preserves the handle', () => {
  const outline = [
    { x: 10, y: 50 }, { x: 38, y: 50 }, { x: 38, y: 12 }, { x: 42, y: 8 }, { x: 50, y: 10 },
    { x: 54, y: 12 }, { x: 54, y: 50 }, { x: 110, y: 50 }, { x: 110, y: 100 }, { x: 10, y: 100 },
  ];
  const hit = nearestOutline([outline], { x: 50, y: 10 }, 5);
  const handle = outlineHandle(outline, hit, 60);
  assert.ok(inwardNormal(handle).y > 0);
  const moved = moveOutline(handle, 0, 38, 130, 120);
  const edited = refitOutline(moved, handle, [], 130, 120, 0, 1.5, true);
  const perimeter = points => points.reduce((sum, point, i) => {
    const next = points[(i + 1) % points.length];
    return sum + Math.hypot(point.x - next.x, point.y - next.y);
  }, 0);
  assert.ok(perimeter(edited) < perimeter(moved) - 10);
  assert.ok(edited.some(({ x, y }) => x === 50 && y === 48));
  assert.ok(edited.some(({ x, y }) => x === 110 && y === 100));
});
