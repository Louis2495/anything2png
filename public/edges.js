export function edgeMap(pixels, width, height) {
  const edges = new Float32Array(width * height);
  const channels = [0, 1, 2, 3].map(channel => {
    const values = new Float32Array(edges.length);
    for (let i = 0; i < values.length; i++) {
      const alpha = pixels[i * 4 + 3];
      values[i] = channel === 3 ? alpha : pixels[i * 4 + channel] * alpha / 255;
    }
    return values;
  });
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const top = i - width;
      const bottom = i + width;
      let strength = 0;
      for (const values of channels) {
        const gx = values[top + 1] + 2 * values[i + 1] + values[bottom + 1]
          - values[top - 1] - 2 * values[i - 1] - values[bottom - 1];
        const gy = values[bottom - 1] + 2 * values[bottom] + values[bottom + 1]
          - values[top - 1] - 2 * values[top] - values[top + 1];
        strength = Math.max(strength, gx * gx + gy * gy);
      }
      edges[i] = Math.sqrt(strength) / 4;
    }
  }
  return edges;
}

function edgeCandidates(point, before, after, edges, width, height, radius) {
  const steps = Math.min(24, Math.ceil(radius));
  const length = Math.hypot(after.x - before.x, after.y - before.y);
  const normalX = length ? (before.y - after.y) / length : 0;
  const normalY = length ? (after.x - before.x) / length : 0;
  return Array.from({ length: 2 * steps + 1 }, (_, choice) => {
    const offset = radius * (choice - steps) / steps;
    const dx = offset * normalX;
    const dy = offset * normalY;
    const x = point.x + dx;
    const y = point.y + dy;
    if (x < 0 || x > width || y < 0 || y > height) return { x, y, dx, dy, score: -Infinity };
    const strength = edges[Math.min(height - 1, Math.round(y)) * width + Math.min(width - 1, Math.round(x))];
    const score = Math.min(90, Math.max(0, strength - 18) * .9) - 44 * Math.abs(offset) / radius;
    return { x, y, dx, dy, score };
  });
}

// Penalize abrupt shifts and gaps between neighboring samples.
function transition(a, b, distance) {
  const shift = Math.abs(a.dx - b.dx) + Math.abs(a.dy - b.dy);
  const span = Math.hypot(a.x - b.x, a.y - b.y);
  return 2 * shift + 4 * Math.max(0, span - distance - 2);
}

export function snapLiveStroke(points, snapped, edges, width, height, radius) {
  // A new sample gives the previous tip a two-sided direction. Update only
  // those two points so the rest of the already drawn outline stays steady.
  for (let i = Math.max(0, points.length - 2); i < points.length; i++) {
    const point = points[i];
    const before = points[i - 1] || point;
    const after = points[i + 1] || point;
    const prior = snapped[i - 1];
    const distance = Math.hypot(point.x - before.x, point.y - before.y);
    let best = { ...point, dx: 0, dy: 0 };
    let bestScore = -Infinity;
    for (const candidate of edgeCandidates(point, before, after, edges, width, height, radius)) {
      const score = candidate.score - (prior ? .45 * transition(prior, candidate, distance) : 0);
      if (score > bestScore) {
        best = candidate;
        bestScore = score;
      }
    }
    snapped[i] = best;
  }
}

export function snapOutline(points, edges, width, height, radius, closeLoop = true) {
  if (!radius || points.length < 3) return points;
  const first = points[0];
  const last = points.at(-1);
  const closed = closeLoop && Math.hypot(first.x - last.x, first.y - last.y) <= Math.min(5, radius / 2);
  const samples = closed ? points.slice(0, -1) : points;
  if (samples.length < 3) return points;

  // Compare matching boundaries across the whole stroke. Nearby samples favor
  // similar displacements so a texture edge cannot easily pull one point away.
  const candidates = samples.map((point, index) => {
    const before = samples[index - 1] || (closed ? samples.at(-1) : point);
    const after = samples[index + 1] || (closed ? samples[0] : point);
    return edgeCandidates(point, before, after, edges, width, height, radius);
  });

  let bestScore = -Infinity;
  let bestPath = samples;
  // Evaluate the strongest start choices again with a seam cost for closed strokes.
  const starts = closed
    ? [...candidates[0].keys()].sort((a, b) => candidates[0][b].score - candidates[0][a].score).slice(0, 4)
    : [null];
  for (const start of starts) {
    let scores = candidates[0].map(({ score }, choice) => start === null || choice === start ? score : -Infinity);
    const previous = [];
    for (let i = 1; i < samples.length; i++) {
      const distance = Math.hypot(samples[i].x - samples[i - 1].x, samples[i].y - samples[i - 1].y);
      const from = candidates[i - 1];
      const parents = new Uint8Array(scores.length);
      scores = candidates[i].map((candidate, choice) => {
        let best = -Infinity;
        for (let j = 0; j < from.length; j++) {
          if (scores[j] <= best) continue;
          const score = scores[j] - transition(from[j], candidate, distance);
          if (score > best) {
            best = score;
            parents[choice] = j;
          }
        }
        return candidate.score + best;
      });
      previous.push(parents);
    }
    const endPoint = samples.at(-1);
    const seam = Math.hypot(endPoint.x - first.x, endPoint.y - first.y);
    scores.forEach((score, choice) => {
      const final = start === null ? score : score - transition(candidates[0][start], candidates.at(-1)[choice], seam);
      if (final <= bestScore) return;
      bestScore = final;
      const path = new Array(samples.length);
      for (let i = samples.length - 1; i >= 0; i--) {
        const { x, y } = candidates[i][choice];
        path[i] = { x, y };
        if (i) choice = previous[i - 1][choice];
      }
      bestPath = path;
    });
  }
  return bestPath.every(({ x, y }, i) => x === samples[i].x && y === samples[i].y) ? points : bestPath;
}
