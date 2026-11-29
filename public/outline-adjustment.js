import { snapOutline } from './edges.js?v=adjust-refit';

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

export function refitOutline(points, handle, edges, width, height, radius) {
  if (!radius) return points;
  const firstFixed = handle.findIndex(point => !point.weight);
  const lastFixed = handle.findLastIndex(point => !point.weight);
  if (firstFixed < 0) return points;

  // Fit only the edited arc, resampled after the drag so it can grow or shrink.
  const arc = [...points.slice(lastFixed), ...points.slice(0, firstFixed + 1)];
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
  return [...joined, ...points.slice(firstFixed + 1, lastFixed)];
}
