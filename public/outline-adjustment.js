import { simplifyPoints, smoothJitters } from './outline-smoothing.js';
import { snapOutline } from './edges.js?v=soft-snap';

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export function nearestOutline(regions, pointer, tolerance) {
  let hit;
  let best = tolerance;
  for (let region = regions.length - 1; region >= 0; region--) {
    const points = regions[region];
    for (let index = 0; index < points.length; index++) {
      const start = points[index];
      const end = points[(index + 1) % points.length];
      const dx = end.x - start.x;
      const dy = end.y - start.y;
      const length = dx * dx + dy * dy;
      if (!length) continue;
      const fraction = Math.max(0, Math.min(1, ((pointer.x - start.x) * dx + (pointer.y - start.y) * dy) / length));
      const anchor = { x: start.x + fraction * dx, y: start.y + fraction * dy };
      const gap = distance(pointer, anchor);
      if (gap < best) {
        hit = { region, index, fraction, anchor };
        best = gap;
      }
    }
  }
  return hit;
}

export function outlineHandle(points, hit, radius) {
  const withAnchor = points.slice();
  let index = hit.index;
  if (hit.fraction === 1) index = (index + 1) % points.length;
  else if (hit.fraction > 0) withAnchor.splice(++index, 0, hit.anchor);
  const ordered = [...withAnchor.slice(index), ...withAnchor.slice(0, index)];
  const samples = [];
  const positions = [];
  let perimeter = 0;
  for (const [i, start] of ordered.entries()) {
    const end = ordered[(i + 1) % ordered.length];
    const length = distance(start, end);
    // Long closing segments need intermediate anchors so pulling on one spot
    // does not bend the entire segment.
    const steps = Math.max(1, Math.ceil(length / (radius / 4)));
    for (let step = 0; step < steps; step++) {
      const fraction = step / steps;
      samples.push({ x: start.x + (end.x - start.x) * fraction, y: start.y + (end.y - start.y) * fraction });
      positions.push(perimeter + length * fraction);
    }
    perimeter += length;
  }
  const reach = Math.min(radius, perimeter / 4);
  return samples.map((point, i) => {
    const span = Math.min(positions[i], perimeter - positions[i]);
    const weight = Math.max(0, 1 - span / reach);
    return { ...point, weight: weight * weight * (3 - 2 * weight) };
  });
}

export function moveOutline(handle, dx, dy, width, height) {
  return handle.map(({ x, y, weight }) => ({
    x: Math.max(0, Math.min(width, x + weight * dx)),
    y: Math.max(0, Math.min(height, y + weight * dy)),
  }));
}

export function inwardNormal(points) {
  const signedArea = points.reduce((area, point, i) => {
    const next = points[(i + 1) % points.length];
    return area + point.x * next.y - point.y * next.x;
  }, 0);
  const anchor = points[0];
  const before = points.findLast(point => distance(point, anchor) > 0) || anchor;
  const after = points.find(point => distance(point, anchor) > 0) || anchor;
  const orientation = Math.sign(signedArea);
  return { x: (before.y - after.y) * orientation, y: (after.x - before.x) * orientation };
}

function trimFold(points) {
  const start = points[0];
  const end = points.at(-1);
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = dx * dx + dy * dy;
  let previous = 0;
  const kept = points.slice(1, -1).filter(point => {
    const progress = (point.x - start.x) * dx + (point.y - start.y) * dy;
    if (progress <= previous || progress >= length) return false;
    previous = progress;
    return true;
  });
  const trimmed = [start, ...kept, end];
  const arcLength = trimmed.reduce((sum, point, i) => i ? sum + distance(trimmed[i - 1], point) : sum, 0);
  // A compressed bend can still bunch up even when vertices progress along the
  // chord. Rejoin that span directly, then let edge fitting recover nearby detail.
  return arcLength > 1.25 * Math.sqrt(length) ? [start, end] : trimmed;
}

export function refitOutline(points, handle, edges, width, height, radius, tolerance = 0, inward = false) {
  if (!radius && !tolerance) return points;
  const firstFixed = handle.findIndex(point => !point.weight);
  const lastFixed = handle.findLastIndex(point => !point.weight);
  if (firstFixed < 0) return points;

  // Work on each side of the handle so trimming folded segments never drops the point being dragged.
  let before = [...points.slice(lastFixed), points[0]];
  let after = points.slice(0, firstFixed + 1);
  if (inward) {
    before = trimFold(before);
    after = trimFold(after);
  }
  function clean(arc) {
    return tolerance ? simplifyPoints(smoothJitters(arc, tolerance), tolerance / 2) : arc;
  }
  const arc = [...clean(before).slice(0, -1), ...clean(after)];
  const rest = points.slice(firstFixed + 1, lastFixed);
  if (!radius) return [...arc, ...rest];

  // Resample the reshaped arc at its new length before finding nearby edges.
  const samples = [arc[0]];
  for (let i = 1; i < arc.length; i++) {
    const start = arc[i - 1];
    const end = arc[i];
    const steps = Math.max(1, Math.ceil(distance(start, end) / Math.max(1, radius / 3)));
    for (let step = 1; step <= steps; step++) {
      const fraction = step / steps;
      samples.push({ x: start.x + (end.x - start.x) * fraction, y: start.y + (end.y - start.y) * fraction });
    }
  }

  const fitted = snapOutline(samples, edges, width, height, radius, false);
  const joined = samples.map((point, i) => {
    const blend = Math.min(1, i / 3, (samples.length - 1 - i) / 3);
    return { x: point.x + (fitted[i].x - point.x) * blend, y: point.y + (fitted[i].y - point.y) * blend };
  });
  return [...clean(joined), ...rest];
}
