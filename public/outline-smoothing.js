function distanceToSegment(point, start, end) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / length)) : 0;
  return Math.hypot(point.x - start.x - t * dx, point.y - start.y - t * dy);
}

export function smoothJitters(points, tolerance) {
  return points.map((point, i) => {
    if (!i || i === points.length - 1) return point;
    const start = points[i - 1];
    const end = points[i + 1];
    const deviation = distanceToSegment(point, start, end);
    // Leave intentional corners alone. Soften only small deviations over short segments.
    if (deviation < tolerance / 3 || deviation > 2 * tolerance ||
        Math.hypot(end.x - start.x, end.y - start.y) > 7 * tolerance) return point;
    return { x: (start.x + 2 * point.x + end.x) / 4, y: (start.y + 2 * point.y + end.y) / 4 };
  });
}

export function simplifyPoints(points, tolerance) {
  if (points.length < 3) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const pending = [[0, points.length - 1]];
  while (pending.length) {
    const [start, end] = pending.pop();
    let farthest = tolerance;
    let split = -1;
    for (let i = start + 1; i < end; i++) {
      const distance = distanceToSegment(points[i], points[start], points[end]);
      if (distance > farthest) {
        farthest = distance;
        split = i;
      }
    }
    if (split >= 0) {
      keep[split] = 1;
      pending.push([start, split], [split, end]);
    }
  }
  return points.filter((_, i) => keep[i]);
}
